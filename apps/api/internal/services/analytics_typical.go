package services

import (
	"fmt"
	"math"
	"slices"
	"sort"
	"time"

	"gorm.io/gorm"

	apperrors "kuberan/internal/errors"
	"kuberan/internal/models"
)

// daysInCurve is the length of the typical cumulative spending curve (the
// longest month).
const daysInCurve = 31

// Typical is what a "normal" month looks like for a user, from the complete
// months before the current one (plan 023, 5.4). Spending figures are medians
// across those months, so one month with a large one-off (a wedding, a car
// repair) does not move them. Every amount is in the user's base currency
// (cents).
type Typical struct {
	// Months is the number of months asked for.
	Months int `json:"months"`
	// MonthsUsed is how many of them the figures cover: the months from the
	// user's first income or expense in the window, so a new user is not
	// compared with empty months. 0 means there is no history yet and
	// every figure is zero.
	MonthsUsed int    `json:"months_used"`
	Currency   string `json:"currency"`
	// AvgIncome is the mean income per month.
	AvgIncome int64 `json:"avg_income"`
	// TypicalSpending is the median spending per month.
	TypicalSpending int64 `json:"typical_spending"`
	// SavedPercent is (income - spending) / income over the window, in
	// percent with one decimal; 0 when there was no income.
	SavedPercent float64 `json:"saved_percent"`
	// DailyCumulative is the median cumulative spending after day 1..31 of a
	// month (always 31 points; a shorter month holds its total after its last
	// day). It never decreases and ends at TypicalSpending.
	DailyCumulative []int64 `json:"daily_cumulative"`
	// ByCategory is the median monthly spending per category, largest first. It
	// lists every category with spending in the window: a Total of 0 means the
	// category was used in fewer than half of the months. Medians do not add up,
	// so the rows need not sum to TypicalSpending.
	ByCategory []SpendingByCategoryItem `json:"by_category"`
	// FXMissing is true when some amounts had no exchange rate and were left out.
	FXMissing   bool                `json:"fx_missing"`
	Unconverted []UnconvertedAmount `json:"unconverted"`
}

// TypicalServicer computes the "typical month" figures.
type TypicalServicer interface {
	// GetTypical summarizes the last `months` (1..24) complete months.
	GetTypical(userID string, months int) (*Typical, error)
}

type typicalService struct {
	db  *gorm.DB
	fxs FXServicer
}

// NewTypicalService creates the TypicalServicer. fxs converts amounts into the
// user's base currency; nil only converts same-currency amounts.
func NewTypicalService(db *gorm.DB, fxs FXServicer) TypicalServicer {
	return &typicalService{db: db, fxs: fxs}
}

// GetTypical implements TypicalServicer. The window is the `months` complete
// months before the user's current one, shortened to start at the month of the
// user's first income or expense inside it. Totals come from periodTotals (so
// opening balances are excluded and every group converts at its own day's
// rate); categories come from categoryDayTotals.
func (s *typicalService) GetTypical(userID string, months int) (*Typical, error) {
	if months < minSummaryMonths || months > maxSummaryMonths {
		return nil, apperrors.WithMessage(apperrors.ErrInvalidInput,
			fmt.Sprintf("months must be between %d and %d", minSummaryMonths, maxSummaryMonths))
	}
	base, err := userBaseCurrency(s.db, userID)
	if err != nil {
		return nil, err
	}
	out := &Typical{
		Months:          months,
		Currency:        base,
		DailyCumulative: make([]int64, daysInCurve),
		ByCategory:      []SpendingByCategoryItem{},
		Unconverted:     []UnconvertedAmount{},
	}

	today, err := userToday(s.db, userID)
	if err != nil {
		return nil, err
	}
	thisMonth := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	windowStart := thisMonth.AddDate(0, -months, 0)
	windowEnd := thisMonth.Add(-time.Nanosecond)

	var first []time.Time
	if err := s.db.Table("transactions").
		Where("user_id = ? AND deleted_at IS NULL AND type IN ? AND date >= ? AND date <= ?",
			userID, []models.TransactionType{models.TransactionTypeExpense, models.TransactionTypeIncome}, windowStart, windowEnd).
		Limit(1).Order("date ASC").Pluck("date", &first).Error; err != nil {
		return nil, apperrors.Wrap(apperrors.ErrInternalServer, err)
	}
	if len(first) == 0 {
		return out, nil
	}
	start := time.Date(first[0].UTC().Year(), first[0].UTC().Month(), 1, 0, 0, 0, 0, time.UTC)
	var window []time.Time // the first day of each month covered
	for m := start; m.Before(thisMonth); m = m.AddDate(0, 1, 0) {
		window = append(window, m)
	}
	used := len(window)
	out.MonthsUsed = used

	monthly, err := periodTotals(s.db, s.fxs, userID, base, start, windowEnd, periodMonth, true)
	if err != nil {
		return nil, err
	}
	daily, err := periodTotals(s.db, s.fxs, userID, base, start, windowEnd, periodDay, false)
	if err != nil {
		return nil, err
	}
	var income, spending int64
	for _, t := range monthly {
		income += t.Income
		spending += t.Expenses
		out.FXMissing = out.FXMissing || t.FXMissing
	}
	out.AvgIncome = divRound(income, used)
	if income > 0 {
		out.SavedPercent = math.Round(float64(income-spending)/float64(income)*1000) / 10
	}

	// byDay[d] holds every month's running total after day d+1.
	byDay := make([][]int64, daysInCurve)
	for _, m := range window {
		length := m.AddDate(0, 1, -1).Day()
		var running int64
		for d := range byDay {
			if d < length {
				running += daily[m.AddDate(0, 0, d).Format(dayLayout)].Expenses
			}
			byDay[d] = append(byDay[d], running)
		}
	}
	for d, totals := range byDay {
		out.DailyCumulative[d] = median(totals)
	}
	out.TypicalSpending = out.DailyCumulative[daysInCurve-1]

	cats, err := (&transactionService{db: s.db, fxService: s.fxs}).categoryDayTotals(userID, models.TransactionTypeExpense, start, windowEnd)
	if err != nil {
		return nil, err
	}
	out.FXMissing = out.FXMissing || len(cats.Unconverted) > 0
	out.Unconverted = unconvertedList(cats.Unconverted)
	out.ByCategory, err = s.typicalCategories(userID, cats.Rows, window)
	if err != nil {
		return nil, err
	}
	return out, nil
}

// typicalCategories returns the median monthly spending of every category in
// rows, largest first. A month without spending in a category counts as zero.
func (s *typicalService) typicalCategories(userID string, rows []categoryDayTotal, window []time.Time) ([]SpendingByCategoryItem, error) {
	monthIndex := make(map[string]int, len(window))
	for i, m := range window {
		monthIndex[m.Format(monthLayout)] = i
	}
	perMonth := map[categoryRef][]int64{}
	order := []categoryRef{}
	ids := []string{}
	for _, r := range rows {
		if _, seen := perMonth[r.Category]; !seen {
			perMonth[r.Category] = make([]int64, len(window))
			order = append(order, r.Category)
			if r.Category.set {
				ids = append(ids, r.Category.id)
			}
		}
		perMonth[r.Category][monthIndex[r.Day[:len(monthLayout)]]] += r.Amount
	}
	categories, err := loadCategoriesByID(s.db, userID, ids)
	if err != nil {
		return nil, err
	}
	items := make([]SpendingByCategoryItem, 0, len(order))
	for _, ref := range order {
		item := SpendingByCategoryItem{CategoryID: ref.pointer(), Total: median(perMonth[ref])}
		item.CategoryName, item.CategoryColor, item.CategoryIcon = categoryDisplay(categories, item.CategoryID)
		items = append(items, item)
	}
	sort.SliceStable(items, func(i, j int) bool { return items[i].Total > items[j].Total })
	return items, nil
}

// median returns the middle value of v, or the rounded mean of the two middle
// values when there is an even number of them; 0 when v is empty. v is not
// modified.
func median(v []int64) int64 {
	if len(v) == 0 {
		return 0
	}
	sorted := slices.Sorted(slices.Values(v))
	mid := len(sorted) / 2
	if len(sorted)%2 == 1 {
		return sorted[mid]
	}
	return divRound(sorted[mid-1]+sorted[mid], 2)
}

// divRound divides by n rounding half away from zero (n > 0).
func divRound(v int64, n int) int64 {
	d := int64(n)
	if v >= 0 {
		return (v + d/2) / d
	}
	return -((-v + d/2) / d)
}
