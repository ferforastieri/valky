package com.ferforastieri.valky.core.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * O usuário dispensou uma notificação de evento ou alarme. No alarme, o som
 * para junto; nos dois casos o resumo do grupo é recalculado para o contador
 * não ficar preso na tela.
 */
class NotificationDismissReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.getBooleanExtra("alarm", false)) {
            AlarmPlaybackService.stop(context, intent.getStringExtra("eventId").orEmpty())
        }
        val dismissed = intent.getIntExtra("notificationId", -1)
        AlarmNotifier.refreshBadge(context, dismissed.takeIf { it >= 0 })
    }
}
