import { navigation, type Access } from "./lib/navigation";
import { styleSelects } from "./lib/select";
import { API, PreferencesConflict, labels, escape as e, date, clock, key } from "./lib/api";
import type {
  ManagedUser,
  Camera,
  Event,
  Person,
  Place,
  Rule,
  Location,
  Update,
  LightDevice,
  Remote,
  FeatureSettings,
} from "./lib/api";
import { live } from "./lib/live";
const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const api = new API();
const paths: Record<string, string> = {
  camera: "M14 4h5v16h-5M4 7h10v10H4zM14 10l6-3v10l-6-3",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  map: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  rule: "M4 5h16M4 12h16M4 19h16M8 2v6M16 9v6M10 16v6",
  arrow: "m9 5 7 7-7 7",
  users:
    "M15 21v-3a5 5 0 0 0-10 0v3M10 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M17 4a4 4 0 0 1 0 8M19 15a4 4 0 0 1 2 4v2",
  shield: "m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4M8 12l3 3 5-6",
  light: "M9 18h6M10 22h4M8.5 14.5A6 6 0 1 1 15.5 14.5C14.5 15.3 14 16.2 14 18h-4c0-1.8-.5-2.7-1.5-3.5",
  tv: "M4 4h16v12H4zM8 20h8M12 16v4",
};
const icon = (name: string, cls = "") =>
  `<svg class="${cls}" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.camera}"/></svg>`;
const empty = (title: string, text: string) =>
  `<div class="empty">${icon("shield")}<h3>${e(title)}</h3><p>${e(text)}</p></div>`;
const main = $("#main");
const dialog = $<HTMLDialogElement>("#detail");
let cameras: Camera[] = [];
let lights: LightDevice[] = [];
let remotes: Remote[] = [];
let events: Event[] = [];
let people: Person[] = [];
let places: Place[] = [];
let rules: Rule[] = [];
// Cada sessão começa sem atalhos de outra pessoa.
const initialAccess: Access = {
  lights: false, tv: false, camera: false, location: false, notifications: false, alerts: false,
};
let access = initialAccess;
let detailAccess: keyof Access | undefined;
let chartHours = 12;
let chartRequest = 0;
let page = "overview";
async function refreshChart() {
  if (page !== "overview" || !api.token) return;
  const request = ++chartRequest;
  const target = document.getElementById("activity-chart");
  if (!target) return;
  try {
    const buckets = await api.get<{ start: string; end: string; count: number }[]>(`/events/activity?hours=${chartHours}`, viewController.signal);
    if (request !== chartRequest || !target.isConnected) return;
    const max = Math.max(1, ...buckets.map(b => b.count));
    const total = buckets.reduce((sum, b) => sum + b.count, 0);
    target.innerHTML = `<span class="muted">${total} eventos · intervalos de ${chartHours / 12} h</span><div class="chart" role="img" aria-label="${e(buckets.map(b => `${date(b.start)} a ${date(b.end)}: ${b.count} eventos`).join('; '))}">${buckets.map(b => `<span style="height:${b.count ? Math.max(4, b.count / max * 100) : 0}%" title="${e(date(b.start))} – ${e(date(b.end))}: ${b.count} eventos"></span>`).join('')}</div><div class="chart-legend"><span>${e(date(buckets[0].start))}</span><span>${e(date(buckets[11].end))}</span></div>`;
  } catch (error) {
    if (request === chartRequest && target.isConnected && !viewController.signal.aborted)
      target.innerHTML = '<p class="muted">Não foi possível carregar a atividade. Tentaremos novamente automaticamente.</p>';
  }
}
const updateToast = document.createElement("div");
updateToast.className = "update-toast update-banner";
updateToast.setAttribute("role", "status");
updateToast.setAttribute("aria-live", "polite");
updateToast.hidden = true;
document.body.append(updateToast);
let lastUpdateCheck = 0;
let announcedUpdate = "";
let serverUpdatePoll: ReturnType<typeof setInterval> | null = null;

async function checkForUpdates() {
  if (Date.now() - lastUpdateCheck < 15 * 60_000) return;
  lastUpdateCheck = Date.now();
  const connection = alive;
  try {
    const update = await api.get<Update>("/system/update", connection.signal);
    if (connection !== alive || connection.signal.aborted || !api.token) return;
    const available = update.serverUpdateAvailable || update.apkUpdateAvailable === true;
    if (!available) return;
    const key = `${update.latestVersion}:${update.serverUpdateAvailable ? "server" : ""}:${update.apkUpdateAvailable ? "apk" : ""}`;
    if (announcedUpdate === key) return;
    announcedUpdate = key;
    // O mesmo aviso do app: uma versão nova, um botão para aplicar e o link da
    // release. O servidor só reinicia quando um administrador confirma.
    const release = update.releaseUrl
      ? `<a href="${e(update.releaseUrl)}" target="_blank" rel="noreferrer">Ver release</a>`
      : "";
    const action = update.serverUpdateAvailable
      ? api.admin
        ? `<button type="button" class="update-action">Atualizar</button>`
        : `<small class="update-note">Peça ao administrador para atualizar o servidor.</small>`
      : "";
    const detail = update.serverUpdateAvailable
      ? `A versão ${e(update.latestVersion)} do Valky está pronta. Atualize o servidor.`
      : `A versão ${e(update.latestVersion)} do Valky está pronta. Atualize o app Android.`;
    updateToast.innerHTML = `<span class="update-banner-text"><strong>Atualização disponível</strong><small>${detail}</small></span>${action}${release}<button type="button" class="update-dismiss" aria-label="Fechar aviso">×</button>`;
    updateToast.hidden = false;
    updateToast.querySelector(".update-dismiss")?.addEventListener("click", () => { updateToast.hidden = true; });
    updateToast.querySelector<HTMLButtonElement>(".update-action")?.addEventListener("click", (event) => startServerUpdate(event.currentTarget as HTMLButtonElement));
  } catch {
    // Release checks must not interrupt normal use, including offline operation.
  }
}

async function startServerUpdate(button: HTMLButtonElement) {
  if (!api.admin || serverUpdatePoll) return;
  button.disabled = true;
  button.textContent = "Atualizando…";
  const detail = updateToast.querySelector(".update-banner-text small");
  if (detail) detail.textContent = "Atualizando o servidor. A página volta sozinha quando terminar.";
  try {
    await api.mutate("/system/update", "POST");
  } catch (error) {
    button.disabled = false;
    button.textContent = "Tentar de novo";
    if (detail) detail.textContent = error instanceof Error ? error.message : "Não foi possível iniciar a atualização.";
    return;
  }
  const started = Date.now();
  let sawDown = false;
  serverUpdatePoll = setInterval(async () => {
    try {
      const response = await fetch("/health", { cache: "no-store" });
      if (!response.ok) { sawDown = true; return; }
      if (sawDown) {
        if (serverUpdatePoll) clearInterval(serverUpdatePoll);
        serverUpdatePoll = null;
        location.reload();
        return;
      }
      if (Date.now() - started > 10 * 60_000) {
        if (serverUpdatePoll) clearInterval(serverUpdatePoll);
        serverUpdatePoll = null;
        button.disabled = false;
        button.textContent = "Tentar de novo";
        if (detail) detail.textContent = "A atualização não confirmou o reinício. Verifique o servidor.";
      }
    } catch {
      sawDown = true;
    }
  }, 2500);
}
let refreshing = false;
let alive = new AbortController();
let viewController = new AbortController();
let modalController = new AbortController();
let modalCleanups: (() => void)[] = [];
let viewCleanups: (() => void)[] = [];
let hasLoaded = false;
let signature = "";
let pageVersion = 0;
let dialogVersion = 0;
let search = "";
let eventCamera = "";
let eventType = "";
let eventState = "";
const messages: Record<string, [string, string]> = {
  overview: [
    "Sua casa, em um só lugar.",
    "Um olhar sobre as câmeras, os acontecimentos e quem importa.",
  ],
  devices: [
    "Dispositivos",
    "Acompanhe as câmeras e controle a iluminação e a TV da casa.",
  ],
  events: ["Eventos", "Consulte os últimos 200 registros e suas mídias."],
  family: ["Família", "Últimas posições recebidas dos aparelhos da casa."],
  system: [
    "Sistema",
    "Informações desta instalação e preferências de consulta.",
  ],
};
const cameraName = (id?: string) =>
  cameras.find((c) => c.id === id)?.name || "Câmera";
const eventName = (event: Event) =>
  event.source === "tracking"
    ? `${String(event.metadata?.personName || "Pessoa")} ${event.type === "place_entered" ? "chegou em" : "saiu de"} ${String(event.metadata?.placeName || "uma área")}`
    : labels[event.type] || event.type;
const eventSource = (event: Event) =>
  event.source === "tracking"
    ? "Localização da família"
    : cameraName(event.cameraId);
const head = (name: string) =>
  `<div class="page-head"><div><span class="eyebrow">SUA CASA / ${e(name === "overview" ? "AGORA" : messages[name][0].toUpperCase())}</span><h1>${e(messages[name][0])}</h1><p>${e(messages[name][1])}</p></div></div>`;
const activity = (list: Event[]) =>
  list.length
    ? `<div class="panel">${list.map((ev) => `<button class="activity-row" data-event="${e(ev.id)}"><span class="tile-icon">${icon(ev.source === "tracking" ? "map" : "bell")}</span><span class="activity-main"><strong>${e(eventName(ev))}</strong><small>${e(eventSource(ev))}</small></span><time datetime="${e(ev.occurredAt)}">${clock(ev.occurredAt)}</time>${icon("arrow")}</button>`).join("")}</div>`
    : empty("Tudo tranquilo por aqui", "Nenhum evento registrado.");
const cameraGrid = (list: Camera[]) =>
  list.length
    ? `<div class="camera-grid">${list.map((c) => `<button class="camera-card" data-camera="${e(c.id)}"><div class="camera-preview">${icon("camera")}<img data-snapshot="${e(c.id)}" alt="Imagem de ${e(c.name)}" hidden/><span class="badge">${e(c.setupStatus === "ready" ? "● Disponível" : c.setupStatus === "failed" ? "Falha na câmera" : "Conectando")}</span></div><div class="camera-info"><span class="tile-icon">${icon("camera")}</span><div><h3>${e(c.name)}</h3><small>${e(c.host)}</small></div><span class="arrow">${icon("arrow")}</span></div></button>`).join("")}</div>`
    : empty(
        "Nenhuma câmera cadastrada",
        "Cadastre uma câmera pelo aplicativo para acompanhá-la aqui.",
      );
const lightColor = (light: LightDevice) => light.state.mode === "color"
  ? `hsl(${light.state.color.hue} ${light.state.color.saturation}% ${Math.max(28, light.state.color.value / 2)}%)`
  : `hsl(${35 + (light.state.temperatureKelvin - 2700) / 120} 88% 68%)`;
const lightGrid = (list: LightDevice[]) => list.length
  ? `<div class="light-grid">${list.map(light => `<article class="light-card" style="--light-color:${e(lightColor(light))};--light-glow:${light.state.power ? '18%' : '4%'}"><button class="light-main" data-light="${e(light.id)}"><span class="light-orb">${icon('light')}</span><span><strong>${e(light.name)}</strong><small>${light.state.online ? `${light.state.power ? 'Ligada' : 'Desligada'} · ${light.state.brightness}%` : 'Indisponível'}</small></span></button><button class="light-power ${light.state.power ? 'active' : ''}" data-light-power="${e(light.id)}" aria-label="${light.state.power ? 'Desligar' : 'Ligar'} ${e(light.name)}" ${light.state.online ? '' : 'disabled'}>${icon('light')}</button></article>`).join('')}</div>`
  : empty("Nenhuma iluminação cadastrada", "Cadastre uma lâmpada pelo aplicativo para controlá-la aqui.");
const remoteGrid = (list: Remote[]) => list.length
  ? `<div class="remote-grid">${list.map(remote => `<button class="remote-card" data-remote="${e(remote.id)}"><span class="tile-icon">${icon('tv')}</span><span><strong>${e(remote.name)}</strong><small>${remote.tokenConfigured ? 'Pareado' : 'Não pareado'}</small></span><span class="arrow">${icon('arrow')}</span></button>`).join('')}</div>`
  : empty("Nenhum controle remoto", "Cadastre sua TV pelo aplicativo para controlá-la aqui.");
const avatar = (p: Person) =>
  `<span class="avatar">${p.avatarData?.startsWith("data:image/jpeg;base64,") ? `<img src="${e(p.avatarData)}" alt=""/>` : e(p.name.slice(0, 1).toUpperCase())}</span>`;
const members = (list: Person[]) =>
  list
    .map(
      (p) =>
        `<button class="member-card" data-person="${e(p.id)}">${avatar(p)}<span><strong>${e(p.name)}</strong><small>${date(p.lastLocatedAt)}</small></span><span class="arrow">${icon("arrow")}</span></button>`,
    )
    .join("");
function disposeView() {
  pageVersion++;
  viewController.abort();
  viewController = new AbortController();
  viewCleanups.splice(0).forEach((fn) => fn());
}
function render() {
  const noModules = applyFeatureVisibility();
  const active = document.activeElement;
  const focused =
    active instanceof HTMLInputElement && main.contains(active)
      ? {
          id: active.id,
          start: active.selectionStart,
          end: active.selectionEnd,
        }
      : null;
  disposeView();
  const version = pageVersion;
  let content = "";
  if (page === "overview") {
    const stats = [
      ...(access.camera ? [[
        "Câmeras disponíveis",
        cameras.filter((c) => c.setupStatus === "ready").length,
        `${cameras.length} cadastradas`,
        "camera",
      ]] : []),
      ...(access.notifications ? [[
        "Eventos recentes",
        events.length,
        "Últimos registros recebidos",
        "bell",
      ]] : []),
      ...(access.location ? [[
        "Família",
        people.length,
        `${people.filter((p) => p.lastLocatedAt).length} com localização`,
        "users",
      ]] : []),
      ...(api.viewRules ? [["Regras", rules.length, "Configuradas no aplicativo", "rule"]] : []),
    ];
    const activityPanel = access.notifications
      ? `<section class="activity-summary"><div class="section-title"><h2>Atividade registrada</h2><select id="activity-hours" aria-label="Período da atividade">${[12,24,36,48].map(h => `<option value="${h}" ${chartHours === h ? 'selected' : ''}>Últimas ${h} horas</option>`).join('')}</select></div><div id="activity-chart" class="panel panel-pad" aria-live="polite">Carregando atividade…</div></section>`
      : "";
    const devicesTitle = access.camera || access.lights || access.tv
      ? `<div class="section-title"><h2>Um olhar em casa</h2><a class="text-link" href="#devices">Todos os dispositivos →</a></div>`
      : "";
    const cameraSection = access.camera ? cameraGrid(cameras.slice(0, 3)) : "";
    const lightsSection = access.lights && lights.length ? `<div class="section-title compact"><h2>Iluminação</h2></div>${lightGrid(lights.slice(0,4))}` : "";
    const eventsSection = access.notifications
      ? `<section><div class="section-title"><h2>Aconteceu por aqui</h2><a class="text-link" href="#events">Ver eventos →</a></div>${activity(events.slice(0, 5))}</section>`
      : "";
    const familySection = access.location
      ? `<section><div class="section-title"><h2>Família</h2><a class="text-link" href="#family">Abrir mapa →</a></div>${people.length ? members(people.slice(0, 3)) : empty("Aguardando a família", "Os aparelhos vinculados aparecerão aqui.")}</section>`
      : "";
    const bottom = eventsSection + familySection;
    content = noModules && !api.viewRules ? empty("Nenhum módulo disponível", "Você ainda pode abrir Sistema, trocar o tema ou sair.") : `<div class="stats">${stats.map(([label, value, hint, ico]) => `<div class="stat"><div class="stat-label">${label}${icon(String(ico), "stat-icon")}</div><div class="stat-value">${value}</div><small>${hint}</small></div>`).join("")}</div>${activityPanel}${devicesTitle}${cameraSection}${lightsSection}${bottom ? `<div class="dashboard-bottom">${bottom}</div>` : ""}`;
  } else if (page === "devices") {
    const sections: string[] = [];
    if (access.camera) sections.push(`<div class="section-title"><h2>Câmeras</h2></div>${cameraGrid(cameras)}`);
    if (access.lights) sections.push(`<div class="section-title devices-light-title"><h2>Iluminação</h2><small>Cadastro e configuração ficam no aplicativo Android.</small></div>${lightGrid(lights)}`);
    if (access.tv) sections.push(`<div class="section-title devices-light-title"><h2>Controle remoto</h2><small>Cadastro e pareamento ficam no aplicativo Android.</small></div>${remoteGrid(remotes)}`);
    content = sections.join("");
  }
  else if (page === "events")
    content = `<div class="filter-bar"><input id="event-search" aria-label="Buscar eventos" placeholder="Buscar acontecimento…" value="${e(search)}"/><select id="event-camera" aria-label="Filtrar câmera"><option value="">Todas as câmeras</option>${cameras.map((c) => `<option value="${e(c.id)}" ${eventCamera === c.id ? "selected" : ""}>${e(c.name)}</option>`).join("")}<option value="tracking" ${eventCamera === "tracking" ? "selected" : ""}>Localização</option></select><select id="event-type" aria-label="Filtrar tipo"><option value="">Todos os tipos</option>${Object.entries(
      labels,
    )
      .map(
        ([id, label]) =>
          `<option value="${id}" ${eventType === id ? "selected" : ""}>${label}</option>`,
      )
      .join(
        "",
      )}</select><select id="event-state" aria-label="Filtrar status"><option value="">Todos os status</option><option value="pending" ${eventState === "pending" ? "selected" : ""}>Não reconhecidos</option><option value="ack" ${eventState === "ack" ? "selected" : ""}>Reconhecidos</option></select></div><div id="event-list"></div>`;
  else if (page === "family")
    content =
      people.length || places.length
        ? `<div class="family-layout"><div id="family-map" class="map" aria-label="Mapa da família"></div><div class="family-context"><section><div class="section-title"><h2>Família</h2></div><div class="family-members">${members(people) || empty("Nenhum aparelho", "Vincule os aparelhos pelo aplicativo.")}</div></section><section><div class="section-title"><h2>Áreas</h2></div><div class="area-list">${places.map((p) => `<button class="member-card" data-place="${e(p.id)}"><span class="tile-icon">${icon("map")}</span><span><strong>${e(p.name)}</strong><small>Raio de ${e(p.radiusMeters)} m · ${p.enabled ? "Ativa" : "Desativada"}</small></span><span class="arrow">${icon("arrow")}</span></button>`).join("") || empty("Nenhuma área cadastrada", "Configure os locais pelo aplicativo.")}</div></section></div></div>`
        : empty(
            "O mapa está aguardando a família",
            "Nenhum aparelho ou área foi cadastrado.",
          );
  else if (page === "system")
    content = `<div id="system-content" class="loading"><span class="spinner"></span>Consultando instalação…</div>`;
  main.innerHTML = head(page) + content;
  if (page === "overview" && access.notifications) {
    void refreshChart();
    $("#activity-hours").addEventListener("change", event => {
      chartHours = Number((event.target as HTMLSelectElement).value);
      $("#activity-chart").textContent = "Carregando atividade…";
      void refreshChart();
    });
  }
  if (page === "events") {
    renderEvents();
    $("#event-search").addEventListener("input", (ev) => {
      search = (ev.target as HTMLInputElement).value;
      renderEvents();
    });
    for (const id of ["camera", "type", "state"])
      $(`#event-${id}`).addEventListener("change", (ev) => {
        const value = (ev.target as HTMLSelectElement).value;
        if (id === "camera") eventCamera = value;
        if (id === "type") eventType = value;
        if (id === "state") eventState = value;
        renderEvents();
      });
  }
  if (focused) {
    const input = document.getElementById(
      focused.id,
    ) as HTMLInputElement | null;
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(focused.start, focused.end);
  }
  viewCleanups.push(styleSelects(main));
  void snapshots(main, viewController.signal, viewCleanups);
  if ($("#family-map"))
    void import("./lib/map")
      .then(({ familyMap }) => {
        if (version !== pageVersion) return;
        viewCleanups.push(
          familyMap($("#family-map"), people, places),
        );
      })
      .catch(() => {
        if (version === pageVersion)
          $("#family-map").textContent =
            "Não foi possível abrir o mapa. As posições continuam disponíveis no histórico.";
      });
  if (page === "system") { void renderSystem(version); if(api.admin) { main.insertAdjacentHTML('beforeend','<section id="user-admin" class="panel panel-pad"><h2>Usuários</h2><p>Carregando…</p></section>'); void renderUsers(); } }
  document.querySelectorAll("[data-page]").forEach((link) => {
    if ((link as HTMLElement).dataset.page === page)
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}
function renderEvents() {
  const list = events.filter(
    (ev) =>
      (!search ||
        `${eventName(ev)} ${eventSource(ev)}`
          .toLocaleLowerCase()
          .includes(search.toLocaleLowerCase())) &&
      (!eventCamera ||
        (eventCamera === "tracking"
          ? ev.source === "tracking"
          : ev.cameraId === eventCamera)) &&
      (!eventType || ev.type === eventType) &&
      (!eventState ||
        (eventState === "ack" ? !!ev.acknowledgedAt : !ev.acknowledgedAt)),
  );
  $("#event-list").innerHTML = list.length
    ? `<div class="panel table-wrap"><table class="event-table"><thead><tr><th>Acontecimento</th><th class="desktop-col">Origem</th><th>Quando</th><th class="desktop-col">Status</th><th><span class="muted">Detalhes</span></th></tr></thead><tbody>${list.map((ev) => `<tr><td><span class="event-type"><span class="tile-icon">${icon(ev.source === "tracking" ? "map" : "bell")}</span>${e(eventName(ev))}</span></td><td class="desktop-col">${e(eventSource(ev))}</td><td>${date(ev.occurredAt)}</td><td class="desktop-col"><span class="pill ${ev.acknowledgedAt ? "" : "pending"}">${ev.acknowledgedAt ? "Reconhecido" : "Não reconhecido"}</span></td><td><button class="icon-button" data-event="${e(ev.id)}" aria-label="Abrir ${e(eventName(ev))}">${icon("arrow")}</button></td></tr>`).join("")}</tbody></table></div>`
    : empty("Nenhum evento encontrado", "Experimente outros filtros.");
}
function schedule(r: Rule) {
  if (!r.schedule?.start) return "Todos os dias · 24 horas";
  const days = r.schedule.days
    .map((d) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][d])
    .join(", ");
  return `${days} · ${r.schedule.start}–${r.schedule.end} · ${r.schedule.timezone}`;
}
function actionPills(r: Rule) {
  return (
    [
      ["record", "Gravar"],
      ["notify", "Notificar"],
      ["alarm", "Alarme"],
    ]
      .filter(([k]) => r.actions[k as keyof typeof r.actions])
      .map(([, label]) => `<span class="pill">${label}</span>`)
      .join("") || '<span class="pill">Sem ação configurada</span>'
  );
}
async function snapshots(
  root: HTMLElement,
  signal: AbortSignal,
  cleanups: (() => void)[],
) {
  const images = Array.from(
    root.querySelectorAll<HTMLImageElement>("[data-snapshot]"),
  );
  let index = 0;
  const worker = async () => {
    while (index < images.length && !signal.aborted) {
      const img = images[index++];
      try {
        const blob = await api.blob(
          `/cameras/${key(img.dataset.snapshot!)}/snapshot`,
          signal,
        );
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
async function renderSystem(version: number) {
  const results = await Promise.allSettled([
    api.get<Update>("/system/update", viewController.signal),
    api.get<{ maxAgeDays: number; maxStorageGB: number }>(
      "/settings/retention",
      viewController.signal,
    ),
    api.get<{ configured: boolean }>("/settings/push", viewController.signal),
  ]);
  if (version !== pageVersion) return;
  const update = results[0].status === "fulfilled" ? results[0].value : null;
  const retention = results[1].status === "fulfilled" ? results[1].value : null;
  const push = results[2].status === "fulfilled" ? results[2].value : null;
  $("#system-content").className = "system-grid";
  $("#system-content").innerHTML =
    `<section class="panel panel-pad"><h2>Instalação</h2>${dl([
      ["Servidor", window.location.host],
      ["Versão", update?.currentVersion || "Indisponível"],
      ["Última versão", update?.latestVersion || "Indisponível"],
      [
        "Atualização",
        update
          ? update.serverUpdateAvailable
            ? "Nova versão disponível"
            : "Servidor atualizado"
          : "Consulta indisponível",
      ],
      [
        "Notificações",
        push
          ? push.configured
            ? "Configuradas"
            : "Não configuradas"
          : "Indisponível",
      ],
    ])}</section><section class="panel panel-pad"><h2>Armazenamento e acesso</h2>${dl(
      [
        [
          "Retenção de mídia",
          retention ? `${retention.maxAgeDays} dias` : "Indisponível",
        ],
        [
          "Limite de mídia",
          retention ? `${retention.maxStorageGB} GB` : "Indisponível",
        ],
        ["Validade da sessão", "30 dias, renovados durante o uso"],
      ],
    )}<p class="notice" style="margin-top:20px">Gerencie câmeras, regras e áreas pelo aplicativo.</p></section>`;
}
function dl(rows: [string, string][]) {
  return `<dl class="data-list">${rows.map(([name, value]) => `<div><dt>${e(name)}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>`;
}
function closeDetails() {
  detailAccess = undefined;
  dialogVersion++;
  modalController.abort();
  modalController = new AbortController();
  modalCleanups.splice(0).forEach((fn) => fn());
  $("#detail-body").replaceChildren();
}
function openDetails(title: string, kicker: string, required?: keyof Access) {
  closeDetails();
  detailAccess = required;
  dialog.classList.remove("remote-open");
  $("#detail-title").textContent = title;
  $("#detail-kicker").textContent = kicker;
  $("#detail-body").innerHTML =
    '<div class="loading"><span class="spinner"></span>Carregando…</div>';
  if (!dialog.open) dialog.showModal();
  return dialogVersion;
}
async function cameraDetails(id: string) {
  const c = cameras.find((c) => c.id === id);
  if (!c) return;
  openDetails(c.name, "CÂMERA", "camera");
  $("#detail-body").innerHTML =
    `<div class="media-stage"><video id="live-video" autoplay muted controls playsinline></video></div><p id="live-status" class="notice" role="status">Conectando…</p><div class="media-actions"><button id="restart-live">Reconectar vídeo</button></div>${dl(
      [
        [
          "Estado",
          c.setupStatus === "ready"
            ? "Disponível"
            : c.setupError || c.setupStatus,
        ],
        ["Endereço", `${c.host}:${c.port}`],
      ],
    )}${api.viewRules ? '<div class="section-title"><h2>Regras desta câmera</h2></div>' : ''}${
      rules
        .filter((r) => r.cameraId === id)
        .map(
          (r) =>
            `<button class="activity-row" data-rule="${e(r.id)}"><span class="tile-icon">${icon("rule")}</span><span class="activity-main"><strong>${e(r.name)}</strong><small>${e(schedule(r))}</small></span>${icon("arrow")}</button>`,
        )
        .join("") || (api.viewRules ? '<p class="muted">Nenhuma regra cadastrada.</p>' : '')
    }`;
  let stop: () => void = () => {};
  const connect = () => {
    stop();
    try {
      stop = live(id, $<HTMLVideoElement>("#live-video"), (text) => {
        const status = $("#live-status");
        if (status) status.textContent = text;
      });
    } catch {
      $("#live-status").textContent =
        "WebRTC não está disponível neste navegador.";
    }
  };
  connect();
  modalCleanups.push(() => stop());
  $("#restart-live").onclick = connect;

}
function hsvToHex(h:number,s:number,v:number){s/=100;v/=100;const c=v*s,x=c*(1-Math.abs((h/60)%2-1)),m=v-c;let r=0,g=0,b=0;if(h<60){r=c;g=x}else if(h<120){r=x;g=c}else if(h<180){g=c;b=x}else if(h<240){g=x;b=c}else if(h<300){r=x;b=c}else{r=c;b=x}return `#${[r,g,b].map(n=>Math.round((n+m)*255).toString(16).padStart(2,'0')).join('')}`}
function hexToHsv(hex:string){const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let h=0;if(d){if(max===r)h=60*(((g-b)/d)%6);else if(max===g)h=60*((b-r)/d+2);else h=60*((r-g)/d+4)}if(h<0)h+=360;return{hue:Math.round(h),saturation:max?Math.round(d/max*100):0,value:Math.round(max*100)}}
async function applyLight(id:string,patch:Record<string,unknown>){const updated=await api.mutate<LightDevice>(`/lights/${key(id)}/state`,'PUT',patch);lights=lights.map(item=>item.id===id?updated:item);signature='';render();return updated}
// Brilho de cada modo lembrado no navegador: mexer na cor não muda o do branco.
const lightModeValues = new Map<string, { color: number; white: number }>();

function lightDetails(id: string) {
  const light = lights.find((item) => item.id === id);
  if (!light) return;
  openDetails(light.name, "ILUMINAÇÃO", "lights");
  const caps = light.capabilities || { brightness: true, colorTemperature: true, color: true };
  const disabled = light.state.online ? "" : "disabled";
  const memory = lightModeValues.get(id) || { color: light.state.color.value || light.state.brightness, white: light.state.brightness };
  lightModeValues.set(id, memory);
  let tab = light.state.mode === "color" ? "color" : "white";
  let hue = light.state.color.hue, saturation = light.state.color.saturation, temperature = light.state.temperatureKelvin;
  let whitePinX = Math.max(0, Math.min(1, (light.state.temperatureKelvin - 2700) / 3800)), whitePinY = 0.5;
  const power = light.state.power;

  $("#detail-body").innerHTML = '<div class="lamp-sheet">' +
    '<div class="lamp-head">' +
      '<span class="lamp-orb">' + icon("light") + '</span>' +
      '<div class="lamp-name"><strong>' + e(light.name) + '</strong><small id="lamp-state">' + (light.state.online ? (power ? "Ligada" : "Desligada") + " · " + light.state.brightness + "%" : "Indisponível") + '</small></div>' +
      '<button id="light-toggle" class="lamp-switch ' + (power ? "on" : "") + '" ' + disabled + '>' + (power ? "Desligar" : "Ligar") + '</button>' +
    '</div>' +
    '<div class="lamp-tabs"><button id="lamp-tab-color">Cor</button><button id="lamp-tab-white">Branco</button></div>' +
    '<div id="lamp-panel-color" class="lamp-panel">' +
      (caps.color ? '<div class="lamp-block" id="lamp-color"><span class="lamp-veil"></span><span class="lamp-pin" id="lamp-color-pin"></span></div>' : "") +
      (caps.brightness ? '<label class="lamp-slider">Brilho <output id="lamp-value-color"></output><input id="lamp-brightness-color" type="range" min="1" max="100" ' + disabled + '></label>' : "") +
    '</div>' +
    '<div id="lamp-panel-white" class="lamp-panel">' +
      (caps.colorTemperature ? '<div class="lamp-block white" id="lamp-white"><span class="lamp-pin" id="lamp-white-pin"></span></div>' : "") +
      (caps.brightness ? '<label class="lamp-slider">Brilho <output id="lamp-value-white"></output><input id="lamp-brightness-white" type="range" min="1" max="100" ' + disabled + '></label>' : "") +
    '</div>' +
    '<p id="light-result" class="error" role="status"></p></div>';

  const orb = (): void => {
    const sheet = $("#detail-body .lamp-sheet") as HTMLElement | null;
    if (sheet) sheet.style.setProperty("--lamp", lightColor(Object.assign({}, light, { state: Object.assign({}, light.state, { mode: tab, color: { hue, saturation, value: memory.color }, temperatureKelvin: temperature, power }) })));
  };
  const paint = (): void => {
    const colourPin = $("#lamp-color-pin"), whitePin = $("#lamp-white-pin");
    if (colourPin) { colourPin.style.left = (hue / 360) * 100 + "%"; colourPin.style.top = (1 - saturation / 100) * 100 + "%"; }
    if (whitePin) { whitePin.style.left = whitePinX * 100 + "%"; whitePin.style.top = whitePinY * 100 + "%"; }
    const colourValue = $("#lamp-value-color") as HTMLOutputElement | null, colour = $("#lamp-brightness-color") as HTMLInputElement | null;
    if (colourValue && colour) { colour.value = String(Math.round(memory.color)); colourValue.textContent = Math.round(memory.color) + "%"; }
    const whiteValue = $("#lamp-value-white") as HTMLOutputElement | null, white = $("#lamp-brightness-white") as HTMLInputElement | null;
    if (whiteValue && white) { white.value = String(Math.round(memory.white)); whiteValue.textContent = Math.round(memory.white) + "%"; }
    const colourPanel = $("#lamp-panel-color"), whitePanel = $("#lamp-panel-white");
    if (colourPanel && whitePanel) { colourPanel.toggleAttribute("hidden", tab !== "color"); whitePanel.toggleAttribute("hidden", tab !== "white"); }
    const tabColour = $("#lamp-tab-color"), tabWhite = $("#lamp-tab-white");
    if (tabColour) tabColour.classList.toggle("active", tab === "color");
    if (tabWhite) tabWhite.classList.toggle("active", tab === "white");
    orb();
  };
  const run = async (patch: Record<string, unknown>): Promise<void> => {
    try {
      const updated = await applyLight(id, patch);
      Object.assign(light, updated);
      const state = $("#lamp-state");
      if (state) state.textContent = light.state.online ? (light.state.power ? "Ligada" : "Desligada") + " · " + light.state.brightness + "%" : "Indisponível";
      const toggle = $("#light-toggle");
      if (toggle) { toggle.textContent = light.state.power ? "Desligar" : "Ligar"; toggle.classList.toggle("on", light.state.power); }
      paint();
    } catch (error) {
      if (dialog.open) $("#light-result").textContent = (error as Error).message;
    }
  };
  const track = (element: HTMLElement, handler: (px: number, py: number) => void, commit: () => void): void => {
    const place = (event: PointerEvent): void => {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      handler((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
    };
    element.addEventListener("pointerdown", (event) => { element.setPointerCapture(event.pointerId); place(event); });
    element.addEventListener("pointermove", (event) => { if (element.hasPointerCapture(event.pointerId)) place(event); });
    element.addEventListener("pointerup", (event) => { if (element.hasPointerCapture(event.pointerId)) { place(event); commit(); } });
  };

  const colourBlock = $("#lamp-color"); if (colourBlock) track(colourBlock as HTMLElement, (px, py) => { hue = Math.max(0, Math.min(360, px * 360)); saturation = Math.max(1, Math.min(100, (1 - py) * 100)); paint(); }, () => void run({ mode: "color", color: { hue: Math.round(hue), saturation: Math.round(saturation), value: Math.round(memory.color) } }));
  const whiteBlock = $("#lamp-white"); if (whiteBlock) track(whiteBlock as HTMLElement, (px, py) => { whitePinX = Math.max(0, Math.min(1, px)); whitePinY = Math.max(0, Math.min(1, py)); temperature = Math.max(2700, Math.min(6500, 2700 + ((px + (1 - py)) / 2) * 3800)); paint(); }, () => void run({ mode: "white", temperatureKelvin: Math.round(temperature) }));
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
  const colourTab = $("#lamp-tab-color"); if (colourTab) colourTab.addEventListener("click", () => { tab = "color"; paint(); });
  const whiteTab = $("#lamp-tab-white"); if (whiteTab) whiteTab.addEventListener("click", () => { tab = "white"; paint(); });
  const toggle = $("#light-toggle"); if (toggle) toggle.addEventListener("click", () => void run({ power: !light.state.power }));
  paint();
}

function remoteDetails(id: string) {
  const remote = remotes.find((item) => item.id === id);
  if (!remote) return;
  openDetails(remote.name, "CONTROLE REMOTO", "tv");
  dialog.classList.add("remote-open");
  const ready = remote.tokenConfigured;
  // Teclado numérico em 3x4 (como no aplicativo): 1-9, apagar, 0 e enter.
  const digits = "123456789".split("").map((digit) => '<button data-remote-key="KEY_' + digit + '">' + digit + '</button>').join("")
    + '<button data-remote-key="TEXT:APAGAR" aria-label="Apagar">⌫</button>'
    + '<button data-remote-key="KEY_0">0</button>'
    + '<button data-remote-key="TEXT:ENTER" aria-label="Confirmar">⏎</button>';
  // Letras em 6 colunas: 30 casas exatas, sem sobra nem rolagem.
  const letters = "qwertyuiopasdfghjklzxcvbnm".split("").map((letter) => '<button data-remote-key="TEXT:' + letter + '">' + letter + '</button>').join("")
    + '<button class="wide" data-remote-key="TEXT:ESPACO">espaço</button>'
    + '<button data-remote-key="TEXT:APAGAR" aria-label="Apagar">⌫</button>'
    + '<button data-remote-key="TEXT:ENTER" aria-label="Confirmar">⏎</button>';
  const pairAction = ready
    ? ""
    : api.admin
      ? '<button id="remote-pair" class="primary">Parear</button>'
      : '<p class="muted">Peça a um administrador para parear o controle no aplicativo.</p>';
  // O controle inteiro cabe na altura do painel: nada de rolagem. A marca e o
  // estado ficam no topo, o teclado e o direcional dividem o meio e as ações de
  // navegação ficam no rodapé.
  $("#detail-body").innerHTML = '<div class="remote-sheet">' +
    '<div class="remote-head"><span class="tile-icon">' + icon("tv") + '</span>' +
      '<div class="remote-identity"><strong>' + e(remote.name) + '</strong><small>' + (ready ? "Pareado" : "Não pareado") + '</small></div>' +
      '<div class="remote-head-actions">' + pairAction +
        (ready ? '<button id="remote-mode" class="remote-mode" aria-label="Alternar teclado">ABC</button>' +
                 '<button class="remote-power" data-remote-key="POWER" aria-label="Energia">&#9211;</button>' : '') +
      '</div>' +
    '</div>' +
    (ready ? '' +
      '<div class="remote-body">' +
        '<div class="remote-pads">' +
          '<div id="remote-digits" class="remote-pad">' + digits + '</div>' +
          '<div id="remote-letters" class="remote-pad letters" hidden>' + letters + '</div>' +
        '</div>' +
        '<div class="remote-side">' +
          '<div class="remote-dpad">' +
            '<button class="up" data-remote-key="KEY_UP" aria-label="Cima">&#9650;</button>' +
            '<button class="left" data-remote-key="KEY_LEFT" aria-label="Esquerda">&#9664;</button>' +
            '<button class="ok" data-remote-key="KEY_ENTER">OK</button>' +
            '<button class="right" data-remote-key="KEY_RIGHT" aria-label="Direita">&#9654;</button>' +
            '<button class="down" data-remote-key="KEY_DOWN" aria-label="Baixo">&#9660;</button>' +
          '</div>' +
          '<div class="remote-rockers">' +
            '<button data-remote-key="KEY_VOLUP" aria-label="Volume mais">Volume +</button>' +
            '<button data-remote-key="KEY_CHUP" aria-label="Canal mais">Canal +</button>' +
            '<button data-remote-key="KEY_VOLDOWN" aria-label="Volume menos">Volume −</button>' +
            '<button data-remote-key="KEY_CHDOWN" aria-label="Canal menos">Canal −</button>' +
          '</div>' +
          '<div class="remote-extra">' +
            '<button data-remote-key="KEY_MUTE">Mudo</button>' +
            '<button data-remote-key="KEY_CH_LIST">Canais</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="remote-bottom">' +
        '<button data-remote-key="KEY_RETURN">Voltar</button>' +
        '<button data-remote-key="KEY_HOME">Início</button>' +
        '<button data-remote-key="KEY_MENU">Menu</button>' +
      '</div>' : "") +
    '<p id="remote-result" class="error" role="status"></p></div>';
  const mode = $("#remote-mode");
  if (mode) mode.addEventListener("click", () => {
    const digitsPad = $("#remote-digits"), lettersPad = $("#remote-letters");
    const showingLetters = lettersPad ? !lettersPad.hasAttribute("hidden") : false;
    if (digitsPad) digitsPad.toggleAttribute("hidden", !showingLetters);
    if (lettersPad) lettersPad.toggleAttribute("hidden", showingLetters);
    mode.textContent = showingLetters ? "ABC" : "123";
  });
  const pair = $("#remote-pair");
  if (pair) pair.onclick = async () => {
    pair.setAttribute("disabled", "");
    try {
      await api.mutate(`/remotes/${key(id)}/pair`, "POST");
      signature = "";
      remotes = await api.get<Remote[]>("/remotes");
      if (dialog.open) remoteDetails(id);
    } catch (error) {
      if (dialog.open) $("#remote-result").textContent = (error as Error).message;
    }
  };
  $("#detail-body").querySelectorAll<HTMLButtonElement>("[data-remote-key]").forEach((button) => {
    button.onclick = async () => {
      button.setAttribute("disabled", "");
      try {
        const pressed = button.dataset.remoteKey || "";
        if (pressed === "POWER") await api.mutate(`/remotes/${key(id)}/power`, "POST", {});
        else if (pressed.startsWith("TEXT:")) {
          const typed = pressed.slice(5);
          const text = typed === "ESPACO" ? " " : typed === "APAGAR" ? "\b" : typed === "ENTER" ? "\n" : typed;
          await api.mutate(`/remotes/${key(id)}/text`, "POST", { text });
        } else await api.mutate(`/remotes/${key(id)}/keys`, "POST", { key: pressed });
      } catch (error) {
        if (dialog.open) $("#remote-result").textContent = (error as Error).message;
      } finally {
        button.removeAttribute("disabled");
      }
    };
  });
}
async function eventDetails(id: string) {
  const version = openDetails("Evento", "ACONTECIMENTO", "notifications");
  try {
    const ev = await api.get<Event>(
      `/events/${key(id)}`,
      modalController.signal,
    );
    if (version !== dialogVersion) return;
    $("#detail-title").textContent = eventName(ev);
    $("#detail-body").innerHTML =
      `${ev.source === "tracking" ? "" : `<div class="media-stage" id="event-media"><span>Carregando imagem…</span></div>`}${dl([["Origem", eventSource(ev)], ["Quando", date(ev.occurredAt)], ["Status", ev.acknowledgedAt ? `Reconhecido em ${date(ev.acknowledgedAt)}` : "Não reconhecido"], ...(ev.source === "tracking" ? [] : [["Confiança", `${Math.round(ev.confidence * 100)}%`] as [string, string]])])}<div class="media-actions">${ev.clipStatus === "ready" ? '<button id="play-clip" class="primary">Reproduzir clipe</button>' : ""}</div>${ev.source !== "tracking" && ev.clipStatus !== "ready" ? `<p class="notice">${ev.clipStatus === "processing" ? "Clipe em processamento. Abra o evento novamente em alguns instantes." : ev.clipStatus === "failed" ? "Não foi possível preparar o clipe." : "Nenhum clipe associado a este evento."}</p>` : ""}`;
    if (ev.source !== "tracking") {
      $("#event-media").textContent =
        ev.clipStatus === "ready"
          ? "Use “Reproduzir clipe” para ver o evento."
          : "Sem imagem associada.";
    }
    if (version === dialogVersion && $("#play-clip"))
      $("#play-clip").onclick = async () => {
        const button = $<HTMLButtonElement>("#play-clip");
        button.disabled = true;
        button.textContent = "Carregando clipe…";
        try {
          const blob = await api.blob(
            `/events/${key(id)}/clip`,
            modalController.signal,
          );
          if (version !== dialogVersion) return;
          const url = URL.createObjectURL(blob);
          modalCleanups.push(() => URL.revokeObjectURL(url));
          $("#event-media").innerHTML =
            `<video src="${url}" controls autoplay playsinline></video>`;
          button.textContent = "Clipe carregado";
        } catch {
          if (version === dialogVersion) {
            button.disabled = false;
            button.textContent = "Tentar carregar clipe novamente";
          }
        }
      };
  } catch (error) {
    if (version === dialogVersion)
      $("#detail-body").textContent =
        error instanceof Error ? error.message : "Evento indisponível.";
  }
}
async function personDetails(id: string) {
  const person = people.find(p => p.id === id);
  if (!person) return;
  const version = openDetails(person.name, "HISTÓRICO DE LOCALIZAÇÃO", "location");
  $("#detail-body").innerHTML = `<div class="location-history-layout">
    <div class="location-history-map-panel"><div id="history-map" class="map history-map" aria-label="Mapa do histórico de localização" hidden></div>
      <p id="history-map-message" class="muted" role="status"></p>
      <div class="history-map-caption"><small>Trajeto aproximado entre os registros carregados.</small><button id="history-fit" class="quiet" hidden>Ver tudo</button></div>
    </div>
    <div class="location-history-records"><ol id="location-timeline" class="location-timeline"></ol><p id="history-message" class="muted" role="status"></p><button id="history-more" class="quiet">Carregando histórico…</button></div>
  </div><p class="muted">Mapa e endereços: © OpenStreetMap</p>`;
  let offset = 0;
  let until = "";
  let loading = false;
  let loaded: Location[] = [];
  let map: ReturnType<typeof import("./lib/map").historyMap> | undefined;
  const select = (index: number) => {
    if (version !== dialogVersion) return;
    map?.select(index);
    document.querySelectorAll<HTMLButtonElement>("[data-history-index]").forEach(button => {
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
    document.querySelectorAll("[data-history-index]").forEach(button => button.setAttribute("aria-pressed", "false"));
  };
  $("#location-timeline").onclick = (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-history-index]");
    if (button) select(Number(button.dataset.historyIndex));
  };
  const load = async () => {
    if (loading || version !== dialogVersion) return;
    loading = true;
    const button = $<HTMLButtonElement>("#history-more");
    button.disabled = true;
    button.textContent = "Carregando histórico…";
    try {
      const history = await api.get<Location[]>(`/users/${key(id)}/history?limit=20&offset=${offset}&until=${key(until)}`, modalController.signal);
      if (version !== dialogVersion) return;
      $("#location-timeline").insertAdjacentHTML("beforeend", history.map((point, index) => `<li><button type="button" data-history-index="${offset + index}" aria-pressed="false"><time datetime="${e(point.occurredAt)}">${date(point.occurredAt)}</time>${point.lastSeenAt && point.lastSeenAt !== point.occurredAt ? `<small>Até ${date(point.lastSeenAt)}</small>` : ''}<strong>${e(point.address || 'Localização registrada')}</strong>${point.address ? '' : `<small>${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}</small>`}<small>Ver no mapa · precisão de ${Math.round(point.accuracy)} m</small></button></li>`).join(''));
      if (!until && history.length) until = history[0].lastSeenAt || history[0].occurredAt;
      offset += history.length;
      loaded = [...loaded, ...history];
      $("#history-map").hidden = !loaded.length;
      $("#history-fit").hidden = !loaded.length;
      map?.update(loaded);
      $("#history-message").textContent = offset ? '' : 'Ainda não há localização com precisão suficiente para o histórico.';
      button.hidden = history.length < 20;
      button.textContent = 'Ver registros anteriores';
    } catch {
      if (version !== dialogVersion) return;
      $("#history-message").textContent = 'Não foi possível carregar o histórico.';
      button.textContent = 'Tentar novamente';
    } finally { loading = false; button.disabled = false; }
  };
  $("#history-more").addEventListener('click', () => void load());
  await load();
}

async function placeDetails(id: string) {
  const place = places.find((p) => p.id === id);
  if (!place) return;
  const version = openDetails(place.name, "ÁREA DA FAMÍLIA", "location");
  $("#detail-body").innerHTML = `${dl([
    ["Raio", `${place.radiusMeters} m`],
    ["Estado", place.enabled ? "Ativa" : "Desativada"],
  ])}<div id="place-map" class="map" style="height:300px;margin-top:20px" aria-label="Localização da área"></div>`;
  try {
    const { familyMap } = await import("./lib/map");
    if (version === dialogVersion)
      modalCleanups.push(
        familyMap($("#place-map"), [], [{ ...place, enabled: true }]),
      );
  } catch {
    if (version === dialogVersion)
      $("#place-map").textContent = "Não foi possível carregar o mapa.";
  }
}
async function ruleDetails(id: string) {
  const r = rules.find((r) => r.id === id);
  if (!r) return;
  openDetails(r.name, "REGRA DE MONITORAMENTO", "camera");
  $("#detail-body").innerHTML = `${dl([
    ["Câmera", cameraName(r.cameraId)],
    ["Detectores", r.detectorTypes.map((d) => labels[d] || d).join(", ")],
    ["Horário", schedule(r)],
    ["Intervalo entre alertas", `${r.cooldownSeconds} s`],
    ["Confirmações", String(r.confirmations)],
    ...(r.motion
      ? ([
          ["Movimento persistente", `${r.motion.minDurationSeconds} s`],
          [
            "Mudança mínima na região",
            `${Math.round(r.motion.minChangedFraction * 100)}%`,
          ],
        ] as [string, string][])
      : []),
  ])}<div class="rule-actions">${actionPills(r)}</div>${r.motion ? `<div class="section-title"><h2>Região monitorada</h2></div><div class="media-stage"><img data-snapshot="${e(r.cameraId)}" alt="Região configurada na câmera" hidden/><span class="region" style="left:${r.motion.region.x * 100}%;top:${r.motion.region.y * 100}%;width:${r.motion.region.width * 100}%;height:${r.motion.region.height * 100}%"></span></div><p class="notice">A região corresponde ao enquadramento configurado. Movimento na região não identifica postura nem risco médico.</p>` : ""}`;
  if(api.editRules) {
 const selected=r.actions.recipientUserIds;
 $('#detail-body').insertAdjacentHTML('beforeend',`<form id="recipients" class="editor-section"><h3>Quem recebe alertas e notificações</h3><label><input type="checkbox" name="all" ${selected==null?'checked':''}> Toda a família</label>${people.map(p=>`<label class="setting-row"><input class="project-switch" type="checkbox" role="switch" name="recipient" value="${e(p.id)}" ${selected?.includes(p.id)?'checked':''}> ${e(p.name)}</label>`).join('')}<p class="muted">Sem pessoas selecionadas, ninguém recebe notificações desta regra.</p><button type="submit" class="primary">Salvar destinatários</button><p role="status"></p></form>`);
 const form=$<HTMLFormElement>('#recipients');
 const all = form.querySelector<HTMLInputElement>('[name=all]')!;
 const syncRecipients = () => form.querySelectorAll<HTMLInputElement>('[name=recipient]').forEach(input => { input.disabled = all.checked; });
 all.onchange = syncRecipients; syncRecipients();
 form.onsubmit=async ev=>{ev.preventDefault();const data=new FormData(form);const ids=data.has('all')?null:data.getAll('recipient').map(String);const button=form.querySelector('button')!;button.disabled=true;try{await api.mutate(`/rules/${key(id)}/recipients`,'PUT',{recipientUserIds:ids});r.actions.recipientUserIds=ids;form.querySelector('[role=status]')!.textContent='Destinatários salvos.';}catch(err){form.querySelector('[role=status]')!.textContent=(err as Error).message;}finally{button.disabled=false;}};
 }
  void snapshots($("#detail-body"), modalController.signal, modalCleanups);
}
let permissionsCheckedAt = 0;
async function refresh(force = false) {
  if (refreshing || !api.token || document.hidden) return;
  refreshing = true;
  void checkForUpdates();
  const token = api.token;
  const connection = alive;
  // As permissões quase nunca mudam: confirmar a cada cinco minutos (ou quando
  // a atualização é forçada) evita um request extra em cada ciclo.
  if (force || Date.now() - permissionsCheckedAt > 5 * 60_000) {
    try {
      const permissions = await api.get<{admin:boolean;viewRules:boolean;editRules:boolean}>("/viewer-session", alive.signal);
      if (token !== api.token || connection !== alive) { refreshing = false; return; }
      if ((api.viewRules && !permissions.viewRules) || (api.editRules && !permissions.editRules) || (api.admin && !permissions.admin)) dialog.close();
      api.setPermissions(permissions);
      if (!api.viewRules) rules = [];
      permissionsCheckedAt = Date.now();
    } catch { refreshing = false; return; }
  }
  const response = await Promise.allSettled([
    api.get<Camera[]>("/cameras", alive.signal),
    api.get<LightDevice[]>("/lights", alive.signal),
    api.get<Remote[]>("/remotes", alive.signal),
    api.get<Event[]>("/events?limit=200", alive.signal),
    api.get<Person[]>("/users", alive.signal),
    api.get<Place[]>("/places", alive.signal),
    api.viewRules ? api.get<Rule[]>("/rules", alive.signal) : Promise.resolve([]),
    api.get<FeatureSettings>("/settings/features", alive.signal),
  ]);
  if (token !== api.token || connection !== alive) {
    refreshing = false;
    return;
  }
  const failures = response.filter((r) => r.status === "rejected");
  response.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const value = r.value || [];
    if (i === 0) cameras = value as Camera[];
    if (i === 1) lights = value as LightDevice[];
    if (i === 2) remotes = value as Remote[];
    if (i === 3) events = value as Event[];
    if (i === 4) people = value as Person[];
    if (i === 5) places = value as Place[];
    if (i === 6) rules = value as Rule[];
    if (i === 7) {
      access = (value as FeatureSettings).effective;
      if (detailAccess && !access[detailAccess]) {
        dialog.close();
        closeDetails();
      }
    }
  });
  const next = JSON.stringify([cameras, lights, remotes, events, people, places, rules, access, api.admin, api.viewRules, api.editRules]);
  if (next !== signature || !hasLoaded || force) {
    signature = next;
    hasLoaded = true;
    render();
  } else {
    void refreshChart();
  }
  $("#global-error").hidden = !failures.length;
  $("#global-error").textContent = failures.length
    ? "Alguns dados não puderam ser atualizados. Tentaremos novamente automaticamente."
    : "";
  $("#count-devices").textContent = String(
    (access.camera ? cameras.length : 0) +
    (access.lights ? lights.length : 0) +
    (access.tv ? remotes.length : 0),
  );
  $("#count-events").textContent = access.notifications
    ? String(events.filter((ev) => !ev.acknowledgedAt).length || "")
    : "";
  refreshing = false;
}
function enter() {
  lastUpdateCheck = 0;
  announcedUpdate = "";
  alive.abort();
  alive = new AbortController();
  $("#login").hidden = true;
  access = initialAccess;
  for (const link of document.querySelectorAll<HTMLElement>("nav [data-page]")) {
    link.hidden = link.dataset.page !== "system";
    link.removeAttribute("aria-current");
  }
  $("#application").hidden = false;
  hasLoaded = false;
  page = selectedPage();
  void refresh(true);
}
function leave(message = "") {
  updateToast.hidden = true;
  updateToast.textContent = "";
  alive.abort();
  api.clear();
  disposeView();
  dialog.close();
  closeDetails();
  cameras = [];
  lights = [];
  remotes = [];
  events = [];
  people = [];
  places = [];
  rules = [];
  signature = "";
  hasLoaded = false;
  main.replaceChildren();
  $("#application").hidden = true;
  $("#login").hidden = false;
  $("#login-error").textContent = message;
  $("#login-error").hidden = !message;
  $("#password").focus();
}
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
    $("#login-error").textContent =
      error instanceof Error ? error.message : "Não foi possível entrar.";
    $("#login-error").hidden = false;
  } finally {
    button.disabled = false;
  }
});
$("#logout").onclick = async () => {
  const button = $<HTMLButtonElement>("#logout"); button.disabled = true;
  try { await api.logout(); leave(); }
  catch (error) { $("#global-error").hidden = false; $("#global-error").textContent = (error as Error).message; }
  finally { button.disabled = false; }
};
$("#detail-close").onclick = () => dialog.close();
dialog.addEventListener("close", closeDetails);
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      dialog.close();
  }
});
window.addEventListener("viewer-expired", () =>
  leave("Sua sessão expirou. Entre novamente."),
);
function selectedPage() {
  const hash = window.location.hash.slice(1);
  if (hash === "places") return "family";
  if (hash === "rules" || hash === "cameras") return "devices";
  return Object.hasOwn(messages, hash) ? hash : "overview";
}

function applyFeatureVisibility() {
  const next = navigation(page, access);
  for (const link of document.querySelectorAll<HTMLElement>("nav [data-page]")) {
    link.hidden = !next.visible[link.dataset.page!];
  }
  if (next.page !== page) {
    page = next.page;
    history.replaceState(history.state, "", "#" + page);
  }
  return next.empty;
}
window.addEventListener("hashchange", () => {
  page = selectedPage();
  if (api.token && hasLoaded) render();
});
document.addEventListener("click", (event) => {
  const el = (event.target as Element).closest<HTMLElement>(
    "[data-camera],[data-light],[data-light-power],[data-remote],[data-event],[data-person],[data-rule],[data-place]",
  );
  if (!el) return;
  if(el.dataset.lightPower){const light=lights.find(item=>item.id===el.dataset.lightPower);if(light){el.setAttribute('disabled','');void applyLight(light.id,{power:!light.state.power}).catch(error=>{$('#global-error').hidden=false;$('#global-error').textContent=(error as Error).message})}return}
  if (el.dataset.camera) void cameraDetails(el.dataset.camera);
  if (el.dataset.light) void lightDetails(el.dataset.light);
  if (el.dataset.remote) void remoteDetails(el.dataset.remote);
  if (el.dataset.event) void eventDetails(el.dataset.event);
  if (el.dataset.person) void personDetails(el.dataset.person);
  if (el.dataset.rule) void ruleDetails(el.dataset.rule);
  if (el.dataset.place) void placeDetails(el.dataset.place);
});
try {
  document.documentElement.dataset.theme =
    localStorage.getItem("valky-viewer-theme") || "auto";
} catch {}
$("#theme").onclick = () => {
  const current = document.documentElement.dataset.theme;
  const dark =
    current === "dark" ||
    (current === "auto" && matchMedia("(prefers-color-scheme:dark)").matches);
  document.documentElement.dataset.theme = dark ? "light" : "dark";
  try {
    localStorage.setItem(
      "valky-viewer-theme",
      document.documentElement.dataset.theme!,
    );
  } catch {}
};
setInterval(() => void refresh(), 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void refresh();
});
window.addEventListener("pagehide", () => {
  disposeView();
  closeDetails();
  alive.abort();
});
void api
  .restore()
  .then((ok) => {
    if (ok) enter();
  })
  .catch(() => {});

async function renderUsers() {
  const target = document.getElementById('user-admin');
  if (!target) return;
  try {
    const users = await api.get<ManagedUser[]>('/admin/users');
    if (!target.isConnected) return;
    target.innerHTML = `<div class="section-title"><div><span class="eyebrow">PESSOAS E ACESSO</span><h2>Gerenciar usuários</h2><p class="muted">Escolha uma pessoa para editar seu perfil e suas permissões.</p></div><button class="primary" id="invite-user">${icon('users')} Convidar usuário</button></div><div class="managed-users">${users.map(user => `<button class="activity-row managed-user" data-user="${e(user.id)}"><span class="avatar">${e(user.name.slice(0,1).toUpperCase())}</span><span class="activity-main"><strong>${e(user.name)}</strong><small>${user.admin ? 'Administrador' : 'Membro'} · ${user.devices} dispositivo(s)</small></span><span class="access-badge ${user.enabled ? 'active' : ''}">${user.enabled ? 'Ativo' : 'Desativado'}</span>${icon('arrow')}</button>`).join('')}</div>`;
    target.querySelector<HTMLButtonElement>('#invite-user')!.onclick = () => void inviteUser();
    target.querySelectorAll<HTMLButtonElement>('[data-user]').forEach(button => {
      button.onclick = () => { const user = users.find(item => item.id === button.dataset.user); if (user) editUser(user); };
    });
  } catch (error) { target.textContent = (error as Error).message; }
}

const featureSwitch = (
  name: string,
  title: string,
  description: string,
  checked: boolean,
  disabled = false,
  indented = false,
) =>
  `<label class="setting-row"${indented ? ' style="margin-left:18px"' : ''}><span><strong>${e(title)}</strong><small>${e(description)}</small></span><input class="project-switch" type="checkbox" role="switch" name="${name}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;

function editUser(user: ManagedUser) {
  openDetails(user.name, 'GERENCIAR PESSOA');
  const body = $('#detail-body');
  const notifications = user.admin || user.notifications;
  const features = `<section class="editor-section"><h3>O que esta pessoa pode usar</h3><p class="muted">${user.admin ? 'Administrador sempre tem acesso a tudo; as chaves de módulos ficam ligadas.' : 'Escolha os módulos e recursos liberados para esta pessoa.'}</p>${featureSwitch('lights', 'Luzes', 'Mostra o módulo de luzes para esta pessoa.', user.admin || user.lights, user.admin)}${featureSwitch('tv', 'TV', 'Mostra o controle de TV para esta pessoa.', user.admin || user.tv, user.admin)}${featureSwitch('camera', 'Câmera', 'Mostra as câmeras para esta pessoa.', user.admin || user.camera, user.admin)}${featureSwitch('location', 'Localização', 'Mapa da família e rastreamento deste celular.', user.admin || user.location, user.admin)}${featureSwitch('notifications', 'Notificações', 'Avisos no celular e central de eventos. Desligado, os dois alertas abaixo também ficam off.', notifications, user.admin)}${featureSwitch('notifyCamera', 'Alertas de câmera', 'Recebe notificações e alarmes das câmeras.', notifications && user.notifyCamera, !notifications, true)}${featureSwitch('notifyLocation', 'Alertas de localização', 'Chegada, saída de áreas e bateria fraca.', notifications && user.notifyLocation, !notifications, true)}${featureSwitch('alerts', 'Alertas', 'Área de alertas de localização.', user.admin || user.alerts, user.admin)}</section>`;
  body.innerHTML = `<form id="user-editor" class="editor-form"><div class="editor-context"><span class="avatar">${e(user.name.slice(0,1).toUpperCase())}</span><div><strong>${e(user.name)}</strong><small>${user.devices} dispositivo(s) vinculado(s)</small></div></div><section class="editor-section"><h3>Perfil</h3><label class="field-label" for="user-name">Nome da pessoa</label><input id="user-name" name="name" value="${e(user.name)}" required maxlength="100" autocomplete="off"></section><section class="editor-section"><h3>Permissões</h3><label class="field-label" for="user-role">Papel no sistema</label><select id="user-role" name="admin"><option value="false" ${!user.admin ? 'selected' : ''}>Membro</option><option value="true" ${user.admin ? 'selected' : ''}>Administrador</option></select><p class="muted">Administradores podem gerenciar pessoas e configurações do sistema.</p><label class="field-label" for="actor-password">Sua senha</label><input id="actor-password" name="actorPassword" type="password" autocomplete="current-password" placeholder="Pedida só ao promover alguém"><p class="muted">Transformar um membro em administrador pelo painel exige a sua senha, mesmo com a sessão aberta.</p><label class="setting-row"><span><strong>Visualizar regras</strong><small>Consultar as regras das câmeras.</small></span><input class="project-switch" type="checkbox" name="viewRules" ${user.viewRules?'checked':''}></label><label class="setting-row"><span><strong>Editar regras</strong><small>Alterar regras e seus destinatários.</small></span><input class="project-switch" type="checkbox" name="editRules" ${user.editRules?'checked':''}></label><label class="setting-row"><span><strong>Acesso ao sistema</strong><small>Desativar bloqueia os dispositivos desta pessoa.</small></span><input class="project-switch" type="checkbox" role="switch" name="enabled" ${user.enabled ? 'checked' : ''}></label></section>${features}<section class="editor-section"><h3>${user.credentialsConfigured ? 'Redefinir acesso' : 'Configurar acesso'}</h3><label for="account-username">Usuário</label><input id="account-username" name="username" value="${e(user.username)}" autocomplete="off"><label for="account-password">Nova senha (opcional)</label><input id="account-password" name="password" type="password" minlength="12" maxlength="72" autocomplete="new-password"><p class="muted">Preencha a senha para definir as credenciais. As sessões desta pessoa serão encerradas.</p></section><p role="status" class="error" id="user-result"></p><div class="editor-footer"><button type="button" class="danger quiet" id="remove-user">Remover pessoa</button><button type="submit" class="primary">Salvar alterações</button></div><div id="remove-confirm" class="notice" hidden><p>Remover ${e(user.name)} e revogar o acesso dos seus dispositivos?</p><button type="button" class="danger" id="confirm-remove">Confirmar remoção</button><button type="button" class="quiet" id="cancel-remove">Cancelar</button></div></form>`;
  modalCleanups.push(styleSelects(body));
  const form = $<HTMLFormElement>('#user-editor');
  const view = form.querySelector<HTMLInputElement>('[name=viewRules]')!;
  const edit = form.querySelector<HTMLInputElement>('[name=editRules]')!;
  view.onchange = () => { if (!view.checked) edit.checked = false; };
  edit.onchange = () => { if (edit.checked) view.checked = true; };
  const notificationsInput = form.querySelector<HTMLInputElement>('[name=notifications]')!;
  const notifyCamera = form.querySelector<HTMLInputElement>('[name=notifyCamera]')!;
  const notifyLocation = form.querySelector<HTMLInputElement>('[name=notifyLocation]')!;
  const syncNotifications = () => {
    const on = notificationsInput.checked;
    notifyCamera.disabled = !on;
    notifyLocation.disabled = !on;
    if (!on) { notifyCamera.checked = false; notifyLocation.checked = false; }
  };
  notificationsInput.onchange = syncNotifications;
  syncNotifications();
  const run = async (remove: boolean) => {
    const buttons = Array.from(form.querySelectorAll('button')); buttons.forEach(button => button.disabled = true);
    try {
      const data = new FormData(form);
      await api.mutate(`/admin/users/${key(user.id)}`, remove ? 'DELETE' : 'PUT', remove ? undefined : {
        name: String(data.get('name')).trim(),
        enabled: data.has('enabled'),
        admin: data.get('admin') === 'true',
        viewRules: data.has('viewRules'),
        editRules: data.has('editRules'),
        username: String(data.get('username')).trim(),
        password: String(data.get('password')),
        actorPassword: String(data.get('actorPassword') ?? ''),
        notificationRevision: user.notificationRevision,
        notifyCamera: data.has('notifyCamera'),
        notifyLocation: data.has('notifyLocation'),
        lights: user.admin || data.has('lights'),
        tv: user.admin || data.has('tv'),
        camera: user.admin || data.has('camera'),
        location: user.admin || data.has('location'),
        notifications: user.admin || data.has('notifications'),
        alerts: user.admin || data.has('alerts'),
      });
      if (form.isConnected) dialog.close();
      await renderUsers();
    } catch (error) {
      if (!form.isConnected) return;
      if (error instanceof PreferencesConflict) {
        form.dataset.conflict = "true";
        $('#user-result').textContent = 'Perfil alterado em outro dispositivo. Feche e reabra a pessoa para refazer a edição.';
        await renderUsers();
        return;
      }
      $('#user-result').textContent = (error as Error).message;
    }
    finally { if (!form.dataset.conflict) buttons.forEach(button => button.disabled = false); }
  };
  form.onsubmit = event => { event.preventDefault(); if (!form.dataset.conflict) void run(false); };
  $('#remove-user').onclick = () => { $('#remove-confirm').hidden = false; $('#confirm-remove').focus(); };
  $('#cancel-remove').onclick = () => { $('#remove-confirm').hidden = true; $('#remove-user').focus(); };
  $('#confirm-remove').onclick = () => void run(true);
}

async function inviteUser() {
  openDetails('Convidar usuário', 'ADICIONAR À FAMÍLIA');
  const version = dialogVersion;
  $('#detail-body').innerHTML = '<div class="loading"><span class="spinner"></span>Gerando convite…</div>';
  try {
    const invite = await api.mutate<{code: string; expiresAt: string}>('/pairing-sessions', 'POST');
    const QRCode = (await import('qrcode')).default;
    if (version !== dialogVersion || !dialog.open) return;
    const uri = `valky://pair?url=${encodeURIComponent(window.location.origin)}&code=${encodeURIComponent(invite.code)}`;
    $('#detail-body').innerHTML = `<div class="invitation"><p>Abra o Valky no Android e escaneie este QR Code para vincular o aparelho.</p><div class="qr-surface"><canvas id="invitation-qr" role="img" aria-label="QR Code de convite para o Valky"></canvas></div><span class="eyebrow">CÓDIGO DO CONVITE</span><strong class="invitation-code">${e(invite.code)}</strong><p class="muted">Uso único · válido até ${e(date(invite.expiresAt))}</p><button type="button" class="primary" id="copy-invitation">Copiar link do convite</button><p role="status" id="invitation-status"></p></div>`;
    await QRCode.toCanvas($<HTMLCanvasElement>('#invitation-qr'), uri, { width: 280, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
    if (version !== dialogVersion || !dialog.open) return;
    const status = $('#invitation-status');
    $('#copy-invitation').onclick = async () => { try { await navigator.clipboard.writeText(uri); status.textContent = 'Link copiado.'; } catch { status.textContent = 'Não foi possível copiar. Use o QR Code ou o código acima.'; } };
    const timer = window.setTimeout(() => { if (version === dialogVersion && dialog.open) $('#detail-body').innerHTML = '<p class="notice">Este convite expirou. Feche e gere um novo convite.</p>'; }, Math.max(0, Date.parse(invite.expiresAt) - Date.now()));
    modalCleanups.push(() => clearTimeout(timer));
  } catch (error) { if (version === dialogVersion && dialog.open) $('#detail-body').textContent = (error as Error).message; }
}
