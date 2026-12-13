package api

import (
	"fmt"
	"net/http"

	"github.com/ferforastieri/valky/backend/internal/auth"
	"github.com/ferforastieri/valky/backend/internal/features"
)

type personalFeatureInput struct {
	Location      *bool `json:"location"`
	Notifications *bool `json:"notifications"`
	Alerts        *bool `json:"alerts"`
}

func (in personalFeatureInput) personal() (features.Personal, error) {
	if in.Location == nil || in.Notifications == nil || in.Alerts == nil {
		return features.Personal{}, fmt.Errorf("send location, notifications and alerts")
	}
	return features.Personal{
		Location:      *in.Location,
		Notifications: *in.Notifications,
		Alerts:        *in.Alerts,
	}, nil
}

func (s *Server) getFeatureSettings(w http.ResponseWriter, r *http.Request) {
	if s.features == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("settings service is not configured"))
		return
	}
	value, err := s.features.Get(r.Context(), auth.AccountID(r.Context()), auth.IsAdmin(r.Context()))
	respondWithMessage(w, value, err, "Feature settings loaded successfully")
}

func (s *Server) setPersonalFeatureSettings(w http.ResponseWriter, r *http.Request) {
	if s.features == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("settings service is not configured"))
		return
	}
	var in personalFeatureInput
	if !decode(w, r, &in) {
		return
	}
	personal, err := in.personal()
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	accountID := auth.AccountID(r.Context())
	if accountID == "" {
		writeError(w, http.StatusForbidden, fmt.Errorf("a family profile is required"))
		return
	}
	if _, err = s.features.SetPersonal(r.Context(), accountID, personal); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	value, err := s.features.Get(r.Context(), accountID, auth.IsAdmin(r.Context()))
	respondWithMessage(w, value, err, "Personal feature settings saved successfully")
}
