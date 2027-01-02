package integration

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

// TestTimeZoneFlow saves a time zone on the profile and records a transaction
// without a date, as the Telegram bot does. The two zones are 25 hours apart,
// so at any moment at least one of them is on another day than UTC.
func TestTimeZoneFlow(t *testing.T) {
	app := setupApp(t)
	token, _, _ := app.registerUser(t, "zone@test.com", "password123")

	profile := func() map[string]interface{} {
		return parseJSON(t, app.request("GET", "/api/v1/profile", "", token))["user"].(map[string]interface{})
	}
	if got := profile()["time_zone"]; got != "" {
		t.Fatalf("new user's time_zone = %v, want empty", got)
	}
	if rec := app.request("PATCH", "/api/v1/profile", `{"time_zone":"Mars/Olympus"}`, token); rec.Code != http.StatusBadRequest {
		t.Fatalf("unknown zone: %d %s", rec.Code, rec.Body.String())
	}

	rec := app.request("POST", "/api/v1/accounts/cash", `{"name":"Wallet","initial_balance":100000}`, token)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create account: %d %s", rec.Code, rec.Body.String())
	}
	accountID := parseJSON(t, rec)["account"].(map[string]interface{})["id"].(string)

	for _, zone := range []string{"Pacific/Kiritimati", "Pacific/Pago_Pago"} {
		if rec := app.request("PATCH", "/api/v1/profile", fmt.Sprintf(`{"time_zone":%q}`, zone), token); rec.Code != http.StatusOK {
			t.Fatalf("set %s: %d %s", zone, rec.Code, rec.Body.String())
		}
		if got := profile()["time_zone"]; got != zone {
			t.Fatalf("time_zone = %v, want %s", got, zone)
		}
		loc, err := time.LoadLocation(zone)
		if err != nil {
			t.Fatal(err)
		}
		day := func() string { return time.Now().In(loc).Format("2006-01-02") + "T00:00:00Z" }

		before := day()
		rec := app.request("POST", "/api/v1/transactions",
			fmt.Sprintf(`{"account_id":%q,"type":"expense","amount":1840,"description":"Coffee"}`, accountID), token)
		after := day() // differs from before only when midnight passes meanwhile
		if rec.Code != http.StatusCreated {
			t.Fatalf("create tx: %d %s", rec.Code, rec.Body.String())
		}
		if got := parseJSON(t, rec)["transaction"].(map[string]interface{})["date"]; got != before && got != after {
			t.Errorf("%s: date = %v, want %s", zone, got, after)
		}
	}
}
