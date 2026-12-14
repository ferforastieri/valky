export interface Capabilities {
  snapshot: boolean;
  events: boolean;
  ptz: boolean;
  zoom: boolean;
  audio: boolean;
}

export interface Camera {
  id: string;
  name: string;
  icon: string;
  host: string;
  port: number;
  profileToken?: string;
  enabled: boolean;
  setupStatus: string;
  setupStep?: string;
  setupError?: string;
  setupUpdatedAt?: string;
  startupPresetToken?: string;
  favorite: boolean;
  capabilities: Capabilities;
  alerts?: AlertPresentation;
}

/** Mesmo CreateCameraRequest do app: sem rtspUri e sempre com alerts. */
export interface CameraInput {
  name: string;
  icon?: string;
  host: string;
  port?: number;
  username: string;
  password: string;
  alerts?: AlertPresentation;
}

export interface CameraOperation {
  id: string;
  status: string;
  message: string;
  camera?: Camera;
  createdAt: string;
  updatedAt: string;
}

export interface CameraStats {
  days: number;
  total: number;
  unread: number;
  byType: { type: string; count: number }[];
  byDay: { date: string; count: number }[];
  byHour: number[];
  averageConfidence: number;
  withClip: number;
  withSnapshot: number;
  firstEventAt: string;
  lastEventAt: string;
}

export interface PTZPreset {
  token: string;
  name: string;
}

export interface LightColor {
  hue: number;
  saturation: number;
  value: number;
}

export interface LightDevice {
  id: string;
  name: string;
  deviceId?: string;
  productId?: string;
  protocolVersion?: number;
  lastAddress?: string;
  setupStatus: string;
  setupError?: string;
  enabled: boolean;
  favorite: boolean;
  lastSeenAt?: string | null;
  capabilities: { brightness: boolean; color: boolean; colorTemperature: boolean };
  state: {
    online: boolean;
    power: boolean;
    mode: string;
    brightness: number;
    temperatureKelvin: number;
    color: LightColor;
    updatedAt?: string;
  };
}

export interface LightCandidate {
  address: string;
  deviceId: string;
  version: number;
  productKey: string;
  mac: string;
}

export interface LightRegistration {
  address: string;
  deviceId: string;
  localKey: string;
  name?: string;
  productId?: string;
  protocolVersion?: number;
}

export interface TuyaImportStart {
  sessionId: string;
  qrContent: string;
  expiresAt: string;
}

export interface TuyaImportDevice {
  deviceId: string;
  name: string;
  ip: string;
  online: boolean;
  category: string;
  productId: string;
  productName: string;
  sub: boolean;
  hasLocalKey: boolean;
}

export interface TuyaImportStatus {
  status: string;
  devices: TuyaImportDevice[];
  error: string;
  expiresAt: string;
}

export interface TuyaImportResult {
  imported: { deviceId: string; light: LightDevice }[];
  failed: { deviceId: string; error: string }[];
}

export interface Remote {
  id: string;
  name: string;
  kind: string;
  host: string;
  port: number;
  mac?: string;
  setupStatus: string;
  setupError?: string;
  tokenConfigured: boolean;
  favorite: boolean;
  enabled: boolean;
  lastSeenAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface RemoteInput {
  name: string;
  kind?: string;
  host: string;
  port?: number;
}

export interface Event {
  id: string;
  cameraId?: string;
  ruleId?: string;
  subjectId?: string;
  source?: string;
  type: string;
  confidence: number;
  occurredAt: string;
  acknowledgedAt?: string;
  snapshotPath?: string;
  clipPath?: string;
  clipStatus: string;
  clipError?: string;
  metadata: Record<string, unknown>;
}

export interface ActivityBucket {
  start: string;
  end: string;
  count: number;
}

export interface Person {
  id: string;
  name: string;
  color?: string;
  avatarData?: string;
  enabled?: boolean;
  notificationRevision?: number;
  notifyCamera?: boolean;
  notifyLocation?: boolean;
  lastLatitude?: number;
  lastLongitude?: number;
  lastAccuracy?: number;
  lastLocatedAt?: string;
  battery?: number;
  batteryAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Place {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Rule {
  id: string;
  name: string;
  cameraId: string;
  detectorTypes: string[];
  confirmations: number;
  cooldownSeconds: number;
  enabled: boolean;
  schedule: { days: number[]; start: string; end: string; timezone: string };
  actions: {
    record: boolean;
    notify: boolean;
    alarm: boolean;
    recipientUserIds?: string[] | null;
    alerts?: AlertPresentation;
  };
  motion?: {
    region: { x: number; y: number; width: number; height: number };
    minDurationSeconds: number;
    minChangedFraction: number;
  };
}

export interface DetectorKind {
  id: string;
  label: string;
  source: string;
}

export interface AlertPresentation {
  notificationTitle: string;
  notificationBody: string;
  alarmTitle: string;
  alarmBody: string;
  alarmSound: string;
  vibrate: boolean;
  fullScreen: boolean;
}

export interface Location {
  id?: string;
  personId?: string;
  lastSeenAt?: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  address?: string;
  occurredAt: string;
}

export interface Update {
  currentVersion: string;
  latestVersion: string;
  serverUpdateAvailable: boolean;
  apkUpdateAvailable?: boolean;
  releaseUrl?: string;
  apkUrl?: string;
  current?: string;
  message?: string;
}

export interface PushConfiguration {
  configured: boolean;
}

export interface Retention {
  maxAgeDays: number;
  maxStorageGB: number;
}

export interface FeatureFlags {
  lights: boolean;
  tv: boolean;
  camera: boolean;
  location: boolean;
  notifications: boolean;
  alerts: boolean;
}

export interface FeatureSettings extends FeatureFlags {
  personal: { location: boolean; notifications: boolean; alerts: boolean };
  effective: FeatureFlags;
}

export interface SessionPermissions {
  admin: boolean;
  readOnly: boolean;
  viewRules: boolean;
  editRules: boolean;
  username: string;
  credentialsConfigured: boolean;
}

export interface ManagedUser {
  id: string;
  name: string;
  enabled: boolean;
  admin: boolean;
  devices: number;
  username: string;
  credentialsConfigured: boolean;
  viewRules: boolean;
  editRules: boolean;
  notificationRevision: number;
  notifyCamera: boolean;
  notifyLocation: boolean;
  lights: boolean;
  tv: boolean;
  camera: boolean;
  location: boolean;
  notifications: boolean;
  alerts: boolean;
}

export const defaultAlertPresentation: AlertPresentation = {
  notificationTitle: "",
  notificationBody: "",
  alarmTitle: "",
  alarmBody: "",
  alarmSound: "alarm",
  vibrate: true,
  fullScreen: true,
};

export const labels: Record<string, string> = {
  motion: "Movimento",
  person: "Pessoa",
  tamper: "Câmera obstruída",
  baby_cry: "Choro de bebê",
  crying: "Choro",
  scream: "Grito",
  glass_break: "Vidro quebrando",
  smoke_alarm: "Alarme de fumaça",
  fire_alarm: "Alarme de incêndio",
  siren: "Sirene",
  doorbell: "Campainha",
  knock: "Batida",
  dog_bark: "Latido",
  cough: "Tosse",
  place_entered: "Entrada na área",
  place_exited: "Saída da área",
  battery_low: "Bateria fraca",
};

export const escape = (value: unknown): string =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export const date = (value?: string): string =>
  value && !Number.isNaN(Date.parse(value))
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value))
    : "Sem registro";

export const day = (value?: string): string =>
  value && !Number.isNaN(Date.parse(value))
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(new Date(value))
    : "—";

export const clock = (value: string): string =>
  !Number.isNaN(Date.parse(value))
    ? new Intl.DateTimeFormat("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(value))
    : "—";

export const key = (value: string) => encodeURIComponent(value);

export class PreferencesConflict extends Error {}

export class API {
  admin = false;
  viewRules = false;
  editRules = false;
  token = "";
  constructor() {
    try {
      sessionStorage.removeItem("valky-viewer-session");
    } catch {}
  }
  clear() {
    this.token = "";
    this.admin = false;
    this.viewRules = false;
    this.editRules = false;
  }
  async restore() {
    const response = await fetch("/api/v1/viewer-session", {
      credentials: "same-origin",
      headers: { "X-Valky-Viewer": "1" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok) {
      this.token = "cookie-session";
      this.setPermissions((await response.json()).data);
    }
    return response.ok;
  }
  setPermissions(data: Partial<SessionPermissions>) {
    this.admin = data.admin === true;
    this.viewRules = data.viewRules === true;
    this.editRules = data.editRules === true;
  }
  async login(username: string, password: string) {
    const response = await fetch("/api/v1/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Valky-Viewer": "1",
        "Accept-Language": "pt-BR",
      },
      body: JSON.stringify({
        username,
        password,
        deviceName: "Painel web",
        locale: "pt-BR",
        browserAdmin: true,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json();
    this.admin = body.data?.admin === true;
    if (!response.ok || !body.success)
      throw new Error(body.message || "Não foi possível entrar.");
    this.token = "cookie-session";
    this.setPermissions(await this.get("/viewer-session"));
  }
  async response(path: string, signal?: AbortSignal): Promise<Response> {
    if (!path.startsWith("/") || path.startsWith("//"))
      throw new Error("Caminho inválido.");
    const response = await fetch("/api/v1" + path, {
      headers: {
        "X-Valky-Viewer": "1",
        "Accept-Language": "pt-BR",
      },
      cache: "no-store",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
        : AbortSignal.timeout(30000),
    });
    if (response.status === 401) {
      this.clear();
      window.dispatchEvent(new CustomEvent("viewer-expired"));
      throw new Error("Sessão expirada. Entre novamente.");
    }
    if (!response.ok) {
      let message = "Não foi possível carregar os dados.";
      try {
        const body = await response.json();
        message = body.message || message;
      } catch {}
      throw new Error(message);
    }
    return response;
  }
  async get<T>(path: string, signal?: AbortSignal): Promise<T> {
    const response = await this.response(path, signal);
    const body = await response.json();
    if (!body.success) throw new Error(body.message || "Resposta inválida.");
    return body.data;
  }
  async blob(path: string, signal?: AbortSignal) {
    return (await this.response(path, signal)).blob();
  }
  async mutate<T>(path: string, method: string, value?: unknown, timeoutMs = 30000): Promise<T> {
    const response = await fetch("/api/v1" + path, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Valky-Viewer": "1",
      },
      body: value === undefined ? undefined : JSON.stringify(value),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 401) {
      this.clear();
      window.dispatchEvent(new CustomEvent("viewer-expired"));
      throw new Error("Sessão expirada. Entre novamente.");
    }
    if (response.status === 409 && path.startsWith("/admin/users/"))
      throw new PreferencesConflict();
    if (response.status === 204) return undefined as T;
    let body: { success?: boolean; message?: string; data?: T } = {};
    try {
      body = await response.json();
    } catch {}
    if (!response.ok || !body.success)
      throw new Error(body.message || "Não foi possível salvar.");
    return body.data as T;
  }
  async logout() {
    const response = await fetch("/api/v1/viewer-session", {
      method: "DELETE",
      headers: { "X-Valky-Viewer": "1" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok && response.status !== 401)
      throw new Error("Não foi possível encerrar a sessão. Tente novamente.");
    this.clear();
  }

  createCamera(input: CameraInput) {
    return this.mutate<CameraOperation>("/cameras", "POST", cameraPayload(input));
  }
  updateCamera(id: string, input: CameraInput) {
    return this.mutate<Camera>(`/cameras/${key(id)}`, "PUT", cameraPayload(input));
  }
  deleteCamera(id: string) {
    return this.mutate<void>(`/cameras/${key(id)}`, "DELETE");
  }
  rediscoverCamera(id: string) {
    return this.mutate<Camera>(`/cameras/${key(id)}/discovery`, "POST", undefined, 120000);
  }
  ptz(cameraId: string, action: string, pan = 0, tilt = 0, zoom = 0) {
    return this.mutate<void>(`/cameras/${key(cameraId)}/ptz`, "POST", { action, pan, tilt, zoom });
  }
  presets(cameraId: string) {
    return this.get<PTZPreset[]>(`/cameras/${key(cameraId)}/ptz/presets`);
  }
  savePreset(cameraId: string, name: string) {
    return this.mutate<PTZPreset>(`/cameras/${key(cameraId)}/ptz/presets`, "POST", { name });
  }
  gotoPreset(cameraId: string, token: string) {
    return this.mutate<void>(`/cameras/${key(cameraId)}/ptz/presets/${key(token)}/goto`, "POST");
  }
  deletePreset(cameraId: string, token: string) {
    return this.mutate<void>(`/cameras/${key(cameraId)}/ptz/presets/${key(token)}`, "DELETE");
  }
  startupPreset(cameraId: string, token: string) {
    return this.mutate<Camera>(`/cameras/${key(cameraId)}/ptz/startup`, "PUT", { token });
  }
  cameraStats(cameraId: string, days = 30) {
    return this.get<CameraStats>(`/cameras/${key(cameraId)}/stats?days=${days}`);
  }
  favorite(type: string, id: string, favorite: boolean) {
    return this.mutate<void>(`/favorites/${key(type)}/${key(id)}`, "PUT", { favorite });
  }

  registerLight(input: LightRegistration) {
    return this.mutate<LightDevice>("/lights", "POST", input);
  }
  discoverLights(network?: string) {
    return this.mutate<LightCandidate[]>("/lights/discovery", "POST", {
      duration: 6,
      probe: true,
      networks: network ? [network] : [],
    }, 90000);
  }
  updateLight(id: string, input: { name?: string; enabled?: boolean }) {
    return this.mutate<LightDevice>(`/lights/${key(id)}`, "PUT", input);
  }
  controlLight(id: string, patch: Record<string, unknown>) {
    return this.mutate<LightDevice>(`/lights/${key(id)}/state`, "PUT", patch);
  }
  deleteLight(id: string) {
    return this.mutate<void>(`/lights/${key(id)}`, "DELETE");
  }
  startTuyaImport(userCode: string, network?: string) {
    return this.mutate<TuyaImportStart>("/lights/import/tuya", "POST", {
      userCode,
      networks: network ? [network] : [],
    });
  }
  tuyaImportStatus(sessionId: string) {
    return this.get<TuyaImportStatus>(`/lights/import/tuya/${key(sessionId)}`);
  }
  applyTuyaImport(sessionId: string, deviceIds: string[]) {
    return this.mutate<TuyaImportResult>(
      `/lights/import/tuya/${key(sessionId)}/apply`,
      "POST",
      { deviceIds },
    );
  }
  cancelTuyaImport(sessionId: string) {
    return this.mutate<void>(`/lights/import/tuya/${key(sessionId)}`, "DELETE");
  }

  createRemote(input: RemoteInput) {
    return this.mutate<Remote>("/remotes", "POST", input);
  }
  updateRemote(id: string, input: Partial<RemoteInput> & { enabled?: boolean }) {
    return this.mutate<Remote>(`/remotes/${key(id)}`, "PUT", input);
  }
  deleteRemote(id: string) {
    return this.mutate<void>(`/remotes/${key(id)}`, "DELETE");
  }
  pairRemote(id: string) {
    return this.mutate<Remote>(`/remotes/${key(id)}/pair`, "POST");
  }
  remoteKey(id: string, value: string) {
    return this.mutate<Remote>(`/remotes/${key(id)}/keys`, "POST", { key: value });
  }
  remoteText(id: string, text: string) {
    return this.mutate<Remote>(`/remotes/${key(id)}/text`, "POST", { text });
  }
  wakeRemote(id: string) {
    return this.mutate<Remote>(`/remotes/${key(id)}/wake`, "POST");
  }
  powerRemote(id: string) {
    return this.mutate<Remote>(`/remotes/${key(id)}/power`, "POST");
  }

  event(id: string) {
    return this.get<Event>(`/events/${key(id)}`);
  }
  acknowledgeEvent(id: string) {
    return this.mutate<void>(`/events/${key(id)}/acknowledge`, "POST");
  }
  acknowledgeAllEvents() {
    return this.mutate<void>("/events/acknowledge-all", "POST");
  }
  activity(hours: number) {
    return this.get<ActivityBucket[]>(`/events/activity?hours=${hours}`);
  }
  intervalEvents(bucket: ActivityBucket, offset: number, cameraId = "") {
    return this.get<Event[]>(
      `/events/interval?from=${key(bucket.start)}&to=${key(bucket.end)}&offset=${offset}` +
        (cameraId ? `&cameraId=${key(cameraId)}` : ""),
    );
  }
  eventClip(id: string) {
    return this.blob(`/events/${key(id)}/clip`);
  }

  me() {
    return this.get<Person>("/me");
  }
  updateMe(input: Person) {
    return this.mutate<Person>("/me", "PUT", input);
  }
  updateUser(id: string, input: Person) {
    return this.mutate<Person>(`/users/${key(id)}`, "PUT", input);
  }
  changePassword(currentPassword: string, newPassword: string) {
    return this.mutate<void>("/me/password", "POST", { currentPassword, newPassword });
  }
  changeCredentials(username: string, newPassword: string, currentPassword: string) {
    return this.mutate<Record<string, boolean>>("/me/credentials", "POST", {
      username,
      newPassword,
      currentPassword,
    });
  }
  history(id: string, offset = 0, until = "") {
    return this.get<Location[]>(
      `/users/${key(id)}/history?limit=20&offset=${offset}&until=${key(until)}`,
    );
  }
  createPlace(input: Place) {
    return this.mutate<Place>("/places", "POST", input);
  }
  updatePlace(id: string, input: Place) {
    return this.mutate<Place>(`/places/${key(id)}`, "PUT", input);
  }
  deletePlace(id: string) {
    return this.mutate<void>(`/places/${key(id)}`, "DELETE");
  }

  detectors() {
    return this.get<DetectorKind[]>("/detectors");
  }
  createRule(rule: Rule) {
    return this.mutate<Rule>("/rules", "POST", rulePayload(rule));
  }
  updateRule(id: string, rule: Rule, includeRecipients = false) {
    return this.mutate<Rule>(`/rules/${key(id)}`, "PUT", rulePayload(rule, includeRecipients));
  }
  deleteRule(id: string) {
    return this.mutate<void>(`/rules/${key(id)}`, "DELETE");
  }
  recipients(id: string, recipientUserIds: string[] | null) {
    return this.mutate<Rule>(`/rules/${key(id)}/recipients`, "PUT", { recipientUserIds });
  }

  features() {
    return this.get<FeatureSettings>("/settings/features");
  }
  savePersonalFeatures(value: { location?: boolean; notifications?: boolean; alerts?: boolean }) {
    return this.mutate<FeatureSettings>("/settings/features/personal", "PUT", value);
  }
  retention() {
    return this.get<Retention>("/settings/retention");
  }
  saveRetention(value: Retention) {
    return this.mutate<Retention>("/settings/retention", "PUT", value);
  }
  pushConfiguration() {
    return this.get<PushConfiguration>("/settings/push");
  }
  saveFirebaseServiceAccount(serviceAccountBase64: string) {
    return this.mutate<PushConfiguration>("/settings/push", "PUT", { serviceAccountBase64 });
  }
  locationAlerts() {
    return this.get<AlertPresentation>("/settings/location-alerts");
  }
  saveLocationAlerts(value: AlertPresentation) {
    return this.mutate<AlertPresentation>("/settings/location-alerts", "PUT", value);
  }
  updateInfo(clientVersion = "") {
    return this.get<Update>(`/system/update${clientVersion ? `?clientVersion=${key(clientVersion)}` : ""}`);
  }
  startServerUpdate() {
    return this.mutate<{ state: string }>("/system/update", "POST");
  }

  managedUsers() {
    return this.get<ManagedUser[]>("/admin/users");
  }
  saveUser(user: Record<string, unknown>, id: string) {
    return this.mutate<ManagedUser>(`/admin/users/${key(id)}`, "PUT", user);
  }
  removeUser(id: string) {
    return this.mutate<void>(`/admin/users/${key(id)}`, "DELETE");
  }
  pairingSession() {
    return this.mutate<{ id: string; code: string; expiresAt: string }>("/pairing-sessions", "POST");
  }
}

export function cameraPayload(input: CameraInput) {
  return {
    name: input.name,
    icon: input.icon,
    host: input.host,
    port: input.port,
    username: input.username,
    password: input.password,
    alerts: input.alerts ?? defaultAlertPresentation,
  };
}

export function rulePayload(rule: Rule, includeRecipients = false) {
  return {
    cameraId: rule.cameraId,
    name: rule.name,
    detectorTypes: rule.detectorTypes,
    actions: {
      record: rule.actions.record,
      notify: rule.actions.notify,
      alarm: rule.actions.alarm,
      alerts: rule.actions.alerts ?? defaultAlertPresentation,
      // A edição comum não mexe nos destinatários. O campo só é enviado para
      // restaurar "toda a família" (null), porque a rota dedicada não distingue
      // null de lista vazia.
      ...(includeRecipients ? { recipientUserIds: rule.actions.recipientUserIds ?? null } : {}),
    },
    schedule: rule.schedule,
    motion: rule.motion ?? null,
    cooldownSeconds: rule.cooldownSeconds,
    confirmations: rule.confirmations,
  };
}
