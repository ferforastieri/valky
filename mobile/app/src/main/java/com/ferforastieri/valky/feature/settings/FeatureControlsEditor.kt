package com.ferforastieri.valky.feature.settings

import com.ferforastieri.valky.core.model.FeatureSettings
import com.ferforastieri.valky.core.network.ApiException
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
    private val saveSettings: suspend (Map<String, Boolean>) -> FeatureSettings,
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

    fun setFeature(key: String, enabled: Boolean) = edit { _, _ ->
        require(key in setOf("location", "notifications", "alerts"))
        val updated = saveSettings(mapOf(key to enabled))
        FeatureControlsState(updated, profile())
    }

    fun setNotificationOption(key: String, enabled: Boolean) {
        if (current.value.settings?.notifications != true) return
        edit { _, person ->
            suspend fun save(): TrackedPerson {
                val fresh = profile()
                require(fresh.id == person.id)
                // Nunca religar uma opção com autorização anterior ao desligamento geral.
                if (enabled) require(fresh.notificationRevision == person.notificationRevision)
                val updated = when (key) {
                    "camera" -> fresh.copy(notifyCamera = enabled)
                    "location" -> fresh.copy(notifyLocation = enabled)
                    else -> error("unknown notification option")
                }
                return saveProfile(updated)
            }
            val updated = try {
                save()
            } catch (e: ApiException) {
                if (e.status != 409 || enabled) throw e
                // Uma única nova tentativa, reaplicando só o desligamento ao perfil atual.
                save()
            }
            FeatureControlsState(loadSettings(), updated)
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
