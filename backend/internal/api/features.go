package api

import (
	"fmt"
	"net/http"

	"github.com/ferforastieri/valky/backend/internal/auth"
	"github.com/ferforastieri/valky/backend/internal/features"
)

type featureFlagsInput struct {
	Lights        *bool `json:"lights"`
	TV            *bool `json:"tv"`
	Camera        *bool `json:"camera"`
	Location      *bool `json:"location"`
	Notifications *bool `json:"notifications"`
	Alerts        *bool `json:"alerts"`
}

func (in featureFlagsInput) flags() (features.Flags, error) {
	if in.Lights == nil || in.TV == nil || in.Camera == nil || in.Location == nil || in.Notifications == nil || in.Alerts == nil {
		return features.Flags{}, fmt.Errorf("send all six feature flags")
	}
	return features.Flags{
		Lights:        *in.Lights,
		TV:            *in.TV,
		Camera:        *in.Camera,
		Location:      *in.Location,
		Notifications: *in.Notifications,
		Alerts:        *in.Alerts,
	}, nil
}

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

func (s *Server) setFeatureSettings(w http.ResponseWriter, r *http.Request) {
	if s.features == nil {
		writeError(w, http.StatusServiceUnavailable, fmt.Errorf("settings service is not configured"))
		return
	}
	var in featureFlagsInput
	if !decode(w, r, &in) {
		return
	}
	flags, err := in.flags()
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	if _, err = s.features.SetFlags(r.Context(), flags); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	value, err := s.features.Get(r.Context(), auth.AccountID(r.Context()), true)
	respondWithMessage(w, value, err, "Feature settings saved successfully")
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
