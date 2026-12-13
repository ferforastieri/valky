package store

import (
	"context"
	"database/sql"
)

// ResetNotifications invalida formulários antigos e cancela apenas entregas pendentes
// desse perfil na mesma transação que desliga as notificações.
func ResetNotifications(ctx context.Context, tx *sql.Tx, id string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE users SET notify_camera=0, notify_location=0,
 notification_revision=notification_revision+1 WHERE id=?`, id); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `DELETE FROM push_deliveries WHERE delivered_at IS NULL
 AND device_id IN (SELECT id FROM devices WHERE user_id=?)`, id)
	return err
}
