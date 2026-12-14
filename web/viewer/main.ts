import {
  API,
  PreferencesConflict,
  defaultAlertPresentation,
  labels,
  escape as e,
  date,
  clock,
  key,
} from "./lib/api";
import type {
  ActivityBucket,
  AlertPresentation,
  Camera,
  CameraInput,
  DetectorKind,
  Event,
  FeatureSettings,
  LightCandidate,
  LightDevice,
  LightRegistration,
  Location,
  ManagedUser,
  Person,
  Place,
  PushConfiguration,
  Remote,
  Retention,
  Rule,
  SessionPermissions,
  TuyaImportStatus,
  Update,
} from "./lib/api";
import {
  dockPages,
  hasDevices,
  moduleAccess,
  pageAllowed,
  pageLabels,
  pageTitles,
  resolvePage,
  visiblePages,
} from "./lib/routes";
import type { Access, Page } from "./lib/routes";
import { live } from "./lib/live";

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const api = new API();
const main = $("#main");
const dialog = $<HTMLDialogElement>("#detail");
const dialogBody = $("#detail-body");

const iconPaths: Record<string, string> = {
  home: '<path d="M3 10.8 12 3l9 7.8V21h-6v-6H9v6H3z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  map: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
  settings: '<path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06A2 2 0 1 1 3.74 16.9l.06-.06A1.7 1.7 0 0 0 4.14 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H2.4a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.04 8.5a1.7 1.7 0 0 0-.34-1.87l-.06-.06A2 2 0 1 1 6.47 3.74l.06.06A1.7 1.7 0 0 0 8.4 4.14a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V2.4a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.86 8.4a1.7 1.7 0 0 0 .6 1 1.7 1.7 0 0 0 1.1.4h.09a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1.2Z"/>',
  camera: '<path d="M14 4h5v16h-5M4 7h10v10H4zM14 10l6-3v10l-6-3"/>',
  light: '<path d="M9 18h6M10 22h4M8.5 14.5A6 6 0 1 1 15.5 14.5C14.5 15.3 14 16.2 14 18h-4c0-1.8-.5-2.7-1.5-3.5"/>',
  tv: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  rule: '<path d="M4 5h16M4 12h16M4 19h16M8 2v6M16 9v6M10 16v6"/>',
  users: '<path d="M15 21v-3a5 5 0 0 0-10 0v3"/><circle cx="10" cy="7" r="4"/><path d="M17 4a4 4 0 0 1 0 8M19 15a4 4 0 0 1 2 4v2"/>',
  shield: '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4M8 12l3 3 5-6"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  star: '<path d="m12 3 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.8l6.5-.9Z"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  pin: '<path d="m12 17 5-5-1-1 3-3-3-3-3 3-1-1-5 5 5 5Z"/><path d="m9 14-5 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  alert: '<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5M12 18h.01"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 3h4v4"/>',
  wifi: '<path d="M2 8.8a16 16 0 0 1 20 0M5 12.6a11 11 0 0 1 14 0M8.5 16.3a6 6 0 0 1 7 0M12 20h.01"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  power: '<path d="M12 2v10M6.3 5.3a8 8 0 1 0 11.4 0"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 0 0 .5-9 6 6 0 0 0-11.6-1.5A5 5 0 0 0 6 18.9Z"/>',
  bluetooth: '<path d="m7 7 10 10-5 4V3l5 4L7 17"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6"/>',
  door: '<path d="M4 21h16M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M10 12h.01"/>',
};

const icon = (name: string, cls = "") =>
  `<svg class="${cls}" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.camera}</svg>`;

const empty = (title: string, text: string, name = "shield") =>
  `<div class="empty">${icon(name)}<h3>${e(title)}</h3><p>${e(text)}</p></div>`;

const loading = (text = "Carregando…") =>
  `<div class="loading"><span class="spinner"></span>${e(text)}</div>`;

const pill = (text: string, className = "") =>
  `<span class="pill ${className}">${e(text)}</span>`;

const dl = (rows: [string, string][]) =>
  `<dl class="data-list">${rows.map(([name, value]) => `<div><dt>${e(name)}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>`;

const sectionTitle = (title: string, action = "", sub = "") =>
  `<div class="section-title"><div><h2>${e(title)}</h2>${sub ? `<p class="muted">${e(sub)}</p>` : ""}</div>${action}</div>`;

const featureDefaults: FeatureSettings = {
  lights: true,
  tv: true,
  camera: true,
  location: true,
  notifications: true,
  alerts: true,
  personal: { location: true, notifications: true, alerts: true },
  effective: { lights: true, tv: true, camera: true, location: true, notifications: true, alerts: true },
};

let cameras: Camera[] = [];
let lights: LightDevice[] = [];
let remotes: Remote[] = [];
let events: Event[] = [];
let people: Person[] = [];
let places: Place[] = [];
let rules: Rule[] = [];
let detectors: DetectorKind[] = [];
let features: FeatureSettings = featureDefaults;
let permissions: SessionPermissions = {
  admin: false,
  readOnly: true,
  viewRules: false,
  editRules: false,
  username: "",
  credentialsConfigured: false,
};
let me: Person | null = null;
let updateInfo: Update | null = null;
let activityBuckets: ActivityBucket[] = [];
let activityHours = 12;
let chartRequest = 0;
let page: Page = "overview";
let lastRenderedPage: Page | null = null;
let deviceTab: "cameras" | "lights" | "tv" = "cameras";
let eventSearch = "";
let eventCamera = "";
let eventType = "";
let eventState = "";
let refreshing = false;
let hasLoaded = false;
let signature = "";
let permissionsCheckedAt = 0;
let accessKey = "";
let lastUpdateCheck = 0;
let alive = new AbortController();
let viewController = new AbortController();
let modalController = new AbortController();
let modalCleanups: (() => void)[] = [];
let viewCleanups: (() => void)[] = [];
let pageVersion = 0;
let dialogVersion = 0;
let updatePoll: ReturnType<typeof setInterval> | null = null;
let announcedUpdate = "";
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let refreshTimer: ReturnType<typeof setInterval> | null = null;

function access(): Access {
  return {
    admin: api.admin,
    features: moduleAccess(api.admin, features.effective),
    viewRules: api.viewRules,
  };
}

function firstName(): string {
  const name = (me?.name || permissions.username || "").trim();
  return name ? name.split(/\s+/)[0] : "por aqui";
}

function greeting(): string {
  const hour = new Date().getHours();
  const prefix = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  return `${prefix}, ${firstName()}.`;
}

function toast(message: string, failure = false) {
  const target = $("#toast");
  target.textContent = message;
  target.classList.toggle("error", failure);
  target.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    target.hidden = true;
  }, 5200);
}

function errorText(error: unknown, fallback = "Não foi possível concluir."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formValue(form: HTMLFormElement, name: string): string {
  const field = form.elements.namedItem(name);
  if (field instanceof RadioNodeList)
    return field.value;
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)
    return field.value;
  return "";
}

function formChecked(form: HTMLFormElement, name: string): boolean {
  const field = form.elements.namedItem(name);
  if (field instanceof RadioNodeList) return field.value !== "";
  return field instanceof HTMLInputElement && field.checked;
}

function formNumber(form: HTMLFormElement, name: string, fallback: number): number {
  const value = Number(formValue(form, name));
  return Number.isFinite(value) ? value : fallback;
}

function compareNames(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name, "pt-BR");
}

function cameraName(id?: string): string {
  return cameras.find((camera) => camera.id === id)?.name || "Câmera";
}

function eventName(event: Event): string {
  if (event.source === "tracking") {
    const person = String(event.metadata?.personName || "Pessoa");
    const place = String(event.metadata?.placeName || "uma área");
    if (event.type === "place_entered") return `${person} chegou em ${place}`;
    if (event.type === "place_exited") return `${person} saiu de ${place}`;
    if (event.type === "battery_low") return `${person} está com bateria baixa`;
  }
  return labels[event.type] || event.type || "Evento";
}

function eventSource(event: Event): string {
  return event.source === "tracking" ? "Localização da família" : cameraName(event.cameraId);
}

function eventCategory(event: Event): "location" | "audio" | "camera" {
  if (event.source === "tracking") return "location";
  if (["baby_cry", "crying", "scream", "glass_break", "smoke_alarm", "fire_alarm", "siren", "doorbell", "knock", "dog_bark", "cough"].includes(event.type))
    return "audio";
  return "camera";
}

function setupLabel(status?: string): string {
  switch (status) {
    case "ready": return "Disponível";
    case "failed": return "Falha";
    case "pending": return "Configurando";
    default: return status || "Sem estado";
  }
}

function setupBadge(status?: string): string {
  return `<span class="badge status-${e(status || "unknown")}">${e(setupLabel(status))}</span>`;
}

function lightColor(light: LightDevice): string {
  return light.state.mode === "color"
    ? `hsl(${light.state.color.hue} ${light.state.color.saturation}% ${Math.max(28, light.state.color.value / 2)}%)`
    : `hsl(${35 + (light.state.temperatureKelvin - 2700) / 120} 88% 68%)`;
}

function avatar(person: Person): string {
  return `<span class="avatar">${person.avatarData?.startsWith("data:image/") ? `<img src="${e(person.avatarData)}" alt=""/>` : e(person.name.slice(0, 1).toUpperCase())}</span>`;
}

function navigate(target: Page) {
  const next = pageAllowed(target, access()) ? target : "overview";
  if (location.hash === `#${next}`) {
    page = next;
    render();
    return;
  }
  location.hash = next;
}

function disposeView() {
  pageVersion++;
  viewController.abort();
  viewController = new AbortController();
  viewCleanups.splice(0).forEach((cleanup) => cleanup());
}

function closeDetails() {
  dialogVersion++;
  modalController.abort();
  modalController = new AbortController();
  modalCleanups.splice(0).forEach((cleanup) => cleanup());
  dialogBody.replaceChildren();
  dialog.classList.remove("remote-open", "wide");
}

function openDetails(title: string, kicker: string): number {
  closeDetails();
  $("#detail-title").textContent = title;
  $("#detail-kicker").textContent = kicker;
  dialogBody.innerHTML = loading();
  if (!dialog.open) dialog.showModal();
  return dialogVersion;
}

function renderShell(a: Access) {
  const pages = visiblePages(a);
  const nav = $("#desktop-nav");
  nav.innerHTML = pages
    .map((item) => `<a href="#${item}" data-page="${item}" aria-label="${e(pageLabels[item])}">${icon(iconForPage(item))}<span>${e(pageLabels[item])}</span>${item === "events" ? '<span class="nav-count" id="nav-unread"></span>' : ""}</a>`)
    .join("");

  const dock = $("#mobile-dock");
  const items = dockPages(a);
  const half = Math.floor(items.length / 2);
  const left = items.slice(0, half);
  const right = items.slice(half);
  const link = (item: Page) =>
    `<a href="#${item}" data-page="${item}" aria-label="${e(pageLabels[item])}">${icon(iconForPage(item))}<span>${e(pageLabels[item])}</span></a>`;
  dock.innerHTML = [
    ...left.map(link),
    hasDevices(a)
      ? `<a href="#devices" class="dock-brand" data-page="devices" aria-label="Dispositivos"><img src="/app/valky-mark.png?v=9" alt=""/></a>`
      : "",
    ...right.map(link),
  ].join("");

  $("#top-title").textContent = pageTitles[page];
  $("#top-eyebrow").textContent = eyebrowFor(page);
  $("#admin-chip").hidden = !api.admin;
  $("#account-label").textContent = permissions.username ? `@${permissions.username}` : "Sessão do painel";
  $("#account-role").textContent = api.admin ? "Administrador" : permissions.editRules ? "Pode editar regras" : permissions.viewRules ? "Pode ver regras" : "Membro";
  const unread = a.features.notifications ? events.filter((event) => !event.acknowledgedAt).length : 0;
  const bell = $("#top-notifications");
  bell.hidden = !a.features.notifications;
  const badge = $("#top-unread");
  badge.hidden = unread === 0;
  badge.textContent = unread > 99 ? "99+" : String(unread);
  const navUnread = $("#nav-unread");
  if (navUnread) {
    navUnread.textContent = unread ? (unread > 99 ? "99+" : String(unread)) : "";
  }

  document.querySelectorAll<HTMLElement>("[data-page]").forEach((link) => {
    if (link.dataset.page === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function iconForPage(target: Page): string {
  switch (target) {
    case "overview": return "home";
    case "devices": return "grid";
    case "events": return "bell";
    case "family": return "map";
    case "rules": return "rule";
    case "profile": return "user";
    case "settings": return "settings";
  }
}

function eyebrowFor(target: Page): string {
  switch (target) {
    case "overview": return "SUA CASA · AGORA";
    case "devices": return "CASA · DISPOSITIVOS";
    case "events": return "CASA · ACONTECIMENTOS";
    case "family": return "CASA · FAMÍLIA";
    case "rules": return "CÂMERAS · REGRAS";
    case "profile": return "CONTA · PERFIL";
    case "settings": return "SISTEMA · CONFIGURAÇÕES";
  }
}

function pageHtml(a: Access): string {
  if (page === "overview") return overviewPage(a);
  if (page === "devices") return devicesPage(a);
  if (page === "events") return eventsPage(a);
  if (page === "family") return familyPage(a);
  if (page === "rules") return rulesPage(a);
  if (page === "profile") return profilePage(a);
  return settingsPage(a);
}

function render() {
  const a = access();
  const route = resolvePage(location.hash, a);
  if (route !== page) page = route;
  if (location.hash !== `#${page}`) {
    history.replaceState(null, "", `#${page}`);
  }
  const changed = lastRenderedPage !== page;
  const active = document.activeElement;
  if (
    !changed &&
    (active instanceof HTMLInputElement ||
      active instanceof HTMLSelectElement ||
      active instanceof HTMLTextAreaElement) &&
    main.contains(active)
  ) {
    return;
  }
  disposeView();
  const version = pageVersion;
  renderShell(a);
  main.innerHTML = pageHtml(a);
  lastRenderedPage = page;
  wirePage(a, version);
  void snapshots(main, viewController.signal, viewCleanups);
  if (changed) main.focus({ preventScroll: true });
  $("#global-error").hidden = true;
}

function setError(message: string) {
  const target = $("#global-error");
  target.textContent = message;
  target.hidden = !message;
}

async function refresh(force = false) {
  if (refreshing || !api.token || document.hidden) return;
  refreshing = true;
  const connection = alive;
  const failures: string[] = [];
  try {
    if (force || Date.now() - permissionsCheckedAt > 5 * 60_000) {
      try {
        const next = await api.get<SessionPermissions>("/viewer-session", alive.signal);
        if (connection !== alive) return;
        permissions = next;
        api.setPermissions(next);
        if (!next.viewRules) rules = [];
        permissionsCheckedAt = Date.now();
      } catch (error) {
        if (connection !== alive) return;
        if (error instanceof Error && /Sessão expirada/.test(error.message)) return;
        failures.push("permissões");
      }
    }
    // O gate de recursos vem antes de qualquer leitura: um membro não chega a
    // carregar câmeras, luzes, controles, eventos ou família de módulo
    // desabilitado. Se a consulta falhar na primeira carga, vale o padrão do
    // app (tudo ligado) e a tela carrega mesmo assim.
    let featuresResolved = false;
    try {
      const nextFeatures = await api.features();
      if (connection !== alive) return;
      features = nextFeatures;
      featuresResolved = true;
    } catch (error) {
      if (connection !== alive) return;
      if (error instanceof Error && /Sessão expirada/.test(error.message)) return;
      failures.push("configurações");
    }
    if (!featuresResolved && !hasLoaded) features = featureDefaults;
    const a = access();
    const jobs: [string, Promise<unknown>][] = [];
    if (Date.now() - lastUpdateCheck > 15 * 60_000) {
      lastUpdateCheck = Date.now();
      jobs.push(["atualização", api.updateInfo()]);
    }
    if (a.features.camera) jobs.push(["câmeras", api.get<Camera[]>("/cameras", alive.signal)]);
    else cameras = [];
    if (a.features.lights) jobs.push(["luzes", api.get<LightDevice[]>("/lights", alive.signal)]);
    else lights = [];
    if (a.features.tv) jobs.push(["controles", api.get<Remote[]>("/remotes", alive.signal)]);
    else remotes = [];
    if (a.features.notifications) jobs.push(["eventos", api.get<Event[]>("/events?limit=200", alive.signal)]);
    else events = [];
    if (a.features.location) {
      jobs.push(["família", api.get<Person[]>("/users", alive.signal)]);
      jobs.push(["áreas", api.get<Place[]>("/places", alive.signal)]);
    } else {
      people = [];
      places = [];
    }
    if (a.viewRules) {
      jobs.push(["regras", api.get<Rule[]>("/rules", alive.signal)]);
      jobs.push(["detectores", api.detectors()]);
    } else {
      rules = [];
      detectors = [];
    }
    const results = await Promise.allSettled(jobs.map((job) => job[1]));
    if (connection !== alive) return;
    results.forEach((result, index) => {
      const name = jobs[index][0];
      if (result.status === "rejected") {
        failures.push(name);
        return;
      }
      const value = result.value;
      if (name === "atualização") updateInfo = value as Update;
      else if (name === "câmeras") cameras = (value as Camera[]).sort(compareNames);
      else if (name === "luzes") lights = (value as LightDevice[]).sort(compareNames);
      else if (name === "controles") remotes = (value as Remote[]).sort(compareNames);
      else if (name === "eventos") events = value as Event[];
      else if (name === "família") people = (value as Person[]).sort(compareNames);
      else if (name === "áreas") places = (value as Place[]).sort(compareNames);
      else if (name === "regras") rules = (value as Rule[]).sort(compareNames);
      else if (name === "detectores") detectors = value as DetectorKind[];
    });
    const nextAccessKey = JSON.stringify([api.admin, api.viewRules, api.editRules, features.effective]);
    if (accessKey && accessKey !== nextAccessKey && dialog.open) dialog.close();
    accessKey = nextAccessKey;
    // O cookie do painel não é um dispositivo; /me só resolve pelo aplicativo.
    // O administrador consegue recuperar o próprio perfil pela lista de contas.
    if (!me && api.admin && permissions.username) {
      try {
        const managed = await api.managedUsers();
        const self = managed.find((user) => user.username === permissions.username);
        if (self) {
          me = {
            id: self.id,
            name: self.name,
            enabled: self.enabled,
            notificationRevision: self.notificationRevision,
            notifyCamera: self.notifyCamera,
            notifyLocation: self.notifyLocation,
            avatarData: (self as ManagedUser & { avatarData?: string }).avatarData || "",
          };
        }
      } catch {}
    }
    const domainFailures = failures.filter((name) => name !== "perfil" && name !== "atualização" && name !== "detectores");
    setError(domainFailures.length ? "Alguns dados não puderam ser atualizados. Tentaremos novamente automaticamente." : "");
    showUpdateNotice();
    const next = JSON.stringify([
      cameras, lights, remotes, events, people, places, rules, features, me, updateInfo, api.admin, api.viewRules, api.editRules,
      permissions.username, page,
    ]);
    if (next !== signature || !hasLoaded || force) {
      signature = next;
      hasLoaded = true;
      render();
    } else {
      void refreshChart();
    }
  } finally {
    refreshing = false;
  }
}

function showUpdateNotice() {
  const target = $("#update-toast");
  if (!updateInfo) {
    target.hidden = true;
    return;
  }
  const available = updateInfo.serverUpdateAvailable || updateInfo.apkUpdateAvailable === true;
  if (!available) {
    target.hidden = true;
    return;
  }
  const updateKey = `${updateInfo.latestVersion}:${updateInfo.serverUpdateAvailable ? "server" : ""}:${updateInfo.apkUpdateAvailable ? "apk" : ""}`;
  if (announcedUpdate === updateKey) return;
  announcedUpdate = updateKey;
  const release = updateInfo.releaseUrl
    ? `<a href="${e(updateInfo.releaseUrl)}" target="_blank" rel="noreferrer">Ver release</a>`
    : "";
  const action = updateInfo.serverUpdateAvailable
    ? api.admin
      ? '<button type="button" class="update-action">Atualizar servidor</button>'
      : '<small class="update-note">Peça ao administrador para atualizar o servidor.</small>'
    : '<small class="update-note">No celular, o Valky instala a nova versão pelo sistema.</small>';
  const detail = updateInfo.serverUpdateAvailable
    ? `A versão ${e(updateInfo.latestVersion)} do Valky está pronta. O servidor reinicia e volta sozinho.`
    : `A versão ${e(updateInfo.latestVersion)} do Valky está pronta para o aplicativo Android.`;
  target.innerHTML = `<span class="update-banner-text"><strong>Atualização disponível</strong><small>${detail}</small></span>${action}${release}<button type="button" class="update-dismiss" aria-label="Fechar aviso">×</button>`;
  target.hidden = false;
  target.querySelector(".update-dismiss")?.addEventListener("click", () => { target.hidden = true; });
  target.querySelector<HTMLButtonElement>(".update-action")?.addEventListener("click", (event) => void startServerUpdate(event.currentTarget as HTMLButtonElement));
}

async function startServerUpdate(button: HTMLButtonElement) {
  if (!api.admin || updatePoll) return;
  button.disabled = true;
  button.textContent = "Atualizando…";
  const detail = $("#update-toast .update-banner-text small");
  if (detail) detail.textContent = "Atualizando o servidor. A página volta sozinha quando terminar.";
  try {
    await api.startServerUpdate();
  } catch (error) {
    button.disabled = false;
    button.textContent = "Tentar de novo";
    if (detail) detail.textContent = errorText(error);
    return;
  }
  const started = Date.now();
  let sawDown = false;
  updatePoll = setInterval(async () => {
    try {
      const response = await fetch("/health", { cache: "no-store" });
      if (!response.ok) { sawDown = true; return; }
      if (sawDown) {
        if (updatePoll) clearInterval(updatePoll);
        updatePoll = null;
        location.reload();
        return;
      }
      if (Date.now() - started > 10 * 60_000) {
        if (updatePoll) clearInterval(updatePoll);
        updatePoll = null;
        button.disabled = false;
        button.textContent = "Tentar de novo";
        if (detail) detail.textContent = "A atualização não confirmou o reinício. Verifique o servidor.";
      }
    } catch {
      sawDown = true;
    }
  }, 2500);
}

function enter() {
  lastUpdateCheck = 0;
  announcedUpdate = "";
  alive.abort();
  alive = new AbortController();
  $("#login").hidden = true;
  $("#application").hidden = false;
  hasLoaded = false;
  // Nada de tela nem leitura antes do gate de recursos: o primeiro render
  // acontece quando /settings/features responde (ou no fallback do app).
  main.innerHTML = loading("Carregando sua casa…");
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(() => void refresh(), 30_000);
  void refresh(true);
}

function leave(message = "") {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
  if (updatePoll) clearInterval(updatePoll);
  updatePoll = null;
  $("#update-toast").hidden = true;
  alive.abort();
  alive = new AbortController();
  api.clear();
  disposeView();
  closeDetails();
  dialog.close();
  cameras = []; lights = []; remotes = []; events = []; people = []; places = []; rules = []; detectors = [];
  me = null; updateInfo = null; activityBuckets = []; hasLoaded = false; signature = "";
  main.replaceChildren();
  $("#application").hidden = true;
  $("#login").hidden = false;
  $("#login-error").textContent = message;
  $("#login-error").hidden = !message;
  $("#password").focus();
}

function cameraGrid(list: Camera[]): string {
  if (!list.length)
    return empty("Nenhuma câmera cadastrada", "Adicione uma câmera ONVIF para acompanhar a casa pelo navegador.", "camera");
  return `<div class="camera-grid">${list
    .map(
      (camera) => `<button class="camera-card" data-camera="${e(camera.id)}" aria-label="Abrir ${e(camera.name)}">
        <div class="camera-preview">${icon("camera")}<img data-snapshot="${e(camera.id)}" alt="Imagem de ${e(camera.name)}" hidden/>${setupBadge(camera.setupStatus)}</div>
        <div class="camera-info"><span class="tile-icon">${icon("camera")}</span><div><h3>${e(camera.name)}</h3><small>${e(camera.host)}:${e(camera.port)}</small></div><span class="arrow">${icon("arrow")}</span></div>
      </button>`,
    )
    .join("")}</div>`;
}

function lightGrid(list: LightDevice[], compact = false): string {
  if (!list.length)
    return empty("Nenhuma iluminação cadastrada", "Adicione uma lâmpada Tuya ou importe a conta pelo painel.", "light");
  return `<div class="light-grid${compact ? " compact" : ""}">${list
    .map(
      (light) => `<article class="light-card" style="--light-color:${e(lightColor(light))};--light-glow:${light.state.power ? "18%" : "4%"}">
        <button class="light-main" data-light="${e(light.id)}" aria-label="Abrir ${e(light.name)}"><span class="light-orb">${icon("light")}</span><span><strong>${e(light.name)}</strong><small>${light.state.online ? `${light.state.power ? "Ligada" : "Desligada"} · ${light.state.brightness}%` : "Indisponível"}</small></span></button>
        <button class="light-power ${light.state.power ? "active" : ""}" data-light-power="${e(light.id)}" data-power="${light.state.power ? "off" : "on"}" aria-label="${light.state.power ? "Desligar" : "Ligar"} ${e(light.name)}" ${light.state.online ? "" : "disabled"}>${icon("power")}</button>
      </article>`,
    )
    .join("")}</div>`;
}

function remoteGrid(list: Remote[]): string {
  if (!list.length)
    return empty("Nenhum controle remoto", "Cadastre uma TV pelo endereço de rede ou use a busca no aplicativo Android.", "tv");
  return `<div class="remote-grid">${list
    .map(
      (remote) => `<button class="remote-card" data-remote="${e(remote.id)}" aria-label="Abrir ${e(remote.name)}"><span class="tile-icon">${icon("tv")}</span><span><strong>${e(remote.name)}</strong><small>${remote.tokenConfigured ? "Pareado" : "Não pareado"}${remote.setupStatus === "failed" ? " · Falha" : ""}</small></span><span class="arrow">${icon("arrow")}</span></button>`,
    )
    .join("")}</div>`;
}

function members(list: Person[]): string {
  if (!list.length)
    return empty("Aguardando a família", "Quando alguém compartilhar a localização, a pessoa aparece aqui.", "users");
  return `<div class="family-members">${list
    .map(
      (person) => `<button class="member-card" data-person="${e(person.id)}">${avatar(person)}<span><strong>${e(person.name)}</strong><small>${person.lastLocatedAt ? date(person.lastLocatedAt) : "Sem localização recente"}</small></span><span class="arrow">${icon("arrow")}</span></button>`,
    )
    .join("")}</div>`;
}

function eventRow(event: Event): string {
  const category = eventCategory(event);
  return `<button class="activity-row" data-event="${e(event.id)}"><span class="tile-icon" data-category="${category}">${icon(category === "location" ? "map" : category === "audio" ? "activity" : "bell")}</span><span class="activity-main"><strong>${e(eventName(event))}</strong><small>${e(eventSource(event))}</small></span><time datetime="${e(event.occurredAt)}">${clock(event.occurredAt)}</time>${event.acknowledgedAt ? "" : '<span class="unread-dot" aria-label="Não reconhecido"></span>'}${icon("arrow")}</button>`;
}

function activityPanel(): string {
  return `<section class="activity-summary panel panel-pad">
    <div class="section-title"><h2>Atividade registrada</h2><select id="activity-hours" aria-label="Período da atividade">${[12, 24, 36, 48].map((hours) => `<option value="${hours}" ${activityHours === hours ? "selected" : ""}>Últimas ${hours} horas</option>`).join("")}</select></div>
    <div id="activity-chart" class="chart-surface" aria-live="polite">${loading("Carregando atividade…")}</div>
    <p class="chart-hint muted">Toque em uma barra para abrir os eventos daquele intervalo.</p>
  </section>`;
}

function favorites(a: Access): string {
  const items: { type: "camera" | "light" | "remote"; id: string; name: string; light?: LightDevice }[] = [];
  if (a.features.camera) cameras.filter((camera) => camera.favorite).forEach((camera) => items.push({ type: "camera", id: camera.id, name: camera.name }));
  if (a.features.lights) lights.filter((light) => light.favorite).forEach((light) => items.push({ type: "light", id: light.id, name: light.name, light }));
  if (a.features.tv) remotes.filter((remote) => remote.favorite).forEach((remote) => items.push({ type: "remote", id: remote.id, name: remote.name }));
  if (!items.length)
    return `<div class="favorites-empty">Nenhum favorito ainda. Abra uma câmera, lâmpada ou controle e toque na estrela para fixar aqui.</div>`;
  return `<div class="favorites-grid">${items
    .map((item) => {
      const lamp = item.light;
      const lit = lamp ? lamp.state.power && lamp.state.online : false;
      const color = lamp ? lightColor(lamp) : "";
      return `<article class="favorite-card" style="${lamp ? `--light-color:${e(color)}` : ""}"><button class="favorite-open" data-${item.type}="${e(item.id)}">${lamp ? `<span class="favorite-orb ${lit ? "on" : ""}">${icon("light")}</span>` : `<span class="tile-icon">${icon(item.type === "camera" ? "camera" : "tv")}</span>`}<strong>${e(item.name)}</strong></button>${lamp ? `<button class="favorite-power" data-light-power="${e(lamp.id)}" data-power="${lamp.state.power ? "off" : "on"}" aria-label="${lamp.state.power ? "Desligar" : "Ligar"} ${e(lamp.name)}" ${lamp.state.online ? "" : "disabled"}>${icon("power")}</button>` : ""}</article>`;
    })
    .join("")}</div>`;
}

function overviewPage(a: Access): string {
  const stats: [string, number, string, string][] = [];
  if (a.features.camera) stats.push(["Câmeras", cameras.length, `${cameras.filter((camera) => camera.setupStatus === "ready").length} disponíveis`, "camera"]);
  if (a.features.notifications) stats.push(["Eventos", events.length, `${events.filter((event) => !event.acknowledgedAt).length} não lidos`, "bell"]);
  if (a.features.location) stats.push(["Família", people.length, `${people.filter((person) => person.lastLocatedAt).length} com localização`, "users"]);
  if (a.viewRules) stats.push(["Regras", rules.length, "Monitoramento das câmeras", "rule"]);
  const devicesTitle = a.features.camera || a.features.lights || a.features.tv
    ? sectionTitle("Um olhar em casa", '<a class="text-link" href="#devices">Todos os dispositivos →</a>')
    : "";
  return `<div class="page-head overview-head"><span class="eyebrow">SUA CASA / AGORA</span><h2>${e(greeting())}</h2><p>${a.features.camera || a.features.notifications || a.features.location ? "Câmeras, acontecimentos e quem importa, no seu próprio servidor." : "Sua conta está pronta. Os módulos liberados para você aparecem aqui."}</p></div>
    ${stats.length ? `<div class="stats">${stats.map(([label, value, hint, ico]) => `<button class="stat" data-stat="${ico}" aria-label="${e(label)}"><div class="stat-label">${e(label)}${icon(ico, "stat-icon")}</div><div class="stat-value">${value}</div><small>${e(hint)}</small></button>`).join("")}</div>` : ""}
    ${(a.features.camera || a.features.lights || a.features.tv) ? `<section class="favorites-section"><div class="section-title"><h2>Favoritos</h2><small class="muted">Acesso rápido ao que você mais usa</small></div>${favorites(a)}</section>` : ""}
    ${devicesTitle}
    ${a.features.camera ? cameraGrid(cameras.slice(0, 3)) : ""}
    ${a.features.lights && lights.length ? `<div class="section-title compact"><h2>Iluminação</h2><a class="text-link" href="#devices">Ver todas →</a></div>${lightGrid(lights.slice(0, 4), true)}` : ""}
    <div class="dashboard-bottom">
      <div>${a.features.notifications ? activityPanel() : ""}</div>
      <div>${a.features.notifications ? `<section><div class="section-title"><h2>Aconteceu por aqui</h2><a class="text-link" href="#events">Ver eventos →</a></div>${events.length ? `<div class="panel">${events.slice(0, 5).map(eventRow).join("")}</div>` : `<div class="panel panel-pad"><p class="muted">Tudo tranquilo por aqui.</p></div>`}</section>` : ""}</div>
    </div>
    ${a.features.location ? `<section><div class="section-title"><h2>Família</h2><a class="text-link" href="#family">Abrir mapa →</a></div>${members(people.slice(0, 3))}</section>` : ""}
  `;
}

async function snapshots(root: HTMLElement, signal: AbortSignal, cleanups: (() => void)[]) {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>("[data-snapshot]"));
  let index = 0;
  const worker = async () => {
    while (index < images.length && !signal.aborted) {
      const img = images[index++];
      try {
        const blob = await api.blob(`/cameras/${key(img.dataset.snapshot!)}/snapshot`, signal);
        if (signal.aborted) return;
        const url = URL.createObjectURL(blob);
        cleanups.push(() => URL.revokeObjectURL(url));
        img.src = url;
        img.hidden = false;
      } catch {
        if (!signal.aborted) {
          const notice = document.createElement("span");
          notice.className = "preview-failure";
          notice.textContent = "Imagem indisponível";
          img.parentElement?.append(notice);
        }
      }
    }
  };
  await Promise.all([worker(), worker()]);
}

async function refreshChart() {
  if (!api.token || !access().features.notifications || (page !== "overview" && page !== "events")) return;
  const request = ++chartRequest;
  const target = document.getElementById("activity-chart");
  if (!target) return;
  try {
    const buckets = await api.activity(activityHours);
    if (request !== chartRequest || !target.isConnected) return;
    activityBuckets = buckets;
    const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
    const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    const interval = activityHours / 12;
    target.innerHTML = `<span class="muted">${total} eventos · intervalos de ${interval} h</span><div class="chart" role="group" aria-label="${e(buckets.map((bucket) => `${date(bucket.start)} a ${date(bucket.end)}: ${bucket.count} eventos`).join("; "))}">${buckets.map((bucket, index) => `<button class="bar" data-bucket-index="${index}" style="height:${bucket.count ? Math.max(6, (bucket.count / max) * 100) : 0}%" title="${e(date(bucket.start))} – ${e(date(bucket.end))}: ${bucket.count} eventos" aria-label="${e(`${bucket.count} eventos de ${date(bucket.start)} a ${date(bucket.end)}`)}"></button>`).join("")}</div><div class="chart-legend"><span>${e(date(buckets[0]?.start))}</span><span>${e(date(buckets[11]?.end))}</span></div>`;
    target.onclick = (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-bucket-index]") : null;
      if (!button) return;
      const bucket = activityBuckets[Number(button.dataset.bucketIndex)];
      if (bucket) void openInterval(bucket);
    };
  } catch {
    if (request === chartRequest && target.isConnected)
      target.innerHTML = '<p class="muted">Não foi possível carregar a atividade. Tentaremos novamente automaticamente.</p>';
  }
}

function eventsPage(a: Access): string {
  const unread = events.filter((event) => !event.acknowledgedAt).length;
  return `${a.features.notifications ? activityPanel() : ""}
    <div class="filter-bar"><input id="event-search" aria-label="Buscar eventos" placeholder="Buscar acontecimento…" value="${e(eventSearch)}"/><select id="event-camera" aria-label="Filtrar câmera"><option value="">Todas as câmeras</option>${cameras.map((camera) => `<option value="${e(camera.id)}" ${eventCamera === camera.id ? "selected" : ""}>${e(camera.name)}</option>`).join("")}<option value="tracking" ${eventCamera === "tracking" ? "selected" : ""}>Localização</option></select><select id="event-type" aria-label="Filtrar tipo"><option value="">Todos os tipos</option>${Object.entries(labels).map(([id, label]) => `<option value="${id}" ${eventType === id ? "selected" : ""}>${e(label)}</option>`).join("")}</select><select id="event-state" aria-label="Filtrar status"><option value="">Todos os status</option><option value="pending" ${eventState === "pending" ? "selected" : ""}>Não reconhecidos</option><option value="ack" ${eventState === "ack" ? "selected" : ""}>Reconhecidos</option></select></div>
    <div class="events-toolbar"><span class="muted">${events.length} registros · ${unread} não reconhecidos</span><button id="ack-all" class="quiet" ${unread ? "" : "disabled"}>${icon("check")} Marcar todos como lidos</button></div>
    <div id="event-list"></div>`;
}

function renderEventList() {
  const target = document.getElementById("event-list");
  if (!target) return;
  const list = events.filter(
    (event) =>
      (!eventSearch ||
        `${eventName(event)} ${eventSource(event)}`.toLocaleLowerCase().includes(eventSearch.toLocaleLowerCase())) &&
      (!eventCamera || (eventCamera === "tracking" ? event.source === "tracking" : event.cameraId === eventCamera)) &&
      (!eventType || event.type === eventType) &&
      (!eventState || (eventState === "ack" ? !!event.acknowledgedAt : !event.acknowledgedAt)),
  );
  target.innerHTML = list.length
    ? `<div class="panel table-wrap"><table class="event-table"><thead><tr><th>Acontecimento</th><th class="desktop-col">Origem</th><th>Quando</th><th class="desktop-col">Status</th><th><span class="muted">Detalhes</span></th></tr></thead><tbody>${list
        .map(
          (event) => `<tr><td><span class="event-type"><span class="tile-icon">${icon(eventCategory(event) === "location" ? "map" : "bell")}</span>${e(eventName(event))}</span></td><td class="desktop-col">${e(eventSource(event))}</td><td>${date(event.occurredAt)}</td><td class="desktop-col"><span class="pill ${event.acknowledgedAt ? "" : "pending"}">${event.acknowledgedAt ? "Reconhecido" : "Não reconhecido"}</span></td><td><button class="icon-button" data-event="${e(event.id)}" aria-label="Abrir ${e(eventName(event))}">${icon("arrow")}</button></td></tr>`,
        )
        .join("")}</tbody></table></div>`
    : empty("Nenhum evento encontrado", "Experimente outros filtros ou aguarde a próxima detecção.");
}

async function openInterval(bucket: ActivityBucket, cameraId = eventCamera === "tracking" ? "" : eventCamera) {
  const version = openDetails("Eventos do intervalo", "ATIVIDADE");
  let offset = 0;
  let loaded: Event[] = [];
  dialogBody.innerHTML = `<div class="interval-summary"><strong>${e(date(bucket.start))}</strong><span>até ${e(date(bucket.end))}</span><span class="badge">${bucket.count} eventos</span></div><div id="interval-list">${loading()}</div><button id="interval-more" class="quiet" hidden>Carregar mais</button>`;
  const list = $("#interval-list");
  const more = $<HTMLButtonElement>("#interval-more");
  const load = async () => {
    more.disabled = true;
    more.textContent = "Carregando…";
    try {
      const next = await api.intervalEvents(bucket, offset, cameraId);
      if (version !== dialogVersion) return;
      loaded = [...loaded, ...next];
      list.innerHTML = loaded.length
        ? `<div class="panel">${loaded.map(eventRow).join("")}</div>`
        : empty("Nenhum evento neste intervalo", "A barra está vazia, mas o período continua consultável.");
      offset += next.length;
      more.hidden = next.length < 100;
      more.disabled = false;
      more.textContent = "Carregar mais";
      list.querySelectorAll<HTMLElement>("[data-event]").forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.dataset.event;
          if (id) { dialog.close(); void openEvent(id); }
        });
      });
    } catch (error) {
      if (version === dialogVersion) {
        list.innerHTML = `<p class="error">${e(errorText(error))}</p>`;
        more.disabled = false;
        more.textContent = "Tentar novamente";
      }
    }
  };
  more.onclick = () => void load();
  await load();
}

async function openEvent(id: string) {
  const version = openDetails("Evento", "ACONTECIMENTO");
  try {
    const event = await api.event(id);
    if (version !== dialogVersion) return;
    $("#detail-title").textContent = eventName(event);
    dialogBody.innerHTML = `${event.source === "tracking" ? "" : `<div class="media-stage" id="event-media"><span>${event.clipStatus === "ready" ? "Clipe disponível" : event.clipStatus === "processing" ? "Preparando o clipe…" : "Sem clipe salvo"}</span></div>`}${dl([
      ["Origem", eventSource(event)],
      ["Quando", date(event.occurredAt)],
      ["Status", event.acknowledgedAt ? `Reconhecido em ${date(event.acknowledgedAt)}` : "Não reconhecido"],
      ...(eventCategory(event) === "location" ? [] : [["Confiança", `${Math.round(event.confidence * 100)}%`] as [string, string]]),
      ...(event.clipStatus ? [["Clipe", event.clipStatus === "ready" ? "Pronto" : event.clipStatus === "processing" ? "Processando" : event.clipStatus] as [string, string]] : []),
    ])}<div class="media-actions">${event.clipStatus === "ready" ? `<button id="play-clip" class="primary">${icon("play")} Reproduzir clipe</button>` : ""}${event.cameraId && access().features.camera ? `<button id="event-camera-link" class="quiet">${icon("camera")} Abrir câmera</button>` : ""}</div>${event.acknowledgedAt ? "" : `<button id="ack-event" class="primary wide">${icon("check")} Marcar como lido</button>`}<p id="event-action-status" class="error" role="status"></p>`;
    $("#event-camera-link")?.addEventListener("click", () => {
      const cameraId = event.cameraId;
      if (cameraId) { dialog.close(); void openCamera(cameraId); }
    });
    $("#ack-event")?.addEventListener("click", async (actionEvent) => {
      const button = actionEvent.currentTarget as HTMLButtonElement;
      button.disabled = true;
      try {
        await api.acknowledgeEvent(event.id);
        event.acknowledgedAt = new Date().toISOString();
        toast("Evento marcado como lido.");
        signature = "";
        void refresh(true);
        dialog.close();
      } catch (error) {
        $("#event-action-status").textContent = errorText(error);
        button.disabled = false;
      }
    });
    if (event.clipStatus === "ready") {
      $("#play-clip")?.addEventListener("click", async (clickEvent) => {
        const button = clickEvent.currentTarget as HTMLButtonElement;
        button.disabled = true;
        button.textContent = "Carregando clipe…";
        try {
          const blob = await api.eventClip(event.id);
          if (version !== dialogVersion) return;
          const url = URL.createObjectURL(blob);
          modalCleanups.push(() => URL.revokeObjectURL(url));
          $("#event-media").innerHTML = `<video src="${url}" controls autoplay playsinline></video>`;
          button.textContent = "Clipe carregado";
        } catch (error) {
          if (version === dialogVersion) {
            button.disabled = false;
            button.textContent = "Tentar carregar clipe novamente";
            $("#event-action-status").textContent = errorText(error);
          }
        }
      });
    }
    if (event.clipStatus === "processing") {
      const timer = window.setTimeout(async () => {
        if (version !== dialogVersion || !dialog.open) return;
        try {
          const next = await api.event(event.id);
          if (next.clipStatus !== "processing" && version === dialogVersion) void openEvent(event.id);
        } catch {}
      }, 3000);
      modalCleanups.push(() => clearTimeout(timer));
    }
  } catch (error) {
    if (version === dialogVersion) dialogBody.innerHTML = `<p class="error">${e(errorText(error, "Evento indisponível."))}</p>`;
  }
}

function devicesPage(a: Access): string {
  const tabs = ([
    { id: "cameras", label: "Câmeras", enabled: a.features.camera },
    { id: "lights", label: "Luzes", enabled: a.features.lights },
    { id: "tv", label: "TV", enabled: a.features.tv },
  ] as const).filter((tab) => tab.enabled);
  if (!tabs.some((tab) => tab.id === deviceTab)) deviceTab = tabs[0]?.id || "cameras";
  const current = tabs.find((tab) => tab.id === deviceTab);
  const addLabel = deviceTab === "cameras" ? "Adicionar câmera" : deviceTab === "lights" ? "Adicionar lâmpada" : "Adicionar TV";
  const addId = deviceTab === "cameras" ? "add-camera" : deviceTab === "lights" ? "add-light" : "add-remote";
  const adminAction = api.admin ? `<button id="${addId}" class="primary">${icon("plus")} ${addLabel}</button>` : "";
  let panel = "";
  if (deviceTab === "cameras") {
    panel = `${api.admin ? "" : '<p class="notice">O cadastro de câmeras é feito por um administrador. Você pode abrir o vídeo, PTZ, capturas e eventos.</p>'}<div class="devices-toolbar">${adminAction}<button id="refresh-cameras" class="quiet">${icon("refresh")} Atualizar status</button></div>${cameraGrid(cameras)}${a.viewRules ? `<section class="devices-rules">${sectionTitle("Regras das câmeras", '<a class="text-link" href="#rules">Gerenciar regras →</a>', "Detecção, horários, ações e destinatários.")}${rules.length ? `<div class="panel">${rules.slice(0, 5).map((rule) => `<button class="activity-row" data-rule="${e(rule.id)}"><span class="tile-icon">${icon("rule")}</span><span class="activity-main"><strong>${e(rule.name)}</strong><small>${e(cameraName(rule.cameraId))} · ${e(rule.detectorTypes.map((type) => labels[type] || type).join(", "))}</small></span>${icon("arrow")}</button>`).join("")}</div>` : `<p class="muted">Nenhuma regra cadastrada.</p>`}</section>` : ""}`;
  } else if (deviceTab === "lights") {
    panel = `${api.admin ? "" : '<p class="notice">O cadastro de lâmpadas é feito por um administrador. Você pode ligar, ajustar cor, brilho e temperatura.</p>'}<div class="devices-toolbar">${adminAction}</div>${lightGrid(lights)}`;
  } else {
    panel = `<div class="devices-toolbar">${adminAction}</div><p class="notice">A busca automática de TVs usa a rede Wi-Fi do celular e por isso acontece no aplicativo Android. No navegador, cadastre a TV pelo endereço IP e pareie com um toque.</p>${remoteGrid(remotes)}`;
  }
  return `<div class="page-head devices-head"><span class="eyebrow">CASA / DISPOSITIVOS</span><h2>${e(current?.label || "Dispositivos")}</h2><p>${deviceTab === "cameras" ? "Imagem ao vivo, capturas, PTZ e histórico de cada câmera." : deviceTab === "lights" ? "Luzes locais, sem depender da nuvem do fabricante." : "Controle a TV pela rede local, com as mesmas teclas do aplicativo."}</p></div>
    <div class="segmented" role="tablist" aria-label="Tipo de dispositivo">${tabs.map((tab) => `<button role="tab" aria-selected="${tab.id === deviceTab}" data-tab="${tab.id}">${e(tab.label)}</button>`).join("")}</div>
    <div id="device-panel">${panel}</div>`;
}

function cameraIconOptions(selected = "camera"): string {
  return [
    ["camera", "Câmera"], ["nursery", "Quarto infantil"], ["baby", "Bebê"], ["bottle", "Mamadeira"],
    ["dog", "Cachorro"], ["bedroom", "Quarto"], ["office", "Escritório"], ["entrance", "Entrada"],
    ["living_room", "Sala"], ["yard", "Quintal"], ["garage", "Garagem"], ["kitchen", "Cozinha"], ["bathroom", "Banheiro"],
  ].map(([value, label]) => `<option value="${value}" ${selected === value ? "selected" : ""}>${label}</option>`).join("");
}

function openCameraForm(camera?: Camera) {
  openDetails(camera ? `Editar ${camera.name}` : "Adicionar câmera", camera ? "CÂMERA · EDIÇÃO" : "CÂMERA · ONVIF");
  dialog.classList.add("wide");
  dialogBody.innerHTML = `<form id="camera-form" class="editor-form">
    <section class="editor-section"><h3>Identificação</h3><label class="field-label" for="camera-name">Nome da câmera</label><input id="camera-name" name="name" required maxlength="100" value="${e(camera?.name || "")}" autocomplete="off"><label class="field-label" for="camera-icon">Ambiente</label><select id="camera-icon" name="icon">${cameraIconOptions(camera?.icon)}</select></section>
    <section class="editor-section"><h3>Rede e acesso</h3><label class="field-label" for="camera-host">IP ou hostname</label><input id="camera-host" name="host" required value="${e(camera?.host || "")}" autocomplete="off" placeholder="192.168.0.20"><label class="field-label" for="camera-port">Porta ONVIF</label><input id="camera-port" name="port" type="number" min="1" max="65535" value="${camera?.port || 2020}"><label class="field-label" for="camera-user">Conta da câmera</label><input id="camera-user" name="username" value="${e(camera ? "" : "")}" autocomplete="username" ${camera ? "" : "required"}><label class="field-label" for="camera-password">Senha da câmera</label><input id="camera-password" name="password" type="password" autocomplete="new-password" ${camera ? "" : "required"}><p class="muted">${camera ? "Deixe usuário e senha em branco para manter as credenciais atuais." : "O endereço RTSP principal é configurado automaticamente. A senha fica criptografada no servidor e nunca volta para o navegador."}</p></section>
    <p id="camera-form-status" class="error" role="status"></p>
    <div class="editor-footer"><button type="button" class="quiet" id="camera-cancel">Cancelar</button><button type="submit" class="primary">${camera ? "Salvar alterações" : "Salvar e validar"}</button></div>
  </form>`;
  $("#camera-cancel").onclick = () => dialog.close();
  const form = $<HTMLFormElement>("#camera-form");
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    $("#camera-form-status").textContent = "";
    const data = new FormData(form);
    const input: CameraInput = {
      name: String(data.get("name") || "").trim(),
      icon: String(data.get("icon") || "camera"),
      host: String(data.get("host") || "").trim(),
      port: Number(data.get("port")) || 2020,
      username: String(data.get("username") || "").trim(),
      password: String(data.get("password") || ""),
      alerts: camera?.alerts ?? defaultAlertPresentation,
    };
    try {
      if (camera) await api.updateCamera(camera.id, input);
      else {
        const operation = await api.createCamera(input);
        if (operation.camera) cameras = [...cameras.filter((item) => item.id !== operation.camera!.id), operation.camera];
      }
      dialog.close();
      toast(camera ? "Câmera atualizada." : "Câmera salva. A validação ONVIF continua no servidor.");
      signature = "";
      void refresh(true);
    } catch (error) {
      $("#camera-form-status").textContent = errorText(error);
      button.disabled = false;
    }
  };
}

async function openCamera(cameraId: string) {
  const camera = cameras.find((item) => item.id === cameraId);
  if (!camera) return;
  const version = openDetails(camera.name, "CÂMERA");
  dialog.classList.add("wide");
  const canPtz = camera.capabilities.ptz;
  const canZoom = camera.capabilities.zoom;
  dialogBody.innerHTML = `<div class="camera-live-layout">
    <div class="camera-live-main">
      <div class="media-stage camera-stage"><video id="live-video" autoplay muted playsinline controls></video><div id="live-overlay" class="live-overlay">${loading("Conectando…")}</div></div>
      <p id="live-status" class="notice" role="status">Preparando o vídeo…</p>
      <div class="media-actions"><button id="camera-reconnect">${icon("refresh")} Reconectar</button><button id="camera-sound">${icon("activity")} Som</button><button id="camera-fullscreen">${icon("grid")} Tela cheia</button><button id="camera-snapshot">${icon("camera")} Captura</button><button id="camera-recording">${icon("download")} Últimos 30 s</button><button id="camera-stats">${icon("activity")} Estatísticas</button><button id="camera-favorite" class="quiet" aria-pressed="${camera.favorite}">${icon("star")} ${camera.favorite ? "Favorita" : "Favoritar"}</button></div>
      <div id="camera-captured"></div>
      ${canPtz || canZoom ? `<section class="camera-controls">${canPtz ? '<div class="ptz-pad" aria-label="Controle PTZ"><button class="ptz-up" data-ptz-pan="0" data-ptz-tilt="0.65" aria-label="Mover para cima">▲</button><button class="ptz-left" data-ptz-pan="-0.65" data-ptz-tilt="0" aria-label="Mover para a esquerda">◀</button><button class="ptz-ok" disabled aria-label="Centro">●</button><button class="ptz-right" data-ptz-pan="0.65" data-ptz-tilt="0" aria-label="Mover para a direita">▶</button><button class="ptz-down" data-ptz-pan="0" data-ptz-tilt="-0.65" aria-label="Mover para baixo">▼</button></div>' : ""}${canZoom ? '<div class="zoom-controls"><span>Zoom</span><button id="zoom-out" aria-label="Afastar">−</button><button id="zoom-in" aria-label="Aproximar">+</button></div>' : ""}</section>` : ""}
      ${canPtz ? '<section id="presets" class="presets-section"><div class="section-title"><h2>Posições fixas</h2></div><div id="preset-list">Carregando…</div><div class="preset-form"><input id="preset-name" placeholder="Nome da posição" maxlength="60" aria-label="Nome da posição"><button id="preset-save">Salvar posição</button></div></section>' : ""}
    </div>
    <aside class="camera-live-side">
      ${dl([
        ["Estado", setupLabel(camera.setupStatus)],
        ["Endereço", `${camera.host}:${camera.port}`],
        ...(camera.setupError ? [["Erro do servidor", camera.setupError] as [string, string]] : []),
        ["Recursos", [camera.capabilities.audio ? "áudio" : "", camera.capabilities.ptz ? "PTZ" : "", camera.capabilities.zoom ? "zoom" : "", camera.capabilities.snapshot ? "captura" : ""].filter(Boolean).join(" · ") || "básico"],
      ])}
      <div class="camera-admin-actions">${api.admin ? `<button id="camera-edit">${icon("edit")} Editar</button><button id="camera-rediscover">${icon("refresh")} Redescobrir IP</button><button id="camera-delete" class="danger quiet">${icon("trash")} Remover</button>` : ""}</div>
      <div id="camera-delete-confirm" class="notice danger-zone" hidden><p>Remover ${e(camera.name)} do Valky? A configuração física da câmera não muda.</p><div class="inline-actions"><button id="camera-delete-confirm-button" class="danger">Confirmar remoção</button><button id="camera-delete-cancel" class="quiet">Cancelar</button></div></div>
      ${access().features.notifications ? `<div class="section-title compact"><h2>Últimos eventos</h2></div><div id="camera-events"></div>` : ""}
      ${access().viewRules ? `<div class="section-title compact"><h2>Regras</h2></div><div id="camera-rules"></div>` : ""}
    </aside>
  </div>`;
  const video = $<HTMLVideoElement>("#live-video");
  const status = $("#live-status");
  let stop: () => void = () => {};
  const connect = () => {
    stop();
    try {
      stop = live(camera.id, video, (text) => {
        status.textContent = text;
        const overlay = $("#live-overlay");
        if (overlay) overlay.hidden = text.startsWith("Ao vivo");
      });
    } catch {
      status.textContent = "WebRTC não está disponível neste navegador.";
    }
  };
  connect();
  modalCleanups.push(() => stop());
  $("#camera-reconnect").onclick = connect;
  $("#camera-sound").onclick = (event) => {
    video.muted = !video.muted;
    (event.currentTarget as HTMLButtonElement).innerHTML = `${icon("activity")} ${video.muted ? "Som" : "Mudo"}`;
  };
  $("#camera-fullscreen").onclick = () => {
    if (!document.fullscreenElement) void video.requestFullscreen?.().catch(() => toast("Este navegador não abriu a tela cheia.", true));
    else void document.exitFullscreen?.();
  };

  const captured = $("#camera-captured");
  $("#camera-snapshot").onclick = async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = "Carregando…";
    try {
      const blob = await api.blob(`/cameras/${key(camera.id)}/snapshot`);
      const url = URL.createObjectURL(blob);
      modalCleanups.push(() => URL.revokeObjectURL(url));
      captured.innerHTML = `<figure class="captured-media"><img src="${url}" alt="Captura de ${e(camera.name)}"><figcaption><a href="${url}" download="Valky-${e(camera.name.replace(/[^A-Za-z0-9_-]+/g, "-"))}.jpg">${icon("download")} Baixar captura</a></figcaption></figure>`;
    } catch (error) {
      captured.innerHTML = `<p class="error">${e(errorText(error, "Captura indisponível."))}</p>`;
    } finally {
      button.disabled = false;
      button.innerHTML = `${icon("camera")} Captura`;
    }
  };
  $("#camera-recording").onclick = async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = "Carregando…";
    try {
      const blob = await api.blob(`/cameras/${key(camera.id)}/recording`);
      const url = URL.createObjectURL(blob);
      modalCleanups.push(() => URL.revokeObjectURL(url));
      captured.innerHTML = `<figure class="captured-media"><video src="${url}" controls playsinline></video><figcaption><a href="${url}" download="Valky-${e(camera.name.replace(/[^A-Za-z0-9_-]+/g, "-"))}.mp4">${icon("download")} Baixar gravação</a></figcaption></figure>`;
    } catch (error) {
      captured.innerHTML = `<p class="error">${e(errorText(error, "Gravação recente indisponível."))}</p>`;
    } finally {
      button.disabled = false;
      button.innerHTML = `${icon("download")} Últimos 30 s`;
    }
  };
  $("#camera-stats").onclick = () => void openCameraStats(camera.id);
  $("#camera-favorite").onclick = async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const next = !camera.favorite;
    button.disabled = true;
    try {
      await api.favorite("camera", camera.id, next);
      camera.favorite = next;
      button.setAttribute("aria-pressed", String(next));
      button.innerHTML = `${icon("star")} ${next ? "Favorita" : "Favoritar"}`;
      toast(next ? "Câmera adicionada aos favoritos." : "Câmera removida dos favoritos.");
      signature = "";
      void refresh(true);
    } catch (error) {
      toast(errorText(error), true);
    } finally {
      button.disabled = false;
    }
  };
  $("#camera-edit")?.addEventListener("click", () => { dialog.close(); openCameraForm(camera); });
  $("#camera-rediscover")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    button.textContent = "Procurando…";
    try {
      const updated = await api.rediscoverCamera(camera.id);
      cameras = cameras.map((item) => (item.id === updated.id ? updated : item));
      toast("Câmera encontrada na rede.");
      signature = "";
      void refresh(true);
      dialog.close();
    } catch (error) {
      toast(errorText(error), true);
      button.disabled = false;
      button.textContent = "Redescobrir IP";
    }
  });
  $("#camera-delete")?.addEventListener("click", () => {
    $("#camera-delete-confirm").hidden = false;
    $("#camera-delete-confirm-button").focus();
  });
  $("#camera-delete-cancel")?.addEventListener("click", () => { $("#camera-delete-confirm").hidden = true; });
  $("#camera-delete-confirm-button")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      await api.deleteCamera(camera.id);
      dialog.close();
      toast("Câmera removida.");
      signature = "";
      void refresh(true);
    } catch (error) {
      toast(errorText(error), true);
      button.disabled = false;
    }
  });

  const eventTarget = $("#camera-events");
  if (eventTarget) {
    const own = events.filter((event) => event.cameraId === camera.id).slice(0, 4);
    eventTarget.innerHTML = own.length
      ? `<div class="panel">${own.map(eventRow).join("")}</div>`
      : `<p class="muted">Nenhum evento desta câmera no período carregado.</p>`;
    eventTarget.querySelectorAll<HTMLElement>("[data-event]").forEach((button) => {
      button.addEventListener("click", () => { const id = button.dataset.event; if (id) { dialog.close(); void openEvent(id); } });
    });
  }
  const rulesTarget = $("#camera-rules");
  if (rulesTarget) {
    const own = rules.filter((rule) => rule.cameraId === camera.id);
    rulesTarget.innerHTML = own.length
      ? `<div class="panel">${own.map((rule) => `<button class="activity-row" data-rule="${e(rule.id)}"><span class="tile-icon">${icon("rule")}</span><span class="activity-main"><strong>${e(rule.name)}</strong><small>${e(rule.detectorTypes.map((type) => labels[type] || type).join(", "))}</small></span>${icon("arrow")}</button>`).join("")}</div>`
      : `<p class="muted">Nenhuma regra para esta câmera.</p>`;
    rulesTarget.querySelectorAll<HTMLElement>("[data-rule]").forEach((button) => {
      button.addEventListener("click", () => { const id = button.dataset.rule; if (id) { dialog.close(); void openRule(id); } });
    });
  }

  if (canPtz) {
    const ptz = (pan: number, tilt: number, zoom = 0) => api.ptz(camera.id, "move", pan, tilt, zoom).catch((error) => toast(errorText(error), true));
    const stopPtz = () => api.ptz(camera.id, "stop").catch(() => {});
    dialogBody.querySelectorAll<HTMLButtonElement>("[data-ptz-pan]").forEach((button) => {
      const pan = Number(button.dataset.ptzPan), tilt = Number(button.dataset.ptzTilt);
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        void ptz(pan, tilt);
      });
      const release = () => { void stopPtz(); };
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("pointerleave", release);
    });
    $("#zoom-in")?.addEventListener("click", () => { void ptz(0, 0, 0.55); setTimeout(stopPtz, 220); });
    $("#zoom-out")?.addEventListener("click", () => { void ptz(0, 0, -0.55); setTimeout(stopPtz, 220); });
    void loadPresets(camera);
    $("#preset-save")?.addEventListener("click", async () => {
      const input = $<HTMLInputElement>("#preset-name");
      const name = input.value.trim() || "Posição";
      try {
        await api.savePreset(camera.id, name);
        input.value = "";
        await loadPresets(camera);
        toast("Posição salva.");
      } catch (error) { toast(errorText(error), true); }
    });
  }
  if (camera.setupStatus === "pending") {
    const started = Date.now();
    const poll = setInterval(async () => {
      if (version !== dialogVersion || !dialog.open || Date.now() - started > 120_000) {
        clearInterval(poll);
        return;
      }
      try {
        const list = await api.get<Camera[]>("/cameras");
        const updated = list.find((item) => item.id === camera.id);
        if (updated) {
          cameras = list;
          if (updated.setupStatus !== "pending") {
            clearInterval(poll);
            dialog.close();
            toast(updated.setupStatus === "ready" ? "Câmera pronta." : "A configuração da câmera falhou.", updated.setupStatus !== "ready");
            signature = "";
            void refresh(true);
          }
        }
      } catch {}
    }, 2500);
    modalCleanups.push(() => clearInterval(poll));
  }
}

async function loadPresets(camera: Camera) {
  const target = $("#preset-list");
  if (!target) return;
  try {
    const presets = await api.presets(camera.id);
    target.innerHTML = presets.length
      ? `<div class="preset-list">${presets.map((preset) => {
          const pinned = camera.startupPresetToken === preset.token;
          return `<div class="preset-row ${pinned ? "pinned" : ""}"><button class="preset-goto" data-preset-goto="${e(preset.token)}">${icon("map")} ${e(preset.name)}</button><button class="icon-button" data-preset-pin="${e(preset.token)}" aria-label="${pinned ? "Remover fixação" : "Fixar ao iniciar"}">${icon("pin")}</button><button class="icon-button danger" data-preset-delete="${e(preset.token)}" aria-label="Remover posição">${icon("trash")}</button></div>`;
        }).join("")}</div>`
      : `<p class="muted">Nenhuma posição salva. Mova a câmera e toque em Salvar.</p>`;
    target.querySelectorAll<HTMLElement>("[data-preset-goto]").forEach((button) => {
      button.addEventListener("click", () => void api.gotoPreset(camera.id, button.dataset.presetGoto || "").catch((error) => toast(errorText(error), true)));
    });
    target.querySelectorAll<HTMLElement>("[data-preset-pin]").forEach((button) => {
      button.addEventListener("click", async () => {
        const token = button.dataset.presetPin || "";
        try {
          const updated = await api.startupPreset(camera.id, camera.startupPresetToken === token ? "" : token);
          camera.startupPresetToken = updated.startupPresetToken || "";
          await loadPresets(camera);
        } catch (error) { toast(errorText(error), true); }
      });
    });
    target.querySelectorAll<HTMLElement>("[data-preset-delete]").forEach((button) => {
      button.addEventListener("click", async () => {
        if (!window.confirm("Remover esta posição da câmera?")) return;
        try {
          await api.deletePreset(camera.id, button.dataset.presetDelete || "");
          await loadPresets(camera);
        } catch (error) { toast(errorText(error), true); }
      });
    });
  } catch (error) {
    target.innerHTML = `<p class="error">${e(errorText(error))}</p>`;
  }
}

async function openCameraStats(cameraId: string) {
  const version = openDetails("Estatísticas", "CÂMERA · 30 DIAS");
  dialogBody.innerHTML = loading("Calculando estatísticas…");
  try {
    const stats = await api.cameraStats(cameraId);
    if (version !== dialogVersion) return;
    const maxDay = Math.max(1, ...stats.byDay.map((item) => item.count));
    const maxHour = Math.max(1, ...stats.byHour);
    dialogBody.innerHTML = `<p class="muted">Últimos ${stats.days} dias</p><div class="stats stats-compact"><div class="stat"><div class="stat-label">Eventos</div><div class="stat-value">${stats.total}</div></div><div class="stat"><div class="stat-label">Não lidos</div><div class="stat-value">${stats.unread}</div></div><div class="stat"><div class="stat-label">Confiança média</div><div class="stat-value">${Math.round(stats.averageConfidence * 100)}%</div></div><div class="stat"><div class="stat-label">Com clipe</div><div class="stat-value">${stats.withClip}</div></div></div>
      ${stats.byType.length ? `<div class="section-title"><h2>Por tipo</h2></div><div class="panel panel-pad">${stats.byType.map((item) => `<div class="stat-line"><span>${e(labels[item.type] || item.type)}</span><strong>${item.count}</strong></div>`).join("")}</div>` : ""}
      ${stats.byDay.length ? `<div class="section-title"><h2>Por dia</h2></div><div class="chart mini">${stats.byDay.map((item) => `<button class="bar" data-day="${e(item.date)}" style="height:${Math.max(4, (item.count / maxDay) * 100)}%" title="${e(item.date)}: ${item.count}" aria-label="${e(item.date)}: ${item.count} eventos"></button>`).join("")}</div>` : ""}
      ${stats.byHour.length ? `<div class="section-title"><h2>Por hora (UTC)</h2></div><div class="chart mini">${stats.byHour.map((count, hour) => `<button class="bar" data-hour="${hour}" style="height:${Math.max(4, (count / maxHour) * 100)}%" title="${String(hour).padStart(2, "0")}:00: ${count}" aria-label="${String(hour).padStart(2, "0")}: ${count} eventos"></button>`).join("")}</div>` : ""}
      ${stats.lastEventAt ? `<p class="muted">Último evento: ${e(date(stats.lastEventAt))}</p>` : `<p class="muted">Nenhum evento no período.</p>`}`;
    dialogBody.querySelectorAll<HTMLElement>("[data-day]").forEach((button) => {
      button.addEventListener("click", () => {
        const value = button.dataset.day || "";
        const start = new Date(`${value}T00:00:00Z`);
        if (Number.isNaN(start.getTime())) return;
        const end = new Date(start.getTime() + 86_400_000);
        const bucket = { start: start.toISOString(), end: end.toISOString(), count: 0 };
        dialog.close();
        void openInterval(bucket, cameraId);
      });
    });
    dialogBody.querySelectorAll<HTMLElement>("[data-hour]").forEach((button) => {
      button.addEventListener("click", () => {
        const hour = Number(button.dataset.hour);
        const now = new Date();
        const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour));
        const end = new Date(start.getTime() + 3_600_000);
        dialog.close();
        void openInterval({ start: start.toISOString(), end: end.toISOString(), count: 0 }, cameraId);
      });
    });
  } catch (error) {
    if (version === dialogVersion) dialogBody.innerHTML = `<p class="error">${e(errorText(error))}</p>`;
  }
}

async function applyLight(id: string, patch: Record<string, unknown>): Promise<LightDevice> {
  const updated = await api.controlLight(id, patch);
  lights = lights.map((item) => (item.id === id ? updated : item));
  signature = "";
  return updated;
}

function openLight(lightId: string) {
  const light = lights.find((item) => item.id === lightId);
  if (!light) return;
  openDetails(light.name, "ILUMINAÇÃO");
  const caps = light.capabilities || { brightness: true, colorTemperature: true, color: true };
  const disabled = light.state.online ? "" : "disabled";
  const memory = lightModeValues.get(lightId) || { color: light.state.color.value || light.state.brightness, white: light.state.brightness };
  lightModeValues.set(lightId, memory);
  let tab = light.state.mode === "color" ? "color" : "white";
  let hue = light.state.color.hue, saturation = light.state.color.saturation, temperature = light.state.temperatureKelvin;
  let whitePinX = Math.max(0, Math.min(1, (light.state.temperatureKelvin - 2700) / 3800));
  let whitePinY = 0.5;
  let power = light.state.power;

  dialogBody.innerHTML = `<div class="lamp-sheet">
    <div class="lamp-head"><span class="lamp-orb">${icon("light")}</span><div class="lamp-name"><strong>${e(light.name)}</strong><small id="lamp-state">${light.state.online ? `${power ? "Ligada" : "Desligada"} · ${light.state.brightness}%` : "Indisponível"}</small></div><button id="light-favorite" class="icon-button" aria-pressed="${light.favorite}" aria-label="${light.favorite ? "Remover dos favoritos" : "Favoritar"}">${icon("star")}</button><button id="light-toggle" class="lamp-switch ${power ? "on" : ""}" ${disabled}>${power ? "Desligar" : "Ligar"}</button></div>
    <div class="lamp-tabs"><button id="lamp-tab-color">Cor</button><button id="lamp-tab-white">Branco</button></div>
    <div id="lamp-panel-color" class="lamp-panel">${caps.color ? '<div class="lamp-block" id="lamp-color"><span class="lamp-veil"></span><span class="lamp-pin" id="lamp-color-pin"></span></div><div class="lamp-presets">' + [6, 32, 52, 142, 196, 266, 318].map((preset) => `<button type="button" data-hue="${preset}" style="--swatch:hsl(${preset} 75% 55%)" aria-label="Cor ${preset} graus"></button>`).join("") + "</div>" : ""}${caps.brightness ? `<label class="lamp-slider">Brilho <output id="lamp-value-color"></output><input id="lamp-brightness-color" type="range" min="1" max="100" ${disabled}></label>` : ""}</div>
    <div id="lamp-panel-white" class="lamp-panel">${caps.colorTemperature ? '<div class="lamp-block white" id="lamp-white"><span class="lamp-pin" id="lamp-white-pin"></span></div><div class="lamp-presets warm"><button type="button" data-kelvin="2700">Quente</button><button type="button" data-kelvin="4000">Neutra</button><button type="button" data-kelvin="6500">Fria</button></div>' : ""}${caps.brightness ? `<label class="lamp-slider">Brilho <output id="lamp-value-white"></output><input id="lamp-brightness-white" type="range" min="1" max="100" ${disabled}></label>` : ""}</div>
    ${api.admin ? `<div class="lamp-admin"><button id="light-edit">${icon("edit")} Editar</button><button id="light-delete" class="danger quiet">${icon("trash")} Remover</button></div><div id="light-delete-confirm" class="notice danger-zone" hidden><p>Remover ${e(light.name)} do Valky? A configuração física não será alterada.</p><div class="inline-actions"><button id="light-delete-confirm-button" class="danger">Confirmar remoção</button><button id="light-cancel-delete" class="quiet">Cancelar</button></div></div>` : ""}
    <p class="muted ble-note">${icon("bluetooth")} O controle por Bluetooth direto é exclusivo do aplicativo Android. No navegador, a lâmpada é controlada pela rede local.</p>
    <p id="light-result" class="error" role="status"></p>
  </div>`;

  const orb = () => {
    const sheet = dialogBody.querySelector<HTMLElement>(".lamp-sheet");
    if (sheet) sheet.style.setProperty("--lamp", lightColor({ ...light, state: { ...light.state, mode: tab, color: { hue, saturation, value: memory.color }, temperatureKelvin: temperature, power } }));
  };
  const paint = () => {
    const colourPin = $("#lamp-color-pin"), whitePin = $("#lamp-white-pin");
    if (colourPin) { colourPin.style.left = `${(hue / 360) * 100}%`; colourPin.style.top = `${(1 - saturation / 100) * 100}%`; }
    if (whitePin) { whitePin.style.left = `${whitePinX * 100}%`; whitePin.style.top = `${whitePinY * 100}%`; }
    const colourValue = $("#lamp-value-color") as HTMLOutputElement | null;
    const colour = $("#lamp-brightness-color") as HTMLInputElement | null;
    if (colourValue && colour) { colour.value = String(Math.round(memory.color)); colourValue.textContent = `${Math.round(memory.color)}%`; }
    const whiteValue = $("#lamp-value-white") as HTMLOutputElement | null;
    const white = $("#lamp-brightness-white") as HTMLInputElement | null;
    if (whiteValue && white) { white.value = String(Math.round(memory.white)); whiteValue.textContent = `${Math.round(memory.white)}%`; }
    const colourPanel = $("#lamp-panel-color"), whitePanel = $("#lamp-panel-white");
    if (colourPanel && whitePanel) { colourPanel.toggleAttribute("hidden", tab !== "color"); whitePanel.toggleAttribute("hidden", tab !== "white"); }
    const tabColour = $("#lamp-tab-color"), tabWhite = $("#lamp-tab-white");
    if (tabColour) tabColour.classList.toggle("active", tab === "color");
    if (tabWhite) tabWhite.classList.toggle("active", tab === "white");
    orb();
  };
  const run = async (patch: Record<string, unknown>) => {
    try {
      const updated = await applyLight(lightId, patch);
      light.state = updated.state;
      const state = $("#lamp-state");
      if (state) state.textContent = light.state.online ? `${light.state.power ? "Ligada" : "Desligada"} · ${light.state.brightness}%` : "Indisponível";
      power = light.state.power;
      const toggle = $("#light-toggle");
      if (toggle) { toggle.textContent = power ? "Desligar" : "Ligar"; toggle.classList.toggle("on", power); }
      paint();
    } catch (error) {
      $("#light-result").textContent = errorText(error);
    }
  };
  const track = (element: HTMLElement, handler: (px: number, py: number) => void, commit: () => void) => {
    const place = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      handler((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
    };
    element.addEventListener("pointerdown", (event) => { element.setPointerCapture(event.pointerId); place(event); });
    element.addEventListener("pointermove", (event) => { if (element.hasPointerCapture(event.pointerId)) place(event); });
    element.addEventListener("pointerup", (event) => { if (element.hasPointerCapture(event.pointerId)) { place(event); commit(); } });
  };

  const colourBlock = $("#lamp-color");
  if (colourBlock) track(colourBlock, (px, py) => { hue = Math.max(0, Math.min(360, px * 360)); saturation = Math.max(1, Math.min(100, (1 - py) * 100)); paint(); }, () => void run({ mode: "color", color: { hue: Math.round(hue), saturation: Math.round(saturation), value: Math.round(memory.color) } }));
  const whiteBlock = $("#lamp-white");
  if (whiteBlock) track(whiteBlock, (px, py) => { whitePinX = Math.max(0, Math.min(1, px)); whitePinY = Math.max(0, Math.min(1, py)); temperature = Math.max(2700, Math.min(6500, 2700 + ((px + (1 - py)) / 2) * 3800)); paint(); }, () => void run({ mode: "white", temperatureKelvin: Math.round(temperature) }));
  const colourSlider = $("#lamp-brightness-color") as HTMLInputElement | null;
  if (colourSlider) {
    colourSlider.addEventListener("input", () => { memory.color = Number(colourSlider.value); paint(); });
    colourSlider.addEventListener("change", () => void run({ mode: "color", color: { hue: Math.round(hue), saturation: Math.round(saturation), value: Math.round(memory.color) } }));
  }
  const whiteSlider = $("#lamp-brightness-white") as HTMLInputElement | null;
  if (whiteSlider) {
    whiteSlider.addEventListener("input", () => { memory.white = Number(whiteSlider.value); paint(); });
    whiteSlider.addEventListener("change", () => void run({ mode: "white", brightness: Math.round(memory.white) }));
  }
  dialogBody.querySelectorAll<HTMLButtonElement>("[data-hue]").forEach((button) => {
    button.addEventListener("click", () => {
      hue = Number(button.dataset.hue);
      saturation = 85;
      tab = "color";
      paint();
      void run({ mode: "color", color: { hue, saturation, value: Math.round(memory.color) } });
    });
  });
  dialogBody.querySelectorAll<HTMLButtonElement>("[data-kelvin]").forEach((button) => {
    button.addEventListener("click", () => {
      temperature = Number(button.dataset.kelvin);
      whitePinX = (temperature - 2700) / 3800;
      tab = "white";
      paint();
      void run({ mode: "white", temperatureKelvin: temperature });
    });
  });
  $("#lamp-tab-color")?.addEventListener("click", () => { tab = "color"; paint(); });
  $("#lamp-tab-white")?.addEventListener("click", () => { tab = "white"; paint(); });
  $("#light-toggle")?.addEventListener("click", () => void run({ power: !power }));
  $("#light-favorite")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const next = !light.favorite;
    button.disabled = true;
    try {
      await api.favorite("light", light.id, next);
      light.favorite = next;
      button.setAttribute("aria-pressed", String(next));
      button.innerHTML = icon("star");
      toast(next ? "Lâmpada adicionada aos favoritos." : "Lâmpada removida dos favoritos.");
      render();
      signature = "";
      void refresh(true);
    } catch (error) { toast(errorText(error), true); }
    finally { button.disabled = false; }
  });
  $("#light-edit")?.addEventListener("click", () => { dialog.close(); openLightForm(light); });
  $("#light-delete")?.addEventListener("click", () => { $("#light-delete-confirm").hidden = false; $("#light-delete-confirm-button").focus(); });
  $("#light-cancel-delete")?.addEventListener("click", () => { $("#light-delete-confirm").hidden = true; });
  $("#light-delete-confirm-button")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      await api.deleteLight(light.id);
      dialog.close();
      toast("Lâmpada removida.");
      signature = "";
      void refresh(true);
    } catch (error) { toast(errorText(error), true); button.disabled = false; }
  });
  paint();
}

const lightModeValues = new Map<string, { color: number; white: number }>();

function openLightForm(light: LightDevice) {
  openDetails(`Editar ${light.name}`, "ILUMINAÇÃO · EDIÇÃO");
  dialogBody.innerHTML = `<form id="light-form" class="editor-form"><section class="editor-section"><h3>Lâmpada</h3><label class="field-label" for="light-name">Nome</label><input id="light-name" name="name" value="${e(light.name)}" required maxlength="100" autocomplete="off"><label class="setting-row"><span><strong>Manter ligada ao Valky</strong><small>Desligado, o painel para de consultar esta lâmpada.</small></span><input class="project-switch" type="checkbox" role="switch" name="enabled" ${light.enabled ? "checked" : ""}></label></section><p id="light-form-status" class="error" role="status"></p><div class="editor-footer"><button type="button" class="quiet" id="light-form-cancel">Cancelar</button><button type="submit" class="primary">Salvar</button></div></form>`;
  $("#light-form-cancel").onclick = () => dialog.close();
  const form = $<HTMLFormElement>("#light-form");
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    try {
      const updated = await api.updateLight(light.id, { name: formValue(form, "name").trim(), enabled: formChecked(form, "enabled") });
      lights = lights.map((item) => (item.id === updated.id ? updated : item));
      dialog.close();
      toast("Lâmpada atualizada.");
      signature = "";
      void refresh(true);
    } catch (error) { $("#light-form-status").textContent = errorText(error); button.disabled = false; }
  };
}

function openAddLight() {
  openDetails("Adicionar lâmpada", "ILUMINAÇÃO · CADASTRO");
  dialog.classList.add("wide");
  dialogBody.innerHTML = `<div class="segmented light-add-tabs" role="tablist"><button role="tab" aria-selected="true" data-light-add="discover">Buscar na rede</button><button role="tab" aria-selected="false" data-light-add="manual">Cadastrar manualmente</button><button role="tab" aria-selected="false" data-light-add="tuya">Importar da Tuya</button></div><div id="light-add-panel"></div>`;
  let tuyaSession = "";
  let tuyaTimer: ReturnType<typeof setInterval> | null = null;
  const stopTuya = () => {
    if (tuyaTimer) clearInterval(tuyaTimer);
    tuyaTimer = null;
    if (tuyaSession) {
      const session = tuyaSession;
      tuyaSession = "";
      void api.cancelTuyaImport(session).catch(() => {});
    }
  };
  modalCleanups.push(stopTuya);
  const show = (tab: "discover" | "manual" | "tuya", candidate?: LightCandidate) => {
    dialogBody.querySelectorAll<HTMLElement>("[data-light-add]").forEach((button) => {
      button.setAttribute("aria-selected", String(button.dataset.lightAdd === tab));
    });
    const panel = $("#light-add-panel");
    if (!panel) return;
    if (tab === "discover") {
      panel.innerHTML = `<section class="editor-section"><h3>Buscar lâmpadas na rede</h3><p class="muted">A busca parte do servidor. Informe a sub-rede /24 da casa se a descoberta automática não encontrar nada.</p><label class="field-label" for="light-network">Sub-rede (opcional)</label><input id="light-network" placeholder="192.168.0" inputmode="decimal" pattern="(\\d{1,3}\\.){2}\\d{1,3}"><button id="light-scan" class="primary">${icon("wifi")} Buscar na rede</button><div id="light-candidates" class="candidate-list"></div></section>`;
      $("#light-scan").onclick = async (event) => {
        const button = event.currentTarget as HTMLButtonElement;
        const target = $("#light-candidates");
        button.disabled = true;
        target.innerHTML = loading("Procurando lâmpadas…");
        try {
          const network = ($<HTMLInputElement>("#light-network").value || "").trim();
          const found = await api.discoverLights(network || undefined);
          target.innerHTML = found.length
            ? found.map((candidate) => `<button class="candidate-row" data-candidate="${e(candidate.deviceId)}"><span class="tile-icon">${icon("light")}</span><span><strong>${e(candidate.address || "Endereço não informado")}</strong><small>Device ID ${e(candidate.deviceId)} · versão ${e(candidate.version)}</small></span>${icon("arrow")}</button>`).join("")
            : empty("Nenhuma lâmpada encontrada", "Confirme que a lâmpada está ligada e que o servidor alcança a rede local.");
          target.querySelectorAll<HTMLElement>("[data-candidate]").forEach((row) => {
            row.addEventListener("click", () => {
              const foundCandidate = found.find((item) => item.deviceId === row.dataset.candidate);
              if (foundCandidate) show("manual", foundCandidate);
            });
          });
        } catch (error) { target.innerHTML = `<p class="error">${e(errorText(error))}</p>`; }
        finally { button.disabled = false; }
      };
    } else if (tab === "manual") {
      panel.innerHTML = `<form id="light-register" class="editor-form"><section class="editor-section"><h3>Dados da lâmpada</h3><p class="muted">Pareie a lâmpada no aplicativo do fabricante e informe os dados abaixo. A chave local fica criptografada no servidor.</p><label class="field-label" for="light-reg-name">Nome</label><input id="light-reg-name" name="name" value="${e(candidate ? "" : "")}" placeholder="Luz da sala" maxlength="100"><label class="field-label" for="light-reg-address">Endereço (IP)</label><input id="light-reg-address" name="address" required value="${e(candidate?.address || "")}" placeholder="192.168.0.30"><label class="field-label" for="light-reg-device">Device ID</label><input id="light-reg-device" name="deviceId" required value="${e(candidate?.deviceId || "")}"><label class="field-label" for="light-reg-key">Chave local (16 caracteres)</label><input id="light-reg-key" name="localKey" required minlength="16" maxlength="16" autocomplete="off"><label class="field-label" for="light-reg-product">Product ID (opcional)</label><input id="light-reg-product" name="productId" value="${e(candidate?.productKey || "")}"><label class="field-label" for="light-reg-version">Versão do protocolo (opcional)</label><input id="light-reg-version" name="protocolVersion" type="number" step="0.1" value="${candidate?.version || ""}"></section><p id="light-register-status" class="error" role="status"></p><button type="submit" class="primary">Cadastrar lâmpada</button></form>`;
      const form = $<HTMLFormElement>("#light-register");
      form.onsubmit = async (event) => {
        event.preventDefault();
        const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        button.disabled = true;
        const data = new FormData(form);
        const input: LightRegistration = {
          name: String(data.get("name") || "").trim(),
          address: String(data.get("address") || "").trim(),
          deviceId: String(data.get("deviceId") || "").trim(),
          localKey: String(data.get("localKey") || "").trim(),
          productId: String(data.get("productId") || "").trim(),
        };
        const version = Number(data.get("protocolVersion"));
        if (Number.isFinite(version) && version > 0) input.protocolVersion = version;
        try {
          await api.registerLight(input);
          dialog.close();
          toast("Lâmpada cadastrada.");
          signature = "";
          void refresh(true);
        } catch (error) { $("#light-register-status").textContent = errorText(error); button.disabled = false; }
      };
    } else {
      panel.innerHTML = `<section class="editor-section"><h3>Importar da Tuya</h3><p class="muted">Autorize o Valky na sua conta Tuya uma vez. As lâmpadas continuam no app Tuya e passam a ser controladas localmente. A chave local nunca chega ao navegador.</p><label class="field-label" for="tuya-user-code">User Code do app Tuya</label><input id="tuya-user-code" placeholder="No app Tuya: Meu &gt; Conta e Segurança &gt; User Code"><label class="field-label" for="tuya-network">Sub-rede (opcional)</label><input id="tuya-network" placeholder="192.168.0"><button id="tuya-start" class="primary">Gerar QR</button><div id="tuya-panel"></div></section>`;
      $("#tuya-start").onclick = async (event) => {
        const button = event.currentTarget as HTMLButtonElement;
        const userCode = ($<HTMLInputElement>("#tuya-user-code").value || "").trim();
        if (!userCode) { toast("Informe o User Code do app Tuya.", true); return; }
        button.disabled = true;
        const target = $("#tuya-panel");
        target.innerHTML = loading("Gerando QR…");
        try {
          stopTuya();
          const network = ($<HTMLInputElement>("#tuya-network").value || "").trim();
          const started = await api.startTuyaImport(userCode, network || undefined);
          tuyaSession = started.sessionId;
          target.innerHTML = `<div class="tuya-qr"><p>No app Tuya, toque em + &gt; Escanear e aponte para o QR.</p><canvas id="tuya-qr"></canvas><p class="muted">O QR expira em poucos minutos.</p><div id="tuya-status" role="status">Aguardando a autorização…</div><div id="tuya-devices"></div></div>`;
          const QRCode = (await import("qrcode")).default;
          await QRCode.toCanvas($<HTMLCanvasElement>("#tuya-qr"), started.qrContent, { width: 240, margin: 3, errorCorrectionLevel: "M" });
          const poll = async () => {
            if (!tuyaSession) return;
            try {
              const status = await api.tuyaImportStatus(tuyaSession);
              if (!tuyaSession) return;
              renderTuyaStatus(status, tuyaSession, () => {
                stopTuya();
                dialog.close();
                toast("Lâmpadas importadas.");
                signature = "";
                void refresh(true);
              });
              if (status.status !== "pending" && status.status !== "authorized") {
                if (tuyaTimer) clearInterval(tuyaTimer);
                tuyaTimer = null;
              }
            } catch (error) {
              const status = $("#tuya-status");
              if (status) status.textContent = errorText(error);
            }
          };
          tuyaTimer = setInterval(() => void poll(), 2000);
          await poll();
        } catch (error) { target.innerHTML = `<p class="error">${e(errorText(error))}</p>`; }
        finally { button.disabled = false; }
      };
    }
  };
  dialogBody.querySelectorAll<HTMLElement>("[data-light-add]").forEach((button) => {
    button.addEventListener("click", () => show((button.dataset.lightAdd as "discover" | "manual" | "tuya") || "discover"));
  });
  show("discover");
}

function renderTuyaStatus(status: TuyaImportStatus, session: string, onImported: () => void) {
  const target = $("#tuya-devices");
  const statusTarget = $("#tuya-status");
  if (!target || !statusTarget) return;
  if (status.status === "expired") { statusTarget.textContent = "O QR expirou. Gere outro para tentar de novo."; return; }
  if (status.status === "error") { statusTarget.textContent = status.error || "Não foi possível falar com a Tuya."; return; }
  if (status.status === "pending") { statusTarget.textContent = "Aguardando a autorização…"; return; }
  statusTarget.textContent = "Autorizado. Escolha as lâmpadas para importar.";
  target.innerHTML = status.devices.length
    ? `<div class="tuya-devices">${status.devices.map((device) => `<label class="tuya-device ${device.hasLocalKey && !device.sub ? "" : "disabled"}"><input type="checkbox" value="${e(device.deviceId)}" ${device.hasLocalKey && !device.sub ? "checked" : "disabled"}><span><strong>${e(device.name || "Lâmpada")}</strong><small>${e(device.ip || "IP será procurado na rede")} · ${device.hasLocalKey ? (device.sub ? "Zigbee, sem controle local" : "Pronta para importar") : "Sem chave local"}</small></span></label>`).join("")}</div><button id="tuya-apply" class="primary">Importar selecionadas</button>`
    : `<p class="muted">Nenhuma lâmpada encontrada na conta Tuya.</p>`;
  $("#tuya-apply")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const ids = Array.from(target.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked')).map((input) => input.value);
    if (!ids.length) { toast("Escolha ao menos uma lâmpada.", true); return; }
    button.disabled = true;
    button.textContent = "Importando…";
    try {
      const result = await api.applyTuyaImport(session, ids);
      if (result.failed.length) {
        statusTarget.textContent = `${result.imported.length} importada(s); ${result.failed.length} falhou(aram): ${result.failed.map((item) => item.error).join("; ")}`;
        button.disabled = false;
        button.textContent = "Tentar importar novamente";
      } else {
        onImported();
      }
    } catch (error) {
      statusTarget.textContent = errorText(error);
      button.disabled = false;
      button.textContent = "Tentar importar novamente";
    }
  });
}

function openRemoteForm(remote?: Remote) {
  openDetails(remote ? `Editar ${remote.name}` : "Adicionar TV", remote ? "TV · EDIÇÃO" : "TV · REDE LOCAL");
  dialogBody.innerHTML = `<form id="remote-form" class="editor-form"><section class="editor-section"><h3>Controle</h3><label class="field-label" for="remote-name">Nome</label><input id="remote-name" name="name" value="${e(remote?.name || "")}" required maxlength="60" placeholder="TV da sala"><label class="field-label" for="remote-host">Endereço da TV</label><input id="remote-host" name="host" value="${e(remote?.host || "")}" required placeholder="192.168.0.10"><label class="field-label" for="remote-port">Porta</label><input id="remote-port" name="port" type="number" min="1" max="65535" value="${remote?.port || 8002}"><p class="muted">A TV precisa estar ligada e na mesma rede do servidor. O Valky envia apenas teclas; não altera configurações da TV.</p>${remote ? `<label class="setting-row"><span><strong>Controle ativo</strong><small>Desligado, o controle deixa de aparecer para a casa.</small></span><input class="project-switch" type="checkbox" role="switch" name="enabled" ${remote.enabled ? "checked" : ""}></label>` : ""}</section><p id="remote-form-status" class="error" role="status"></p><div class="editor-footer"><button type="button" class="quiet" id="remote-form-cancel">Cancelar</button><button type="submit" class="primary">${remote ? "Salvar" : "Cadastrar TV"}</button></div></form>`;
  $("#remote-form-cancel").onclick = () => dialog.close();
  const form = $<HTMLFormElement>("#remote-form");
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    try {
      if (remote) {
        const updated = await api.updateRemote(remote.id, {
          name: formValue(form, "name").trim(),
          host: formValue(form, "host").trim(),
          port: formNumber(form, "port", 8002),
          enabled: formChecked(form, "enabled"),
        });
        remotes = remotes.map((item) => (item.id === updated.id ? updated : item));
        toast("Controle atualizado.");
      } else {
        const created = await api.createRemote({
          name: formValue(form, "name").trim(),
          host: formValue(form, "host").trim(),
          port: formNumber(form, "port", 8002),
        });
        remotes = [...remotes, created].sort(compareNames);
        toast("TV cadastrada. Toque em Parear para autorizar o controle.");
      }
      dialog.close();
      signature = "";
      void refresh(true);
    } catch (error) { $("#remote-form-status").textContent = errorText(error); button.disabled = false; }
  };
}

function openRemote(remoteId: string) {
  const remote = remotes.find((item) => item.id === remoteId);
  if (!remote) return;
  openDetails(remote.name, "CONTROLE REMOTO");
  dialog.classList.add("remote-open");
  const ready = remote.tokenConfigured;
  const digits = "123456789".split("").map((digit) => `<button data-remote-key="KEY_${digit}">${digit}</button>`).join("") + '<button data-remote-key="TEXT:APAGAR" aria-label="Apagar">⌫</button><button data-remote-key="KEY_0">0</button><button data-remote-key="TEXT:ENTER" aria-label="Confirmar">⏎</button>';
  const letters = "qwertyuiopasdfghjklzxcvbnm".split("").map((letter) => `<button data-remote-key="TEXT:${letter}">${letter}</button>`).join("") + '<button class="wide" data-remote-key="TEXT:ESPACO">espaço</button><button data-remote-key="TEXT:APAGAR" aria-label="Apagar">⌫</button><button data-remote-key="TEXT:ENTER" aria-label="Confirmar">⏎</button>';
  const pairAction = ready ? "" : api.admin ? '<button id="remote-pair" class="primary">Parear</button>' : '<p class="muted">Peça a um administrador para parear o controle.</p>';
  dialogBody.innerHTML = `<div class="remote-sheet">
    <div class="remote-head"><span class="tile-icon">${icon("tv")}</span><div class="remote-identity"><strong>${e(remote.name)}</strong><small id="remote-state">${ready ? "Pareado" : "Não pareado"}</small></div><div class="remote-head-actions">${pairAction}<button id="remote-favorite" class="icon-button" aria-label="${remote.favorite ? "Remover dos favoritos" : "Favoritar"}" aria-pressed="${remote.favorite}">${icon("star")}</button>${ready ? '<button id="remote-mode" class="remote-mode" aria-label="Alternar teclado">ABC</button><button class="remote-power" data-remote-key="POWER" aria-label="Energia">&#9211;</button>' : ""}</div></div>
    ${ready ? `<div class="remote-body"><div class="remote-pads"><div id="remote-digits" class="remote-pad">${digits}</div><div id="remote-letters" class="remote-pad letters" hidden>${letters}</div></div><div class="remote-side"><div class="remote-dpad"><button class="up" data-remote-key="KEY_UP" aria-label="Cima">▲</button><button class="left" data-remote-key="KEY_LEFT" aria-label="Esquerda">◀</button><button class="ok" data-remote-key="KEY_ENTER">OK</button><button class="right" data-remote-key="KEY_RIGHT" aria-label="Direita">▶</button><button class="down" data-remote-key="KEY_DOWN" aria-label="Baixo">▼</button></div><div class="remote-rockers"><button data-remote-key="KEY_VOLUP">Volume +</button><button data-remote-key="KEY_CHUP">Canal +</button><button data-remote-key="KEY_VOLDOWN">Volume −</button><button data-remote-key="KEY_CHDOWN">Canal −</button></div><div class="remote-extra"><button data-remote-key="KEY_MUTE">Mudo</button><button data-remote-key="KEY_CH_LIST">Canais</button></div></div></div><div class="remote-text"><label for="remote-text-input">Enviar texto para a TV</label><div><input id="remote-text-input" placeholder="Digite e envie" maxlength="200"><button id="remote-text-send">Enviar</button></div></div><div class="remote-bottom"><button data-remote-key="KEY_RETURN">Voltar</button><button data-remote-key="KEY_HOME">Início</button><button data-remote-key="KEY_MENU">Menu</button></div>` : ""}
    <div class="remote-extra-actions"><button id="remote-wake">${icon("power")} Acordar (Wake-on-LAN)</button>${api.admin ? `<button id="remote-edit">${icon("edit")} Editar</button><button id="remote-delete" class="danger quiet">${icon("trash")} Remover</button>` : ""}</div>
    <div id="remote-delete-confirm" class="notice danger-zone" hidden><p>Remover ${e(remote.name)}? A TV não será alterada.</p><div class="inline-actions"><button id="remote-delete-confirm-button" class="danger">Confirmar remoção</button><button id="remote-cancel-delete" class="quiet">Cancelar</button></div></div>
    <p id="remote-result" class="error" role="status"></p></div>`;
  const mode = $("#remote-mode");
  if (mode) mode.addEventListener("click", () => {
    const digitsPad = $("#remote-digits"), lettersPad = $("#remote-letters");
    const showingLetters = lettersPad ? !lettersPad.hasAttribute("hidden") : false;
    if (digitsPad) digitsPad.toggleAttribute("hidden", !showingLetters);
    if (lettersPad) lettersPad.toggleAttribute("hidden", showingLetters);
    mode.textContent = showingLetters ? "ABC" : "123";
  });
  $("#remote-pair")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.setAttribute("disabled", "");
    try {
      const updated = await api.pairRemote(remote.id);
      remotes = remotes.map((item) => (item.id === updated.id ? updated : item));
      dialog.close();
      toast("Controle pareado.");
      signature = "";
      void refresh(true);
    } catch (error) { $("#remote-result").textContent = errorText(error); button.removeAttribute("disabled"); }
  });
  $("#remote-wake")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try { await api.wakeRemote(remote.id); toast("Pacote de acordar enviado."); }
    catch (error) { $("#remote-result").textContent = errorText(error); }
    finally { button.disabled = false; }
  });
  $("#remote-edit")?.addEventListener("click", () => { dialog.close(); openRemoteForm(remote); });
  $("#remote-delete")?.addEventListener("click", () => { $("#remote-delete-confirm").hidden = false; $("#remote-delete-confirm-button").focus(); });
  $("#remote-cancel-delete")?.addEventListener("click", () => { $("#remote-delete-confirm").hidden = true; });
  $("#remote-delete-confirm-button")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      await api.deleteRemote(remote.id);
      dialog.close();
      toast("Controle removido.");
      signature = "";
      void refresh(true);
    } catch (error) { toast(errorText(error), true); button.disabled = false; }
  });
  $("#remote-favorite")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const next = !remote.favorite;
    button.disabled = true;
    try {
      await api.favorite("remote", remote.id, next);
      remote.favorite = next;
      button.setAttribute("aria-pressed", String(next));
      toast(next ? "Controle adicionado aos favoritos." : "Controle removido dos favoritos.");
      render();
      signature = "";
      void refresh(true);
    } catch (error) { toast(errorText(error), true); }
    finally { button.disabled = false; }
  });
  const sendKey = async (pressed: string) => {
    try {
      if (pressed === "POWER") {
        const updated = await api.powerRemote(remote.id);
        remote.tokenConfigured = updated.tokenConfigured;
        $("#remote-state").textContent = remote.tokenConfigured ? "Pareado" : "Não pareado";
      } else if (pressed.startsWith("TEXT:")) {
        const typed = pressed.slice(5);
        const text = typed === "ESPACO" ? " " : typed === "APAGAR" ? "\b" : typed === "ENTER" ? "\n" : typed;
        await api.remoteText(remote.id, text);
      } else {
        await api.remoteKey(remote.id, pressed);
      }
    } catch (error) { $("#remote-result").textContent = errorText(error); }
  };
  dialogBody.querySelectorAll<HTMLButtonElement>("[data-remote-key]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.setAttribute("disabled", "");
      await sendKey(button.dataset.remoteKey || "");
      button.removeAttribute("disabled");
    });
  });
  $("#remote-text-send")?.addEventListener("click", async () => {
    const input = $<HTMLInputElement>("#remote-text-input");
    const text = input.value;
    if (!text) return;
    try { await api.remoteText(remote.id, text); input.value = ""; }
    catch (error) { $("#remote-result").textContent = errorText(error); }
  });
}

function scheduleLabel(rule: Rule): string {
  if (!rule.schedule?.start) return "Todos os dias · o dia todo";
  const days = rule.schedule.days.map((value) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][value]).filter(Boolean).join(", ");
  return `${days || "Todos os dias"} · ${rule.schedule.start}–${rule.schedule.end}${rule.schedule.timezone ? ` · ${rule.schedule.timezone}` : ""}`;
}

function actionPills(rule: Rule): string {
  return [["record", "Gravar"], ["notify", "Notificar"], ["alarm", "Alarme"]]
    .filter(([name]) => rule.actions[name as "record" | "notify" | "alarm"])
    .map(([, label]) => pill(label))
    .join("") || pill("Sem ação configurada");
}

function rulesPage(a: Access): string {
  if (!a.viewRules)
    return empty("Regras indisponíveis", "Sua conta não tem permissão para visualizar as regras das câmeras.");
  const editable = api.editRules;
  return `<div class="page-head rules-head"><span class="eyebrow">CÂMERAS / REGRAS</span><h2>O que merece um alerta.</h2><p>Detectores, horários, ações e quem recebe cada aviso.</p></div>
    <div class="devices-toolbar">${editable ? `<button id="add-rule" class="primary">${icon("plus")} Criar regra</button>` : ""}<span class="muted">${rules.length} regra(s)</span></div>
    <p class="notice">As regras do Valky ficam sempre ativas. Para interromper um aviso, edite os detectores ou remova a regra; não existe botão de pausa no servidor nem no aplicativo.</p>
    ${rules.length ? `<div class="rule-grid">${rules.map((rule) => `<article class="rule-card"><button class="rule-main" data-rule="${e(rule.id)}"><span class="tile-icon">${icon("rule")}</span><span class="rule-copy"><strong>${e(rule.name)}</strong><small>${e(cameraName(rule.cameraId))} · ${e(rule.detectorTypes.map((type) => labels[type] || type).join(", "))}</small><small>${e(scheduleLabel(rule))}</small></span><span class="badge active">${icon("check")} Ativa</span></button><div class="rule-footer">${actionPills(rule)}<span class="muted">${rule.actions.recipientUserIds == null ? "Toda a família" : rule.actions.recipientUserIds.length ? `${rule.actions.recipientUserIds.length} destinatário(s)` : "Ninguém"}</span></div></article>`).join("")}</div>` : empty("Nenhuma regra ainda", "Crie uma regra para receber avisos quando a câmera detectar algo.")}`;
}

function openRule(ruleId: string) {
  const rule = rules.find((item) => item.id === ruleId);
  if (!rule) return;
  openDetails(rule.name, "REGRA DE MONITORAMENTO");
  const editable = api.editRules;
  const recipients = rule.actions.recipientUserIds == null
    ? "Toda a família"
    : rule.actions.recipientUserIds.length
      ? people.filter((person) => rule.actions.recipientUserIds?.includes(person.id)).map((person) => person.name).join(", ") || `${rule.actions.recipientUserIds.length} pessoa(s)`
      : "Ninguém";
  dialogBody.innerHTML = `${dl([
    ["Câmera", cameraName(rule.cameraId)],
    ["Detectores", rule.detectorTypes.map((type) => labels[type] || type).join(", ")],
    ["Horário", scheduleLabel(rule)],
    ["Intervalo entre alertas", `${rule.cooldownSeconds} s`],
    ["Confirmações", String(rule.confirmations)],
    ["Destinatários", recipients],
    ["Movimento persistente", rule.motion ? `${rule.motion.minDurationSeconds} s · ${Math.round(rule.motion.minChangedFraction * 100)}%` : "Não configurado"],
  ])}<div class="rule-actions">${actionPills(rule)}</div>${rule.motion ? `<div class="section-title"><h2>Região monitorada</h2></div><div class="media-stage"><img data-snapshot="${e(rule.cameraId)}" alt="Região configurada na câmera" hidden/><span class="region" style="left:${rule.motion.region.x * 100}%;top:${rule.motion.region.y * 100}%;width:${rule.motion.region.width * 100}%;height:${rule.motion.region.height * 100}%"></span></div><p class="notice">A região corresponde ao enquadramento configurado. Movimento na região não identifica postura nem risco médico.</p>` : ""}${editable ? `<div class="media-actions"><button id="rule-edit" class="primary">${icon("edit")} Editar regra</button><button id="rule-delete" class="danger quiet">${icon("trash")} Remover</button></div><div id="rule-delete-confirm" class="notice danger-zone" hidden><p>Remover a regra ${e(rule.name)}? O histórico de eventos já gravado permanece.</p><div class="inline-actions"><button id="rule-delete-confirm-button" class="danger">Confirmar remoção</button><button id="rule-cancel-delete" class="quiet">Cancelar</button></div></div>` : ""}<p id="rule-result" class="error" role="status"></p>`;
  void snapshots(dialogBody, modalController.signal, modalCleanups);
  $("#rule-edit")?.addEventListener("click", () => { dialog.close(); openRuleForm(rule); });
  $("#rule-delete")?.addEventListener("click", () => { $("#rule-delete-confirm").hidden = false; $("#rule-delete-confirm-button").focus(); });
  $("#rule-cancel-delete")?.addEventListener("click", () => { $("#rule-delete-confirm").hidden = true; });
  $("#rule-delete-confirm-button")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      await api.deleteRule(rule.id);
      dialog.close();
      toast("Regra removida.");
      signature = "";
      void refresh(true);
    } catch (error) { $("#rule-result").textContent = errorText(error); button.disabled = false; }
  });
}

function openRuleForm(rule?: Rule) {
  const defaultCamera = cameras[0]?.id || "";
  const selectedCamera = rule?.cameraId || defaultCamera;
  const selectedDetectors = new Set(rule?.detectorTypes || ["motion"]);
  const days = new Set(rule?.schedule?.days || []);
  const recipientIds = rule?.actions.recipientUserIds;
  const recipientMode = recipientIds == null ? "all" : recipientIds.length ? "selected" : "none";
  const timezone = rule?.schedule?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  const detectorOptions = detectors.length
    ? detectors
    : Object.keys(labels).filter((type) => !["place_entered", "place_exited", "battery_low"].includes(type)).map((id) => ({ id, label: labels[id] || id, source: "camera" }));
  openDetails(rule ? `Editar ${rule.name}` : "Criar regra", "REGRAS · CÂMERA");
  dialog.classList.add("wide");
  dialogBody.innerHTML = `<form id="rule-form" class="editor-form"><section class="editor-section"><h3>Regra</h3><label class="field-label" for="rule-name">Nome</label><input id="rule-name" name="name" required maxlength="100" value="${e(rule?.name || "")}" placeholder="Pessoa na sala"><label class="field-label" for="rule-camera">Câmera</label><select id="rule-camera" name="cameraId" required>${cameras.map((camera) => `<option value="${e(camera.id)}" ${selectedCamera === camera.id ? "selected" : ""}>${e(camera.name)}</option>`).join("")}</select><p class="muted">A regra fica ativa enquanto existir. O Valky não tem pausa de regra.</p><div class="detector-grid">${detectorOptions.map((detector) => `<label class="detector-option"><input type="checkbox" name="detector" value="${e(detector.id)}" ${selectedDetectors.has(detector.id) ? "checked" : ""}><span>${e(detector.label || labels[detector.id] || detector.id)}</span></label>`).join("")}</div><div class="field-row"><label><span class="field-label">Confirmações</span><input name="confirmations" type="number" min="1" max="20" value="${rule?.confirmations || 1}"></label><label><span class="field-label">Intervalo entre alertas (s)</span><input name="cooldown" type="number" min="10" max="3600" value="${rule?.cooldownSeconds || 60}"></label></div></section>
    <section class="editor-section"><h3>Horário do alarme</h3><p class="muted">Notificações e histórico continuam fora da janela; o alarme só toca dentro dela.</p><div class="day-picker">${["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((label, index) => `<label><input type="checkbox" name="days" value="${index}" ${days.has(index) ? "checked" : ""}><span>${label}</span></label>`).join("")}</div><div class="field-row"><label><span class="field-label">Início</span><input name="start" type="time" value="${e(rule?.schedule?.start || "")}"></label><label><span class="field-label">Fim</span><input name="end" type="time" value="${e(rule?.schedule?.end || "")}"></label><label><span class="field-label">Fuso horário</span><input name="timezone" value="${e(timezone)}" placeholder="America/Sao_Paulo"></label></div></section>
    <section class="editor-section"><h3>Ações</h3><label class="setting-row"><span><strong>Gravar mídia</strong><small>Salvar snapshot e clipe do evento.</small></span><input class="project-switch" type="checkbox" role="switch" name="record" ${rule?.actions.record !== false ? "checked" : ""}></label><label class="setting-row"><span><strong>Enviar notificação</strong><small>Avisar os destinatários no celular.</small></span><input class="project-switch" type="checkbox" role="switch" name="notify" ${rule?.actions.notify !== false ? "checked" : ""}></label><label class="setting-row"><span><strong>Disparar alarme</strong><small>Tocar o alarme no celular dos destinatários.</small></span><input class="project-switch" type="checkbox" role="switch" name="alarm" ${rule?.actions.alarm === true ? "checked" : ""}></label></section>
    <section class="editor-section"><h3>Quem recebe</h3><label class="field-label" for="recipient-mode">Destinatários</label><select id="recipient-mode" name="recipientMode"><option value="all" ${recipientMode === "all" ? "selected" : ""}>Toda a família</option><option value="selected" ${recipientMode === "selected" ? "selected" : ""}>Escolher pessoas</option><option value="none" ${recipientMode === "none" ? "selected" : ""}>Ninguém</option></select><div id="recipient-list" class="recipient-list" ${recipientMode === "selected" ? "" : "hidden"}>${people.map((person) => `<label class="setting-row"><span>${e(person.name)}</span><input class="project-switch" type="checkbox" name="recipient" value="${e(person.id)}" ${recipientIds?.includes(person.id) ? "checked" : ""}></label>`).join("") || '<p class="muted">Nenhuma pessoa cadastrada.</p>'}</div></section>
    <section class="editor-section"><h3>Região de movimento</h3><label class="setting-row"><span><strong>Exigir movimento em uma região</strong><small>Opcional. Só vale para o detector de movimento.</small></span><input class="project-switch" type="checkbox" role="switch" name="motionEnabled" ${rule?.motion ? "checked" : ""}></label><div id="motion-fields" ${rule?.motion ? "" : "hidden"}><div class="motion-preview"><img id="motion-image" alt="Enquadramento da câmera" hidden><div id="motion-region"></div><span id="motion-placeholder" class="muted">Carregando imagem da câmera…</span></div><div class="motion-sliders"><label>Horizontal <input type="range" name="regionX" min="0" max="0.95" step="0.01" value="${rule?.motion?.region.x ?? 0.2}"></label><label>Vertical <input type="range" name="regionY" min="0" max="0.95" step="0.01" value="${rule?.motion?.region.y ?? 0.2}"></label><label>Largura <input type="range" name="regionWidth" min="0.05" max="1" step="0.01" value="${rule?.motion?.region.width ?? 0.6}"></label><label>Altura <input type="range" name="regionHeight" min="0.05" max="1" step="0.01" value="${rule?.motion?.region.height ?? 0.6}"></label></div><div class="field-row"><label><span class="field-label">Duração mínima (s)</span><input name="minDuration" type="number" min="2" max="300" value="${rule?.motion?.minDurationSeconds || 10}"></label><label><span class="field-label">Mudança mínima (%)</span><input name="minChanged" type="number" min="1" max="50" value="${Math.round((rule?.motion?.minChangedFraction || 0.05) * 100)}"></label></div></div></section>
    <details class="editor-section alert-details"><summary>Personalizar textos dos alertas</summary><div class="field-row"><label><span class="field-label">Título da notificação</span><input name="notificationTitle" maxlength="80" value="${e(rule?.actions.alerts?.notificationTitle || "")}"></label><label><span class="field-label">Título do alarme</span><input name="alarmTitle" maxlength="80" value="${e(rule?.actions.alerts?.alarmTitle || "")}"></label></div><div class="field-row"><label><span class="field-label">Mensagem da notificação</span><input name="notificationBody" maxlength="240" value="${e(rule?.actions.alerts?.notificationBody || "")}"></label><label><span class="field-label">Mensagem do alarme</span><input name="alarmBody" maxlength="240" value="${e(rule?.actions.alerts?.alarmBody || "")}"></label></div><div class="field-row"><label><span class="field-label">Som</span><select name="alarmSound">${[["alarm", "Alarme padrão"], ["ringtone", "Toque padrão"], ["silent", "Sem som"]].map(([value, label]) => `<option value="${value}" ${(rule?.actions.alerts?.alarmSound || "alarm") === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><label class="setting-row"><span>Vibrar</span><input class="project-switch" type="checkbox" role="switch" name="vibrate" ${rule?.actions.alerts?.vibrate !== false ? "checked" : ""}></label><label class="setting-row"><span>Tela cheia</span><input class="project-switch" type="checkbox" role="switch" name="fullScreen" ${rule?.actions.alerts?.fullScreen !== false ? "checked" : ""}></label></div></details>
    <p id="rule-form-status" class="error" role="status"></p><div class="editor-footer"><button type="button" class="quiet" id="rule-cancel">Cancelar</button><button type="submit" class="primary">${rule ? "Salvar regra" : "Criar regra"}</button></div></form>`;
  $("#rule-cancel").onclick = () => dialog.close();
  const form = $<HTMLFormElement>("#rule-form");
  const mode = $<HTMLSelectElement>("#recipient-mode");
  const recipientList = $("#recipient-list");
  mode.onchange = () => { recipientList.hidden = mode.value !== "selected"; };
  const motionToggle = form.elements.namedItem("motionEnabled") as HTMLInputElement;
  const motionFields = $("#motion-fields");
  motionToggle.onchange = () => { motionFields.hidden = !motionToggle.checked; };
  const region = { x: Number(formValue(form, "regionX")), y: Number(formValue(form, "regionY")), width: Number(formValue(form, "regionWidth")), height: Number(formValue(form, "regionHeight")) };
  const paintRegion = () => {
    const target = $("#motion-region");
    if (!target) return;
    target.style.left = `${region.x * 100}%`;
    target.style.top = `${region.y * 100}%`;
    target.style.width = `${region.width * 100}%`;
    target.style.height = `${region.height * 100}%`;
  };
  paintRegion();
  form.querySelectorAll<HTMLInputElement>('input[name="regionX"],input[name="regionY"],input[name="regionWidth"],input[name="regionHeight"]').forEach((input) => {
    input.addEventListener("input", () => {
      region.x = Number(formValue(form, "regionX"));
      region.y = Number(formValue(form, "regionY"));
      region.width = Number(formValue(form, "regionWidth"));
      region.height = Number(formValue(form, "regionHeight"));
      paintRegion();
    });
  });
  const cameraSelect = $<HTMLSelectElement>("#rule-camera");
  const loadPreview = async () => {
    const image = $<HTMLImageElement>("#motion-image");
    const placeholder = $("#motion-placeholder");
    image.hidden = true;
    if (placeholder) { placeholder.hidden = false; placeholder.textContent = "Carregando imagem da câmera…"; }
    try {
      const blob = await api.blob(`/cameras/${key(cameraSelect.value)}/snapshot`);
      if (!form.isConnected) return;
      const url = URL.createObjectURL(blob);
      modalCleanups.push(() => URL.revokeObjectURL(url));
      image.src = url;
      image.hidden = false;
      if (placeholder) placeholder.hidden = true;
    } catch {
      if (placeholder) placeholder.textContent = "Imagem indisponível. A região continua editável pelos controles.";
    }
  };
  cameraSelect.onchange = () => void loadPreview();
  void loadPreview();
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    const selected = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="detector"]:checked')).map((input) => input.value);
    if (!selected.length) { $("#rule-form-status").textContent = "Escolha ao menos um detector."; button.disabled = false; return; }
    const chosenDays = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="days"]:checked')).map((input) => Number(input.value));
    const start = formValue(form, "start").trim();
    const end = formValue(form, "end").trim();
    const zone = formValue(form, "timezone").trim();
    const chosenRecipients = mode.value === "all" ? null : mode.value === "none" ? [] : Array.from(form.querySelectorAll<HTMLInputElement>('input[name="recipient"]:checked')).map((input) => input.value);
    const motionEnabled = formChecked(form, "motionEnabled");
    const x = Math.min(0.95, Number(formValue(form, "regionX")) || 0);
    const y = Math.min(0.95, Number(formValue(form, "regionY")) || 0);
    const width = Math.min(1 - x, Math.max(0.05, Number(formValue(form, "regionWidth")) || 0.05));
    const height = Math.min(1 - y, Math.max(0.05, Number(formValue(form, "regionHeight")) || 0.05));
    const alerts: AlertPresentation = {
      ...defaultAlertPresentation,
      notificationTitle: formValue(form, "notificationTitle"),
      notificationBody: formValue(form, "notificationBody"),
      alarmTitle: formValue(form, "alarmTitle"),
      alarmBody: formValue(form, "alarmBody"),
      alarmSound: formValue(form, "alarmSound") || "alarm",
      vibrate: formChecked(form, "vibrate"),
      fullScreen: formChecked(form, "fullScreen"),
    };
    const payload: Rule = {
      id: rule?.id || "",
      name: formValue(form, "name").trim(),
      cameraId: cameraSelect.value,
      detectorTypes: selected,
      confirmations: Math.max(1, formNumber(form, "confirmations", 1)),
      cooldownSeconds: Math.max(10, formNumber(form, "cooldown", 60)),
      enabled: true,
      schedule: { days: chosenDays, start, end, timezone: zone },
      actions: { record: formChecked(form, "record"), notify: formChecked(form, "notify"), alarm: formChecked(form, "alarm"), alerts, recipientUserIds: chosenRecipients },
      motion: motionEnabled ? {
        region: { x, y, width, height },
        minDurationSeconds: Math.max(2, formNumber(form, "minDuration", 10)),
        minChangedFraction: Math.max(0.01, Math.min(0.5, formNumber(form, "minChanged", 5) / 100)),
      } : undefined,
    };
    try {
      const saved = rule ? await api.updateRule(rule.id, payload) : await api.createRule(payload);
      // "Toda a família" é o padrão do servidor. A rota de destinatários só
      // representa lista ou ninguém; para voltar de uma lista para todos, o
      // campo opcional da própria regra envia null sem apagar o resto.
      if (chosenRecipients === null) {
        if (rule && rule.actions.recipientUserIds != null) {
          await api.updateRule(saved.id, { ...payload, actions: { ...payload.actions, recipientUserIds: null } }, true);
        }
      } else {
        await api.recipients(saved.id, chosenRecipients);
      }
      dialog.close();
      toast(rule ? "Regra atualizada." : "Regra criada.");
      signature = "";
      void refresh(true);
    } catch (error) {
      $("#rule-form-status").textContent = errorText(error);
      button.disabled = false;
    }
  };
}

function familyPage(a: Access): string {
  if (!a.features.location)
    return empty("Localização indisponível", "Um administrador precisa liberar o módulo de localização para esta conta.");
  return `<div class="page-head family-head"><span class="eyebrow">CASA / FAMÍLIA</span><h2>Onde a família está.</h2><p>Mapa, áreas e histórico dos aparelhos que compartilham a localização.</p></div>
    <div class="family-layout"><div id="family-map" class="map" aria-label="Mapa da família"></div><div class="family-context">
      <section><div class="section-title"><h2>Família</h2></div>${members(people)}</section>
      <section><div class="section-title"><h2>Áreas</h2><div class="title-actions"><button id="add-place" class="quiet">${icon("plus")} Adicionar área</button>${api.admin ? `<button id="family-invite" class="quiet">${icon("users")} Convidar</button>` : ""}</div></div><div class="area-list">${places.length ? places.map((place) => `<button class="member-card" data-place="${e(place.id)}"><span class="tile-icon">${icon("map")}</span><span><strong>${e(place.name)}</strong><small>Raio de ${Math.round(place.radiusMeters)} m · ${place.enabled ? "Ativa" : "Desativada"}</small></span><span class="arrow">${icon("arrow")}</span></button>`).join("") : empty("Nenhuma área cadastrada", "Crie uma área para receber avisos quando alguém chegar ou sair.")}</div></section>
      ${a.features.alerts ? `<section class="location-alerts-card"><div class="section-title"><h2>Alertas de localização</h2><button id="location-alerts" class="quiet">${icon("bell")} Configurar</button></div><p class="muted">Chegada, saída de áreas e bateria fraca. O envio em segundo plano continua no aplicativo Android.</p></section>` : ""}
      <p class="notice">${icon("map")} O navegador não envia a localização do computador. Abra o app no celular para compartilhar a posição em segundo plano.</p>
    </div></div>`;
}

async function openHistory(person: Person) {
  const version = openDetails(person.name, "HISTÓRICO DE LOCALIZAÇÃO");
  dialog.classList.add("wide");
  dialogBody.innerHTML = `<div class="location-history-layout"><div class="location-history-map-panel"><div id="history-map" class="map history-map" aria-label="Mapa do histórico de localização" hidden></div><p id="history-map-message" class="muted" role="status"></p><div class="history-map-caption"><small>Trajeto aproximado entre os registros carregados.</small><button id="history-fit" class="quiet" hidden>Ver tudo</button></div></div><div class="location-history-records"><ol id="location-timeline" class="location-timeline"></ol><p id="history-message" class="muted" role="status"></p><button id="history-more" class="quiet">Carregando histórico…</button></div></div><p class="muted">Mapa e endereços: © OpenStreetMap</p>`;
  let offset = 0;
  let until = "";
  let loadingHistory = false;
  let loaded: Location[] = [];
  let map: ReturnType<typeof import("./lib/map").historyMap> | undefined;
  const select = (index: number) => {
    if (version !== dialogVersion) return;
    map?.select(index);
    dialogBody.querySelectorAll<HTMLButtonElement>("[data-history-index]").forEach((button) => {
      const selected = Number(button.dataset.historyIndex) === index;
      button.setAttribute("aria-pressed", String(selected));
      if (selected) button.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };
  void import("./lib/map").then(({ historyMap }) => {
    if (version !== dialogVersion) return;
    map = historyMap($("#history-map"), select);
    map.update(loaded);
    modalCleanups.push(() => map?.destroy());
  }).catch(() => {
    if (version === dialogVersion) $("#history-map-message").textContent = "Mapa indisponível. Consulte os registros ao lado.";
  });
  $("#history-fit").onclick = () => {
    map?.fit();
    dialogBody.querySelectorAll("[data-history-index]").forEach((button) => button.setAttribute("aria-pressed", "false"));
  };
  $("#location-timeline").onclick = (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-history-index]") : null;
    if (button) select(Number(button.dataset.historyIndex));
  };
  const load = async () => {
    if (loadingHistory || version !== dialogVersion) return;
    loadingHistory = true;
    const button = $<HTMLButtonElement>("#history-more");
    button.disabled = true;
    button.textContent = "Carregando histórico…";
    try {
      const history = await api.history(person.id, offset, until);
      if (version !== dialogVersion) return;
      $("#location-timeline").insertAdjacentHTML("beforeend", history.map((point, index) => `<li><button type="button" data-history-index="${offset + index}" aria-pressed="false"><time datetime="${e(point.occurredAt)}">${date(point.occurredAt)}</time>${point.lastSeenAt && point.lastSeenAt !== point.occurredAt ? `<small>Até ${date(point.lastSeenAt)}</small>` : ""}<strong>${e(point.address || "Localização registrada")}</strong>${point.address ? "" : `<small>${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}</small>`}<small>Ver no mapa · precisão de ${Math.round(point.accuracy)} m</small></button></li>`).join(""));
      if (!until && history.length) until = history[0].lastSeenAt || history[0].occurredAt;
      offset += history.length;
      loaded = [...loaded, ...history];
      $("#history-map").hidden = !loaded.length;
      $("#history-fit").hidden = !loaded.length;
      map?.update(loaded);
      $("#history-message").textContent = offset ? "" : "Ainda não há localização com precisão suficiente para o histórico.";
      button.hidden = history.length < 20;
      button.textContent = "Ver registros anteriores";
    } catch (error) {
      if (version !== dialogVersion) return;
      $("#history-message").textContent = errorText(error, "Não foi possível carregar o histórico.");
      button.textContent = "Tentar novamente";
    } finally {
      loadingHistory = false;
      button.disabled = false;
    }
  };
  $("#history-more").addEventListener("click", () => void load());
  await load();
}

function openPerson(personId: string) {
  const person = people.find((item) => item.id === personId);
  if (!person) return;
  openDetails(person.name, "FAMÍLIA · PESSOA");
  const self = person.id === me?.id;
  dialogBody.innerHTML = `<div class="person-head">${avatar(person)}<div><strong>${e(person.name)}</strong><small>${person.id === me?.id ? "Você" : "Aparelho da família"}</small></div>${person.battery != null && person.battery >= 0 ? `<span class="badge">${person.battery}% de bateria</span>` : ""}</div>${dl([
    ["Última localização", person.lastLocatedAt ? date(person.lastLocatedAt) : "Sem registro"],
    ["Precisão", person.lastAccuracy != null ? `${Math.round(person.lastAccuracy)} m` : "—"],
    ["Coordenadas", person.lastLatitude != null && person.lastLongitude != null ? `${person.lastLatitude.toFixed(5)}, ${person.lastLongitude.toFixed(5)}` : "—"],
    ["Bateria", person.battery != null && person.battery >= 0 ? `${person.battery}%` : "Não informada"],
    ["Alertas de câmera", person.notifyCamera === false ? "Desligados" : "Ligados"],
    ["Alertas de localização", person.notifyLocation === false ? "Desligados" : "Ligados"],
  ])}<div class="media-actions"><button id="person-history" class="primary">${icon("map")} Ver histórico</button>${api.admin || self ? `<button id="person-edit">${icon("edit")} Editar pessoa</button>` : ""}</div><p class="muted">O envio de localização em segundo plano e os avisos de bateria são feitos pelo aplicativo Android.</p>`;
  $("#person-history").onclick = () => { dialog.close(); void openHistory(person); };
  $("#person-edit")?.addEventListener("click", () => { dialog.close(); openPersonForm(person); });
}

function openPersonForm(person: Person) {
  openDetails(`Editar ${person.name}`, "FAMÍLIA · EDIÇÃO");
  dialogBody.innerHTML = `<form id="person-form" class="editor-form"><div class="editor-context">${avatar(person)}<div><strong>${e(person.name)}</strong><small>${person.id === me?.id ? "Sua conta" : "Perfil da família"}</small></div></div><section class="editor-section"><h3>Perfil</h3><label class="field-label" for="person-name">Nome</label><input id="person-name" name="name" value="${e(person.name)}" required maxlength="100" autocomplete="off"><label class="field-label" for="person-color">Cor no mapa</label><input id="person-color" name="color" type="color" value="${e(person.color || "#5B5BD6")}"><label class="field-label" for="person-avatar">Foto (opcional)</label><input id="person-avatar" name="avatar" type="file" accept="image/jpeg,image/png,image/webp"><p class="muted">A foto é reduzida no navegador antes de ir para o servidor.</p></section><section class="editor-section"><h3>Alertas pessoais</h3><label class="setting-row"><span><strong>Alertas de câmera</strong><small>Receber notificações e alarmes das câmeras.</small></span><input class="project-switch" type="checkbox" role="switch" name="notifyCamera" ${person.notifyCamera !== false ? "checked" : ""}></label><label class="setting-row"><span><strong>Alertas de localização</strong><small>Chegada, saída de áreas e bateria fraca.</small></span><input class="project-switch" type="checkbox" role="switch" name="notifyLocation" ${person.notifyLocation !== false ? "checked" : ""}></label></section><p id="person-form-status" class="error" role="status"></p><div class="editor-footer"><button type="button" class="quiet" id="person-cancel">Cancelar</button><button type="submit" class="primary">Salvar</button></div><input type="hidden" name="avatarData" value="${e(person.avatarData || "")}"></form>`;
  $("#person-cancel").onclick = () => dialog.close();
  const form = $<HTMLFormElement>("#person-form");
  let avatarValue = person.avatarData || "";
  $("#person-avatar").addEventListener("change", async (event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      avatarValue = await resizeAvatar(file);
      const hidden = form.elements.namedItem("avatarData") as HTMLInputElement;
      hidden.value = avatarValue;
    } catch (error) {
      $("#person-form-status").textContent = errorText(error, "Não foi possível ler a foto.");
    }
  });
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    const payload: Person = {
      ...person,
      name: formValue(form, "name").trim(),
      color: formValue(form, "color"),
      avatarData: avatarValue,
      notifyCamera: formChecked(form, "notifyCamera"),
      notifyLocation: formChecked(form, "notifyLocation"),
    };
    try {
      const updated = api.admin || person.id !== me?.id ? await api.updateUser(person.id, payload) : await api.updateMe(payload);
      people = people.map((item) => (item.id === updated.id ? updated : item));
      if (person.id === me?.id) me = updated;
      dialog.close();
      toast("Perfil atualizado.");
      signature = "";
      void refresh(true);
    } catch (error) {
      if (error instanceof PreferencesConflict) {
        $("#person-form-status").textContent = "O perfil mudou em outro aparelho. Feche e abra novamente para editar.";
        void refresh(true);
      } else $("#person-form-status").textContent = errorText(error);
      button.disabled = false;
    }
  };
}

async function resizeAvatar(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const size = Math.min(420, Math.max(160, Math.max(image.width, image.height)));
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível processar a foto.");
  const scale = Math.max(size / image.width, size / image.height);
  const width = image.width * scale, height = image.height * scale;
  context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  image.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

function openPlace(placeId: string) {
  const place = places.find((item) => item.id === placeId);
  if (!place) return;
  const version = openDetails(place.name, "ÁREA DA FAMÍLIA");
  dialogBody.innerHTML = `${dl([["Raio", `${Math.round(place.radiusMeters)} m`], ["Estado", place.enabled ? "Ativa" : "Desativada"], ["Centro", `${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)}`]])}<div id="place-map" class="map" style="height:320px;margin-top:20px" aria-label="Localização da área"></div><div class="media-actions"><button id="place-edit">${icon("edit")} Editar área</button><button id="place-delete" class="danger quiet">${icon("trash")} Remover</button></div><div id="place-delete-confirm" class="notice danger-zone" hidden><p>Remover a área ${e(place.name)}? O histórico de localização não será apagado.</p><div class="inline-actions"><button id="place-delete-confirm-button" class="danger">Confirmar remoção</button><button id="place-cancel-delete" class="quiet">Cancelar</button></div></div><p id="place-status" class="error" role="status"></p>`;
  void import("./lib/map").then(({ familyMap }) => {
    if (version !== dialogVersion) return;
    modalCleanups.push(familyMap($("#place-map"), [], [{ ...place, enabled: true }]));
  }).catch(() => {
    if (version === dialogVersion) $("#place-map").textContent = "Não foi possível carregar o mapa.";
  });
  $("#place-edit").onclick = () => { dialog.close(); openPlaceForm(place); };
  $("#place-delete").onclick = () => { $("#place-delete-confirm").hidden = false; $("#place-delete-confirm-button").focus(); };
  $("#place-cancel-delete").onclick = () => { $("#place-delete-confirm").hidden = true; };
  $("#place-delete-confirm-button").onclick = async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      await api.deletePlace(place.id);
      dialog.close();
      toast("Área removida.");
      signature = "";
      void refresh(true);
    } catch (error) { $("#place-status").textContent = errorText(error); button.disabled = false; }
  };
}

function openPlaceForm(place?: Place) {
  const initial = place || {
    latitude: people.find((person) => person.lastLatitude != null)?.lastLatitude || -23.5505,
    longitude: people.find((person) => person.lastLongitude != null)?.lastLongitude || -46.6333,
    radiusMeters: 100,
    enabled: true,
  };
  openDetails(place ? `Editar ${place.name}` : "Adicionar área", "FAMÍLIA · ÁREA");
  dialog.classList.add("wide");
  dialogBody.innerHTML = `<form id="place-form" class="editor-form place-form"><section class="editor-section"><h3>Área</h3><label class="field-label" for="place-name">Nome</label><input id="place-name" name="name" required maxlength="100" value="${e(place?.name || "")}" placeholder="Casa, escola, trabalho…"><label class="field-label" for="place-radius">Raio <output id="place-radius-value">${Math.round(initial.radiusMeters)} m</output></label><input id="place-radius" name="radius" type="range" min="20" max="5000" step="10" value="${Math.round(initial.radiusMeters)}"><div class="place-coordinates"><label class="field-label" for="place-latitude">Latitude</label><input id="place-latitude" name="latitude" type="number" step="0.000001" value="${initial.latitude.toFixed(6)}"><label class="field-label" for="place-longitude">Longitude</label><input id="place-longitude" name="longitude" type="number" step="0.000001" value="${initial.longitude.toFixed(6)}"></div><p class="muted">Toque no mapa para escolher o centro. O raio é desenhado ao redor do ponto.</p><div id="place-picker" class="map place-picker" style="height:330px" aria-label="Escolher o centro da área"></div><label class="setting-row"><span><strong>Área ativa</strong><small>Desativada, não gera entrada nem saída.</small></span><input class="project-switch" type="checkbox" role="switch" name="enabled" ${place?.enabled !== false ? "checked" : ""}></label></section><p id="place-form-status" class="error" role="status"></p><div class="editor-footer"><button type="button" class="quiet" id="place-cancel">Cancelar</button><button type="submit" class="primary">${place ? "Salvar" : "Criar área"}</button></div></form>`;
  $("#place-cancel").onclick = () => dialog.close();
  const form = $<HTMLFormElement>("#place-form");
  let latitude = initial.latitude, longitude = initial.longitude;
  let picker: ReturnType<typeof import("./lib/map").placePicker> | undefined;
  void import("./lib/map").then(({ placePicker }) => {
    picker = placePicker(
      $("#place-picker"),
      { latitude, longitude, radiusMeters: initial.radiusMeters },
      (nextLatitude, nextLongitude) => {
        latitude = nextLatitude;
        longitude = nextLongitude;
        ($<HTMLInputElement>("#place-latitude")).value = nextLatitude.toFixed(6);
        ($<HTMLInputElement>("#place-longitude")).value = nextLongitude.toFixed(6);
      },
    );
    modalCleanups.push(() => picker?.destroy());
  }).catch(() => {
    $("#place-picker").textContent = "Não foi possível carregar o mapa. Preencha as coordenadas abaixo.";
  });
  const radius = $<HTMLInputElement>("#place-radius");
  radius.addEventListener("input", () => {
    $("#place-radius-value").textContent = `${radius.value} m`;
    picker?.set(latitude, longitude, Number(radius.value));
  });
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    button.disabled = true;
    const payload: Place = {
      id: place?.id || "",
      name: formValue(form, "name").trim(),
      latitude: formNumber(form, "latitude", latitude),
      longitude: formNumber(form, "longitude", longitude),
      radiusMeters: formNumber(form, "radius", 100),
      enabled: formChecked(form, "enabled"),
    };
    try {
      if (place) await api.updatePlace(place.id, payload);
      else await api.createPlace(payload);
      dialog.close();
      toast(place ? "Área atualizada." : "Área criada.");
      signature = "";
      void refresh(true);
    } catch (error) { $("#place-form-status").textContent = errorText(error); button.disabled = false; }
  };
}

async function openLocationAlerts() {
  const version = openDetails("Alertas de localização", "FAMÍLIA · AVISOS");
  dialogBody.innerHTML = loading("Carregando alertas…");
  try {
    const value = await api.locationAlerts();
    if (version !== dialogVersion) return;
    const editable = api.admin;
    dialogBody.innerHTML = `<form id="alerts-form" class="editor-form"><p class="muted">Os textos vazios usam o padrão do aplicativo. ${editable ? "" : "Somente um administrador pode alterar estes alertas."}</p><section class="editor-section"><h3>Notificação</h3><label class="field-label" for="alert-notification-title">Título</label><input id="alert-notification-title" name="notificationTitle" maxlength="80" value="${e(value.notificationTitle || "")}" ${editable ? "" : "disabled"}><label class="field-label" for="alert-notification-body">Mensagem</label><input id="alert-notification-body" name="notificationBody" maxlength="240" value="${e(value.notificationBody || "")}" ${editable ? "" : "disabled"}></section><section class="editor-section"><h3>Alarme</h3><label class="field-label" for="alert-alarm-title">Título do alarme</label><input id="alert-alarm-title" name="alarmTitle" maxlength="80" value="${e(value.alarmTitle || "")}" ${editable ? "" : "disabled"}><label class="field-label" for="alert-alarm-body">Mensagem do alarme</label><input id="alert-alarm-body" name="alarmBody" maxlength="240" value="${e(value.alarmBody || "")}" ${editable ? "" : "disabled"}><label class="field-label" for="alert-sound">Som</label><select id="alert-sound" name="alarmSound" ${editable ? "" : "disabled"}><option value="alarm" ${value.alarmSound === "alarm" ? "selected" : ""}>Alarme padrão do celular</option><option value="ringtone" ${value.alarmSound === "ringtone" ? "selected" : ""}>Toque padrão do celular</option><option value="silent" ${value.alarmSound === "silent" ? "selected" : ""}>Sem som</option></select><label class="setting-row"><span><strong>Vibrar</strong><small>Vibrar junto com o alarme.</small></span><input class="project-switch" type="checkbox" role="switch" name="vibrate" ${value.vibrate ? "checked" : ""} ${editable ? "" : "disabled"}></label><label class="setting-row"><span><strong>Tela cheia</strong><small>Abrir o alarme em tela cheia no Android.</small></span><input class="project-switch" type="checkbox" role="switch" name="fullScreen" ${value.fullScreen ? "checked" : ""} ${editable ? "" : "disabled"}></label></section><p id="alerts-status" class="error" role="status"></p>${editable ? '<button type="submit" class="primary">Salvar alertas</button>' : ""}</form>`;
    const form = $("#alerts-form") as HTMLFormElement;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (button) button.disabled = true;
      const next: AlertPresentation = {
        notificationTitle: formValue(form, "notificationTitle"),
        notificationBody: formValue(form, "notificationBody"),
        alarmTitle: formValue(form, "alarmTitle"),
        alarmBody: formValue(form, "alarmBody"),
        alarmSound: formValue(form, "alarmSound") || "alarm",
        vibrate: formChecked(form, "vibrate"),
        fullScreen: formChecked(form, "fullScreen"),
      };
      try {
        await api.saveLocationAlerts(next);
        toast("Alertas de localização salvos.");
        dialog.close();
      } catch (error) { $("#alerts-status").textContent = errorText(error); if (button) button.disabled = false; }
    };
  } catch (error) {
    if (version === dialogVersion) dialogBody.innerHTML = `<p class="error">${e(errorText(error))}</p>`;
  }
}

function currentTheme(): string {
  return document.documentElement.dataset.theme || "auto";
}

function setTheme(theme: string) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("valky-viewer-theme", theme); } catch {}
  render();
}

function personalSwitch(name: string, title: string, description: string, checked: boolean, disabled = false): string {
  return `<label class="setting-row"><span><strong>${e(title)}</strong><small>${e(description)}</small></span><input class="project-switch" type="checkbox" role="switch" name="${name}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}></label>`;
}

function profilePage(_a: Access): string {
  const username = permissions.username || "sem usuário";
  const role = api.admin ? "Administrador" : permissions.editRules ? "Membro com edição de regras" : permissions.viewRules ? "Membro com leitura de regras" : "Membro";
  const notifications = features.personal.notifications;
  return `<div class="page-head profile-head"><span class="eyebrow">CONTA / PERFIL</span><h2>${e(me?.name || username)}</h2><p>Seus dados, preferências e segurança.</p></div>
    <div class="settings-grid">
      <section class="panel panel-pad account-panel"><div class="account-summary">${me ? avatar(me) : `<span class="avatar">${e(username.slice(0, 1).toUpperCase())}</span>`}<div><strong>${e(me?.name || username)}</strong><small>@${e(username)}</small><small>${e(role)}</small></div>${api.admin ? '<span class="badge admin">Admin</span>' : ""}</div><div class="media-actions">${me ? `<button id="profile-edit" class="primary">${icon("edit")} Editar perfil</button>` : ""}</div><p class="muted">${me ? "A foto, a cor no mapa e os alertas pessoais também aparecem no aplicativo Android." : "O cookie do painel não é um dispositivo; nome, foto e avatar deste membro são editados no aplicativo ou por um administrador. A conta, a senha e as preferências continuam disponíveis aqui."}</p></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Minhas preferências</h2></div><p class="muted">${api.admin ? "Como administrador, você continua vendo todos os módulos; estas chaves valem para os membros." : "Escolha o que este perfil vê no app e no painel."}</p>
        ${personalSwitch("personal-location", "Localização", "Mapa da família e rastreamento do celular.", features.personal.location)}
        ${personalSwitch("personal-notifications", "Notificações", "Avisos e central de eventos. Desligar também desliga os alertas abaixo.", notifications)}
        ${personalSwitch("personal-camera-notify", "Alertas de câmera", "Notificações e alarmes das câmeras.", me?.notifyCamera !== false && notifications, !notifications || !me)}
        ${personalSwitch("personal-location-notify", "Alertas de localização", "Chegada, saída de áreas e bateria fraca.", me?.notifyLocation !== false && notifications, !notifications || !me)}
        ${personalSwitch("personal-alerts", "Alertas", "Área de alertas de localização.", features.personal.alerts)}
      </section>
      <section class="panel panel-pad"><div class="section-title"><h2>Tema</h2></div><div class="segmented theme-choice">${[["auto", "Sistema"], ["light", "Claro"], ["dark", "Escuro"]].map(([value, label]) => `<button type="button" data-theme="${value}" aria-pressed="${currentTheme() === value}">${label}</button>`).join("")}</div></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Segurança</h2></div><form id="password-form" class="editor-form"><label class="field-label" for="current-password">Senha atual</label><input id="current-password" name="currentPassword" type="password" required autocomplete="current-password"><label class="field-label" for="new-password">Nova senha</label><input id="new-password" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password"><button type="submit" class="primary">Alterar senha</button><p id="password-status" class="error" role="status"></p></form></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Usuário e senha</h2></div><form id="credentials-form" class="editor-form"><label class="field-label" for="credential-username">Usuário</label><input id="credential-username" name="username" value="${e(username)}" required autocomplete="username"><label class="field-label" for="credential-password">Nova senha</label><input id="credential-password" name="newPassword" type="password" minlength="12" maxlength="72" required autocomplete="new-password"><label class="field-label" for="credential-current">Senha atual</label><input id="credential-current" name="currentPassword" type="password" autocomplete="current-password" ${permissions.credentialsConfigured ? "required" : ""}><p class="muted">${permissions.credentialsConfigured ? "A senha atual confirma a troca." : "Defina o usuário e a senha desta conta."}</p><button type="submit" class="primary">Salvar acesso</button><p id="credentials-status" class="error" role="status"></p></form></section>
      <section class="panel panel-pad device-only"><div class="section-title"><h2>No aplicativo Android</h2></div><p class="muted">${icon("map")} Localização em segundo plano e avisos de bateria.</p><p class="muted">${icon("bell")} Registro de notificações push neste aparelho.</p><p class="muted">${icon("grid")} Widgets da tela inicial.</p><p class="muted">${icon("download")} Instalação do APK assinado.</p><p class="muted">Estas funções dependem do celular e não têm equivalente no navegador. O painel mostra o estado, sem botão falso.</p></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Sessão</h2></div><p class="muted">Sua sessão de navegador fica ativa por 30 dias e é renovada durante o uso.</p><button id="profile-logout" class="danger quiet">${icon("logout")} Sair deste navegador</button></section>
    </div>`;
}

async function savePersonalFeature(name: string, value: boolean) {
  try {
    const updated = await api.savePersonalFeatures({ [name]: value });
    features = updated;
    signature = "";
    toast("Preferência salva.");
    render();
  } catch (error) {
    toast(errorText(error), true);
    signature = "";
    void refresh(true);
  }
}

async function saveNotificationOption(name: "notifyCamera" | "notifyLocation", value: boolean) {
  if (!me) return;
  try {
    const payload: Person = { ...me, [name]: value };
    const updated = api.admin ? await api.updateUser(me.id, payload) : await api.updateMe(payload);
    me = updated;
    people = people.map((person) => (person.id === updated.id ? updated : person));
    signature = "";
    toast("Preferência salva.");
    render();
  } catch (error) {
    if (error instanceof PreferencesConflict) {
      toast("O perfil mudou em outro aparelho. Recarregando…", true);
      signature = "";
      void refresh(true);
    } else toast(errorText(error), true);
  }
}

function retentionCard(retention: Retention | null, admin: boolean): string {
  if (!retention) return loading("Carregando retenção…");
  if (!admin)
    return `${dl([["Manter mídia por", `${retention.maxAgeDays} dias`], ["Espaço máximo", `${retention.maxStorageGB} GB`]])}<p class="muted">Somente um administrador altera a retenção.</p>`;
  return `<form id="retention-form" class="editor-form"><label class="field-label" for="retention-days">Manter mídia por (dias)</label><input id="retention-days" name="maxAgeDays" type="number" min="1" max="365" value="${retention.maxAgeDays}" required><label class="field-label" for="retention-storage">Espaço máximo (GB)</label><input id="retention-storage" name="maxStorageGB" type="number" min="1" max="1000" value="${retention.maxStorageGB}" required><p class="muted">O primeiro limite atingido é aplicado. Snapshots e clipes são removidos, não o histórico de eventos.</p><button type="submit" class="primary">Salvar retenção</button><p id="retention-status" class="error" role="status"></p></form>`;
}

function pushCard(push: PushConfiguration | null, admin: boolean): string {
  if (!push) return loading("Carregando notificações…");
  if (!admin)
    return `<p class="muted">${push.configured ? "As notificações push estão configuradas." : "As notificações push ainda não foram configuradas."} Somente um administrador envia a conta de serviço.</p>`;
  return `<p class="muted">${push.configured ? "Conta de serviço Firebase configurada. O segredo fica no servidor e nunca volta para o navegador." : "Envie o JSON da conta de serviço Firebase para habilitar as notificações."}</p><form id="push-form" class="editor-form"><label class="field-label" for="push-file">Conta de serviço (JSON)</label><input id="push-file" name="serviceAccount" type="file" accept="application/json,.json"><button type="submit" class="primary">Enviar conta Firebase</button><p id="push-status" class="error" role="status"></p></form>`;
}

function settingsPage(a: Access): string {
  const update = updateInfo;
  return `<div class="page-head settings-head"><span class="eyebrow">SISTEMA / CONFIGURAÇÕES</span><h2>A instalação, do seu jeito.</h2><p>Atualização, mídia, notificações, alertas e pessoas.</p></div>
    <div class="settings-grid">
      <section class="panel panel-pad"><div class="section-title"><h2>Instalação</h2></div>${update ? dl([["Servidor", window.location.host], ["Versão", update.currentVersion || "Indisponível"], ["Última versão", update.latestVersion || "Indisponível"], ["Atualização", update.serverUpdateAvailable ? "Nova versão disponível" : "Servidor atualizado"]]) : loading("Consultando versão…")}<div class="media-actions">${update?.serverUpdateAvailable && api.admin ? '<button id="settings-update" class="primary">Atualizar servidor</button>' : ""}${update?.releaseUrl ? `<a class="button-link" href="${e(update.releaseUrl)}" target="_blank" rel="noreferrer">Ver release</a>` : ""}</div><p class="muted">O servidor reinicia e volta sozinho. O APK é instalado pelo sistema no celular.</p></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Tema</h2></div><div class="segmented theme-choice">${[["auto", "Sistema"], ["light", "Claro"], ["dark", "Escuro"]].map(([value, label]) => `<button type="button" data-theme="${value}" aria-pressed="${currentTheme() === value}">${label}</button>`).join("")}</div></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Retenção de mídia</h2></div><div id="retention-card">${retentionCard(null, api.admin)}</div></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Notificações push</h2></div><div id="push-card">${pushCard(null, api.admin)}</div></section>
      ${a.features.alerts ? `<section class="panel panel-pad"><div class="section-title"><h2>Alertas de localização</h2><button id="settings-location-alerts" class="quiet">${icon("bell")} Configurar</button></div><p class="muted">Textos, som, vibração e tela cheia dos avisos de chegada, saída e bateria fraca.</p></section>` : ""}
      ${api.admin ? `<section class="panel panel-pad settings-users"><div class="section-title"><div><h2>Pessoas e acesso</h2><p class="muted">Membros, permissões e os seis controles de recursos.</p></div><button id="invite-user" class="primary">${icon("users")} Convidar</button></div><div id="managed-users">${loading("Carregando pessoas…")}</div></section>` : ""}
      <section class="panel panel-pad device-only"><div class="section-title"><h2>Depende do aparelho</h2></div><p class="muted">${icon("map")} GPS em segundo plano: o navegador não envia localização contínua.</p><p class="muted">${icon("bell")} FCM: o registro do aparelho é feito pelo app.</p><p class="muted">${icon("grid")} Widget: exclusivo da tela inicial do Android.</p><p class="muted">${icon("download")} Instalação do APK: feita pelo sistema Android, nunca pelo servidor.</p></section>
      <section class="panel panel-pad"><div class="section-title"><h2>Sessão</h2></div><p class="muted">A sessão do painel usa cookie HttpOnly e expira em 30 dias sem uso.</p><button id="settings-logout" class="danger quiet">${icon("logout")} Sair deste navegador</button></section>
    </div>`;
}

async function loadSettingsData(version: number) {
  const [retentionResult, pushResult] = await Promise.allSettled([api.retention(), api.pushConfiguration()]);
  if (version !== pageVersion) return;
  const retention = retentionResult.status === "fulfilled" ? retentionResult.value : null;
  const push = pushResult.status === "fulfilled" ? pushResult.value : null;
  const retentionTarget = $("#retention-card");
  if (retentionTarget) {
    retentionTarget.innerHTML = retentionCard(retention, api.admin);
    const form = retentionTarget.querySelector<HTMLFormElement>("#retention-form");
    if (form) form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      button.disabled = true;
      try {
        const value = await api.saveRetention({ maxAgeDays: formNumber(form, "maxAgeDays", 7), maxStorageGB: formNumber(form, "maxStorageGB", 5) });
        retentionTarget.innerHTML = retentionCard(value, api.admin);
        toast("Retenção salva.");
      } catch (error) { $("#retention-status").textContent = errorText(error); button.disabled = false; }
    };
  }
  const pushTarget = $("#push-card");
  if (pushTarget) {
    pushTarget.innerHTML = pushCard(push, api.admin);
    const form = pushTarget.querySelector<HTMLFormElement>("#push-form");
    if (form) form.onsubmit = async (event) => {
      event.preventDefault();
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      const fileInput = form.querySelector<HTMLInputElement>("#push-file");
      const file = fileInput?.files?.[0];
      if (!file) { $("#push-status").textContent = "Escolha o JSON da conta de serviço."; return; }
      button.disabled = true;
      try {
        const base64 = await fileBase64(file);
        const value = await api.saveFirebaseServiceAccount(base64);
        pushTarget.innerHTML = pushCard(value, api.admin);
        toast("Conta de serviço Firebase salva.");
        await loadSettingsData(version);
      } catch (error) { $("#push-status").textContent = errorText(error); button.disabled = false; }
    };
  }
}

function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.onload = () => {
      const value = String(reader.result || "");
      resolve(value.slice(value.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

async function loadManagedUsers(version: number) {
  const target = $("#managed-users");
  if (!target || !api.admin) return;
  try {
    const users = await api.managedUsers();
    if (version !== pageVersion || !target.isConnected) return;
    target.innerHTML = users.length
      ? `<div class="managed-users">${users.map((user) => `<button class="activity-row managed-user" data-user="${e(user.id)}"><span class="avatar">${e(user.name.slice(0, 1).toUpperCase())}</span><span class="activity-main"><strong>${e(user.name)}</strong><small>${user.admin ? "Administrador" : "Membro"} · ${user.devices} dispositivo(s)</small></span><span class="access-badge ${user.enabled ? "active" : ""}">${user.enabled ? "Ativo" : "Desativado"}</span>${icon("arrow")}</button>`).join("")}</div>`
      : empty("Nenhuma pessoa cadastrada", "Use o convite para adicionar alguém à família.");
    target.querySelectorAll<HTMLElement>("[data-user]").forEach((button) => {
      button.addEventListener("click", () => {
        const user = users.find((item) => item.id === button.dataset.user);
        if (user) openUserEditor(user);
      });
    });
  } catch (error) {
    if (target.isConnected) target.innerHTML = `<p class="error">${e(errorText(error))}</p>`;
  }
}

function userFeatureSwitch(name: string, title: string, description: string, checked: boolean, disabled = false, indented = false): string {
  return `<label class="setting-row"${indented ? ' style="margin-left:18px"' : ""}><span><strong>${e(title)}</strong><small>${e(description)}</small></span><input class="project-switch" type="checkbox" role="switch" name="${name}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}></label>`;
}

function openUserEditor(user: ManagedUser) {
  openDetails(user.name, "GERENCIAR PESSOA");
  dialog.classList.add("wide");
  const notifications = user.admin || user.notifications;
  dialogBody.innerHTML = `<form id="user-editor" class="editor-form"><div class="editor-context"><span class="avatar">${e(user.name.slice(0, 1).toUpperCase())}</span><div><strong>${e(user.name)}</strong><small>${user.devices} dispositivo(s) vinculado(s)</small></div></div><section class="editor-section"><h3>Perfil</h3><label class="field-label" for="user-name">Nome da pessoa</label><input id="user-name" name="name" value="${e(user.name)}" required maxlength="100" autocomplete="off"></section><section class="editor-section"><h3>Permissões</h3><label class="field-label" for="user-role">Papel no sistema</label><select id="user-role" name="admin"><option value="false" ${!user.admin ? "selected" : ""}>Membro</option><option value="true" ${user.admin ? "selected" : ""}>Administrador</option></select><p class="muted">Administradores podem gerenciar pessoas e configurações do sistema.</p><label class="field-label" for="actor-password">Sua senha</label><input id="actor-password" name="actorPassword" type="password" autocomplete="current-password" placeholder="Pedida só ao promover alguém"><p class="muted">Transformar um membro em administrador pelo painel exige a sua senha, mesmo com a sessão aberta.</p><label class="setting-row"><span><strong>Visualizar regras</strong><small>Consultar as regras das câmeras.</small></span><input class="project-switch" type="checkbox" role="switch" name="viewRules" ${user.viewRules ? "checked" : ""}></label><label class="setting-row"><span><strong>Editar regras</strong><small>Alterar regras e seus destinatários.</small></span><input class="project-switch" type="checkbox" role="switch" name="editRules" ${user.editRules ? "checked" : ""}></label><label class="setting-row"><span><strong>Acesso ao sistema</strong><small>Desativar bloqueia os dispositivos desta pessoa.</small></span><input class="project-switch" type="checkbox" role="switch" name="enabled" ${user.enabled ? "checked" : ""}></label></section><section class="editor-section"><h3>O que esta pessoa pode usar</h3><p class="muted">${user.admin ? "Administrador sempre tem acesso a tudo; as chaves de módulos ficam ligadas." : "Escolha os módulos e recursos liberados para esta pessoa."}</p>${userFeatureSwitch("lights", "Luzes", "Mostra o módulo de luzes para esta pessoa.", user.admin || user.lights, user.admin)}${userFeatureSwitch("tv", "TV", "Mostra o controle de TV para esta pessoa.", user.admin || user.tv, user.admin)}${userFeatureSwitch("camera", "Câmera", "Mostra as câmeras para esta pessoa.", user.admin || user.camera, user.admin)}${userFeatureSwitch("location", "Localização", "Mapa da família e rastreamento.", user.admin || user.location, user.admin)}${userFeatureSwitch("notifications", "Notificações", "Avisos e central de eventos. Desligado, os dois alertas abaixo também ficam off.", notifications, user.admin)}${userFeatureSwitch("notifyCamera", "Alertas de câmera", "Recebe notificações e alarmes das câmeras.", notifications && user.notifyCamera, !notifications, true)}${userFeatureSwitch("notifyLocation", "Alertas de localização", "Chegada, saída de áreas e bateria fraca.", notifications && user.notifyLocation, !notifications, true)}${userFeatureSwitch("alerts", "Alertas", "Área de alertas de localização.", user.admin || user.alerts, user.admin)}</section><section class="editor-section"><h3>${user.credentialsConfigured ? "Redefinir acesso" : "Configurar acesso"}</h3><label class="field-label" for="account-username">Usuário</label><input id="account-username" name="username" value="${e(user.username)}" autocomplete="off"><label class="field-label" for="account-password">Nova senha (opcional)</label><input id="account-password" name="password" type="password" minlength="12" maxlength="72" autocomplete="new-password"><p class="muted">Preencha a senha para definir as credenciais. As sessões desta pessoa serão encerradas.</p></section><p role="status" class="error" id="user-result"></p><div class="editor-footer"><button type="button" class="danger quiet" id="remove-user">Remover pessoa</button><button type="submit" class="primary">Salvar alterações</button></div><div id="remove-confirm" class="notice" hidden><p>Remover ${e(user.name)} e revogar o acesso dos seus dispositivos?</p><div class="inline-actions"><button type="button" class="danger" id="confirm-remove">Confirmar remoção</button><button type="button" class="quiet" id="cancel-remove">Cancelar</button></div></div></form>`;
  const form = $<HTMLFormElement>("#user-editor");
  const view = form.querySelector<HTMLInputElement>('[name="viewRules"]')!;
  const edit = form.querySelector<HTMLInputElement>('[name="editRules"]')!;
  view.onchange = () => { if (!view.checked) edit.checked = false; };
  edit.onchange = () => { if (edit.checked) view.checked = true; };
  const notificationsInput = form.querySelector<HTMLInputElement>('[name="notifications"]')!;
  const notifyCamera = form.querySelector<HTMLInputElement>('[name="notifyCamera"]')!;
  const notifyLocation = form.querySelector<HTMLInputElement>('[name="notifyLocation"]')!;
  const syncNotifications = () => {
    const on = notificationsInput.checked;
    notifyCamera.disabled = !on;
    notifyLocation.disabled = !on;
    if (!on) { notifyCamera.checked = false; notifyLocation.checked = false; }
  };
  notificationsInput.onchange = syncNotifications;
  syncNotifications();
  const run = async (remove: boolean) => {
    const buttons = Array.from(form.querySelectorAll("button"));
    buttons.forEach((button) => { button.disabled = true; });
    try {
      if (remove) {
        await api.removeUser(user.id);
      } else {
        await api.saveUser({
          name: formValue(form, "name").trim(),
          enabled: formChecked(form, "enabled"),
          admin: formValue(form, "admin") === "true",
          viewRules: formChecked(form, "viewRules"),
          editRules: formChecked(form, "editRules"),
          username: formValue(form, "username").trim(),
          password: formValue(form, "password"),
          actorPassword: formValue(form, "actorPassword"),
          notificationRevision: user.notificationRevision,
          notifyCamera: formChecked(form, "notifyCamera"),
          notifyLocation: formChecked(form, "notifyLocation"),
          lights: user.admin || formChecked(form, "lights"),
          tv: user.admin || formChecked(form, "tv"),
          camera: user.admin || formChecked(form, "camera"),
          location: user.admin || formChecked(form, "location"),
          notifications: user.admin || formChecked(form, "notifications"),
          alerts: user.admin || formChecked(form, "alerts"),
        }, user.id);
      }
      dialog.close();
      toast(remove ? "Pessoa removida." : "Pessoa atualizada.");
      signature = "";
      void refresh(true);
      const version = pageVersion;
      if (page === "settings") void loadManagedUsers(version);
    } catch (error) {
      if (error instanceof PreferencesConflict) {
        $("#user-result").textContent = "Perfil alterado em outro dispositivo. Feche e reabra a pessoa para refazer a edição.";
        void loadManagedUsers(pageVersion);
      } else $("#user-result").textContent = errorText(error);
      buttons.forEach((button) => { button.disabled = false; });
    }
  };
  form.onsubmit = (event) => { event.preventDefault(); void run(false); };
  $("#remove-user").onclick = () => { $("#remove-confirm").hidden = false; $("#confirm-remove").focus(); };
  $("#cancel-remove").onclick = () => { $("#remove-confirm").hidden = true; $("#remove-user").focus(); };
  $("#confirm-remove").onclick = () => void run(true);
}

async function inviteUser() {
  openDetails("Convidar pessoa", "ADICIONAR À FAMÍLIA");
  const version = dialogVersion;
  dialogBody.innerHTML = loading("Gerando convite…");
  try {
    const invite = await api.pairingSession();
    const QRCode = (await import("qrcode")).default;
    if (version !== dialogVersion || !dialog.open) return;
    const uri = `valky://pair?url=${encodeURIComponent(window.location.origin)}&code=${encodeURIComponent(invite.code)}`;
    dialogBody.innerHTML = `<div class="invitation"><p>Abra o Valky no Android e escaneie este QR Code para vincular o aparelho.</p><div class="qr-surface"><canvas id="invitation-qr" role="img" aria-label="QR Code de convite para o Valky"></canvas></div><span class="eyebrow">CÓDIGO DO CONVITE</span><strong class="invitation-code">${e(invite.code)}</strong><p class="muted">Uso único · válido até ${e(date(invite.expiresAt))}</p><button type="button" class="primary" id="copy-invitation">Copiar link do convite</button><p role="status" id="invitation-status"></p></div>`;
    await QRCode.toCanvas($<HTMLCanvasElement>("#invitation-qr"), uri, { width: 280, margin: 4, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
    if (version !== dialogVersion || !dialog.open) return;
    const status = $("#invitation-status");
    $("#copy-invitation").onclick = async () => {
      try { await navigator.clipboard.writeText(uri); status.textContent = "Link copiado."; }
      catch { status.textContent = "Não foi possível copiar. Use o QR Code ou o código acima."; }
    };
    const timer = window.setTimeout(() => {
      if (version === dialogVersion && dialog.open) dialogBody.innerHTML = '<p class="notice">Este convite expirou. Feche e gere um novo convite.</p>';
    }, Math.max(0, Date.parse(invite.expiresAt) - Date.now()));
    modalCleanups.push(() => clearTimeout(timer));
  } catch (error) {
    if (version === dialogVersion) dialogBody.innerHTML = `<p class="error">${e(errorText(error))}</p>`;
  }
}

function wirePage(_a: Access, version: number) {
  if (page === "overview") {
    const select = document.getElementById("activity-hours") as HTMLSelectElement | null;
    if (select) select.onchange = () => {
      activityHours = Number(select.value) || 12;
      const target = document.getElementById("activity-chart");
      if (target) target.innerHTML = loading("Carregando atividade…");
      void refreshChart();
    };
    void refreshChart();
  } else if (page === "devices") {
    document.querySelectorAll<HTMLElement>("[data-tab]").forEach((button) => {
      button.onclick = () => {
        deviceTab = (button.dataset.tab as "cameras" | "lights" | "tv") || "cameras";
        render();
      };
    });
    $("#add-camera")?.addEventListener("click", () => openCameraForm());
    $("#add-light")?.addEventListener("click", () => openAddLight());
    $("#add-remote")?.addEventListener("click", () => openRemoteForm());
    $("#refresh-cameras")?.addEventListener("click", async (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      button.textContent = "Atualizando…";
      await refresh(true);
      button.disabled = false;
      button.innerHTML = `${icon("refresh")} Atualizar status`;
    });
  } else if (page === "events") {
    void refreshChart();
    const search = document.getElementById("event-search") as HTMLInputElement | null;
    if (search) search.oninput = () => { eventSearch = search.value; renderEventList(); };
    const camera = document.getElementById("event-camera") as HTMLSelectElement | null;
    if (camera) camera.onchange = () => { eventCamera = camera.value; renderEventList(); };
    const type = document.getElementById("event-type") as HTMLSelectElement | null;
    if (type) type.onchange = () => { eventType = type.value; renderEventList(); };
    const state = document.getElementById("event-state") as HTMLSelectElement | null;
    if (state) state.onchange = () => { eventState = state.value; renderEventList(); };
    $("#ack-all")?.addEventListener("click", async (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      try {
        await api.acknowledgeAllEvents();
        toast("Todos os eventos foram marcados como lidos.");
        signature = "";
        void refresh(true);
      } catch (error) { toast(errorText(error), true); button.disabled = false; }
    });
    renderEventList();
  } else if (page === "family") {
    void import("./lib/map")
      .then(({ familyMap }) => {
        if (version !== pageVersion) return;
        const element = $("#family-map");
        if (!element) return;
        viewCleanups.push(familyMap(element, people, places));
      })
      .catch(() => {
        const element = $("#family-map");
        if (element) element.innerHTML = '<p class="notice">Não foi possível abrir o mapa. As posições continuam no histórico de cada pessoa.</p>';
      });
    $("#add-place")?.addEventListener("click", () => openPlaceForm());
    $("#family-invite")?.addEventListener("click", () => void inviteUser());
    $("#location-alerts")?.addEventListener("click", () => void openLocationAlerts());
  } else if (page === "rules") {
    $("#add-rule")?.addEventListener("click", () => openRuleForm());
  } else if (page === "profile") {
    $("#profile-edit")?.addEventListener("click", () => { if (me) openPersonForm(me); });
    document.querySelectorAll<HTMLElement>("[data-theme]").forEach((button) => {
      button.onclick = () => setTheme(button.dataset.theme || "auto");
    });
    const toggle = (name: string, save: (value: boolean) => void) => {
      const input = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      if (!input) return;
      input.onchange = () => save(input.checked);
    };
    toggle("personal-location", (value) => void savePersonalFeature("location", value));
    toggle("personal-notifications", (value) => void savePersonalFeature("notifications", value));
    toggle("personal-alerts", (value) => void savePersonalFeature("alerts", value));
    toggle("personal-camera-notify", (value) => void saveNotificationOption("notifyCamera", value));
    toggle("personal-location-notify", (value) => void saveNotificationOption("notifyLocation", value));
    const passwordForm = document.querySelector<HTMLFormElement>("#password-form");
    if (passwordForm) passwordForm.onsubmit = async (event) => {
      event.preventDefault();
      const button = passwordForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      button.disabled = true;
      $("#password-status").textContent = "";
      try {
        await api.changePassword(formValue(passwordForm, "currentPassword"), formValue(passwordForm, "newPassword"));
        passwordForm.reset();
        toast("Senha alterada.");
      } catch (error) { $("#password-status").textContent = errorText(error); }
      finally { button.disabled = false; }
    };
    const credentialsForm = document.querySelector<HTMLFormElement>("#credentials-form");
    if (credentialsForm) credentialsForm.onsubmit = async (event) => {
      event.preventDefault();
      const button = credentialsForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      button.disabled = true;
      $("#credentials-status").textContent = "";
      try {
        await api.changeCredentials(formValue(credentialsForm, "username").trim(), formValue(credentialsForm, "newPassword"), formValue(credentialsForm, "currentPassword"));
        credentialsForm.reset();
        toast("Acesso atualizado. Entre novamente se a sessão for encerrada.");
        signature = "";
        void refresh(true);
      } catch (error) { $("#credentials-status").textContent = errorText(error); }
      finally { button.disabled = false; }
    };
    $("#profile-logout")?.addEventListener("click", () => void logout());
  } else if (page === "settings") {
    document.querySelectorAll<HTMLElement>("[data-theme]").forEach((button) => {
      button.onclick = () => setTheme(button.dataset.theme || "auto");
    });
    $("#settings-update")?.addEventListener("click", (event) => void startServerUpdate(event.currentTarget as HTMLButtonElement));
    $("#settings-location-alerts")?.addEventListener("click", () => void openLocationAlerts());
    $("#invite-user")?.addEventListener("click", () => void inviteUser());
    $("#settings-logout")?.addEventListener("click", () => void logout());
    void loadSettingsData(version);
    if (api.admin) void loadManagedUsers(version);
  }
}

async function logout() {
  try {
    await api.logout();
    leave();
  } catch (error) {
    setError(errorText(error));
  }
}

function wireGlobal() {
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    // Dentro do diálogo, cada tela liga as próprias ações; o delegado global
    // abriria o mesmo evento duas vezes ao fechar o intervalo.
    if (dialog.open && dialog.contains(event.target)) return;
    const power = event.target.closest<HTMLElement>("[data-light-power]");
    if (power) {
      event.preventDefault();
      const light = lights.find((item) => item.id === power.dataset.lightPower);
      if (!light) return;
      power.setAttribute("disabled", "");
      void applyLight(light.id, { power: power.dataset.power === "on" })
        .then(() => { render(); toast(light.state.power ? "Lâmpada ligada." : "Lâmpada desligada."); })
        .catch((error) => { toast(errorText(error), true); power.removeAttribute("disabled"); });
      return;
    }
    const camera = event.target.closest<HTMLElement>("[data-camera]");
    if (camera) { event.preventDefault(); if (access().features.camera) void openCamera(camera.dataset.camera || ""); return; }
    const light = event.target.closest<HTMLElement>("[data-light]");
    if (light) { event.preventDefault(); if (access().features.lights) openLight(light.dataset.light || ""); return; }
    const remote = event.target.closest<HTMLElement>("[data-remote]");
    if (remote) { event.preventDefault(); if (access().features.tv) openRemote(remote.dataset.remote || ""); return; }
    const rule = event.target.closest<HTMLElement>("[data-rule]");
    if (rule) { event.preventDefault(); if (access().viewRules) openRule(rule.dataset.rule || ""); return; }
    const place = event.target.closest<HTMLElement>("[data-place]");
    if (place) { event.preventDefault(); if (access().features.location) openPlace(place.dataset.place || ""); return; }
    const person = event.target.closest<HTMLElement>("[data-person]");
    if (person) { event.preventDefault(); if (access().features.location) openPerson(person.dataset.person || ""); return; }
    const evt = event.target.closest<HTMLElement>("[data-event]");
    if (evt) { event.preventDefault(); if (access().features.notifications) void openEvent(evt.dataset.event || ""); return; }
    const stat = event.target.closest<HTMLElement>("[data-stat]");
    if (stat) {
      event.preventDefault();
      if (stat.dataset.stat === "camera") { deviceTab = "cameras"; navigate("devices"); }
      else if (stat.dataset.stat === "bell") navigate("events");
      else if (stat.dataset.stat === "users") navigate("family");
      else if (stat.dataset.stat === "rule") navigate("rules");
    }
  });

  $("#top-notifications").addEventListener("click", () => {
    if (access().features.notifications) navigate("events");
  });
  $("#sidebar-theme").addEventListener("click", () => {
    const dark = currentTheme() === "dark" || (currentTheme() === "auto" && matchMedia("(prefers-color-scheme:dark)").matches);
    setTheme(dark ? "light" : "dark");
  });
  $("#sidebar-logout").addEventListener("click", () => void logout());
  $("#detail-close").onclick = () => dialog.close();
  dialog.addEventListener("close", closeDetails);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
        dialog.close();
    }
  });
  window.addEventListener("viewer-expired", () => leave("Sua sessão expirou. Entre novamente."));
  window.addEventListener("hashchange", () => {
    const next = resolvePage(location.hash, access());
    if (location.hash !== `#${next}`) history.replaceState(null, "", `#${next}`);
    if (next !== page) {
      page = next;
      if (api.token) render();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refresh();
  });
  window.addEventListener("focus", () => void refresh());
  window.addEventListener("pagehide", () => {
    disposeView();
    closeDetails();
    alive.abort();
  });
  try {
    document.documentElement.dataset.theme = localStorage.getItem("valky-viewer-theme") || "auto";
  } catch {}
}

function boot() {
  wireGlobal();
  $("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $<HTMLButtonElement>("#login-submit");
    button.disabled = true;
    $("#login-error").hidden = true;
    try {
      await api.login($<HTMLInputElement>("#username").value, $<HTMLInputElement>("#password").value);
      $<HTMLInputElement>("#password").value = "";
      enter();
    } catch (error) {
      $("#login-error").textContent = error instanceof Error ? error.message : "Não foi possível entrar.";
      $("#login-error").hidden = false;
    } finally {
      button.disabled = false;
    }
  });
  void api
    .restore()
    .then((ok) => { if (ok) enter(); })
    .catch(() => {});
}

boot();
