package com.ferforastieri.valky.core.network

import android.net.Uri
import android.util.Base64
import com.ferforastieri.valky.BuildConfig
import com.ferforastieri.valky.core.model.*
import com.ferforastieri.valky.core.security.CloudflareAccess
import com.ferforastieri.valky.core.security.Session
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.*
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.json
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.security.MessageDigest
import java.security.cert.X509Certificate
import java.util.Locale
import java.util.concurrent.TimeUnit
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

data class ApiNotice(val message: String, val success: Boolean)

class ValkyApi(
    private val session: () -> Session?,
    private val cloudflare: () -> CloudflareAccess? = { null },
    private val accessRejectedMessage: String = "Cloudflare Access rejected the token.",
) {
    private val accessInterceptor = CloudflareAccessInterceptor(cloudflare)
    private val _permissionsLoaded = kotlinx.coroutines.flow.MutableStateFlow(false)
    val permissionsLoaded: kotlinx.coroutines.flow.StateFlow<Boolean> = _permissionsLoaded
    private val _permissions = kotlinx.coroutines.flow.MutableStateFlow(SessionPermissions())
    val permissions: kotlinx.coroutines.flow.StateFlow<SessionPermissions> = _permissions
    // As chaves ficam no mesmo lugar para a navegação e as configurações verem
    // a mesma resposta, inclusive depois de uma alteração feita na folha.
    private val _featureSettings = MutableStateFlow<FeatureSettings?>(null)
    val featureSettings: StateFlow<FeatureSettings?> = _featureSettings.asStateFlow()
    fun clearFeatureSettings() { _featureSettings.value = null }
    fun clearPermissions() { _permissions.value = SessionPermissions(); _permissionsLoaded.value = false }
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false; coerceInputValues = true }
    private val _notices = MutableSharedFlow<ApiNotice>(extraBufferCapacity = 32)
    val notices = _notices.asSharedFlow()

    // A camada de mídia (snapshot/clipe) roda no ViewModel e não tem acesso a
    // strings; a tela injeta a mensagem já traduzida por este canal.
    fun notify(message: String, success: Boolean) {
        if (message.isNotBlank()) _notices.tryEmit(ApiNotice(message = message, success = success))
    }
    private val apiClients = ConcurrentHashMap<String, HttpClient>()
    private val mediaClients = ConcurrentHashMap<String, okhttp3.OkHttpClient>()
    private val realtimeClients = ConcurrentHashMap<String, okhttp3.OkHttpClient>()

    fun mediaHttpClient(): okhttp3.OkHttpClient {
        val fingerprint = requireNotNull(session()).fingerprint
        return mediaClients.computeIfAbsent(fingerprint) { pinnedClient(it) }
    }

    private fun OkHttpClient.Builder.withPinning(fingerprint: String): OkHttpClient.Builder = apply {
        if (fingerprint.isNotBlank()) {
            val trust = PinnedTrustManager(fingerprint)
            val ssl = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
            sslSocketFactory(ssl.socketFactory, trust)
            hostnameVerifier { _, _ -> true }
        }
    }

    private fun pinnedClient(fingerprint: String) = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .callTimeout(90, TimeUnit.SECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .addInterceptor(accessInterceptor)
        .withPinning(fingerprint)
        .build()

    /**
     * Cliente do canal em tempo real, um por instalação. Diferente do cliente de
     * requisições, aqui não existe `callTimeout`: um WebSocket vive até ser
     * fechado, não até o fim de uma chamada. Sem isso a conexão era derrubada
     * sozinha de tempos em tempos (e o cliente novo a cada conexão ainda
     * desperdiçava threads e sockets). O ping de 20 s mantém o canal vivo
     * atravessando Wi-Fi, NAT e proxy.
     */
    private fun realtimeClient(fingerprint: String) = realtimeClients.computeIfAbsent(fingerprint) {
        OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .writeTimeout(0, TimeUnit.MILLISECONDS)
            .pingInterval(20, TimeUnit.SECONDS)
            .addInterceptor(accessInterceptor)
            .withPinning(it)
            .build()
    }

    private fun client(fingerprint: String) = apiClients.computeIfAbsent(fingerprint) {
        HttpClient(OkHttp) {
            expectSuccess = false
            engine { preconfigured = pinnedClient(fingerprint) }
            install(ContentNegotiation) { json(json) }
        }
    }

    private fun base() = requireNotNull(session()) { "Valky is not paired" }.baseUrl + "/api/v1"

    private suspend inline fun <reified T> execute(
        fingerprint: String,
        announceBackend: Boolean = false,
        crossinline request: suspend (HttpClient) -> HttpResponse,
    ): T {
        try {
            return client(fingerprint).let { http ->
                val response = request(http)
                val raw = response.bodyAsText()
                if (isAccessBlocked(response, raw)) {
                    throw ApiException(
                        accessRejectedMessage,
                        response.status.value,
                        technicalMessage = accessRejectedMessage,
                    )
                }
                val envelope = runCatching { json.decodeFromString<ApiEnvelope<T>>(raw) }.getOrElse { decodeError ->
                    val fallback = response.headers[HEADER_MESSAGE].orEmpty().ifBlank {
                        raw.ifBlank { "${response.status.value} ${response.status.description}" }
                    }
                    if (!response.status.isSuccess()) throw localizedError(fallback, response.status.value, decodeError)
                    throw localizedError("Invalid Valky response: $fallback", response.status.value, decodeError)
                }
                val message = envelope.message.ifBlank {
                    response.headers[HEADER_MESSAGE].orEmpty().ifBlank { response.status.description }
                }
                if (!response.status.isSuccess() || !envelope.success) {
                    val complete = envelope.error?.takeIf { it.isNotBlank() } ?: message
                    throw localizedError(complete, response.status.value)
                }
                if (announceBackend) publishBackend(message, true)
                envelope.data ?: throw localizedError("Valky response did not include data: $message", response.status.value)
            }
        } catch (error: Throwable) {
            if (error is ApiException) {
                // Failures always surface as a toast, whatever the action: the
                // screens never render backend errors inline.
                publishBackend(error.technicalMessage, false)
                throw error
            }
            // A cancelled coroutine is not a failure; never toast it.
            if (error is kotlinx.coroutines.CancellationException) throw error
            val complete = buildString {
                append(error::class.simpleName ?: "Network error")
                error.message?.takeIf { it.isNotBlank() }?.let { append(": ").append(it) }
            }
            publishBackend(complete, false)
            throw localizedError(complete, cause = error)
        }
    }

    private suspend fun executeUnit(
        fingerprint: String,
        announceBackend: Boolean = false,
        request: suspend (HttpClient) -> HttpResponse,
    ) {
        execute<JsonElement>(fingerprint, announceBackend, request)
    }

    private suspend inline fun <reified T> get(path: String): T {
        val current = requireNotNull(session())
        return execute(current.fingerprint) {
            it.get(base() + path) {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    private suspend inline fun <reified T, reified B> post(
        path: String,
        body: B,
        announceBackend: Boolean = false,
    ): T {
        val current = requireNotNull(session())
        return execute(current.fingerprint, announceBackend) {
            it.post(base() + path) {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
                contentType(ContentType.Application.Json)
                setBody(body)
            }
        }
    }

    private suspend inline fun <reified T, reified B> put(
        path: String,
        body: B,
        announceBackend: Boolean = false,
    ): T {
        val current = requireNotNull(session())
        return execute(current.fingerprint, announceBackend) {
            it.put(base() + path) {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
                contentType(ContentType.Application.Json)
                setBody(body)
            }
        }
    }

    suspend fun authStatus(baseUrl: String, fingerprint: String = "", access: CloudflareAccess? = null): AuthStatus = execute(fingerprint) {
        it.get(baseUrl.trimEnd('/') + "/api/v1/auth/status") {
            header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            applyAccess(access)
        }
    }

    suspend fun login(baseUrl: String, request: LoginRequest, bootstrap: Boolean = false, fingerprint: String = "", access: CloudflareAccess? = null): PairResponse = execute(fingerprint) {
        it.post(baseUrl.trimEnd('/') + if (bootstrap) "/api/v1/admin/bootstrap" else "/api/v1/login") {
            header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            contentType(ContentType.Application.Json)
            setBody(request)
            applyAccess(access)
        }
    }

    suspend fun pair(baseUrl: String, fingerprint: String, request: PairRequest, access: CloudflareAccess? = null): PairResponse = execute(fingerprint) {
        it.post(baseUrl.trimEnd('/') + "/api/v1/pair") {
            header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            contentType(ContentType.Application.Json)
            setBody(request)
            applyAccess(access)
        }
    }

    suspend fun createPairingSession(): PairingSession {
        val current = requireNotNull(session())
        return execute(current.fingerprint) {
            it.post(base() + "/pairing-sessions") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    fun invitationUri(pairing: PairingSession): String {
        val current = requireNotNull(session())
        return Uri.Builder().scheme("valky").authority("pair")
            .appendQueryParameter("url", current.baseUrl)
            .appendQueryParameter("code", pairing.code)
            .apply { if (current.fingerprint.isNotBlank()) appendQueryParameter("fingerprint", current.fingerprint) }
            .build().toString()
    }

    suspend fun cameras(): List<Camera> = get("/cameras")

    suspend fun createCamera(camera: CreateCameraRequest): Camera {
        val started: CameraOperation = post("/cameras", camera, announceBackend = true)
        return requireNotNull(started.camera) { "The server did not return the saved camera" }
    }

    suspend fun deleteCamera(id: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint, announceBackend = true) {
            it.delete(base() + "/cameras/$id") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    suspend fun updateCamera(id: String, camera: CreateCameraRequest): Camera = put(
        "/cameras/$id",
        camera,
        announceBackend = true,
    )

    suspend fun lights(): List<LightDevice> = get("/lights")
    /** Procura a câmera na faixa do último endereço conhecido e adota o novo IP. */
    suspend fun rediscoverCamera(id: String): Camera = post("/cameras/$id/discovery", emptyMap<String, String>(), announceBackend = true)
    /** Adota uma lâmpada já pareada em outro aplicativo (chave local). */
    suspend fun registerLight(input: LightRegistration): LightDevice = post("/lights", input, announceBackend = true)
    /** Procura lâmpadas na rede local; a sub-rede vem do Wi-Fi do celular. */
    suspend fun discoverLights(subnet: String?): List<LightCandidate> =
        post("/lights/discovery", LightDiscoveryRequest(networks = listOfNotNull(subnet)))
    /** Inicia a autorização por QR na conta Tuya (administrador). */
    suspend fun startTuyaImport(userCode: String, subnet: String?): TuyaImportStart =
        post("/lights/import/tuya", TuyaImportStartRequest(userCode, listOfNotNull(subnet)), announceBackend = true)
    /** Consulta o QR/autorização e a lista de lâmpadas da conta Tuya. */
    suspend fun tuyaImportStatus(sessionId: String): TuyaImportStatus = get("/lights/import/tuya/$sessionId")
    /** Importa as lâmpadas selecionadas; a chave local fica no backend. */
    suspend fun applyTuyaImport(sessionId: String, deviceIds: List<String>): TuyaImportResult =
        post("/lights/import/tuya/$sessionId/apply", TuyaImportApplyRequest(deviceIds), announceBackend = true)
    suspend fun cancelTuyaImport(sessionId: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint, announceBackend = false) {
            it.delete(base() + "/lights/import/tuya/$sessionId") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }
    suspend fun updateLight(id: String, input: LightUpdate): LightDevice = put("/lights/$id", input, announceBackend = true)
    suspend fun controlLight(id: String, patch: LightStatePatch): LightDevice = put("/lights/$id/state", patch)
    suspend fun lightBle(id: String): LightBle = get("/lights/$id/ble")
    suspend fun deleteLight(id: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint, announceBackend = true) {
            it.delete(base() + "/lights/$id") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    suspend fun remotes(): List<RemoteDevice> = get("/remotes")
    suspend fun createRemote(input: RemoteInput): RemoteDevice = post("/remotes", input, announceBackend = true)
    suspend fun updateRemote(id: String, input: RemoteUpdate): RemoteDevice = put("/remotes/$id", input, announceBackend = true)
    suspend fun pairRemote(id: String): RemoteDevice = post("/remotes/$id/pair", emptyMap<String, String>(), announceBackend = true)
    suspend fun sendRemoteKey(id: String, key: String): RemoteDevice = post("/remotes/$id/keys", RemoteKeyInput(key))
    suspend fun sendRemoteText(id: String, text: String): RemoteDevice = post("/remotes/$id/text", RemoteTextInput(text))
    suspend fun wakeRemote(id: String): RemoteDevice = post("/remotes/$id/wake", emptyMap<String, String>())
    suspend fun powerRemote(id: String): RemoteDevice = post("/remotes/$id/power", emptyMap<String, String>())

    suspend fun setFavorite(type: String, id: String, favorite: Boolean) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint) {
            it.put(base() + "/favorites/$type/$id") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
                contentType(ContentType.Application.Json)
                setBody(FavoriteInput(favorite))
            }
        }
    }

    suspend fun cameraStats(cameraId: String, days: Int = 30): CameraStats = get("/cameras/$cameraId/stats?days=$days")
    suspend fun deleteRemote(id: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint, announceBackend = true) {
            it.delete(base() + "/remotes/$id") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }


    suspend fun updateInfo(): UpdateInfo = get("/system/update?clientVersion=${BuildConfig.VERSION_NAME.encodeURLParameter()}")
    /** Pede ao updater do servidor que rode o instalador oficial (admin). */
    suspend fun triggerServerUpdate(): ServerUpdateAck = post("/system/update", emptyMap<String, String>(), announceBackend = true)

    suspend fun retention(): RetentionSettings = get("/settings/retention")

    suspend fun featureSettings(): FeatureSettings = get<FeatureSettings>("/settings/features").also { _featureSettings.value = it }

    suspend fun saveFeatureFlags(value: FeatureFlags): FeatureSettings =
        put<FeatureSettings, FeatureFlags>("/settings/features", value, announceBackend = true).also { _featureSettings.value = it }

    suspend fun savePersonalFeatures(value: PersonalFeatures): FeatureSettings =
        put<FeatureSettings, PersonalFeatures>("/settings/features/personal", value).also { _featureSettings.value = it }

    suspend fun locationAlerts(): AlertPresentation = get("/settings/location-alerts")

    suspend fun saveLocationAlerts(value: AlertPresentation): AlertPresentation = put("/settings/location-alerts", value, announceBackend = false)

    suspend fun updateRetention(settings: RetentionSettings): RetentionSettings = put("/settings/retention", settings, announceBackend = true)

    suspend fun sessionPermissions(): SessionPermissions = get<SessionPermissions>("/viewer-session").also { _permissions.value = it; _permissionsLoaded.value = true }
    suspend fun saveCredentials(username: String, password: String, currentPassword: String = ""): Map<String, Boolean> = post("/me/credentials", mapOf("username" to username, "newPassword" to password, "currentPassword" to currentPassword))
    suspend fun managedUsers(): List<ManagedUser> = get("/admin/users")
    suspend fun manageUser(user: ManagedUser): ManagedUser = put("/admin/users/${user.id}", user, announceBackend = true)
    suspend fun removeUser(id: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint, announceBackend = true) {
            it.delete(base() + "/admin/users/$id") { bearerAuth(current.token) }
        }
    }
    suspend fun users(): List<TrackedPerson> = get("/users")
    suspend fun me(): TrackedPerson = get("/me")
    suspend fun updateMe(user: TrackedPerson): TrackedPerson = put("/me", user, announceBackend = true)
    suspend fun changeHomePassword(currentPassword: String, newPassword: String): Map<String, Boolean> = post(
        "/me/password",
        ChangePasswordRequest(currentPassword, newPassword),
        announceBackend = true,
    )
    suspend fun updateUser(id: String, user: TrackedPerson): TrackedPerson = put("/users/$id", user, announceBackend = true)
    suspend fun places(): List<TrackedPlace> = get("/places")
    suspend fun createPlace(place: TrackedPlace): TrackedPlace = post(
        "/places",
        PlaceUpsertRequest(place.name, place.latitude, place.longitude, place.radiusMeters, place.enabled),
        announceBackend = true,
    )
    suspend fun updatePlace(id: String, place: TrackedPlace): TrackedPlace = put(
        "/places/$id",
        PlaceUpsertRequest(place.name, place.latitude, place.longitude, place.radiusMeters, place.enabled),
        announceBackend = true,
    )
    suspend fun deletePlace(id: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint, announceBackend = true) {
            it.delete(base() + "/places/$id") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }
    suspend fun userHistory(id: String, offset: Int = 0, until: String = "", limit: Int = 20): List<PersonLocation> = get("/users/$id/history?limit=$limit&offset=$offset&until=${Uri.encode(until)}")
    suspend fun reportMyLocation(location: LocationReport): com.ferforastieri.valky.core.model.LocationReportResult = post("/me/location", location)

    suspend fun activity(hours: Int): List<ActivityBucket> = get("/events/activity?hours=$hours")
    suspend fun intervalEvents(bucket: ActivityBucket, offset: Int, cameraId: String = ""): List<ValkyEvent> = get(
        "/events/interval?from=${Uri.encode(bucket.start)}&to=${Uri.encode(bucket.end)}&offset=$offset" +
            if (cameraId.isNotBlank()) "&cameraId=${Uri.encode(cameraId)}" else "",
    )
    suspend fun events(): List<ValkyEvent> = get("/events?limit=100")
    suspend fun event(id: String): ValkyEvent = get("/events/$id")
    suspend fun rules(): List<Rule> = get("/rules")
    suspend fun detectors(): List<DetectorKind> = get("/detectors")
    suspend fun createRule(rule: Rule, announce: Boolean = true): Rule = post(
        "/rules",
        rule.toUpsertRequest(),
        announceBackend = announce,
    )

    suspend fun updateRule(id: String, rule: Rule): Rule = put(
        "/rules/$id",
        rule.toUpsertRequest(),
        announceBackend = true,
    )

    suspend fun deleteRule(id: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint, announceBackend = true) {
            it.delete(base() + "/rules/$id") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    suspend fun acknowledge(id: String, announce: Boolean = true) {
        val current = requireNotNull(session())
        executeUnit(
            current.fingerprint,
            announceBackend = announce,
        ) {
            it.post(base() + "/events/$id/acknowledge") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    suspend fun acknowledgeAll(announce: Boolean = true) {
        val current = requireNotNull(session())
        executeUnit(
            current.fingerprint,
            announceBackend = announce,
        ) {
            it.post(base() + "/events/acknowledge-all") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    suspend fun ptz(cameraId: String, command: PTZCommand) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint) {
            it.post(base() + "/cameras/$cameraId/ptz") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
                contentType(ContentType.Application.Json)
                setBody(command)
            }
        }
    }

    suspend fun ptzPresets(cameraId: String): List<PTZPreset> = get("/cameras/$cameraId/ptz/presets")

    suspend fun savePTZPreset(cameraId: String, name: String): PTZPreset = post("/cameras/$cameraId/ptz/presets", PresetInput(name))

    suspend fun gotoPTZPreset(cameraId: String, token: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint) {
            it.post(base() + "/cameras/$cameraId/ptz/presets/${Uri.encode(token)}/goto") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    suspend fun deletePTZPreset(cameraId: String, token: String) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint) {
            it.delete(base() + "/cameras/$cameraId/ptz/presets/${Uri.encode(token)}") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
            }
        }
    }

    suspend fun setStartupPreset(cameraId: String, token: String): Camera = put(
        "/cameras/$cameraId/ptz/startup",
        StartupPresetInput(token),
        announceBackend = true,
    )

    suspend fun registerPush(registration: PushRegistration) {
        val current = requireNotNull(session())
        executeUnit(current.fingerprint) {
            it.post(base() + "/devices/push") {
                bearerAuth(current.token)
                header(HttpHeaders.AcceptLanguage, Locale.getDefault().toLanguageTag())
                contentType(ContentType.Application.Json)
                setBody(registration)
            }
        }
    }

    suspend fun pushConfiguration(): PushConfiguration = get("/settings/push")

    suspend fun saveFirebaseServiceAccount(data: ByteArray): PushConfiguration = put(
        "/settings/push",
        FirebaseServiceAccountUpload(Base64.encodeToString(data, Base64.NO_WRAP)),
        announceBackend = true,
    )

    fun snapshotUrl(cameraId: String) = base() + "/cameras/$cameraId/snapshot"
    fun recordingUrl(cameraId: String) = base() + "/cameras/$cameraId/recording"
    fun whepUrl(cameraId: String) = base() + "/cameras/$cameraId/live/webrtc/whep"
    fun clipUrl(eventId: String) = base() + "/events/$eventId/clip"
    fun token() = requireNotNull(session()).token

    suspend fun downloadCameraSnapshot(cameraId: String): ByteArray = downloadMedia(snapshotUrl(cameraId))

    suspend fun downloadRecentRecording(cameraId: String): ByteArray = downloadMedia(recordingUrl(cameraId))

    private suspend fun downloadMedia(url: String): ByteArray = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer ${token()}")
                .header("Accept-Language", Locale.getDefault().toLanguageTag())
                .build()
            mediaHttpClient().newCall(request).execute().use { response ->
                val contentType = response.header("Content-Type").orEmpty()
                val accessExpected = cloudflare() != null ||
                    response.request.header(CloudflareAccess.HEADER_CLIENT_ID) != null
                if (accessExpected && contentType.contains("text/html", ignoreCase = true)) {
                    throw ApiException(accessRejectedMessage, response.code, technicalMessage = accessRejectedMessage)
                }
                if (!response.isSuccessful) {
                    val raw = response.body.string()
                    if (
                        accessExpected &&
                        isAccessBody(
                            response.code,
                            response.header("Location").orEmpty(),
                            contentType,
                            raw,
                        )
                    ) {
                        throw ApiException(accessRejectedMessage, response.code, technicalMessage = accessRejectedMessage)
                    }
                    throw localizedError(raw, response.code)
                }
                response.body.bytes()
            }
        } catch (error: Throwable) {
            throw if (error is ApiException) error else localizedError(error.message.orEmpty(), cause = error)
        }
    }

    fun realtime(onMessage: (String) -> Unit, onDisconnect: () -> Unit = {}, eventPrefix: String = ""): WebSocket {
        val current = requireNotNull(session())
        val wsUrl = current.baseUrl.replaceFirst("https://", "wss://").replaceFirst("http://", "ws://")
            .trimEnd('/') + "/api/v1/realtime"
        val request = Request.Builder()
            .url(wsUrl)
            .header("Authorization", "Bearer ${current.token}")
            .header("Accept-Language", Locale.getDefault().toLanguageTag())
            .build()
        val notify = onMessage
        return realtimeClient(current.fingerprint).newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                // Canal (re)aberto: uma leitura garante que a tela não fique com
                // o estado de antes da queda. Sem conteúdo: quem trata pede a lista.
                notify("")
            }
            override fun onMessage(webSocket: WebSocket, text: String) {
                val type = runCatching { org.json.JSONObject(text).optString("type") }.getOrDefault("")
                if (type.startsWith(eventPrefix)) notify(text)
            }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                onDisconnect()
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = onDisconnect()
        })
    }

    private fun publishBackend(message: String, success: Boolean) {
        _notices.tryEmit(ApiNotice(message = message, success = success))
    }

    private fun HttpRequestBuilder.applyAccess(access: CloudflareAccess?) {
        access?.headers()?.forEach { (name, value) -> header(name, value) }
    }

    /**
     * O Cloudflare Access responde com redirecionamento para a tela dele,
     * HTML ou 401/403 sem o envelope JSON da API.
     */
    private fun isAccessBlocked(response: HttpResponse, raw: String): Boolean {
        val sentAccess = response.call.request.headers[CloudflareAccess.HEADER_CLIENT_ID] != null
        if (!sentAccess && cloudflare() == null) return false
        return isAccessBody(
            response.status.value,
            response.headers[HttpHeaders.Location].orEmpty(),
            response.headers[HttpHeaders.ContentType].orEmpty(),
            raw,
        )
    }

    private fun isAccessBody(status: Int, location: String, contentType: String, raw: String): Boolean {
        if (location.contains("cloudflareaccess.com", ignoreCase = true)) return true
        if (contentType.contains("text/html", ignoreCase = true)) return true
        if (raw.trimStart().startsWith("<")) return true
        if (status == 401 || status == 403) {
            return runCatching { json.decodeFromString<ApiEnvelope<JsonElement>>(raw) }.isFailure
        }
        return false
    }

    private fun localizedError(raw: String, status: Int? = null, cause: Throwable? = null) =
        ApiException(raw, status, cause, raw)

    private fun Rule.toUpsertRequest() = RuleUpsertRequest(
        cameraId = cameraId,
        name = name,
        detectorTypes = detectorTypes,
        schedule = schedule,
        motion = motion,
        cooldownSeconds = cooldownSeconds,
        confirmations = confirmations,
        actions = RuleActionsRequest(
            record = actions.record,
            notify = actions.notify,
            alarm = actions.alarm,
            alerts = actions.alerts,
        ),
    )

    companion object {
        private const val HEADER_MESSAGE = "X-Valky-Message"
    }
}

class ApiException(
    message: String,
    val status: Int? = null,
    cause: Throwable? = null,
    val technicalMessage: String = message,
) : Exception(message, cause)

private class PinnedTrustManager(fingerprint: String) : X509TrustManager {
    private val expected = fingerprint.replace(":", "").uppercase()
    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = Unit
    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
        val certificate = chain?.firstOrNull() ?: throw java.security.cert.CertificateException("Server sent no certificate")
        val actual = MessageDigest.getInstance("SHA-256").digest(certificate.encoded).joinToString("") { "%02X".format(it) }
        if (actual != expected) throw java.security.cert.CertificateException("Valky certificate fingerprint does not match")
    }
    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}
