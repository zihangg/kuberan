package services

import (
	"strings"
	"time"
	_ "time/tzdata" // zone names must resolve even where the image has no zoneinfo

	"gorm.io/gorm"

	apperrors "kuberan/internal/errors"
)

// maxTimeZoneLen matches the users.time_zone column.
const maxTimeZoneLen = 64

// nowFunc is the clock behind userToday. Tests replace it.
var nowFunc = time.Now

// userToday returns the user's current calendar day as UTC midnight, the form
// every transaction date is stored in. Use it for a transaction date the caller
// left out and for "this month"; use time.Now for real instants.
func userToday(db *gorm.DB, userID string) (time.Time, error) {
	var zones []string
	if err := db.Table("users").Where("id = ?", userID).Limit(1).
		Pluck("time_zone", &zones).Error; err != nil {
		return time.Time{}, apperrors.Wrap(apperrors.ErrInternalServer, err)
	}
	if len(zones) == 0 {
		return dayIn("", nowFunc()), nil
	}
	return dayIn(zones[0], nowFunc()), nil
}

// dateOrUserToday resolves an optional transaction date. day is what to store:
// date, or the user's current day when date is zero. rateAt is the instant to
// look exchange rates up at: date, or now. It is not day for an undated write,
// because rates recorded since midnight would then be missed.
func dateOrUserToday(db *gorm.DB, userID string, date time.Time) (day, rateAt time.Time, err error) {
	if !date.IsZero() {
		return date, date, nil
	}
	day, err = userToday(db, userID)
	return day, nowFunc(), err
}

// dayIn returns the calendar day it is in zone at the instant at, as UTC
// midnight. An empty or unknown zone counts as UTC.
func dayIn(zone string, at time.Time) time.Time {
	loc, err := time.LoadLocation(zone) // "" is UTC
	if err != nil {
		loc = time.UTC
	}
	y, m, d := at.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// validateTimeZone trims an IANA zone name and checks that it can be used.
func validateTimeZone(name string) (string, error) {
	name = strings.TrimSpace(name)
	_, err := time.LoadLocation(name)
	// LoadLocation also takes "" (UTC) and "Local" (the server's own zone).
	if err != nil || name == "" || name == "Local" || len(name) > maxTimeZoneLen {
		return "", apperrors.WithMessage(apperrors.ErrInvalidInput,
			"time_zone must be an IANA time zone name such as Asia/Kuala_Lumpur")
	}
	return name, nil
}
