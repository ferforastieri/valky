package com.ferforastieri.valky.feature.settings

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.ferforastieri.valky.core.design.ValkyBottomSheet
import com.ferforastieri.valky.core.model.ManagedUser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import androidx.compose.foundation.shape.CircleShape
import com.ferforastieri.valky.core.design.SkeletonList
import com.ferforastieri.valky.core.design.ValkySkeleton
import com.ferforastieri.valky.R

@Composable
fun UserManagementSheet(users: List<ManagedUser>, error: String?, busy: Boolean, onSave: (ManagedUser)->Unit, onRemove: (ManagedUser)->Unit, onDismiss: ()->Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    var avatarEdits by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var photoTarget by remember { mutableStateOf<String?>(null) }
    val imagePicker = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()) { uri ->
        val target = photoTarget
        if (uri != null && target != null) scope.launch {
            val encoded = withContext(Dispatchers.Default) {
                com.ferforastieri.valky.core.design.encodeProfileAvatar(context, uri)
            }
            if (encoded != null) avatarEdits = avatarEdits + (target to encoded)
        }
    }
    var editing by remember { mutableStateOf<String?>(null) }
    var removing by remember { mutableStateOf<ManagedUser?>(null) }
    ValkyBottomSheet(scrollContent = false, title = "Gerenciar usuários", onDismiss = onDismiss, dismissEnabled = !busy) {
        Column(Modifier.fillMaxWidth().heightIn(max = 560.dp).imePadding().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Escolha uma pessoa para editar o perfil e as permissões de acesso.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            error?.let { /* errors surface as a toast */ }
            users.forEach { user -> key(user.id) {
                var username by remember(user) { mutableStateOf(user.username) }
                var password by remember(user) { mutableStateOf("") }
                var viewRules by remember(user) { mutableStateOf(user.viewRules) }
                var editRules by remember(user) { mutableStateOf(user.editRules) }
                var name by remember(user) { mutableStateOf(user.name) }
                var enabled by remember(user) { mutableStateOf(user.enabled) }
                var admin by remember(user) { mutableStateOf(user.admin) }
                var notifyCamera by remember(user) { mutableStateOf(user.notifyCamera) }
                var notifyLocation by remember(user) { mutableStateOf(user.notifyLocation) }
                var lights by remember(user) { mutableStateOf(if (user.admin) true else user.lights) }
                var tv by remember(user) { mutableStateOf(if (user.admin) true else user.tv) }
                var camera by remember(user) { mutableStateOf(if (user.admin) true else user.camera) }
                var location by remember(user) { mutableStateOf(if (user.admin) true else user.location) }
                var notifications by remember(user) { mutableStateOf(if (user.admin) true else user.notifications) }
                var alerts by remember(user) { mutableStateOf(if (user.admin) true else user.alerts) }
                val expanded = editing == user.id
                OutlinedCard(Modifier.fillMaxWidth(), colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            com.ferforastieri.valky.core.design.ProfileAvatar(avatarEdits[user.id] ?: user.avatarData, user.name, Modifier.size(44.dp))
                            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                                Text(user.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                Text("${if (user.admin) "Administrador" else "Membro"} · ${if (user.enabled) "Ativo" else "Desativado"}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text("${user.devices} dispositivo(s)", style = MaterialTheme.typography.labelSmall)
                            }
                            TextButton({ editing = if (expanded) null else user.id }, enabled = !busy) { Text(if (expanded) "Fechar" else "Editar") }
                        }
                        if (expanded) {
                            HorizontalDivider()
                            OutlinedTextField(name, { name = it }, label = { Text("Nome da pessoa") }, singleLine = true, enabled = !busy, modifier = Modifier.fillMaxWidth())
                            OutlinedButton({ photoTarget = user.id; imagePicker.launch("image/*") }, enabled = !busy) { Text("Alterar foto") }
                            UserAccessOption("Acesso ao sistema", "Ao desativar, os dispositivos desta pessoa perdem o acesso.", enabled, !busy) { enabled = it }
                            UserAccessOption("Visualizar regras", "Pode consultar as regras das câmeras.", admin || viewRules, !busy && !admin) { viewRules = it; if (!it) editRules = false }
                            UserAccessOption("Editar regras", "Pode criar, alterar, remover e escolher quem recebe alertas.", admin || editRules, !busy && !admin && viewRules) { editRules = it }
                            UserAccessOption("Administrador", "Pode gerenciar usuários e configurações do sistema.", admin, !busy) {
                                admin = it
                                if (it) {
                                    lights = true; tv = true; camera = true
                                    location = true; notifications = true; alerts = true
                                }
                            }
                            HorizontalDivider()
                            UserFeatureControls(
                                admin = admin,
                                busy = busy,
                                lights = lights,
                                tv = tv,
                                camera = camera,
                                location = location,
                                notifications = notifications,
                                alerts = alerts,
                                notifyCamera = notifyCamera,
                                notifyLocation = notifyLocation,
                                onLights = { lights = it },
                                onTv = { tv = it },
                                onCamera = { camera = it },
                                onLocation = { location = it },
                                onNotifications = {
                                    notifications = it
                                    if (!it) { notifyCamera = false; notifyLocation = false }
                                },
                                onNotifyCamera = { notifyCamera = it },
                                onNotifyLocation = { notifyLocation = it },
                                onAlerts = { alerts = it },
                            )
                            HorizontalDivider()
                            Text(if (user.credentialsConfigured) "Redefinir acesso" else "Configurar acesso", style = MaterialTheme.typography.titleSmall)
                            com.ferforastieri.valky.feature.onboarding.UsernameField(username, { username = it }, !busy)
                            com.ferforastieri.valky.feature.onboarding.PasswordField(password, { password = it }, "Nova senha (opcional)", !busy)
                            Text("Preencha a senha para definir as credenciais. Isso encerra as sessões desta pessoa; ela deverá entrar novamente.", style = MaterialTheme.typography.bodySmall)
                            com.ferforastieri.valky.core.design.AdaptiveRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                TextButton({ removing = user }, enabled = !busy) { Text("Remover pessoa", color = MaterialTheme.colorScheme.error) }
                                Button({ onSave(user.copy(name = name.trim(), enabled = enabled, admin = admin, viewRules = viewRules, editRules = editRules, notifyCamera = notifyCamera, notifyLocation = notifyLocation, lights = lights, tv = tv, camera = camera, location = location, notifications = notifications, alerts = alerts, avatarData = avatarEdits[user.id] ?: user.avatarData, username = username.trim(), password = password)); password = "" }, enabled = !busy && name.isNotBlank() && (password.isEmpty() || username.isNotBlank() && password.toByteArray().size in 12..72)) {
                                    Text("Salvar alterações")
                                }
                            }
                        }
                    }
                }
            } }
            Spacer(Modifier.height(8.dp))
        }
    }
    removing?.let { user -> AlertDialog(onDismissRequest = { removing = null }, title = { Text("Remover ${user.name}?") }, text = { Text("O perfil será removido e os dispositivos desta pessoa perderão o acesso ao sistema.") }, confirmButton = { TextButton({ onRemove(user); removing = null }, enabled = !busy) { Text("Remover", color = MaterialTheme.colorScheme.error) } }, dismissButton = { TextButton({ removing = null }) { Text("Cancelar") } }) }
}

@Composable
internal fun UserFeatureControls(
    admin: Boolean,
    busy: Boolean,
    lights: Boolean,
    tv: Boolean,
    camera: Boolean,
    location: Boolean,
    notifications: Boolean,
    alerts: Boolean,
    notifyCamera: Boolean,
    notifyLocation: Boolean,
    onLights: (Boolean) -> Unit,
    onTv: (Boolean) -> Unit,
    onCamera: (Boolean) -> Unit,
    onLocation: (Boolean) -> Unit,
    onNotifications: (Boolean) -> Unit,
    onNotifyCamera: (Boolean) -> Unit,
    onNotifyLocation: (Boolean) -> Unit,
    onAlerts: (Boolean) -> Unit,
) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(stringResource(R.string.people_features_section), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
        Text(
            stringResource(if (admin) R.string.people_features_admin_hint else R.string.people_features_hint),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(4.dp))
        UserAccessOption(stringResource(R.string.feature_lights), stringResource(R.string.feature_lights_hint), lights, !busy && !admin) { onLights(it) }
        UserAccessOption(stringResource(R.string.feature_tv), stringResource(R.string.feature_tv_hint), tv, !busy && !admin) { onTv(it) }
        UserAccessOption(stringResource(R.string.feature_camera), stringResource(R.string.feature_camera_hint), camera, !busy && !admin) { onCamera(it) }
        UserAccessOption(stringResource(R.string.feature_location), stringResource(R.string.feature_location_hint), location, !busy && !admin) { onLocation(it) }
        UserAccessOption(stringResource(R.string.feature_notifications), stringResource(R.string.feature_notifications_hint), notifications, !busy && !admin) { onNotifications(it) }
        UserAccessOption(
            stringResource(R.string.feature_camera_alerts),
            stringResource(R.string.feature_camera_alerts_hint),
            notifications && notifyCamera,
            !busy && notifications,
            Modifier.padding(start = 16.dp),
        ) { onNotifyCamera(it) }
        UserAccessOption(
            stringResource(R.string.feature_location_alerts),
            stringResource(R.string.feature_location_alerts_hint),
            notifications && notifyLocation,
            !busy && notifications,
            Modifier.padding(start = 16.dp),
        ) { onNotifyLocation(it) }
        UserAccessOption(stringResource(R.string.feature_alerts), stringResource(R.string.feature_alerts_hint), alerts, !busy && !admin) { onAlerts(it) }
    }
}

@Composable
private fun UserAccessOption(title: String, description: String, checked: Boolean, enabled: Boolean, modifier: Modifier = Modifier, onChange: (Boolean) -> Unit) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 12.dp).padding(vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            Text(description, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked, onChange, enabled = enabled)
    }
}
