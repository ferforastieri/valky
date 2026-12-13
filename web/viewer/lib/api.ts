export interface Camera {
  id: string;
  name: string;
  icon: string;
  host: string;
  port: number;
  enabled: boolean;
  setupStatus: string;
  setupError?: string;
  capabilities: { audio: boolean; ptz: boolean; zoom: boolean };
}
export interface LightDevice {
  id: string;
  name: string;
  room: string;
  setupStatus: string;
  setupError?: string;
  enabled: boolean;
  capabilities: { brightness: boolean; color: boolean; colorTemperature: boolean };
  state: {
    online: boolean;
    power: boolean;
    mode: string;
    brightness: number;
    temperatureKelvin: number;
    color: { hue: number; saturation: number; value: number };
    updatedAt?: string;
  };
}
export interface Remote {
  id: string;
  name: string;
  kind: string;
  host: string;
  port: number;
  setupStatus: string;
  setupError?: string;
  tokenConfigured: boolean;
  enabled: boolean;
}
export interface Event {
  id: string;
  cameraId?: string;
  subjectId?: string;
  source?: string;
  type: string;
  confidence: number;
  occurredAt: string;
  acknowledgedAt?: string;
  snapshotPath?: string;
  clipPath?: string;
  clipStatus: string;
  metadata: Record<string, unknown>;
}
export interface Person {
  id: string;
  name: string;
  avatarData?: string;
  lastLatitude?: number;
  lastLongitude?: number;
  lastAccuracy?: number;
  lastLocatedAt?: string;
}
export interface Place {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  enabled: boolean;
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
  actions: { record: boolean; notify: boolean; alarm: boolean; recipientUserIds?: string[] | null };
  motion?: {
    region: { x: number; y: number; width: number; height: number };
    minDurationSeconds: number;
    minChangedFraction: number;
  };
}
export interface Location {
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
}
export interface FeatureSettings {
  lights: boolean;
  tv: boolean;
  camera: boolean;
  location: boolean;
  notifications: boolean;
  alerts: boolean;
  personal: { location: boolean; notifications: boolean; alerts: boolean };
  effective: { lights: boolean; tv: boolean; camera: boolean; location: boolean; notifications: boolean; alerts: boolean };
}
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
  place_entered: "Entrada na área",
  place_exited: "Saída da área",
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
export const clock = (value: string): string =>
  !Number.isNaN(Date.parse(value))
    ? new Intl.DateTimeFormat("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(value))
    : "—";
export const key = (value: string) => encodeURIComponent(value);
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
 this.admin = false; this.viewRules = false; this.editRules = false;
  }
  async restore() {
    const response = await fetch("/api/v1/viewer-session", {
      credentials: "same-origin",
      headers: { "X-Valky-Viewer": "1" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok) { this.token = "cookie-session"; this.setPermissions((await response.json()).data); }
    return response.ok;
  }
  setPermissions(data: {admin?: boolean;viewRules?: boolean;editRules?: boolean}) { this.admin = data.admin === true; this.viewRules = data.viewRules === true; this.editRules = data.editRules === true; }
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
        deviceName: "Navegador de consulta",
        locale: "pt-BR",
        browserAdmin: true,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json();
 this.admin = body.data?.admin === true;
    if (!response.ok || !body.success)
      throw new Error(body.message || "Não foi possível entrar.");
    if (!body.data?.readOnly && !this.admin)
      throw new Error(
        "Atualize o servidor para habilitar o painel de consulta.",
      );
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
  async mutate<T>(path: string, method: string, value?: unknown): Promise<T> {
 const response = await fetch('/api/v1' + path, {method, credentials:'same-origin', headers:{'Content-Type':'application/json','X-Valky-Viewer':'1'}, body:value===undefined?undefined:JSON.stringify(value), signal:AbortSignal.timeout(15000)});
 if(response.status===401) { this.clear(); window.dispatchEvent(new CustomEvent("viewer-expired")); throw new Error("Sessão expirada. Entre novamente."); }
 if(response.status===409 && path.startsWith('/admin/users/')) throw new PreferencesConflict();
 if(response.status===204) return undefined as T;
 const body=await response.json();if(!response.ok||!body.success) throw new Error(body.message||'Não foi possível salvar.');return body.data;
 }
  async logout() {
    const response = await fetch("/api/v1/viewer-session", {
      method: "DELETE",
      headers: { "X-Valky-Viewer": "1" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok && response.status !== 401) throw new Error("Não foi possível encerrar a sessão. Tente novamente.");
    this.clear();
  }
}
