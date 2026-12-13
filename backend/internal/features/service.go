// Package features guarda as seis chaves de disponibilidade de cada pessoa.
//
// O estado é por perfil: o administrador edita as seis em "Gerenciar usuários"
// e o membro edita as próprias três (localização, notificações e alertas). O
// administrador sempre tem acesso a tudo no próprio app; as chaves dele não
// restringem nenhum módulo.
package features

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/ferforastieri/valky/backend/internal/store"
)

type Flags struct {
	Lights        bool `json:"lights"`
	TV            bool `json:"tv"`
	Camera        bool `json:"camera"`
	Location      bool `json:"location"`
	Notifications bool `json:"notifications"`
	Alerts        bool `json:"alerts"`
}

type Personal struct {
	Location      bool `json:"location"`
	Notifications bool `json:"notifications"`
	Alerts        bool `json:"alerts"`
}

// Effective é o que a interface deve usar para esconder módulos. Para o
// administrador tudo fica ligado; para o membro vale o estado do próprio
// perfil.
type Effective = Flags

type Settings struct {
	Flags
	Personal  Personal  `json:"personal"`
	Effective Effective `json:"effective"`
}

type Service struct {
	store *store.Store
}

func New(store *store.Store) *Service {
	return &Service{store: store}
}

func DefaultFlags() Flags {
	return Flags{Lights: true, TV: true, Camera: true, Location: true, Notifications: true, Alerts: true}
}

func (s *Service) Get(ctx context.Context, userID string, admin bool) (Settings, error) {
	flags, err := s.loadFlags(ctx, userID)
	if err != nil {
		return Settings{}, err
	}
	effective := flags
	if admin {
		effective = DefaultFlags()
	}
	return Settings{
		Flags:     flags,
		Personal:  Personal{Location: flags.Location, Notifications: flags.Notifications, Alerts: flags.Alerts},
		Effective: effective,
	}, nil
}

type PersonalPatch struct {
	NotificationRevision *int64 `json:"notificationRevision"`
	Location             *bool  `json:"location"`
	Notifications        *bool  `json:"notifications"`
	Alerts               *bool  `json:"alerts"`
}

func (s *Service) SetPersonal(ctx context.Context, userID string, value Personal) (Personal, error) {
	return value, s.savePersonal(ctx, userID, PersonalPatch{Location: &value.Location, Notifications: &value.Notifications, Alerts: &value.Alerts})
}

// Campos ausentes mantêm o valor no banco, mesmo com a tela aberta em outro dispositivo.
func (s *Service) PatchPersonal(ctx context.Context, userID string, value PersonalPatch) error {
	// APKs antigos enviam o formulário inteiro sem versão. Só a versão inicial é segura.
	fields := 0
	for _, field := range []*bool{value.Location, value.Notifications, value.Alerts} {
		if field != nil {
			fields++
		}
	}
	if fields > 1 && value.NotificationRevision == nil {
		value.NotificationRevision = new(int64)
	}
	return s.savePersonal(ctx, userID, value)
}

func (s *Service) savePersonal(ctx context.Context, userID string, value PersonalPatch) error {
	if userID == "" {
		return fmt.Errorf("user is required")
	}
	tx, err := s.store.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if value.NotificationRevision != nil {
		var revision int64
		if err = tx.QueryRowContext(ctx, `SELECT notification_revision FROM users WHERE id=?`, userID).Scan(&revision); err != nil {
			return err
		}
		if revision != *value.NotificationRevision {
			return store.ErrPreferencesChanged
		}
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO feature_preferences(user_id,location,notifications,alerts,updated_at)
 VALUES(?1,COALESCE(?2,1),COALESCE(?3,1),COALESCE(?4,1),?5)
 ON CONFLICT(user_id) DO UPDATE SET location=COALESCE(?2,location),
 notifications=COALESCE(?3,notifications),alerts=COALESCE(?4,alerts),updated_at=excluded.updated_at`,
		userID, value.Location, value.Notifications, value.Alerts, time.Now().UTC().Format(time.RFC3339Nano))
	if err != nil {
		return fmt.Errorf("save personal feature preferences: %w", err)
	}
	if err = store.AdvancePreferences(ctx, tx, userID, value.Notifications != nil && !*value.Notifications); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Service) loadFlags(ctx context.Context, userID string) (Flags, error) {
	value := DefaultFlags()
	if userID == "" {
		return value, nil
	}
	err := s.store.DB.QueryRowContext(ctx, `SELECT lights,tv,camera,location,notifications,alerts FROM feature_preferences WHERE user_id=?`, userID).
		Scan(&value.Lights, &value.TV, &value.Camera, &value.Location, &value.Notifications, &value.Alerts)
	if errors.Is(err, sql.ErrNoRows) {
		return value, nil
	}
	if err != nil {
		return Flags{}, fmt.Errorf("load feature preferences: %w", err)
	}
	return value, nil
}
