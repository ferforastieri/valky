package auth

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/ferforastieri/valky/backend/internal/store"
	"golang.org/x/crypto/bcrypt"
)

type ManagedUser struct {
	NotificationRevision  int64  `json:"notificationRevision"`
	Username              string `json:"username"`
	Password              string `json:"password,omitempty"`
	CredentialsConfigured bool   `json:"credentialsConfigured"`
	ViewRules             bool   `json:"viewRules"`
	EditRules             bool   `json:"editRules"`
	ID                    string `json:"id"`
	Name                  string `json:"name"`
	Enabled               bool   `json:"enabled"`
	Admin                 bool   `json:"admin"`
	Devices               int    `json:"devices"`
	AvatarData            string `json:"avatarData"`
	NotifyCamera          bool   `json:"notifyCamera"`
	NotifyLocation        bool   `json:"notifyLocation"`
	Lights                bool   `json:"lights"`
	TV                    bool   `json:"tv"`
	Camera                bool   `json:"camera"`
	Location              bool   `json:"location"`
	Notifications         bool   `json:"notifications"`
	Alerts                bool   `json:"alerts"`
	// ActorPassword é a senha de quem está operando o painel; nunca é devolvida
	// em resposta e só é exigida quando a sessão de consulta promove alguém.
	ActorPassword string `json:"actorPassword,omitempty"`
}

// ConfirmPassword prova que quem está no navegador é a pessoa da sessão. Sem
// esse passo, um cookie de consulta roubado criaria um convite, parearia um
// dispositivo novo e o promoveria a administrador sem nunca saber a senha.
func (m *Manager) ConfirmPassword(ctx context.Context, userID, password string) error {
	if userID == "" || password == "" {
		return fmt.Errorf("informe sua senha para alterar o papel de uma pessoa")
	}
	var hash string
	if err := m.store.DB.QueryRowContext(ctx, `SELECT COALESCE(password_hash,'') FROM users WHERE id=? AND enabled=1`, userID).Scan(&hash); err != nil {
		return fmt.Errorf("informe sua senha para alterar o papel de uma pessoa")
	}
	if hash == "" || bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) != nil {
		return fmt.Errorf("senha incorreta")
	}
	return nil
}

// UserIsAdmin informa o papel atual da pessoa: uma edição que mantém quem já
// era administrador não precisa de prova extra, só a promoção precisa.
func (m *Manager) UserIsAdmin(ctx context.Context, userID string) (bool, error) {
	var admin int
	if err := m.store.DB.QueryRowContext(ctx, `SELECT is_admin FROM users WHERE id=?`, userID).Scan(&admin); err != nil {
		return false, err
	}
	return admin == 1, nil
}

func (m *Manager) Users(ctx context.Context) ([]ManagedUser, error) {
	rows, err := m.store.DB.QueryContext(ctx, `SELECT u.id,u.name,u.enabled,u.is_admin,COUNT(d.id),COALESCE(u.username,''),u.password_hash<>'',u.view_rules,u.edit_rules,u.notification_revision,u.notify_camera,u.notify_location,u.avatar_data,COALESCE(f.lights,1),COALESCE(f.tv,1),COALESCE(f.camera,1),COALESCE(f.location,1),COALESCE(f.notifications,1),COALESCE(f.alerts,1) FROM users u LEFT JOIN devices d ON d.user_id=u.id LEFT JOIN feature_preferences f ON f.user_id=u.id GROUP BY u.id ORDER BY u.name COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ManagedUser{}
	for rows.Next() {
		var u ManagedUser
		if err := rows.Scan(&u.ID, &u.Name, &u.Enabled, &u.Admin, &u.Devices, &u.Username, &u.CredentialsConfigured, &u.ViewRules, &u.EditRules, &u.NotificationRevision, &u.NotifyCamera, &u.NotifyLocation, &u.AvatarData, &u.Lights, &u.TV, &u.Camera, &u.Location, &u.Notifications, &u.Alerts); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}
func (m *Manager) ManageUser(ctx context.Context, id string, in ManagedUser, remove bool) error {
	tx, err := m.store.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var exists bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id=?)`, id).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return sql.ErrNoRows
	}
	if remove || !in.Enabled || !in.Admin {
		var admins int
		err = tx.QueryRowContext(ctx, `SELECT count(*) FROM users WHERE is_admin=1 AND enabled=1 AND id<>?`, id).Scan(&admins)
		if err != nil {
			return err
		}
		if admins == 0 {
			return fmt.Errorf("keep at least one active administrator")
		}
	}
	if remove {
		// Revoke credentials before deleting the profile; sessions cannot become unowned.
		if _, err = tx.ExecContext(ctx, `DELETE FROM devices WHERE user_id=?`, id); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `DELETE FROM users WHERE id=?`, id)
	} else {
		var revision int64
		if err = tx.QueryRowContext(ctx, `SELECT notification_revision FROM users WHERE id=?`, id).Scan(&revision); err != nil {
			return err
		}
		if in.NotificationRevision != revision {
			return fmt.Errorf("notification settings changed, reload the profile")
		}
		name := strings.TrimSpace(in.Name)
		if name == "" || len(name) > 100 {
			return fmt.Errorf("user name must contain 1 to 100 bytes")
		}
		_, err = tx.ExecContext(ctx, `UPDATE users SET name=?,enabled=?,is_admin=?,view_rules=?,edit_rules=?,notify_camera=?,notify_location=?,avatar_data=?,updated_at=? WHERE id=?`, name, in.Enabled, in.Admin, in.ViewRules || in.EditRules, in.EditRules, in.NotifyCamera, in.NotifyLocation, strings.TrimSpace(in.AvatarData), time.Now().UTC().Format(time.RFC3339Nano), id)
		if err == nil {
			_, err = tx.ExecContext(ctx, `INSERT INTO feature_preferences(user_id,lights,tv,camera,location,notifications,alerts,updated_at) VALUES(?,?,?,?,?,?,?,?)
				ON CONFLICT(user_id) DO UPDATE SET lights=excluded.lights,tv=excluded.tv,camera=excluded.camera,location=excluded.location,notifications=excluded.notifications,alerts=excluded.alerts,updated_at=excluded.updated_at`,
				id, in.Lights, in.TV, in.Camera, in.Location, in.Notifications, in.Alerts, time.Now().UTC().Format(time.RFC3339Nano))
		}
		if err == nil && !in.Notifications {
			err = store.ResetNotifications(ctx, tx, id)
		}
		if err == nil {
			_, err = tx.ExecContext(ctx, `UPDATE devices SET is_admin=? WHERE user_id=?`, in.Admin, id)
		}
	}
	if err != nil {
		return err
	}
	if !remove && in.Password != "" {
		if err := setCredentials(ctx, tx, id, in.Username, in.Password); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `DELETE FROM viewer_sessions WHERE user_id=?`, id); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `UPDATE devices SET enabled=0 WHERE user_id=?`, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}
