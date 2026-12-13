@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
package com.ferforastieri.valky.navigation

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.clickable
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavBackStackEntry
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.ferforastieri.valky.MainViewModel
import com.ferforastieri.valky.R
import com.ferforastieri.valky.feature.cameras.CameraLiveScreen
import com.ferforastieri.valky.feature.cameras.CamerasScreen
import com.ferforastieri.valky.feature.devices.DevicesScreen
import com.ferforastieri.valky.feature.devices.RemoteControlScreen
import com.ferforastieri.valky.feature.lights.LightDetailScreen
import com.ferforastieri.valky.feature.lights.LightsScreen
import com.ferforastieri.valky.feature.events.EventDetailScreen
import com.ferforastieri.valky.feature.events.EventsScreen
import com.ferforastieri.valky.feature.onboarding.OnboardingScreen
import com.ferforastieri.valky.feature.people.PeopleScreen
import com.ferforastieri.valky.feature.people.PersonDetailScreen
import com.ferforastieri.valky.feature.profile.ProfileScreen
import com.ferforastieri.valky.feature.settings.SettingsScreen
import com.ferforastieri.valky.feature.settings.StartupAlertPermissions
import com.ferforastieri.valky.feature.settings.UpdateAvailableSheet
import com.ferforastieri.valky.core.design.FloatingDock
import com.ferforastieri.valky.core.design.ToastMessageHost
import com.ferforastieri.valky.core.design.ValkyTopBar
import com.ferforastieri.valky.feature.overview.OverviewScreen
import com.composables.icons.lucide.House
import com.composables.icons.lucide.Lucide
import com.composables.icons.lucide.Settings
import com.composables.icons.lucide.UserRound
import com.composables.icons.lucide.MapPin
import androidx.compose.runtime.rememberUpdatedState
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay

private data class Destination(val route: String, val label: Int, val icon: ImageVector)

/**
 * O que cada perfil pode abrir. Para o administrador tudo fica ligado; para o
 * membro vale o `effective` do backend, que já combina chave mestre e
 * preferência pessoal.
 */
internal data class ModuleAccess(
    val lights: Boolean,
    val tv: Boolean,
    val cameras: Boolean,
    val location: Boolean,
    val notifications: Boolean,
    val alerts: Boolean,
) {
    val devices: Boolean get() = lights || tv || cameras

    fun allows(route: String) = when (route) {
        "lights", "light/{id}" -> lights
        BRAND_ROUTE -> devices
        "cameras", "camera/{id}" -> cameras
        "remote/{id}" -> tv
        "people", "person/{id}" -> location
        "events", "event/{id}" -> notifications
        "overview", "profile", "settings" -> true
        else -> false
    }

    fun destination(route: String) = if (allows(route)) route else "overview"
}

internal fun moduleAccess(admin: Boolean, settings: com.ferforastieri.valky.core.model.FeatureSettings?): ModuleAccess {
    if (admin) return ModuleAccess(lights = true, tv = true, cameras = true, location = true, notifications = true, alerts = true)
    val effective = settings?.effective ?: return ModuleAccess(false, false, false, false, false, false)
    return ModuleAccess(
        lights = effective.lights,
        tv = effective.tv,
        cameras = effective.camera,
        location = effective.location,
        notifications = effective.notifications,
        alerts = effective.alerts,
    )
}

// A marca no meio leva aos dispositivos, a tela de uso mais frequente; a visão
// geral voltou a ter item próprio, no lugar que era da localização.
private const val BRAND_ROUTE = "devices"
private val destinations = listOf(
    Destination("overview", R.string.overview, Lucide.House),
    Destination("people", R.string.location_screen, Lucide.MapPin),
    Destination("profile", R.string.profile, Lucide.UserRound),
    Destination("settings", R.string.settings, Lucide.Settings),
)

@Composable
internal fun MemberDock(access: ModuleAccess, currentRoute: String?, open: (String) -> Unit) {
    val visible = destinations.filter { access.allows(it.route) }
    FloatingDock(
        items = visible.map { it.icon to stringResource(it.label) },
        selectedIndex = visible.indexOfFirst { it.route == currentRoute },
        onSelect = { open(visible[it].route) },
        brandSelected = currentRoute == BRAND_ROUTE,
        onBrand = if (access.devices) ({ open(BRAND_ROUTE) }) else null,
    )
}

@Composable
fun ValkyApp(main: MainViewModel) {
    val paired by main.paired.collectAsStateWithLifecycle()
    val actionBusy by main.actionBusy.collectAsStateWithLifecycle()
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
            if (!paired) {
                OnboardingScreen(main)
            } else {
                ConnectedValkyApp(main)
            }
            ToastMessageHost(
                notices = main.notices,
                modifier = Modifier.align(androidx.compose.ui.Alignment.TopCenter).padding(14.dp),
            )
            if (actionBusy) {
                Box(
                    Modifier
                        .matchParentSize()
                        .clickable(
                            interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                            indication = null,
                            onClick = {},
                        ),
                )
            }
        }
    }
}

@Composable
private fun ConnectedValkyApp(main: MainViewModel) {
    val nav = rememberNavController()
    val admin by main.admin.collectAsStateWithLifecycle()
    val featureSettings by main.features.collectAsStateWithLifecycle()
    val access by rememberUpdatedState(moduleAccess(admin, featureSettings))
    val ready by rememberUpdatedState(admin || featureSettings != null)
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                main.refreshNavigation()
                delay(30_000)
            }
        }
    }
    val eventsViewModel: com.ferforastieri.valky.feature.events.EventsViewModel = androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel()
    val events by eventsViewModel.events.collectAsStateWithLifecycle()
    val unreadNotifications = events.count { it.acknowledgedAt == null }
    val update by main.updateInfo.collectAsStateWithLifecycle()
    val updating by main.updating.collectAsStateWithLifecycle()
    val updateMessage by main.updateMessage.collectAsStateWithLifecycle()
    var updateDismissed by remember { mutableStateOf(false) }
    // The notice is dismissible but re-opens every time the app is opened.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        updateDismissed = false
        // Entrar no aplicativo já marca as notificações como vistas.
        eventsViewModel.markAllSeen()
    }
    if (admin || featureSettings != null) StartupAlertPermissions(locationEnabled = access.location)
    update?.takeIf { !updateDismissed }?.let { info ->
        UpdateAvailableSheet(
            version = info.latestVersion,
            serverUpdateAvailable = info.serverUpdateAvailable,
            apkUpdateAvailable = info.apkUpdateAvailable,
            admin = admin,
            updating = updating,
            message = updateMessage,
            onUpdate = { main.startUpdate() },
            onDismiss = { updateDismissed = true },
        )
    }
    val entry by nav.currentBackStackEntryAsState()
    val currentRoute = entry?.destination?.route
    val inDock = destinations.any { it.route == currentRoute && access.allows(it.route) }
    // Se a chave desligou um módulo enquanto ele estava aberto, volta para a
    // visão geral. O administrador nunca entra nessa lista.
    LaunchedEffect(currentRoute, access) {
        val route = currentRoute ?: return@LaunchedEffect
        val target = access.destination(route)
        if (target != route) nav.openTopLevel(target)
    }
    // A marca no meio é a entrada dos dispositivos: a tela não tem item na lista,
    // então precisa ser citada para continuar com barra e cabeçalho iguais às
    // outras (sem isto ela ficava sem a barra de navegação).
    val showBottomBar = currentRoute == BRAND_ROUTE || currentRoute == "overview" || inDock || currentRoute == "events" || currentRoute == "event/{id}" || currentRoute == "camera/{id}" || currentRoute == "lights" || currentRoute == "light/{id}" || currentRoute == "remote/{id}" || currentRoute == "person/{id}"
    // Notificações não têm item na barra, mas continuam com cabeçalho próprio.
    val showTopBar = currentRoute == BRAND_ROUTE || currentRoute == "overview" || inDock || currentRoute == "events" || currentRoute == "event/{id}" || currentRoute == "lights"
    val pendingEvent by main.pendingEvent.collectAsStateWithLifecycle()
    val pendingCamera by main.pendingCamera.collectAsStateWithLifecycle()
    val pendingSection by main.pendingSection.collectAsStateWithLifecycle()
    val refreshing by main.refreshing.collectAsStateWithLifecycle()
    LaunchedEffect(pendingEvent, access.notifications, ready) {
        if (!ready) return@LaunchedEffect
        pendingEvent?.let {
            if (access.notifications) nav.navigate("event/$it") { launchSingleTop = true }
            main.eventOpened()
        }
    }
    LaunchedEffect(pendingCamera, access.cameras, ready) {
        if (!ready) return@LaunchedEffect
        pendingCamera?.let {
            if (access.cameras) nav.navigate("camera/$it") { launchSingleTop = true }
            main.cameraOpened()
        }
    }
    // A home screen widget can send the user straight to lights or to a remote.
    LaunchedEffect(pendingSection, access, ready) {
        if (!ready) return@LaunchedEffect
        pendingSection?.let { section ->
            val allowed = when {
                section == "lights" || section.startsWith("light:") -> access.lights
                section.startsWith("remote:") -> access.tv
                section == "devices" -> access.devices
                else -> true
            }
            if (allowed) when {
                section == "lights" -> nav.navigate("lights") { launchSingleTop = true }
                // O widget de lâmpadas abre a lâmpada tocada, não a lista.
                section.startsWith("light:") -> nav.navigate("light/${section.substringAfter("light:")}") { launchSingleTop = true }
                section.startsWith("remote:") -> nav.navigate("remote/${section.substringAfter("remote:")}") { launchSingleTop = true }
                section == "devices" -> nav.openTopLevel("devices")
            }
            main.sectionOpened()
        }
    }
        // Puxar de cima para baixo atualiza tudo, em qualquer tela do app.
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = { main.refreshEverything() },
            modifier = Modifier.fillMaxSize(),
        ) {
    Scaffold(
        modifier = Modifier.fillMaxSize().imePadding(),
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        topBar = {
            if (showTopBar) {
                val title = when (currentRoute) {
                    "devices", "cameras" -> stringResource(R.string.devices)
                    "people" -> stringResource(R.string.location_screen)
                    "profile" -> stringResource(R.string.profile)
                    "settings" -> stringResource(R.string.settings)
                    "events", "event/{id}" -> stringResource(R.string.events)
                    "lights" -> stringResource(R.string.lighting)
                    else -> stringResource(R.string.overview)
                }
                ValkyTopBar(
                    title = title,
                    notificationsSelected = currentRoute == "events",
                    notificationsEnabled = access.notifications,
                    unreadNotifications = unreadNotifications,
                    onNotifications = {
                        if (access.notifications && currentRoute != "events") nav.navigate("events") { launchSingleTop = true }
                    },
                )
            }
        },
        bottomBar = {
            if (showBottomBar) Box(
                Modifier.fillMaxWidth().padding(bottom = 18.dp),
                contentAlignment = androidx.compose.ui.Alignment.Center,
            ) {
                MemberDock(access, currentRoute) { nav.openTopLevel(it) }
            }
        },
    ) { padding ->
        val contentModifier = Modifier.padding(padding)
        NavHost(
            navController = nav,
            startDestination = "overview",
            modifier = contentModifier,
            enterTransition = { EnterTransition.None },
            exitTransition = { ExitTransition.None },
            popEnterTransition = { EnterTransition.None },
            popExitTransition = { ExitTransition.None },
        ) {
            // O histórico restaurado também passa pela verificação antes de montar a tela.
            fun guarded(route: String, content: @Composable (NavBackStackEntry) -> Unit) {
                composable(route) { entry ->
                    if (access.allows(route)) content(entry)
                    else Box(Modifier.fillMaxSize(), contentAlignment = androidx.compose.ui.Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
            }
            composable("overview") {
                if (!access.devices && !access.notifications) {
                    Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center,
                        horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally) {
                        if (access.location) {
                            Button(onClick = { nav.openTopLevel("people") }) { Text(stringResource(R.string.location_screen)) }
                        } else {
                            Text(stringResource(if (ready) R.string.feature_no_modules else R.string.feature_loading))
                            Button(onClick = { nav.openTopLevel("settings") }) { Text(stringResource(R.string.settings)) }
                        }
                    }
                } else OverviewScreen(
                    onCamera = { if (access.cameras) nav.navigate("camera/$it") },
                    onEvent = { if (access.notifications) nav.navigate("event/$it") },
                    onCameras = { if (access.devices) nav.openTopLevel("devices") },
                    onPeople = { if (access.location) nav.openTopLevel("people") },
                    onEvents = { if (access.notifications) nav.navigate("events") { launchSingleTop = true } },
                    onRemote = { if (access.tv) nav.navigate("remote/$it") },
                    onLight = { if (access.lights) nav.navigate("light/$it") },
                    onFavorite = { favorite ->
                        when {
                            favorite.type == "camera" && access.cameras -> nav.navigate("camera/${favorite.id}")
                            favorite.type == "remote" && access.tv -> nav.navigate("remote/${favorite.id}")
                            favorite.type == "light" && access.lights -> nav.navigate("light/${favorite.id}")
                        }
                    },
                    camerasEnabled = access.cameras,
                    lightsEnabled = access.lights,
                    remotesEnabled = access.tv,
                    notificationsEnabled = access.notifications,
                )
            }
            guarded("lights") {
                LightsScreen(admin = admin, onLight = { if (access.lights) nav.navigate("light/$it") })
            }
            guarded("light/{id}") {
                LightDetailScreen(
                    lightId = it.arguments?.getString("id").orEmpty(),
                    onBack = { nav.popBackStack() },
                    onNotifications = { if (access.notifications) nav.navigate("events") { launchSingleTop = true } },
                    unreadNotifications = if (access.notifications) unreadNotifications else 0,
                    notificationsEnabled = access.notifications,
                )
            }
            guarded("devices") {
                DevicesScreen(admin = admin, onCamera = { if (access.cameras) nav.navigate("camera/$it") }, onRemote = { if (access.tv) nav.navigate("remote/$it") }, onLight = { if (access.lights) nav.navigate("light/$it") }, camerasEnabled = access.cameras, lightsEnabled = access.lights, remotesEnabled = access.tv)
            }
            guarded("cameras") {
                DevicesScreen(admin = admin, onCamera = { if (access.cameras) nav.navigate("camera/$it") }, onRemote = { if (access.tv) nav.navigate("remote/$it") }, onLight = { if (access.lights) nav.navigate("light/$it") }, initialPage = 0, camerasEnabled = access.cameras, lightsEnabled = access.lights, remotesEnabled = access.tv)
            }
            guarded("camera/{id}") {
                CameraLiveScreen(
                    cameraId = it.arguments?.getString("id").orEmpty(),
                    onEvent = { id -> if (access.notifications) nav.navigate("event/$id") },
                    onBack = { nav.popBackStack() },
                    onNotifications = { if (access.notifications) nav.navigate("events") { launchSingleTop = true } },
                    unreadNotifications = if (access.notifications) unreadNotifications else 0,
                    notificationsEnabled = access.notifications,
                )
            }
            guarded("remote/{id}") {
                RemoteControlScreen(
                    onBack = { nav.popBackStack() },
                    onNotifications = { if (access.notifications) nav.navigate("events") { launchSingleTop = true } },
                    unreadNotifications = if (access.notifications) unreadNotifications else 0,
                    notificationsEnabled = access.notifications,
                )
            }
            guarded("events") {
                EventsScreen(
                    onEvent = { if (access.notifications) nav.navigate("event/$it") },
                    onCamera = if (access.cameras) ({ nav.navigate("camera/$it") }) else null,
                    vm = eventsViewModel,
                )
            }
            guarded("event/{id}") {
                EventDetailScreen()
            }
            guarded("people") {
                PeopleScreen(onPerson = { nav.navigate("person/$it") }, alertsEnabled = access.alerts)
            }
            guarded("person/{id}") {
                PersonDetailScreen(onBack = { nav.popBackStack() })
            }
            composable("profile") { ProfileScreen(admin = admin) }
            composable("settings") { SettingsScreen(main) }
        }
    }
        }
}

internal fun NavHostController.openTopLevel(route: String) {
    if (route == "devices" && currentDestination?.route == "camera/{id}") {
        if (popBackStack("devices", inclusive = false)) return
    }
    if (route == "overview") {
        if (!popBackStack("overview", inclusive = false) && currentDestination?.route != "overview") {
            navigate("overview") { launchSingleTop = true }
        }
        return
    }
    navigate(route) {
        // Restore only the requested destination, never its former notification overlay.
        popUpTo(graph.findStartDestination().id)
        launchSingleTop = true
        restoreState = false
    }
}
