package handlers

import (
	"testing"
	"time"

	"outline-manager/internal/models"
)

// Every key is sold as at least one 200 GB / 30 day plan period, so an empty
// allowance means one period rather than "no quota, no expiry".
func TestApplyPlanMinimums(t *testing.T) {
	t.Run("zero becomes one plan period", func(t *testing.T) {
		gb, days := 0.0, 0
		if err := applyPlanMinimums(&gb, &days); err != nil {
			t.Fatalf("unexpected error: %v", err.Message)
		}
		if gb != 200 || days != 30 {
			t.Fatalf("got %v GB / %d days, want 200 / 30", gb, days)
		}
	})

	t.Run("a larger allowance is left alone", func(t *testing.T) {
		gb, days := 500.0, 365
		if err := applyPlanMinimums(&gb, &days); err != nil {
			t.Fatalf("unexpected error: %v", err.Message)
		}
		if gb != 500 || days != 365 {
			t.Fatalf("got %v GB / %d days, want 500 / 365", gb, days)
		}
	})

	// Rounding a too-small request up would silently sell a bigger plan than
	// was asked for, so it is rejected instead.
	t.Run("below the floor is rejected, not rounded", func(t *testing.T) {
		gb, days := 50.0, 30
		err := applyPlanMinimums(&gb, &days)
		if err == nil || err.Field != "add_gb" {
			t.Fatalf("want an add_gb validation error, got %+v", err)
		}

		gb, days = 200.0, 7
		err = applyPlanMinimums(&gb, &days)
		if err == nil || err.Field != "add_days" {
			t.Fatalf("want an add_days validation error, got %+v", err)
		}
	})

	t.Run("negative is rejected", func(t *testing.T) {
		gb, days := -1.0, 30
		if err := applyPlanMinimums(&gb, &days); err == nil {
			t.Fatal("want a validation error for a negative allowance")
		}
	})
}

// The manual override takes either a plain date or a full timestamp; a plain
// date means the key works through the end of that day, not until it begins.
func TestParseEndDate(t *testing.T) {
	t.Run("a plain date lands at the end of the day", func(t *testing.T) {
		got, err := parseEndDate("2026-08-24")
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if want := "2026-08-24T23:59:59Z"; got.UTC().Format("2006-01-02T15:04:05Z") != want {
			t.Fatalf("got %s, want %s", got.UTC().Format("2006-01-02T15:04:05Z"), want)
		}
	})

	t.Run("an RFC3339 timestamp is kept exactly", func(t *testing.T) {
		got, err := parseEndDate("2026-08-24T17:29:59Z")
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got.UTC().Format("2006-01-02T15:04:05Z") != "2026-08-24T17:29:59Z" {
			t.Fatalf("got %s", got.UTC())
		}
	})

	t.Run("anything else is rejected", func(t *testing.T) {
		if _, err := parseEndDate("24/08/2026"); err == nil {
			t.Fatal("want an error for an unparseable date")
		}
	})
}

// Moving a holder carries over what was left on their old key, which is
// usually less than a full plan period, so the floor doesn't apply.
func TestResolveMovePlan(t *testing.T) {
	t.Run("below the floor is kept as-is", func(t *testing.T) {
		plan, err := resolveMovePlan(models.Server{}, 86.2, 2)
		if err != nil {
			t.Fatalf("unexpected error: %v", err.Message)
		}
		if plan.limitBytes == nil || *plan.limitBytes != int64(86.2*models.BytesPerGB) {
			t.Fatalf("got limit %v, want 86.2 GB", plan.limitBytes)
		}
		if plan.endDate == nil || time.Until(*plan.endDate) > 49*time.Hour || time.Until(*plan.endDate) < 47*time.Hour {
			t.Fatalf("got end date %v, want about 2 days from now", plan.endDate)
		}
	})

	t.Run("zero falls back to one plan period", func(t *testing.T) {
		plan, err := resolveMovePlan(models.Server{}, 0, 0)
		if err != nil {
			t.Fatalf("unexpected error: %v", err.Message)
		}
		if plan.limitBytes == nil || *plan.limitBytes != int64(models.MinPlanGB*models.BytesPerGB) {
			t.Fatalf("got limit %v, want the plan floor", plan.limitBytes)
		}
	})

	t.Run("negative is rejected", func(t *testing.T) {
		if _, err := resolveMovePlan(models.Server{}, -1, 2); err == nil {
			t.Fatal("want a validation error for a negative allowance")
		}
	})
}

func TestResolveNewKeyPlan(t *testing.T) {
	t.Run("omitted quota uses the server default", func(t *testing.T) {
		quota := int64(75 * models.BytesPerGB)
		plan, err := resolveNewKeyPlan(models.Server{DefaultLimitBytes: &quota}, 0, 0, "")
		if err != nil || plan.limitBytes == nil || *plan.limitBytes != quota {
			t.Fatalf("unexpected plan %+v or error %v", plan, err)
		}
	})
	tomorrow := time.Now().UTC().AddDate(0, 0, 1)
	cases := []struct {
		name      string
		gb        float64
		days      int
		date      string
		wantGB    float64
		wantDays  int
		wantField string
	}{
		{name: "defaults", wantGB: 200, wantDays: 30},
		{name: "custom quota and days", gb: 12.5, days: 7, wantGB: 12.5, wantDays: 7},
		{name: "custom date", gb: 12.5, date: tomorrow.Format(time.DateOnly), wantGB: 12.5},
		{name: "conflicting expiry", days: 7, date: tomorrow.Format(time.DateOnly), wantField: "end_date"},
		{name: "past expiry", date: "2000-01-01", wantField: "end_date"},
		{name: "negative quota", gb: -1, wantField: "add_gb"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			plan, err := resolveNewKeyPlan(models.Server{}, tc.gb, tc.days, tc.date)
			if tc.wantField != "" {
				if err == nil || err.Field != tc.wantField {
					t.Fatalf("got %v, want validation on %s", err, tc.wantField)
				}
				return
			}
			if err != nil || plan.limitBytes == nil || *plan.limitBytes != int64(tc.wantGB*models.BytesPerGB) || plan.endDate == nil {
				t.Fatalf("unexpected plan %+v or error %v", plan, err)
			}
			if tc.date != "" {
				if got := plan.endDate.UTC().Format(time.RFC3339); got != tc.date+"T23:59:59Z" {
					t.Fatalf("got expiry %s, want end of %s UTC", got, tc.date)
				}
			} else if diff := plan.endDate.Sub(time.Now().AddDate(0, 0, tc.wantDays)); diff > time.Minute || diff < -time.Minute {
				t.Fatalf("got expiry %v, want %d days from now", plan.endDate, tc.wantDays)
			}
		})
	}
}

func TestRenewalRequestCustomPlan(t *testing.T) {
	date := time.Now().UTC().AddDate(0, 0, 5).Format(time.DateOnly)
	for _, tc := range []struct {
		name       string
		req        renewKeyRequest
		gb         float64
		days       int
		wantDate   bool
		errorField string
	}{
		{name: "defaults", gb: 200, days: 30},
		{name: "custom duration", req: renewKeyRequest{AddGB: 50.5, AddDays: 7}, gb: 50.5, days: 7},
		{name: "fixed expiry", req: renewKeyRequest{AddGB: 25, EndDate: date}, gb: 25, wantDate: true},
		{name: "ambiguous expiry", req: renewKeyRequest{AddDays: 7, EndDate: date}, errorField: "end_date"},
		{name: "past expiry", req: renewKeyRequest{EndDate: "2000-01-01"}, errorField: "end_date"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			expiry, err := tc.req.resolvePlan()
			if tc.errorField != "" {
				if err == nil || err.Field != tc.errorField {
					t.Fatalf("got %v, want validation on %s", err, tc.errorField)
				}
				return
			}
			if err != nil || tc.req.AddGB != tc.gb || tc.req.AddDays != tc.days {
				t.Fatalf("unexpected plan %+v or error %v", tc.req, err)
			}
			if tc.wantDate {
				if expiry == nil || expiry.UTC().Format(time.RFC3339) != date+"T23:59:59Z" {
					t.Fatalf("got expiry %v, want end of %s UTC", expiry, date)
				}
			} else if expiry != nil {
				t.Fatalf("unexpected explicit expiry %v", expiry)
			}
		})
	}
}
