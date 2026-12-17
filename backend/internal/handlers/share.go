package handlers

import (
	"log"

	"github.com/gofiber/fiber/v3"

	"outline-manager/internal/apiresponse"
	"outline-manager/internal/models"
	"outline-manager/internal/outline"
)

// createUserShare is the admin action behind the link icon on the user detail
// page: get-or-create the one share link for this user, idempotently.
func (a *API) createUserShare(c fiber.Ctx) error {
	id := c.Params("id")
	if _, err := a.repo.GetUser(c.Context(), id); err != nil {
		return respondRepoErr(c, err)
	}
	share, err := a.repo.GetOrCreateShareForUser(c.Context(), id)
	if err != nil {
		return apiresponse.Internal(c, "")
	}
	return apiresponse.Success(c, fiber.Map{"slug": share.Slug}, "")
}

// shareView is the read-only status payload the holder sees, built from their
// primary key. It deliberately omits everything not in the holder-facing spec:
// port, cipher, the outline key id, the server link, and both the limit and
// renewal history tables — those stay admin-only.
//
// The holder's own name comes from the user record rather than the key, so
// swapping which key backs them doesn't change what their page is titled.
func (a *API) shareView(c fiber.Ctx) error {
	c.Set("Cache-Control", "no-store")
	share, err := a.repo.GetShareBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return respondRepoErr(c, err)
	}
	user, err := a.repo.GetUser(c.Context(), share.UserID)
	if err != nil {
		return respondRepoErr(c, err)
	}

	// No key attached yet (a user created without one, or whose key was
	// removed): the page still loads and says so, rather than 404ing a link
	// the holder was legitimately given. Same field set as the normal path so
	// the client has one shape to render, with hasKey deciding what it shows.
	if user.PrimaryKeyID == nil {
		return apiresponse.Success(c, fiber.Map{
			"name":             user.Name,
			"hasKey":           false,
			"usedBytes":        0,
			"customLimitBytes": nil,
			"remainingBytes":   nil,
			"endDate":          nil,
			"daysLeft":         nil,
			"status":           models.StatusDisabled,
			"accessUrl":        "",
			"dynamicAccessUrl": "",
			"host":             "",
			"createdAt":        user.CreatedAt,
			"updatedAt":        user.UpdatedAt,
			"metrics":          nil,
			"dailySeries":      []models.DailyUsage{},
			"dailyGranularity": "day",
			"serverHealth":     nil,
		}, "")
	}

	key, err := a.repo.GetKey(c.Context(), *user.PrimaryKeyID)
	if err != nil {
		return respondRepoErr(c, err)
	}
	server, err := a.repo.GetServer(c.Context(), key.ServerID)
	if err != nil {
		return respondRepoErr(c, err)
	}

	serverMetrics, keyMetrics := a.liveMetrics(c.Context(), *server, outline.Window30d)
	var metrics *models.KeyMetrics
	if m, ok := keyMetrics[key.OutlineKeyID]; ok {
		metrics = &m
	}
	// Same live probe the admin's own server pages use, already made above for
	// the holder's own metrics — reusing it here costs nothing extra.
	health := models.DeriveServerHealth(server.LastSyncError, server.LastSyncedAt, serverMetrics != nil)

	granularity, dailySeries, err := a.keyUsageSeries(c.Context(), *key)
	if err != nil {
		log.Printf("share view %s: daily usage: %v", share.ID, err)
		dailySeries = []models.DailyUsage{}
		granularity = "day"
	}

	enriched := a.enrichKey(*key)
	return apiresponse.Success(c, fiber.Map{
		"name":             user.Name,
		"hasKey":           true,
		"usedBytes":        enriched.UsedBytes,
		"customLimitBytes": enriched.CustomLimitBytes,
		"remainingBytes":   enriched.RemainingBytes,
		"endDate":          enriched.EndDate,
		"daysLeft":         enriched.DaysLeft,
		"status":           enriched.Status,
		"accessUrl":        keyAccessURLWithName(enriched),
		// The user's link, not the key's: it survives the admin moving this
		// holder to a different server, so it is the one worth copying.
		"dynamicAccessUrl": models.DynamicAccessURL(a.cfg.PublicBaseURL, user.DynamicToken, user.Name),
		// The host actually baked into this key's static link, not the
		// server's management API host — the two can differ (see servers.go's
		// accessKeyHostname) and only one of them means anything to a holder.
		"host":             accessKeyHostname([]models.Key{*key}),
		"createdAt":        enriched.CreatedAt,
		"updatedAt":        enriched.UpdatedAt,
		"metrics":          metrics,
		"dailySeries":      dailySeries,
		"dailyGranularity": granularity,
		"serverHealth":     health,
	}, "")
}
