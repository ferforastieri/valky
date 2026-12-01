package com.ferforastieri.valky.feature.widgets

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Runs the widget actions in the background: refreshing the cached state and
 * sending the commands the user tapped on the home screen.
 */
class WidgetActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val app = context.applicationContext
        val pending = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                // Uma falha aqui (rede, intent recusada) subiria como exceção não
                // tratada da corrotina e fecharia o app a partir do toque no widget.
                runCatching {
                    when (action) {
                        ACTION_TOGGLE_LIGHT -> intent.getStringExtra(EXTRA_ID)?.let { WidgetBridge.toggleLight(app, it) }
                        // Toque numa linha da lista do widget: acende ou abre a luz.
                        // O que fazer e qual lâmpada vêm nos extras ou no endereço.
                        ACTION_LIGHT_ITEM -> {
                            val segments = intent.data?.pathSegments.orEmpty()
                            WidgetBridge.lightItem(
                                app,
                                intent.getStringExtra(EXTRA_ITEM_ACTION) ?: segments.getOrNull(0).orEmpty(),
                                intent.getStringExtra(EXTRA_ID) ?: segments.getOrNull(1).orEmpty(),
                                intent.getIntExtra(EXTRA_HUE, segments.getOrNull(2)?.toIntOrNull() ?: -1),
                            )
                        }
                        ACTION_REMOTE_KEY -> intent.getStringExtra(EXTRA_KEY)?.let { WidgetBridge.sendKey(app, it) }
                        // Igual ao botão do app: uma tecla, um texto digitado.
                        ACTION_REMOTE_TEXT -> intent.getStringExtra(EXTRA_TEXT)?.let { WidgetBridge.sendText(app, it) }
                        // Energia igual à do app: desliga se estiver ligada e acorda
                        // a TV pela rede quando ela estiver em espera.
                        ACTION_REMOTE_POWER -> WidgetBridge.toggleRemotePower(app, intent.getStringExtra(EXTRA_ID).orEmpty())
                        // Troca o teclado do widget (números/letras) sem sair da home.
                        ACTION_REMOTE_KEYPAD -> WidgetBridge.setKeypadLetters(app, !WidgetBridge.keypadLetters(app))
                        // Só a imagem da câmera: mantém o widget perto do tempo real
                        // sem repetir todas as chamadas do estado.
                        ACTION_PHOTO_ALARM -> WidgetBridge.refreshPhoto(app)
                        else -> WidgetBridge.refresh(app)
                    }
                    refreshWidgetViews(app)
                }.onFailure { Log.w("ValkyWidget", "Widget action failed: ${it.javaClass.simpleName}") }
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_REFRESH = "com.ferforastieri.valky.widget.REFRESH"
        const val ACTION_PHOTO_ALARM = "com.ferforastieri.valky.widget.PHOTO_ALARM"
        const val ACTION_TOGGLE_LIGHT = "com.ferforastieri.valky.widget.TOGGLE_LIGHT"
        const val ACTION_LIGHT_ITEM = "com.ferforastieri.valky.widget.LIGHT_ITEM"
        const val ACTION_REMOTE_KEY = "com.ferforastieri.valky.widget.REMOTE_KEY"
        const val ACTION_REMOTE_TEXT = "com.ferforastieri.valky.widget.REMOTE_TEXT"
        const val ACTION_REMOTE_POWER = "com.ferforastieri.valky.widget.REMOTE_POWER"
        const val ACTION_REMOTE_KEYPAD = "com.ferforastieri.valky.widget.REMOTE_KEYPAD"
        const val EXTRA_ID = "id"
        const val EXTRA_KEY = "key"
        const val EXTRA_TEXT = "text"
        const val EXTRA_ITEM_ACTION = "itemAction"
        const val EXTRA_HUE = "hue"

        /** Toques da linha da lâmpada no widget. */
        const val ITEM_TOGGLE = "toggle"
        const val ITEM_OPEN = "open"
        const val ITEM_BRIGHT_UP = "bright_up"
        const val ITEM_BRIGHT_DOWN = "bright_down"
        const val ITEM_COLOR = "color"
        const val ITEM_WHITE = "white"
    }
}
