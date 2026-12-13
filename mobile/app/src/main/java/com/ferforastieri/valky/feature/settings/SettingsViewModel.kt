package com.ferforastieri.valky.feature.settings

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ferforastieri.valky.R
import com.ferforastieri.valky.core.action.MobileActionGate
import com.ferforastieri.valky.core.model.PersonalFeatures
import com.ferforastieri.valky.core.model.RetentionSettings
import com.ferforastieri.valky.core.network.ValkyApi
import com.ferforastieri.valky.core.network.ValkyRepository
import com.ferforastieri.valky.core.push.FcmRegistration
import com.ferforastieri.valky.core.security.CloudflareAccess
import com.ferforastieri.valky.core.security.CloudflareAccessStore
import com.ferforastieri.valky.core.security.SessionStore
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class InvitationState(
    val loading: Boolean = false,
    val uri: String? = null,
    val error: String? = null,
)

data class RetentionState(
    val value: RetentionSettings = RetentionSettings(),
    val loading: Boolean = true,
    val saving: Boolean = false,
)

data class PushConfigurationState(
    val configured: Boolean = true,
    val loading: Boolean = true,
    val saving: Boolean = false,
)

data class CloudflareAccessState(
    val configured: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
)

data class FeatureControlsState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val api: ValkyApi,
    private val repository: ValkyRepository,
    private val actionGate: MobileActionGate,
    private val push: FcmRegistration,
    private val sessions: SessionStore,
    private val cloudflareAccess: CloudflareAccessStore,
    @param:ApplicationContext private val context: Context,
) : ViewModel() {
    private val _users = MutableStateFlow<List<com.ferforastieri.valky.core.model.ManagedUser>>(emptyList())
    val users = _users.asStateFlow()
    private val _usersError = MutableStateFlow<String?>(null)
    val usersError = _usersError.asStateFlow()
    private val _usersBusy = MutableStateFlow(false)
    val usersBusy = _usersBusy.asStateFlow()
    fun refreshUsers() { viewModelScope.launch { runCatching { api.managedUsers() }.onSuccess { _users.value = it; _usersError.value = null }.onFailure { _usersError.value = it.message } } }
    fun saveUser(user: com.ferforastieri.valky.core.model.ManagedUser, remove: Boolean = false) {
        if (_usersBusy.value) return
        _usersBusy.value = true
        viewModelScope.launch { try {
            runCatching { if (remove) api.removeUser(user.id) else api.manageUser(user) }
                .onSuccess { refreshUsers() }.onFailure { _usersError.value = it.message }
        } finally { _usersBusy.value = false } }
    }
    private val _invitation = MutableStateFlow(InvitationState())
    val invitation = _invitation.asStateFlow()
    private val _retention = MutableStateFlow(RetentionState())
    val retention = _retention.asStateFlow()
    private val _pushConfiguration = MutableStateFlow(PushConfigurationState())
    val pushConfiguration = _pushConfiguration.asStateFlow()
    private val _access = MutableStateFlow(CloudflareAccessState())
    val access = _access.asStateFlow()
    val features = api.featureSettings
    val me = repository.me
    private val _controls = MutableStateFlow(FeatureControlsState())
    val controls = _controls.asStateFlow()

    init {
        refreshAccess()
        refreshFeatures()
        viewModelScope.launch {
            runCatching { api.retention() }
                .onSuccess { _retention.value = RetentionState(value = it, loading = false) }
                .onFailure { _retention.value = RetentionState(loading = false) }
        }
        refreshPushConfiguration()
    }

    fun refreshPushConfiguration() {
        viewModelScope.launch {
            runCatching { api.pushConfiguration() }
                .onSuccess { _pushConfiguration.value = PushConfigurationState(configured = it.configured, loading = false) }
                // Do not block the application while the server is temporarily unreachable.
                .onFailure { _pushConfiguration.value = PushConfigurationState(configured = true, loading = false) }
        }
    }

    fun refreshFeatures() {
        _controls.value = _controls.value.copy(loading = true, error = null)
        viewModelScope.launch {
            runCatching { api.featureSettings() }
                .onSuccess { _controls.value = FeatureControlsState(loading = false) }
                .onFailure { _controls.value = FeatureControlsState(loading = false, error = it.message) }
        }
    }

    /**
     * O membro grava só as três chaves pessoais. Notificações é o master de
     * push: ao desligar, os dois alertas que ficam dentro dele também desligam.
     * A tela nunca espera a rede para refletir o toque.
     */
    fun setFeature(key: String, enabled: Boolean) {
        if (_controls.value.saving) return
        val current = api.featureSettings.value ?: return
        _controls.value = _controls.value.copy(saving = true, error = null)
        viewModelScope.launch {
            try {
                runCatching {
                    api.savePersonalFeatures(
                        PersonalFeatures(
                            location = if (key == "location") enabled else current.personal.location,
                            notifications = if (key == "notifications") enabled else current.personal.notifications,
                            alerts = if (key == "alerts") enabled else current.personal.alerts,
                        ),
                    )
                    if (key == "notifications" && !enabled) {
                        repository.me.value?.let { repository.updateMe(it.copy(notifyCamera = false, notifyLocation = false)) }
                    }
                }.onFailure { _controls.value = _controls.value.copy(error = it.message) }
            } finally {
                _controls.value = _controls.value.copy(saving = false)
            }
        }
    }

    /** Os dois alertas ficam dentro de Notificações e usam o perfil da pessoa. */
    fun setNotificationOption(key: String, enabled: Boolean) {
        if (_controls.value.saving) return
        _controls.value = _controls.value.copy(saving = true, error = null)
        viewModelScope.launch {
            try {
                runCatching {
                    val current = repository.me.value ?: api.me()
                    val updated = when (key) {
                        "camera" -> current.copy(notifyCamera = enabled)
                        else -> current.copy(notifyLocation = enabled)
                    }
                    repository.updateMe(updated)
                }.onFailure { _controls.value = _controls.value.copy(error = it.message) }
            } finally {
                _controls.value = _controls.value.copy(saving = false)
            }
        }
    }

    fun saveFirebaseServiceAccount(data: ByteArray) {
        if (data.isEmpty() || data.size > 256 * 1024 || !actionGate.tryAcquire()) return
        _pushConfiguration.value = _pushConfiguration.value.copy(saving = true)
        viewModelScope.launch {
            try {
                runCatching { api.saveFirebaseServiceAccount(data) }
                    .onSuccess {
                        _pushConfiguration.value = PushConfigurationState(configured = it.configured, loading = false)
                        push.registerCurrent()
                    }
                    .onFailure { _pushConfiguration.value = _pushConfiguration.value.copy(saving = false) }
            } finally {
                actionGate.release()
            }
        }
    }

    fun createInvitation() {
        if (!actionGate.tryAcquire()) return
        _invitation.value = InvitationState(loading = true)
        viewModelScope.launch {
            try {
                runCatching { api.createPairingSession() }
                    .onSuccess { _invitation.value = InvitationState(uri = api.invitationUri(it)) }
                    .onFailure { _invitation.value = InvitationState(error = it.message) }
            } finally {
                actionGate.release()
            }
        }
    }

    fun clearInvitation() {
        _invitation.value = InvitationState()
    }

    fun refreshAccess() {
        val base = sessions.get()?.baseUrl ?: sessions.savedBase()
        val configured = base.isNotBlank() && cloudflareAccess.getFor(base) != null
        _access.value = _access.value.copy(configured = configured)
    }

    fun clearAccessError() {
        _access.value = _access.value.copy(error = null)
    }

    fun saveAccess(token: String) {
        if (_access.value.busy) return
        val base = sessions.get()?.baseUrl ?: sessions.savedBase()
        val trimmed = token.trim()
        if (base.isBlank()) {
            _access.value = _access.value.copy(error = context.getString(R.string.cloudflare_access_invalid_token))
            return
        }
        if (CloudflareAccess.parseServiceToken(trimmed) == null) {
            _access.value = _access.value.copy(error = context.getString(R.string.cloudflare_access_invalid_token))
            return
        }
        _access.value = _access.value.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                runCatching { api.authStatus(base, sessions.savedFingerprint(base), CloudflareAccess(base, trimmed)) }
                    .onSuccess {
                        cloudflareAccess.save(base, trimmed)
                        _access.value = CloudflareAccessState(configured = true)
                        api.notify(context.getString(R.string.cloudflare_access_saved), true)
                    }
                    .onFailure { error ->
                        _access.value = _access.value.copy(busy = false, error = error.message)
                    }
            } finally {
                if (_access.value.busy) _access.value = _access.value.copy(busy = false)
            }
        }
    }

    fun testAccess() {
        if (_access.value.busy) return
        val base = sessions.get()?.baseUrl ?: sessions.savedBase()
        val saved = base.takeIf { it.isNotBlank() }?.let(cloudflareAccess::getFor)
        if (saved == null) {
            _access.value = _access.value.copy(error = context.getString(R.string.cloudflare_access_not_configured))
            return
        }
        _access.value = _access.value.copy(busy = true, error = null)
        viewModelScope.launch {
            try {
                runCatching { api.authStatus(base, sessions.savedFingerprint(base), saved) }
                    .onSuccess {
                        _access.value = _access.value.copy(busy = false, configured = true)
                        api.notify(context.getString(R.string.cloudflare_access_accepted), true)
                    }
                    .onFailure { error ->
                        _access.value = _access.value.copy(busy = false, error = error.message)
                    }
            } finally {
                if (_access.value.busy) _access.value = _access.value.copy(busy = false)
            }
        }
    }

    fun removeAccess() {
        cloudflareAccess.clear()
        _access.value = CloudflareAccessState(configured = false)
        api.notify(context.getString(R.string.cloudflare_access_removed), true)
    }

    fun saveRetention(value: RetentionSettings, onSuccess: () -> Unit) {
        if (!actionGate.tryAcquire()) return
        _retention.value = _retention.value.copy(saving = true)
        viewModelScope.launch {
            try {
                runCatching { api.updateRetention(value) }
                    .onSuccess {
                        _retention.value = RetentionState(value = it, loading = false)
                        onSuccess()
                    }
                    .onFailure { _retention.value = _retention.value.copy(saving = false) }
            } finally {
                actionGate.release()
            }
        }
    }
}
