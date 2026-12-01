package com.ferforastieri.valky.feature.widgets

import android.content.Context
import android.content.Intent
import androidx.core.net.toUri
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import com.ferforastieri.valky.R
import com.ferforastieri.valky.core.design.LightPresetHues

/**
 * Lista de lâmpadas do widget. É uma coleção de verdade: a lista rola, então
 * aparecem TODAS as lâmpadas, não só as que caberiam na altura do widget.
 *
 * Cada linha traz os toques do aplicativo: a lâmpada acende ou apaga, as cores
 * prontas e o nível ajustam na hora e o resto da linha abre a tela da luz. Numa
 * coleção o toque passa pelo modelo do widget (o "fill-in" é combinado com o
 * PendingIntent do conjunto), por isso cada alvo fica gravado como extra.
 */
class LightsWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = LightsFactory(applicationContext)
}

private class LightsFactory(private val context: Context) : RemoteViewsService.RemoteViewsFactory {
    private var lights: List<WidgetLight> = emptyList()

    override fun onCreate() = Unit

    override fun onDataSetChanged() {
        lights = WidgetBridge.state(context).lights
    }

    override fun onDestroy() {
        lights = emptyList()
    }

    override fun getCount(): Int = lights.size

    override fun getViewAt(position: Int): RemoteViews? {
        val light = lights.getOrNull(position) ?: return null
        val row = RemoteViews(context.packageName, R.layout.widget_light_row)
        row.setTextViewText(R.id.widget_light_name, light.name)
        row.setTextViewText(
            R.id.widget_light_state,
            when {
                !light.online -> context.getString(R.string.widget_light_offline)
                // No modo colorido o nível é o valor da cor, não o brilho do branco.
                light.power -> context.getString(R.string.widget_light_on, if (light.mode == "color") light.value else light.brightness)
                else -> context.getString(R.string.widget_light_off)
            },
        )
        // Igual à lista do app: acesa fica na cor da luz com a aura em volta.
        val on = light.power && light.online
        row.setImageViewResource(R.id.widget_light_bulb, if (on) R.drawable.widget_bulb_on else R.drawable.widget_bulb_off)
        row.setInt(
            R.id.widget_light_bulb,
            "setColorFilter",
            if (on) light.color else context.getColor(R.color.widget_on_secondary_container),
        )
        row.setViewVisibility(R.id.widget_light_glow, if (on) View.VISIBLE else View.GONE)
        if (on) row.setInt(R.id.widget_light_glow, "setColorFilter", light.color)
        // Cores prontas: cada chip ocupa a mesma fatia da largura. Sem cor na
        // lâmpada, a fileira inteira some e sobra espaço para o nível.
        row.setViewVisibility(R.id.widget_light_colors, if (light.supportsColor) View.VISIBLE else View.GONE)
        if (light.supportsColor) {
            row.setInt(R.id.widget_light_white, "setColorFilter", WARM_WHITE)
            row.setViewVisibility(R.id.widget_light_white_ring, if (light.mode != "color") View.VISIBLE else View.GONE)
            chips.forEachIndexed { index, hue ->
                val id = CHIP_IDS[index]
                val selected = light.mode == "color" && kotlin.math.abs(light.hue - hue) <= 4
                row.setInt(id, "setColorFilter", android.graphics.Color.HSVToColor(floatArrayOf(hue.toFloat(), .88f, .97f)))
                row.setViewVisibility(RING_IDS[index], if (selected) View.VISIBLE else View.GONE)
                row.setOnClickFillInIntent(id, item(WidgetActionReceiver.ITEM_COLOR, light.id, hue))
            }
            row.setOnClickFillInIntent(R.id.widget_light_white, item(WidgetActionReceiver.ITEM_WHITE, light.id))
        }
        row.setTextColor(
            R.id.widget_light_state,
            if (light.online) context.getColor(R.color.widget_muted) else context.getColor(R.color.widget_alarm),
        )
        row.setOnClickFillInIntent(R.id.widget_light_toggle, item(WidgetActionReceiver.ITEM_TOGGLE, light.id))
        row.setOnClickFillInIntent(R.id.widget_light_row, item(WidgetActionReceiver.ITEM_OPEN, light.id))
        row.setOnClickFillInIntent(R.id.widget_light_dimmer, item(WidgetActionReceiver.ITEM_BRIGHT_DOWN, light.id))
        row.setOnClickFillInIntent(R.id.widget_light_brighter, item(WidgetActionReceiver.ITEM_BRIGHT_UP, light.id))
        return row
    }

    companion object {
        /** Branco do chip fixo quando a lâmpada está no modo branco. */
        private const val WARM_WHITE = 0xFFFFE3B8.toInt()
        private val chips = LightPresetHues
        private val CHIP_IDS = listOf(
            R.id.widget_light_color_0,
            R.id.widget_light_color_1,
            R.id.widget_light_color_2,
            R.id.widget_light_color_3,
            R.id.widget_light_color_4,
            R.id.widget_light_color_5,
            R.id.widget_light_color_6,
        )
        private val RING_IDS = listOf(
            R.id.widget_light_color_0_ring,
            R.id.widget_light_color_1_ring,
            R.id.widget_light_color_2_ring,
            R.id.widget_light_color_3_ring,
            R.id.widget_light_color_4_ring,
            R.id.widget_light_color_5_ring,
            R.id.widget_light_color_6_ring,
        )
    }

    /**
     * Numa coleção o toque é combinado com o PendingIntent do conjunto: os
     * dados vão no endereço (jeito que o Android documenta) e também como
     * extras, para não depender de uma única forma.
     */
    private fun item(action: String, id: String, hue: Int? = null) = Intent()
        .setData("valky://widget/$action/$id${hue?.let { "/$it" }.orEmpty()}".toUri())
        .putExtra(WidgetActionReceiver.EXTRA_ITEM_ACTION, action)
        .putExtra(WidgetActionReceiver.EXTRA_ID, id)
        .putExtra(WidgetActionReceiver.EXTRA_HUE, hue ?: -1)

    override fun getViewTypeCount(): Int = 1

    override fun getLoadingView(): RemoteViews? = null

    override fun getItemId(position: Int): Long = position.toLong()

    override fun hasStableIds(): Boolean = false
}
