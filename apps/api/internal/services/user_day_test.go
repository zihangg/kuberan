package services

import (
	"testing"
	"time"

	"gorm.io/gorm"

	"kuberan/internal/models"
	"kuberan/internal/testutil"
)

// freezeNow pins the clock behind userToday for one test.
func freezeNow(t *testing.T, rfc3339 string) {
	t.Helper()
	at, err := time.Parse(time.RFC3339, rfc3339)
	if err != nil {
		t.Fatal(err)
	}
	prev := nowFunc
	nowFunc = at.UTC // the server runs in UTC
	t.Cleanup(func() { nowFunc = prev })
}

// userInZone creates a user whose profile has the given time zone.
func userInZone(t *testing.T, db *gorm.DB, zone string) *models.User {
	t.Helper()
	user := testutil.CreateTestUser(t, db)
	if err := db.Model(user).Update("time_zone", zone).Error; err != nil {
		t.Fatal(err)
	}
	return user
}

// myrCashAccount creates a cash account in the user's base currency.
func myrCashAccount(t *testing.T, db *gorm.DB, userID string) *models.Account {
	t.Helper()
	account := testutil.CreateTestCashAccount(t, db, userID)
	if err := db.Model(account).Update("currency", "MYR").Error; err != nil {
		t.Fatal(err)
	}
	return account
}

func assertDay(t *testing.T, what string, got time.Time, want string) {
	t.Helper()
	if s := got.UTC().Format(time.RFC3339); s != want+"T00:00:00Z" {
		t.Errorf("%s date = %s, want %sT00:00:00Z", what, s, want)
	}
}

// Every write that gets no date (as from the Telegram bot) is stored on the
// user's own calendar day, as UTC midnight.
func TestUndatedWritesUseTheUsersDay(t *testing.T) {
	cases := []struct{ name, zone, now, want string }{
		{"ahead of UTC, new year", "Asia/Kuala_Lumpur", "2027-01-01T07:00:00+08:00", "2027-01-01"},
		{"ahead of UTC, last minute of the month", "Asia/Kuala_Lumpur", "2027-01-31T23:59:00+08:00", "2027-01-31"},
		{"ahead of UTC, first minute of the month", "Asia/Kuala_Lumpur", "2027-02-01T00:01:00+08:00", "2027-02-01"},
		{"behind UTC, evening before new year", "America/Los_Angeles", "2026-12-31T20:00:00-08:00", "2026-12-31"},
		{"behind UTC, in daylight saving time", "America/Los_Angeles", "2027-06-30T17:30:00-07:00", "2027-06-30"},
		{"no zone saved: the UTC day", "", "2027-01-01T07:00:00+08:00", "2026-12-31"},
		{"unreadable zone: the UTC day", "Not/AZone", "2027-01-01T07:00:00+08:00", "2026-12-31"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			db := testutil.SetupTestDB(t)
			defer testutil.TeardownTestDB(t, db)
			freezeNow(t, tc.now)
			accounts := NewAccountService(db)
			txns := NewTransactionService(db, accounts, nil)
			receivables := NewReceivableService(db, accounts, nil)
			user := userInZone(t, db, tc.zone)

			cash, err := accounts.CreateCashAccount(user.ID, "Cash", "", "MYR", 100000)
			testutil.AssertNoError(t, err)
			var opening models.Transaction
			if err := db.Where("account_id = ? AND type = ?", cash.ID, models.TransactionTypeOpeningBalance).First(&opening).Error; err != nil {
				t.Fatal(err)
			}
			assertDay(t, "opening balance", opening.Date, tc.want)

			expense, err := txns.CreateTransaction(user.ID, cash.ID, nil, models.TransactionTypeExpense, 1840, "Breakfast", time.Time{}, TransactionMeta{})
			testutil.AssertNoError(t, err)
			assertDay(t, "expense", expense.Date, tc.want)

			other := myrCashAccount(t, db, user.ID)
			transfer, err := txns.CreateTransfer(user.ID, cash.ID, other.ID, 1000, nil, "Move", time.Time{}, TransactionMeta{})
			testutil.AssertNoError(t, err)
			assertDay(t, "transfer", transfer.Date, tc.want)

			shared, err := receivables.CreateSharedExpense(user.ID, CreateSharedExpenseInput{
				AccountID: cash.ID, Amount: 2000, Description: "Lunch", Kind: models.ReceivableKindLoan,
				Mode: ShareModeFull, Counterparties: []SharedCounterpartyInput{{Name: "Ali"}},
			})
			testutil.AssertNoError(t, err)
			assertDay(t, "shared expense", shared.Date, tc.want)

			_, settlement, err := receivables.Settle(user.ID, shared.Receivables[0].ID, SettleInput{AccountID: cash.ID, Amount: 500})
			testutil.AssertNoError(t, err)
			var repayment models.Transaction
			if err := db.Where("id = ?", settlement.TransactionID).First(&repayment).Error; err != nil {
				t.Fatal(err)
			}
			assertDay(t, "repayment", repayment.Date, tc.want)

			broker := testutil.CreateTestInvestmentAccount(t, db, user.ID)
			security := testutil.CreateTestSecurity(t, db)
			holding, err := NewInvestmentService(db, accounts, nil).AddInvestment(user.ID, AddInvestmentParams{
				AccountID: broker.ID, SecurityID: security.ID, Quantity: 1, PurchasePrice: 1000, FXRate: "1",
			})
			testutil.AssertNoError(t, err)
			var buy models.InvestmentTransaction
			if err := db.Where("investment_id = ?", holding.ID).First(&buy).Error; err != nil {
				t.Fatal(err)
			}
			assertDay(t, "initial buy", buy.Date, tc.want)
		})
	}
}

// An explicit date is stored as given, whatever the user's zone.
func TestExplicitDateIsKept(t *testing.T) {
	db := testutil.SetupTestDB(t)
	defer testutil.TeardownTestDB(t, db)
	freezeNow(t, "2027-01-01T07:00:00+08:00")
	user := userInZone(t, db, "Asia/Kuala_Lumpur")
	cash := myrCashAccount(t, db, user.ID)
	tx, err := NewTransactionService(db, NewAccountService(db), nil).CreateTransaction(user.ID, cash.ID, nil,
		models.TransactionTypeIncome, 100, "Old", time.Date(2026, 11, 9, 0, 0, 0, 0, time.UTC), TransactionMeta{})
	testutil.AssertNoError(t, err)
	assertDay(t, "explicit", tx.Date, "2026-11-09")
}

// Closing a fixed deposit dates its transactions, and counts its interest, by
// the user's day.
func TestCloseFixedDepositUsesTheUsersDay(t *testing.T) {
	db := testutil.SetupTestDB(t)
	defer testutil.TeardownTestDB(t, db)
	freezeNow(t, "2027-01-01T07:00:00+08:00")
	user := userInZone(t, db, "Asia/Kuala_Lumpur")
	cash := myrCashAccount(t, db, user.ID)
	fd, _ := testutil.CreateTestFixedDepositAccount(t, db, user.ID, testutil.FixedDepositParams{
		Principal: 36500000, InterestRate: 10, PayoutType: models.PayoutTypeCumulative,
		StartDate:    time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC),
		MaturityDate: time.Date(2027, 12, 31, 0, 0, 0, 0, time.UTC),
	})
	if err := db.Model(fd).Update("currency", "MYR").Error; err != nil {
		t.Fatal(err)
	}
	_, err := NewAccountService(db).CloseFixedDeposit(user.ID, fd.ID, CloseFixedDepositParams{DestinationAccountID: &cash.ID})
	testutil.AssertNoError(t, err)
	var rows []models.Transaction
	if err := db.Where("user_id = ?", user.ID).Find(&rows).Error; err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 {
		t.Fatalf("got %d transactions, want the principal and one day of interest", len(rows))
	}
	for i := range rows {
		assertDay(t, string(rows[i].Type), rows[i].Date, "2027-01-01")
	}
}

// "This month" in the summaries and budgets is the user's month.
func TestCurrentMonthIsTheUsersMonth(t *testing.T) {
	cases := []struct{ name, zone, now, month string }{
		{"ahead of UTC", "Asia/Kuala_Lumpur", "2027-01-01T07:00:00+08:00", "2027-01"},
		{"behind UTC", "America/Los_Angeles", "2026-12-31T20:00:00-08:00", "2026-12"},
		{"no zone saved", "", "2027-01-01T07:00:00+08:00", "2026-12"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			db := testutil.SetupTestDB(t)
			defer testutil.TeardownTestDB(t, db)
			freezeNow(t, tc.now)
			user := userInZone(t, db, tc.zone)
			cash := myrCashAccount(t, db, user.ID)
			category := testutil.CreateTestCategory(t, db, user.ID, models.CategoryTypeExpense)
			budget := testutil.CreateTestBudget(t, db, user.ID, category.ID)
			if err := db.Model(budget).Update("currency", "MYR").Error; err != nil {
				t.Fatal(err)
			}
			txns := NewTransactionService(db, NewAccountService(db), nil)
			_, err := txns.CreateTransaction(user.ID, cash.ID, &category.ID, models.TransactionTypeExpense, 700, "Tea", time.Time{}, TransactionMeta{})
			testutil.AssertNoError(t, err)

			// Spending in the two neighbouring months must not count.
			first, err := time.Parse("2006-01", tc.month)
			testutil.AssertNoError(t, err)
			for _, d := range []time.Time{first.AddDate(0, 0, -1), first.AddDate(0, 1, 0)} {
				_, err = txns.CreateTransaction(user.ID, cash.ID, &category.ID, models.TransactionTypeExpense, 9999, "Other month", d, TransactionMeta{})
				testutil.AssertNoError(t, err)
			}

			summary, err := txns.GetMonthlySummary(user.ID, 1)
			testutil.AssertNoError(t, err)
			if len(summary) != 1 || summary[0].Month != tc.month || summary[0].Expenses != 700 {
				t.Errorf("summary = %+v, want %s with 700", summary, tc.month)
			}

			budgets := NewBudgetService(db)
			one, err := budgets.GetBudgetProgress(user.ID, budget.ID)
			testutil.AssertNoError(t, err)
			all, err := budgets.GetActiveBudgetsProgress(user.ID)
			testutil.AssertNoError(t, err)
			if one.Spent != 700 || len(all) != 1 || all[0].Spent != 700 {
				t.Errorf("budget spent = %d / %+v, want 700", one.Spent, all)
			}

			typical, err := NewTypicalService(db, nil).GetTypical(user.ID, 1)
			testutil.AssertNoError(t, err)
			if typical.TypicalSpending != 9999 {
				t.Errorf("typical spending = %d, want 9999 (the month before %s)", typical.TypicalSpending, tc.month)
			}
		})
	}
}

// The bot learns the user's day when it resolves the Telegram user.
func TestTelegramAuthCarriesTheUsersDay(t *testing.T) {
	db := testutil.SetupTestDB(t)
	defer testutil.TeardownTestDB(t, db)
	freezeNow(t, "2027-01-01T07:00:00+08:00")
	svc := NewTelegramService(db)
	for i, tc := range []struct{ zone, want string }{{"Asia/Kuala_Lumpur", "2027-01-01"}, {"", "2026-12-31"}} {
		testutil.CreateTestTelegramLink(t, db, userInZone(t, db, tc.zone).ID, int64(i+1))
		auth, err := svc.GetUserWithAuthToken(int64(i + 1))
		testutil.AssertNoError(t, err)
		if auth.Today != tc.want {
			t.Errorf("zone %q: today = %s, want %s", tc.zone, auth.Today, tc.want)
		}
	}
}

func TestUpdateProfileTimeZone(t *testing.T) {
	db := testutil.SetupTestDB(t)
	defer testutil.TeardownTestDB(t, db)
	svc := NewUserService(db, nil)
	user := testutil.CreateTestUser(t, db)

	for _, good := range []string{"UTC", "America/Argentina/Buenos_Aires", "Asia/Calcutta", " Asia/Kuala_Lumpur "} {
		testutil.AssertNoError(t, svc.UpdateProfileSettings(user.ID, ProfileSettingsUpdate{TimeZone: strPtr(good)}))
	}
	for _, bad := range []string{"", "  ", "Local", "+08:00", "Mars/Olympus", "../etc/passwd"} {
		err := svc.UpdateProfileSettings(user.ID, ProfileSettingsUpdate{TimeZone: strPtr(bad)})
		testutil.AssertAppError(t, err, "INVALID_INPUT")
	}
	saved, err := svc.GetUserByID(user.ID)
	testutil.AssertNoError(t, err)
	if saved.TimeZone != "Asia/Kuala_Lumpur" {
		t.Errorf("time zone = %q, want the last valid one, trimmed", saved.TimeZone)
	}
}
