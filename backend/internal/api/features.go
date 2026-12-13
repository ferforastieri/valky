package api

import (
	"fmt"
	"net/http"

	"github.com/ferforastieri/valky/backend/internal/auth"
	"github.com/ferforastieri/valky/backend/internal/features"
)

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
	var in features.PersonalPatch
	if !decode(w, r, &in) {
		return
	}
	if in.Location == nil && in.Notifications == nil && in.Alerts == nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("send at least one personal preference"))
		return
	}
	accountID := auth.AccountID(r.Context())
	if accountID == "" {
		writeError(w, http.StatusForbidden, fmt.Errorf("a family profile is required"))
		return
	}
	if err := s.features.PatchPersonal(r.Context(), accountID, in); err != nil {
		respondWithMessage(w, nil, err, "")
		return
	}
	value, err := s.features.Get(r.Context(), accountID, auth.IsAdmin(r.Context()))
	respondWithMessage(w, value, err, "Personal feature settings saved successfully")
}
