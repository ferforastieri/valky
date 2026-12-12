// Package features guarda as chaves de disponibilidade dos módulos do Valky.
//
// As três chaves de sistema (luzes, TV e câmera) valem para todo mundo: só o
// administrador muda e o membro apenas lê. As três chaves de localização,
// notificações e alertas têm dois papéis: são disponibilidade mestre definida
// pelo administrador e, para cada membro, uma preferência pessoal. O
// administrador nunca perde acesso, mesmo com uma chave desligada.
package features

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/ferforastieri/valky/backend/internal/store"
)

const settingsKey = "feature_flags"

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
// administrador tudo fica ligado; para o membro, a chave mestre e a
// preferência pessoal precisam estar ligadas ao mesmo tempo.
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

func defaultFlags() Flags {
	return Flags{Lights: true, TV: true, Camera: true, Location: true, Notifications: true, Alerts: true}
}

func defaultPersonal() Personal {
	return Personal{Location: true, Notifications: true, Alerts: true}
}

func (s *Service) Get(ctx context.Context, userID string, admin bool) (Settings, error) {
	flags, err := s.loadFlags(ctx)
	if err != nil {
		return Settings{}, err
	}
	personal := defaultPersonal()
	if !admin {
		personal, err = s.loadPersonal(ctx, userID)
		if err != nil {
			return Settings{}, err
		}
	}
	effective := flags
	if admin {
		effective = defaultFlags()
	} else {
		effective.Location = flags.Location && personal.Location
		effective.Notifications = flags.Notifications && personal.Notifications
		effective.Alerts = flags.Alerts && personal.Alerts
	}
	return Settings{Flags: flags, Personal: personal, Effective: effective}, nil
}

func (s *Service) SetFlags(ctx context.Context, value Flags) (Flags, error) {
	raw, err := json.Marshal(value)
	if err != nil {
		return Flags{}, fmt.Errorf("encode feature flags: %w", err)
	}
	_, err = s.store.DB.ExecContext(ctx, `
		INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)
		ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`,
		settingsKey, string(raw), time.Now().UTC().Format(time.RFC3339Nano),
	)
	if err != nil {
		return Flags{}, fmt.Errorf("save feature flags: %w", err)
	}
	return value, nil
}

func (s *Service) SetPersonal(ctx context.Context, userID string, value Personal) (Personal, error) {
	if userID == "" {
		return Personal{}, fmt.Errorf("user is required")
	}
	_, err := s.store.DB.ExecContext(ctx, `
		INSERT INTO feature_preferences(user_id,location,notifications,alerts,updated_at) VALUES(?,?,?,?,?)
		ON CONFLICT(user_id) DO UPDATE SET location=excluded.location, notifications=excluded.notifications, alerts=excluded.alerts, updated_at=excluded.updated_at`,
		userID, value.Location, value.Notifications, value.Alerts, time.Now().UTC().Format(time.RFC3339Nano),
	)
	if err != nil {
		return Personal{}, fmt.Errorf("save personal feature preferences: %w", err)
	}
	return value, nil
}

func (s *Service) loadFlags(ctx context.Context) (Flags, error) {
	value := defaultFlags()
	var raw string
	err := s.store.DB.QueryRowContext(ctx, `SELECT value FROM settings WHERE key=?`, settingsKey).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return value, nil
	}
	if err != nil {
		return Flags{}, fmt.Errorf("load feature flags: %w", err)
	}
	if err = json.Unmarshal([]byte(raw), &value); err != nil {
		return Flags{}, fmt.Errorf("decode feature flags: %w", err)
	}
	return value, nil
}

func (s *Service) loadPersonal(ctx context.Context, userID string) (Personal, error) {
	value := defaultPersonal()
	if userID == "" {
		return value, nil
	}
	err := s.store.DB.QueryRowContext(ctx, `SELECT location,notifications,alerts FROM feature_preferences WHERE user_id=?`, userID).
		Scan(&value.Location, &value.Notifications, &value.Alerts)
	if errors.Is(err, sql.ErrNoRows) {
		return value, nil
	}
	if err != nil {
		return Personal{}, fmt.Errorf("load personal feature preferences: %w", err)
	}
	return value, nil
}
