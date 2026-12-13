package com.ferforastieri.valky.feature.settings

import android.Manifest
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import com.ferforastieri.valky.MainViewModel
import com.ferforastieri.valky.R
import com.ferforastieri.valky.BuildConfig
import com.ferforastieri.valky.core.alarm.AlarmNotifier
import com.ferforastieri.valky.core.design.ColorTokens
import com.ferforastieri.valky.core.design.ValkyBottomSheet
import com.ferforastieri.valky.core.model.FeatureSettings
import com.ferforastieri.valky.core.model.RetentionSettings
import com.google.zxing.BarcodeFormat
import com.journeyapps.barcodescanner.BarcodeEncoder
import com.composables.icons.lucide.AlarmClock
import com.composables.icons.lucide.Battery
import com.composables.icons.lucide.Bell
import com.composables.icons.lucide.BellRing
import com.composables.icons.lucide.BellOff
import com.composables.icons.lucide.Camera
import com.composables.icons.lucide.ChevronRight
import com.composables.icons.lucide.Database
import com.composables.icons.lucide.Languages
import com.composables.icons.lucide.Lucide
import com.composables.icons.lucide.Moon
import com.composables.icons.lucide.MapPin
import com.composables.icons.lucide.ShieldCheck
import com.composables.icons.lucide.SlidersHorizontal
import com.composables.icons.lucide.Smartphone
import com.composables.icons.lucide.Sun
import com.composables.icons.lucide.UserPlus
import com.ferforastieri.valky.feature.people.LocationTrackingService
import androidx.compose.foundation.shape.CircleShape
import com.ferforastieri.valky.core.design.SkeletonList
import com.ferforastieri.valky.core.design.SkeletonQr
import com.ferforastieri.valky.core.design.ValkySkeleton

@Composable
fun SettingsScreen(main: MainViewModel, viewModel: SettingsViewModel = hiltViewModel()) {
    val context = LocalContext.current
    val manager = context.getSystemService(NotificationManager::class.java)
    var permissionRefresh by remember { mutableIntStateOf(0) }
    val theme by main.theme.collectAsStateWithLifecycle()
    val language by main.language.collectAsStateWithLifecycle()
    val admin by main.admin.collectAsStateWithLifecycle()
    val invitation by viewModel.invitation.collectAsStateWithLifecycle()
    val retention by viewModel.retention.collectAsStateWithLifecycle()
    val pushConfiguration by viewModel.pushConfiguration.collectAsStateWithLifecycle()
    val access by viewModel.access.collectAsStateWithLifecycle()
    val featureSettings by viewModel.features.collectAsStateWithLifecycle()
    val featureControls by viewModel.controls.collectAsStateWithLifecycle()
    val me by viewModel.me.collectAsStateWithLifecycle()
    val locationEnabled = featureSettings?.effective?.location == true
    val batteryUnrestricted = context.getSystemService(android.os.PowerManager::class.java)
        .isIgnoringBatteryOptimizations(context.packageName)
    var showUsers by remember { mutableStateOf(false) }
    val managedUsers by viewModel.users.collectAsStateWithLifecycle()
    val usersError by viewModel.usersError.collectAsStateWithLifecycle()
    val usersBusy by viewModel.usersBusy.collectAsStateWithLifecycle()
    var showInvitation by remember { mutableStateOf(false) }
    var showPermissions by remember { mutableStateOf(false) }
    var showLanguage by remember { mutableStateOf(false) }
    var showTheme by remember { mutableStateOf(false) }
    var showRetention by remember { mutableStateOf(false) }
    var showAccess by remember { mutableStateOf(false) }
    var showControls by remember { mutableStateOf(false) }
    val notificationRequest = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        permissionRefresh++
    }
    val backgroundLocationRequest = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permissionRefresh++ }
    val foregroundLocationRequest = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permissionRefresh++ }
    val firebaseAccountPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val data = uri?.let { runCatching { context.contentResolver.openInputStream(it)?.use { input -> input.readBytes() } }.getOrNull() }
            ?: return@rememberLauncherForActivityResult
        viewModel.saveFirebaseServiceAccount(data)
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        permissionRefresh++
        manager.getNotificationChannel(AlarmNotifier.ALARMS)?.let { channel ->
            channel.setBypassDnd(manager.isNotificationPolicyAccessGranted)
            manager.createNotificationChannel(channel)
        }
    }
    @Suppress("UNUSED_EXPRESSION")
    permissionRefresh

    val notificationsAllowed = Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    val fullScreenAllowed = Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()
    val dndAllowed = manager.isNotificationPolicyAccessGranted
    val foregroundLocationAllowed = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    val backgroundLocationAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
    val locationAllowed = foregroundLocationAllowed && backgroundLocationAllowed

    fun configureLocation() {
        when {
            !foregroundLocationAllowed -> foregroundLocationRequest.launch(Manifest.permission.ACCESS_FINE_LOCATION)
            Build.VERSION.SDK_INT == Build.VERSION_CODES.Q && !backgroundLocationAllowed -> backgroundLocationRequest.launch(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !backgroundLocationAllowed -> context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(android.net.Uri.parse("package:${context.packageName}")))
            else -> if (locationEnabled) LocationTrackingService.start(context)
        }
    }

    val permissionList = permissionEntries(
        notificationsAllowed = notificationsAllowed,
        fullScreenAllowed = fullScreenAllowed,
        dndAllowed = dndAllowed,
        locationAllowed = locationAllowed,
        locationEnabled = locationEnabled,
        firebaseConfigured = pushConfiguration.configured,
        batteryUnrestricted = batteryUnrestricted,
        onNotifications = {
            if (Build.VERSION.SDK_INT >= 33 && !notificationsAllowed) {
                notificationRequest.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                context.startActivity(
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
                )
            }
        },
        onFullScreen = {
            if (Build.VERSION.SDK_INT >= 34) context.startActivity(
                Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
                    .setData(android.net.Uri.parse("package:${context.packageName}")),
            )
        },
        onDnd = { context.startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)) },
        onLocation = ::configureLocation,
        onFirebase = { firebaseAccountPicker.launch(arrayOf("application/json", "text/json")) },
        onBattery = { requestIgnoreBatteryOptimizations(context) },
    )
    SettingsContent(
        admin = admin,
        permissionsReady = permissionList.count { it.allowed },
        permissionsTotal = permissionList.size,
        language = language,
        theme = theme,
        retention = retention.value,
        onUsers = { showUsers = true; viewModel.refreshUsers() },
        onInvite = { showInvitation = true },
        onPermissions = { showPermissions = true },
        onLanguage = { showLanguage = true },
        onTheme = { showTheme = true },
        onRetention = { showRetention = true },
        accessConfigured = access.configured,
        onAccess = {
            viewModel.clearAccessError()
            showAccess = true
        },
        onControls = {
            showControls = true
            viewModel.refreshFeatures()
        },
        onSignOut = main::signOut,
    )
    if (showUsers && admin) UserManagementSheet(managedUsers, usersError, usersBusy, { viewModel.saveUser(it) }, { viewModel.saveUser(it, true) }, { showUsers = false })
    if (showInvitation) {
        InvitationDialog(
            state = invitation,
            onCreate = viewModel::createInvitation,
            onDismiss = {
                showInvitation = false
                viewModel.clearInvitation()
            },
        )
    }
    if (showLanguage) {
        LanguageSheet(
            current = language,
            onSelect = { selected ->
                main.setLanguage(selected)
                AppCompatDelegate.setApplicationLocales(
                    LocaleListCompat.forLanguageTags(if (selected == "system") "" else selected),
                )
                showLanguage = false
            },
            onDismiss = { showLanguage = false },
        )
    }
    if (showPermissions) {
        PermissionsSheet(entries = permissionList, onDismiss = { showPermissions = false })
    }
    if (showTheme) {
        ThemeSheet(
            current = theme,
            onSelect = { selected ->
                main.setTheme(selected)
                showTheme = false
            },
            onDismiss = { showTheme = false },
        )
    }
    if (showRetention) {
        RetentionSheet(
            current = retention.value,
            saving = retention.saving,
            onSave = { value -> viewModel.saveRetention(value) { showRetention = false } },
            onDismiss = { if (!retention.saving) showRetention = false },
        )
    }
    if (showAccess) {
        CloudflareAccessSheet(
            configured = access.configured,
            busy = access.busy,
            error = access.error,
            onSave = viewModel::saveAccess,
            onTest = viewModel::testAccess,
            onRemove = viewModel::removeAccess,
            onDismiss = { if (!access.busy) showAccess = false },
        )
    }
    if (showControls && !admin) {
        FeatureControlsSheet(
            settings = featureSettings,
            notifyCamera = featureSettings?.notifications != false && (me?.notifyCamera ?: true),
            notifyLocation = featureSettings?.notifications != false && (me?.notifyLocation ?: true),
            loading = featureControls.loading,
            saving = featureControls.saving,
            error = featureControls.error,
            onToggle = viewModel::setFeature,
            onNotificationToggle = viewModel::setNotificationOption,
            onRetry = viewModel::refreshFeatures,
            onDismiss = { if (!featureControls.saving) showControls = false },
        )
    }
}

@Composable
fun SettingsContent(
    admin: Boolean,
    permissionsReady: Int,
    permissionsTotal: Int,
    language: String,
    theme: String,
    retention: RetentionSettings = RetentionSettings(),
    version: String = BuildConfig.VERSION_NAME,
    onUsers: () -> Unit = {},
    onInvite: () -> Unit = {},
    onPermissions: () -> Unit = {},
    onLanguage: () -> Unit = {},
    onTheme: () -> Unit = {},
    onRetention: () -> Unit = {},
    accessConfigured: Boolean = false,
    onAccess: () -> Unit = {},
    onControls: () -> Unit = {},
    onSignOut: () -> Unit = {},
) {
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (admin) {
            SettingsCard(Lucide.UserPlus, "Gerenciar usuários", "Perfis, administradores e acesso ao sistema", onClick = onUsers)
            SettingsCard(
                Lucide.UserPlus,
                stringResource(R.string.invite_device),
                stringResource(R.string.invite_device_body),
            ) { onInvite() }
        }
        SettingsCard(
            Lucide.ShieldCheck,
            stringResource(R.string.permissions),
            stringResource(R.string.permissions_summary, permissionsReady, permissionsTotal),
        ) { onPermissions() }
        if (!admin) {
            SettingsCard(
                Lucide.SlidersHorizontal,
                stringResource(R.string.feature_controls),
                stringResource(R.string.feature_controls_summary),
                onClick = onControls,
            )
        }
        SettingsCard(
            Lucide.ShieldCheck,
            stringResource(R.string.cloudflare_access),
            if (accessConfigured) stringResource(R.string.cloudflare_access_configured)
            else stringResource(R.string.cloudflare_access_not_configured),
            onClick = onAccess,
        )
        SettingsCard(Lucide.Languages, stringResource(R.string.language), languageLabel(language), onClick = onLanguage)
        SettingsCard(Lucide.Moon, stringResource(R.string.theme), themeLabel(theme), onClick = onTheme)
        if (admin) {
            SettingsCard(
                Lucide.Database,
                stringResource(R.string.media_retention),
                stringResource(R.string.retention_summary, retention.maxAgeDays, retention.maxStorageGB),
                onClick = onRetention,
            )
        }
        Spacer(Modifier.height(8.dp))
        OutlinedButton(onSignOut, Modifier.fillMaxWidth()) { Text(stringResource(R.string.disconnect_phone)) }
        Column(
            Modifier.align(Alignment.CenterHorizontally),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                stringResource(R.string.app_version, version),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                stringResource(R.string.copyright_owner),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun FeatureControlsSheet(
    settings: FeatureSettings?,
    notifyCamera: Boolean,
    notifyLocation: Boolean,
    loading: Boolean,
    saving: Boolean,
    error: String?,
    onToggle: (String, Boolean) -> Unit,
    onNotificationToggle: (String, Boolean) -> Unit,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
) {
    ValkyBottomSheet(
        title = stringResource(R.string.feature_controls),
        onDismiss = onDismiss,
        dismissEnabled = !saving,
    ) {
        FeatureControlsContent(
            settings = settings,
            notifyCamera = notifyCamera,
            notifyLocation = notifyLocation,
            loading = loading,
            saving = saving,
            error = error,
            onToggle = onToggle,
            onNotificationToggle = onNotificationToggle,
            onRetry = onRetry,
        )
    }
}

@Composable
internal fun FeatureControlsContent(
    settings: FeatureSettings?,
    notifyCamera: Boolean,
    notifyLocation: Boolean,
    loading: Boolean,
    saving: Boolean,
    error: String?,
    onToggle: (String, Boolean) -> Unit,
    onNotificationToggle: (String, Boolean) -> Unit,
    onRetry: () -> Unit,
) {
    if (settings == null) {
        if (loading) {
            LinearProgressIndicator(Modifier.fillMaxWidth())
            Spacer(Modifier.height(12.dp))
            Text(stringResource(R.string.feature_loading), color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else {
            Text(stringResource(R.string.feature_load_error), color = MaterialTheme.colorScheme.error)
            Spacer(Modifier.height(12.dp))
            Button(onClick = onRetry) { Text(stringResource(R.string.feature_retry)) }
        }
        return
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FeatureSection(stringResource(R.string.feature_personal_section))
        FeatureControlRow(
            Lucide.MapPin,
            stringResource(R.string.feature_location),
            settings.location,
            stringResource(R.string.feature_location_hint),
            !saving,
        ) { onToggle("location", it) }
        FeatureControlRow(
            Lucide.Bell,
            stringResource(R.string.feature_notifications),
            settings.notifications,
            stringResource(R.string.feature_notifications_hint),
            !saving,
        ) { onToggle("notifications", it) }
        FeatureControlRow(
            Lucide.Camera,
            stringResource(R.string.feature_camera_alerts),
            settings.notifications && notifyCamera,
            stringResource(R.string.feature_camera_alerts_hint),
            !saving && settings.notifications,
            nested = true,
        ) { if (settings.notifications) onNotificationToggle("camera", it) }
        FeatureControlRow(
            Lucide.BellRing,
            stringResource(R.string.feature_location_alerts),
            settings.notifications && notifyLocation,
            stringResource(R.string.feature_location_alerts_hint),
            !saving && settings.notifications,
            nested = true,
        ) { if (settings.notifications) onNotificationToggle("location", it) }
        FeatureControlRow(
            Lucide.AlarmClock,
            stringResource(R.string.feature_alerts),
            settings.alerts,
            stringResource(R.string.feature_alerts_hint),
            !saving,
        ) { onToggle("alerts", it) }
    }
    if (error != null) {
        Spacer(Modifier.height(10.dp))
        Text(error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        TextButton(onClick = onRetry, enabled = !saving) { Text(stringResource(R.string.feature_retry)) }
    }
    if (saving) {
        Spacer(Modifier.height(8.dp))
        Text(stringResource(R.string.feature_saving), color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun FeatureSection(title: String) {
    Text(
        title,
        modifier = Modifier.padding(top = 6.dp),
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun FeatureControlRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    checked: Boolean,
    hint: String,
    enabled: Boolean,
    nested: Boolean = false,
    onCheckedChange: (Boolean) -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val compact = maxWidth < 340.dp
            val inset = if (compact) 12.dp else 16.dp
            Row(
                Modifier.fillMaxWidth().padding(horizontal = inset, vertical = 12.dp)
                    .padding(start = if (nested) 16.dp else 0.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 12.dp),
            ) {
                Surface(shape = MaterialTheme.shapes.small, color = ColorTokens.BrandTile) {
                    Icon(icon, null, Modifier.padding(if (compact) 6.dp else 10.dp).size(20.dp), tint = ColorTokens.OnBrandTile)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
                    Text(hint, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(checked = checked, onCheckedChange = onCheckedChange, enabled = enabled)
            }
        }
    }
}

@Composable
fun CloudflareAccessSheet(
    configured: Boolean,
    busy: Boolean,
    error: String?,
    onSave: (String) -> Unit,
    onTest: () -> Unit,
    onRemove: () -> Unit,
    onDismiss: () -> Unit,
) {
    var token by remember { mutableStateOf("") }
    LaunchedEffect(configured) { if (configured) token = "" }
    ValkyBottomSheet(
        title = stringResource(R.string.cloudflare_access),
        onDismiss = onDismiss,
        dismissEnabled = !busy,
        actions = {
            TextButton(onDismiss, enabled = !busy) { Text(stringResource(R.string.cancel)) }
            if (configured) {
                TextButton(onRemove, enabled = !busy) { Text(stringResource(R.string.cloudflare_access_remove)) }
            }
            Button(onClick = { onSave(token) }, enabled = !busy && token.isNotBlank()) {
                Text(stringResource(R.string.cloudflare_access_save))
            }
        },
    ) {
        Text(
            stringResource(R.string.cloudflare_access_description),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (configured) {
            Spacer(Modifier.height(8.dp))
            Text(
                stringResource(R.string.cloudflare_access_configured_hint),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.height(16.dp))
        OutlinedTextField(
            value = token,
            onValueChange = { token = it },
            label = { Text(stringResource(R.string.cloudflare_access_token)) },
            placeholder = { Text(stringResource(R.string.cloudflare_access_token_placeholder)) },
            singleLine = false,
            maxLines = 3,
            visualTransformation = PasswordVisualTransformation(),
            isError = error != null,
            supportingText = error?.let { message -> { Text(message) } },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(12.dp))
        if (configured) {
            OutlinedButton(onClick = onTest, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.cloudflare_access_test))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RetentionSheet(
    current: RetentionSettings,
    saving: Boolean = false,
    onSave: (RetentionSettings) -> Unit = {},
    onDismiss: () -> Unit = {},
) {
    var days by remember(current) { mutableIntStateOf(current.maxAgeDays) }
    var storage by remember(current) { mutableLongStateOf(current.maxStorageGB) }
    ValkyBottomSheet(
        title = stringResource(R.string.media_retention),
        onDismiss = onDismiss,
        dismissEnabled = !saving,
        actions = {
            TextButton(onDismiss, enabled = !saving) { Text(stringResource(R.string.cancel)) }
            Button(onClick = { onSave(RetentionSettings(days, storage)) }, enabled = !saving) {
                Text(stringResource(R.string.save))
            }
        },
    ) {
        Text(
            stringResource(R.string.retention_description),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(18.dp))
        Text(stringResource(R.string.retention_days), fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(6.dp))
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            listOf(1, 3, 7, 14, 30).forEach { option ->
                FilterChip(
                    selected = days == option,
                    onClick = { days = option },
                    label = { Text(pluralStringResource(R.plurals.days_value, option, option)) },
                )
            }
        }
        Spacer(Modifier.height(16.dp))
        Text(stringResource(R.string.retention_storage), fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(6.dp))
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            listOf(1L, 2L, 5L, 10L, 20L).forEach { option ->
                FilterChip(
                    selected = storage == option,
                    onClick = { storage = option },
                    label = { Text("$option GB") },
                )
            }
        }
    }
}

@Composable
internal fun PermissionsSheet(
    entries: List<PermissionEntry>,
    onDismiss: () -> Unit = {},
) {
    ValkyBottomSheet(
        title = stringResource(R.string.permissions),
        onDismiss = onDismiss,
    ) {
        Text(
            stringResource(R.string.alert_readiness_body),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyMedium,
        )
        Spacer(Modifier.height(16.dp))
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            entries.forEach { entry ->
                PermissionOption(
                    icon = entry.icon,
                    title = entry.title,
                    status = entry.status,
                    allowed = entry.allowed,
                    onClick = entry.onClick,
                )
            }
        }
    }
}

/** Um acesso da lista: o cartão e a folha usam exatamente esta lista. */
internal data class PermissionEntry(
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val title: String,
    val status: String,
    val allowed: Boolean,
    val onClick: () -> Unit,
)

@Composable
private fun permissionEntries(
    notificationsAllowed: Boolean,
    fullScreenAllowed: Boolean,
    dndAllowed: Boolean,
    locationAllowed: Boolean,
    locationEnabled: Boolean,
    firebaseConfigured: Boolean,
    batteryUnrestricted: Boolean,
    onNotifications: () -> Unit,
    onFullScreen: () -> Unit,
    onDnd: () -> Unit,
    onLocation: () -> Unit,
    onFirebase: () -> Unit,
    onBattery: () -> Unit,
): List<PermissionEntry> = buildList {
    add(PermissionEntry(Lucide.Bell, stringResource(R.string.notification_permission), stringResource(if (notificationsAllowed) R.string.permission_allowed else R.string.permission_required), notificationsAllowed, onNotifications))
    add(PermissionEntry(Lucide.AlarmClock, stringResource(R.string.full_screen_alarms), stringResource(if (fullScreenAllowed) R.string.permission_allowed else R.string.permission_required), fullScreenAllowed, onFullScreen))
    if (locationEnabled) {
        add(PermissionEntry(Lucide.MapPin, stringResource(R.string.permission_location), stringResource(if (locationAllowed) R.string.permission_allowed else R.string.permission_location_needed), locationAllowed, onLocation))
    }
    add(PermissionEntry(Lucide.BellRing, stringResource(R.string.firebase_service_account), stringResource(if (firebaseConfigured) R.string.permission_allowed else R.string.permission_required), firebaseConfigured, onFirebase))
    add(PermissionEntry(Lucide.Battery, stringResource(R.string.battery_optimization), stringResource(if (batteryUnrestricted) R.string.permission_allowed else R.string.permission_required), batteryUnrestricted, onBattery))
    add(PermissionEntry(Lucide.BellOff, stringResource(R.string.do_not_disturb_access), stringResource(if (dndAllowed) R.string.permission_allowed else R.string.permission_optional), dndAllowed, onDnd))
}

@Composable
private fun PermissionOption(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    status: String,
    allowed: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = if (allowed) MaterialTheme.colorScheme.secondary.copy(alpha = .14f)
        else MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Surface(shape = MaterialTheme.shapes.small, color = ColorTokens.BrandTile) {
                Icon(icon, null, Modifier.padding(9.dp).size(21.dp), tint = ColorTokens.OnBrandTile)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(title, fontWeight = FontWeight.Medium)
                Text(status, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Icon(Lucide.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun InvitationDialog(state: InvitationState, onCreate: () -> Unit, onDismiss: () -> Unit) {
    LaunchedEffect(Unit) { onCreate() }
    val bitmap = remember(state.uri) {
        state.uri?.let { runCatching { BarcodeEncoder().encodeBitmap(it, BarcodeFormat.QR_CODE, 720, 720) }.getOrNull() }
    }
    ValkyBottomSheet(
        title = stringResource(R.string.invite_title),
        onDismiss = onDismiss,
        actions = {
            TextButton(onCreate, enabled = !state.loading) { Text(stringResource(R.string.generate_again)) }
            Button(onDismiss) { Text(stringResource(R.string.close)) }
        },
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            when {
                state.loading -> SkeletonQr()
                bitmap != null -> {
                    Image(
                        bitmap.asImageBitmap(),
                        contentDescription = stringResource(R.string.invite_title),
                        modifier = Modifier.fillMaxWidth().background(Color.White, MaterialTheme.shapes.medium).padding(12.dp),
                    )
                    Text(stringResource(R.string.invite_expires), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                state.error != null -> Unit
            }
        }
    }
}

@Composable
fun LanguageSheet(current: String, onSelect: (String) -> Unit, onDismiss: () -> Unit) {
    ValkyBottomSheet(
        title = stringResource(R.string.choose_language),
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            LanguageOption("system", stringResource(R.string.system_default), current, onSelect)
            LanguageOption("pt-BR", stringResource(R.string.portuguese_brazil), current, onSelect)
            LanguageOption("en", stringResource(R.string.english), current, onSelect)
        }
    }
}

@Composable
fun ThemeSheet(current: String, onSelect: (String) -> Unit, onDismiss: () -> Unit) {
    ValkyBottomSheet(
        title = stringResource(R.string.choose_theme),
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ThemeOption("system", stringResource(R.string.system_default), Lucide.Smartphone, current, onSelect)
            ThemeOption("light", stringResource(R.string.light_theme), Lucide.Sun, current, onSelect)
            ThemeOption("dark", stringResource(R.string.dark_theme), Lucide.Moon, current, onSelect)
        }
    }
}

@Composable
private fun ThemeOption(value: String, label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, current: String, onSelect: (String) -> Unit) {
    Surface(
        onClick = { onSelect(value) },
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = if (current == value) MaterialTheme.colorScheme.secondary.copy(alpha = .16f)
        else MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Surface(shape = MaterialTheme.shapes.small, color = ColorTokens.BrandTile) {
                Icon(icon, null, Modifier.padding(8.dp).size(20.dp), tint = ColorTokens.OnBrandTile)
            }
            Spacer(Modifier.width(10.dp))
            Text(label, Modifier.weight(1f), fontWeight = if (current == value) FontWeight.SemiBold else FontWeight.Normal)
            RadioButton(selected = current == value, onClick = { onSelect(value) })
        }
    }
}

@Composable
private fun LanguageOption(value: String, label: String, current: String, onSelect: (String) -> Unit) {
    Surface(
        onClick = { onSelect(value) },
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = if (current == value) MaterialTheme.colorScheme.secondary.copy(alpha = .16f)
        else MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        Row(
            Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            RadioButton(selected = current == value, onClick = { onSelect(value) })
            Spacer(Modifier.width(8.dp))
            Text(label, fontWeight = if (current == value) FontWeight.SemiBold else FontWeight.Normal)
        }
    }
}

@Composable
private fun themeLabel(value: String) = when (value) {
    "light" -> stringResource(R.string.light_theme)
    "dark" -> stringResource(R.string.dark_theme)
    else -> stringResource(R.string.system_default)
}

@Composable
private fun languageLabel(value: String) = when (value) {
    "pt-BR" -> "Português (Brasil)"
    "en" -> "English"
    else -> stringResource(R.string.system_default)
}

@Composable
private fun SettingsCard(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    Card(onClick = onClick, modifier = Modifier.fillMaxWidth(), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), elevation = CardDefaults.cardElevation(defaultElevation = 4.dp)) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Surface(shape = MaterialTheme.shapes.small, color = ColorTokens.BrandTile, shadowElevation = 3.dp) {
                Icon(icon, null, Modifier.padding(10.dp), tint = ColorTokens.OnBrandTile)
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(title, fontWeight = FontWeight.Medium)
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Icon(Lucide.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
