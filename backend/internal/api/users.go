package api

import (
	"errors"
	"net/http"

	"github.com/ferforastieri/valky/backend/internal/auth"
	"github.com/ferforastieri/valky/backend/internal/store"
)

// managedUserInput separa o que pode ser omitido do que já está gravado. Assim
// um APK ou painel antigo que não conhece as seis chaves não zera as
// preferências da pessoa ao salvar o perfil.
type managedUserInput struct {
	NotificationRevision  *int64  `json:"notificationRevision"`
	ID                    string  `json:"id"`
	Name                  string  `json:"name"`
	Enabled               bool    `json:"enabled"`
	Admin                 bool    `json:"admin"`
	Devices               int     `json:"devices"`
	Username              string  `json:"username"`
	CredentialsConfigured bool    `json:"credentialsConfigured"`
	ViewRules             bool    `json:"viewRules"`
	EditRules             bool    `json:"editRules"`
	AvatarData            *string `json:"avatarData"`
	Password              string  `json:"password"`
	ActorPassword         string  `json:"actorPassword,omitempty"`
	NotifyCamera          *bool   `json:"notifyCamera"`
	NotifyLocation        *bool   `json:"notifyLocation"`
	Lights                *bool   `json:"lights"`
	TV                    *bool   `json:"tv"`
	Camera                *bool   `json:"camera"`
	Location              *bool   `json:"location"`
	Notifications         *bool   `json:"notifications"`
	Alerts                *bool   `json:"alerts"`
}

func boolOr(value *bool, fallback bool) bool {
	if value == nil {
		return fallback
	}
	return *value
}

func (in managedUserInput) managed(current auth.ManagedUser) auth.ManagedUser {
	user := auth.ManagedUser{
		ID:                    in.ID,
		Name:                  in.Name,
		Enabled:               in.Enabled,
		Admin:                 in.Admin,
		Devices:               in.Devices,
		Username:              in.Username,
		CredentialsConfigured: in.CredentialsConfigured,
		ViewRules:             in.ViewRules,
		EditRules:             in.EditRules,
		AvatarData:            current.AvatarData,
		Password:              in.Password,
		ActorPassword:         in.ActorPassword,
		NotifyCamera:          boolOr(in.NotifyCamera, current.NotifyCamera),
		NotifyLocation:        boolOr(in.NotifyLocation, current.NotifyLocation),
		Lights:                boolOr(in.Lights, current.Lights),
		TV:                    boolOr(in.TV, current.TV),
		Camera:                boolOr(in.Camera, current.Camera),
		Location:              boolOr(in.Location, current.Location),
		Notifications:         boolOr(in.Notifications, current.Notifications),
		Alerts:                boolOr(in.Alerts, current.Alerts),
	}
	user.NotificationRevision = current.NotificationRevision
	if in.NotificationRevision != nil {
		user.NotificationRevision = *in.NotificationRevision
	} else if current.NotificationRevision > 0 {
		user.NotifyCamera, user.NotifyLocation = current.NotifyCamera, current.NotifyLocation
	}
	if in.AvatarData != nil {
		user.AvatarData = *in.AvatarData
	}
	if user.Admin {
		// O administrador sempre tem acesso a tudo no próprio app.
		user.Lights, user.TV, user.Camera = true, true, true
		user.Location, user.Notifications, user.Alerts = true, true, true
	}
	if !user.Notifications {
		// Os dois alertas são sub-opções de Notificações.
		user.NotifyCamera, user.NotifyLocation = false, false
	}
	return user
}

func (s *Server) adminUsers(w http.ResponseWriter, r *http.Request) {
	out, err := s.auth.Users(r.Context())
	respondWithMessage(w, out, err, "Users loaded successfully")
}

func (s *Server) adminUpdateUser(w http.ResponseWriter, r *http.Request) {
	var in managedUserInput
	if !decode(w, r, &in) {
		return
	}
	users, err := s.auth.Users(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	var current auth.ManagedUser
	found := false
	for _, user := range users {
		if user.ID == r.PathValue("id") {
			current, found = user, true
			break
		}
	}
	if !found {
		writeError(w, http.StatusNotFound, errors.New("resource not found"))
		return
	}
	if in.NotificationRevision == nil && current.NotificationRevision != 0 &&
		(in.Location != nil || in.Notifications != nil || in.Alerts != nil || in.Lights != nil || in.TV != nil || in.Camera != nil) {
		writeError(w, http.StatusConflict, store.ErrPreferencesChanged)
		return
	}
	update := in.managed(current)
	// Promover alguém a administrador por uma sessão de consulta exige a senha
	// de quem está operando: sem isso, o cookie do painel viraria administrador
	// permanente por um dispositivo recém-pareado.
	if update.Admin && auth.IsViewerSession(r.Context()) {
		if !current.Admin {
			if err := s.auth.ConfirmPassword(r.Context(), auth.AccountID(r.Context()), update.ActorPassword); err != nil {
				writeError(w, http.StatusForbidden, err)
				return
			}
		}
	}
	if err := s.auth.ManageUser(r.Context(), current.ID, update, false); err != nil {
		if errors.Is(err, store.ErrPreferencesChanged) {
			writeError(w, http.StatusConflict, err)
			return
		}
		writeError(w, http.StatusBadRequest, err)
		return
	}
	update.NotificationRevision++
	update.Password = ""
	update.ActorPassword = ""
	writeSuccess(w, http.StatusOK, "User updated successfully", update)
}

func (s *Server) adminDeleteUser(w http.ResponseWriter, r *http.Request) {
	if err := s.auth.ManageUser(r.Context(), r.PathValue("id"), auth.ManagedUser{}, true); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
