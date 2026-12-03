package com.ferforastieri.valky.core.alarm

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.ferforastieri.valky.MainActivity
import com.ferforastieri.valky.R
import com.ferforastieri.valky.core.model.AlertPresentation
import com.ferforastieri.valky.core.model.detectorLabelRes
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AlarmNotifier @Inject constructor(@param:ApplicationContext private val context: Context) {
    private var channelsReady = false
    fun createChannels() {
        // The manager is a singleton: rebuilding the channels (and re-reading the
        // DND policy) on every alert was a wasted round trip.
        if (channelsReady) return
        channelsReady = true
        val manager = context.getSystemService(NotificationManager::class.java)
        // Remove the pre-versioned channels so users do not keep a stale,
        // possibly silenced, entry in the system settings.
        listOf("valky_events", "valky_alarms").forEach { manager.deleteNotificationChannel(it) }
        val policyAccess = manager.isNotificationPolicyAccessGranted
        // Channel importance, sound and DND bypass are immutable after creation.
        // If a phone kept a channel from an older or misconfigured install, drop
        // it so the alert is recreated loud and able to break through silent
        // mode. This is what fixes phones that stopped showing baby-cry alarms.
        // The alarm channel is intentionally silent: the ringtone is played by
        // AlarmPlaybackService so the per-device volume setting is respected
        // (a channel sound is played by the system at the alarm stream volume,
        // which an app cannot control without Do Not Disturb access).
        manager.getNotificationChannel(ALARMS)?.let { existing ->
            if (existing.importance != NotificationManager.IMPORTANCE_HIGH || existing.sound != null || (policyAccess && !existing.canBypassDnd())) {
                manager.deleteNotificationChannel(ALARMS)
            }
        }
        manager.getNotificationChannel(EVENTS)?.let { existing ->
            if (existing.importance != NotificationManager.IMPORTANCE_HIGH) manager.deleteNotificationChannel(EVENTS)
        }
        manager.createNotificationChannel(
            NotificationChannel(EVENTS, context.getString(R.string.notification_channel_events), NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(true)
            },
        )
        manager.createNotificationChannel(
            NotificationChannel(ALARMS, context.getString(R.string.notification_channel_alarm), NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(true)
                setSound(null, null)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setBypassDnd(policyAccess)
            },
        )
    }

    fun show(eventId: String, cameraId: String, type: String, confidence: Double, alarm: Boolean, opensCamera: Boolean, personName: String = "", placeName: String = "", cameraName: String = "", alerts: AlertPresentation = AlertPresentation()) {
        createChannels()
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
        val defaultTitle = com.ferforastieri.valky.core.model.locationEventTitle(type, personName, placeName) ?: context.getString(detectorLabelRes(type))
        val title = alerts.notificationTitle.ifBlank {
            defaultTitle
        }
        val body = alerts.notificationBody.ifBlank {
            when (type) {
                "battery_low" -> "Bateria baixa — ajude se puder."
                else -> context.getString(if (alarm) R.string.notification_alarm_body else R.string.notification_event_body)
            }
        }
        val channel = presentationChannel(alarm, alerts)
        val eventIntent = PendingIntent.getActivity(
            context,
            eventId.hashCode(),
            Intent(context, MainActivity::class.java).putExtra("eventId", eventId),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val alarmIntent = PendingIntent.getActivity(
            context,
            eventId.hashCode() + 1,
            Intent(context, AlarmActivity::class.java).putExtra("eventId", eventId).putExtra("eventType", type)
                .putExtra("alarmTitle", alerts.alarmTitle.ifBlank { defaultTitle })
                .putExtra("alarmBody", alerts.alarmBody.ifBlank { context.getString(R.string.notification_alarm_body) }).putExtra("cameraName", cameraName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val cameraIntent = PendingIntent.getActivity(
            context,
            eventId.hashCode() + 2,
            Intent(context, MainActivity::class.java).putExtra("cameraId", cameraId),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val open = if (opensCamera && cameraId.isNotBlank()) cameraIntent else eventIntent
        // Descartar a notificação (arrasto ou "limpar") precisa atualizar o
        // resumo do grupo e, no alarme, parar o som.
        val dismissIntent = PendingIntent.getBroadcast(
            context,
            eventId.hashCode() + 3,
            Intent(context, NotificationDismissReceiver::class.java)
                .putExtra("eventId", eventId)
                .putExtra("alarm", alarm)
                .putExtra("notificationId", eventId.hashCode()),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val manager = context.getSystemService(NotificationManager::class.java)
        val canUseFullScreen = !alarm || Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()
        val notification = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setSubText(cameraName.takeIf { it.isNotBlank() })
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            // Só a notificação de localização (serviço em primeiro plano) é
            // persistente; eventos e alarmes podem ser dispensados.
            .setOngoing(false)
            .setAutoCancel(!alarm)
            .setDeleteIntent(dismissIntent)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(if (alarm) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_EVENT)
            .setNumber(1)
            .setGroup(EVENT_GROUP)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
            .setBadgeIconType(NotificationCompat.BADGE_ICON_SMALL)
            .apply {
                if (cameraId.isNotBlank() && !opensCamera) addAction(0, context.getString(R.string.open_camera), cameraIntent)
                if (opensCamera) addAction(0, context.getString(R.string.view_event), eventIntent)
            }
            .apply { if (alarm) addAction(0, context.getString(R.string.open_alarm), alarmIntent) else if (!opensCamera) addAction(0, context.getString(R.string.view_event), eventIntent) }
            .apply { if (alarm && alerts.fullScreen && canUseFullScreen) setFullScreenIntent(alarmIntent, true) }
            .apply {
                if (alarm) {
                    val silence = PendingIntent.getBroadcast(
                        context, eventId.hashCode(), Intent(context, AlarmSilenceReceiver::class.java).putExtra("eventId", eventId),
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                    )
                    addAction(0, context.getString(R.string.silence), silence)
                }
            }
            .build()
        NotificationManagerCompat.from(context).notify(eventId.hashCode(), notification)
        if (alarm && alerts.alarmSound != "silent" && manager.getNotificationChannel(channel)?.importance != NotificationManager.IMPORTANCE_NONE) {
            AlarmPlaybackService.start(context, eventId, alerts.alarmSound, alerts.vibrate, notification)
        }
        updateBadge()
    }

    fun cancel(eventId: String) {
        AlarmPlaybackService.stop(context, eventId)
        NotificationManagerCompat.from(context).cancel(eventId.hashCode())
        updateBadge()
    }

    fun cancelAll() {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.activeNotifications.filter { it.notification.group == EVENT_GROUP }.forEach {
            NotificationManagerCompat.from(context).cancel(it.id)
        }
        context.stopService(Intent(context, AlarmPlaybackService::class.java))
    }

    private fun presentationChannel(alarm: Boolean, alerts: AlertPresentation): String {
        if (alerts.vibrate && (!alarm || alerts.alarmSound == "alarm")) return if (alarm) ALARMS else EVENTS
        val id = "${if (alarm) ALARMS else EVENTS}_${if (alarm) alerts.alarmSound else "default"}_${alerts.vibrate}"
        // Alarms stay silent on the channel: AlarmPlaybackService plays the chosen
        // ringtone at the per-device level, which the channel sound cannot respect.
        val sound = if (alarm) null else RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(id, context.getString(if (alarm) R.string.notification_channel_alarm else R.string.notification_channel_events), NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(alerts.vibrate)
                setSound(sound, AudioAttributes.Builder().setUsage(if (alarm) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION).build())
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            },
        )
        return id
    }

    private fun updateBadge() = refreshBadge(context)

    companion object {
        /**
         * Recalcula o resumo do grupo a partir das notificações ativas. O
         * [excludeId] cobre o toque em "dispensar": o sistema avisa antes de a
         * notificação sair da lista e o resumo ficaria com a contagem velha.
         */
        fun refreshBadge(context: Context, excludeId: Int? = null) {
            if (Build.VERSION.SDK_INT < 23) return
            if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
            val manager = context.getSystemService(NotificationManager::class.java)
            val count = manager.activeNotifications.count {
                it.id != SUMMARY_ID && it.notification.group == EVENT_GROUP && it.id != excludeId
            }
            if (count == 0) {
                NotificationManagerCompat.from(context).cancel(SUMMARY_ID)
                return
            }
            val summary = NotificationCompat.Builder(context, EVENTS)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(context.getString(R.string.app_name))
                .setContentText(context.getString(R.string.pending_alerts))
                .setGroup(EVENT_GROUP)
                .setGroupSummary(true)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setNumber(count)
                .setBadgeIconType(NotificationCompat.BADGE_ICON_SMALL)
                .setOnlyAlertOnce(true)
                .build()
            NotificationManagerCompat.from(context).notify(SUMMARY_ID, summary)
        }

        // Channel settings are immutable after creation, so the IDs carry a
        // version. Bumping it forces Android to recreate the channels with the
        // current importance, sound and vibration instead of the values cached
        // from a previous install (the cause of phones that stopped alerting).
        private const val CHANNEL_VERSION = "v2"
        val EVENTS = "valky_events_$CHANNEL_VERSION"
        val EVENT_GROUP = "valky-home-events"
        const val SUMMARY_ID = 0x56414C
        val ALARMS = "valky_alarms_$CHANNEL_VERSION"
    }
}
