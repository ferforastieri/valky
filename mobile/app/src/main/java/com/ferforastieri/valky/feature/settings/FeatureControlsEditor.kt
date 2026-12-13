package com.ferforastieri.valky.feature.settings

import com.ferforastieri.valky.core.model.FeatureSettings
import com.ferforastieri.valky.core.model.PersonalFeatures
import com.ferforastieri.valky.core.model.TrackedPerson
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal data class FeatureControlsState(
    val settings: FeatureSettings? = null,
    val profile: TrackedPerson? = null,
    val loading: Boolean = false,
    val saving: Boolean = false,
) {
    val notifyCamera get() = settings?.notifications == true && profile?.notifyCamera == true
    val notifyLocation get() = settings?.notifications == true && profile?.notifyLocation == true
}

internal class FeatureControlsEditor(
    private val scope: CoroutineScope,
    private val loadSettings: suspend () -> FeatureSettings,
    private val loadProfile: suspend () -> TrackedPerson?,
    private val saveSettings: suspend (PersonalFeatures) -> FeatureSettings,
    private val saveProfile: suspend (TrackedPerson) -> TrackedPerson,
) {
    private val current = MutableStateFlow(FeatureControlsState())
    val state = current.asStateFlow()
    private var request: Job? = null

    private suspend fun profile() = requireNotNull(loadProfile()).also { require(it.id.isNotBlank()) }

    fun refresh() {
        if (current.value.saving) return
        request?.cancel()
        // Não misturar o perfil em cache com as chaves de outra abertura.
        current.value = FeatureControlsState(loading = true)
        submit { FeatureControlsState(loadSettings(), profile()) }
    }

    fun setFeature(key: String, enabled: Boolean) = edit { settings, person ->
        val personal = settings.personal
        val updated = saveSettings(
            when (key) {
                "location" -> personal.copy(location = enabled)
                "notifications" -> personal.copy(notifications = enabled)
                else -> personal.copy(alerts = enabled)
            },
        )
        FeatureControlsState(updated, if (key == "notifications") profile() else person)
    }

    fun setNotificationOption(key: String, enabled: Boolean) {
        if (current.value.settings?.notifications != true) return
        edit { settings, person ->
            val fresh = profile()
            require(fresh.id == person.id && fresh.notificationRevision == person.notificationRevision)
            val updated = if (key == "camera") fresh.copy(notifyCamera = enabled)
                else fresh.copy(notifyLocation = enabled)
            FeatureControlsState(settings, saveProfile(updated))
        }
    }

    private fun edit(change: suspend (FeatureSettings, TrackedPerson) -> FeatureControlsState) {
        val snapshot = current.value
        if (snapshot.loading || snapshot.saving) return
        val settings = snapshot.settings ?: return
        val person = snapshot.profile ?: return
        current.value = snapshot.copy(saving = true)
        submit { change(settings, person) }
    }

    private fun submit(action: suspend () -> FeatureControlsState) {
        request = scope.launch {
            val result = try {
                action()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                FeatureControlsState()
            }
            ensureActive()
            current.value = result
        }
    }
}
