import type { FeatureFlags } from "./api";

export type Page =
  | "overview"
  | "devices"
  | "events"
  | "family"
  | "rules"
  | "profile"
  | "settings";

export interface ModuleAccess {
  lights: boolean;
  tv: boolean;
  camera: boolean;
  location: boolean;
  notifications: boolean;
  alerts: boolean;
}

export interface Access {
  admin: boolean;
  features: ModuleAccess;
  viewRules: boolean;
}

export const pageLabels: Record<Page, string> = {
  overview: "Início",
  devices: "Dispositivos",
  events: "Eventos",
  family: "Família",
  rules: "Regras",
  profile: "Perfil",
  settings: "Configurações",
};

export const pageTitles: Record<Page, string> = {
  overview: "Visão geral",
  devices: "Dispositivos",
  events: "Eventos",
  family: "Família",
  rules: "Regras",
  profile: "Perfil",
  settings: "Configurações",
};

const defaults: ModuleAccess = {
  lights: true,
  tv: true,
  camera: true,
  location: true,
  notifications: true,
  alerts: true,
};

/** O administrador vê tudo, mesmo que uma chave tenha sido desligada. */
export function moduleAccess(
  admin: boolean,
  features?: Partial<FeatureFlags> | null,
): ModuleAccess {
  if (admin || !features) return { ...defaults };
  return {
    lights: features.lights !== false,
    tv: features.tv !== false,
    camera: features.camera !== false,
    location: features.location !== false,
    notifications: features.notifications !== false,
    alerts: features.alerts !== false,
  };
}

export function hasDevices(access: Access): boolean {
  return access.features.camera || access.features.lights || access.features.tv;
}

export function pageAllowed(page: Page, access: Access): boolean {
  switch (page) {
    case "overview":
    case "profile":
    case "settings":
      return true;
    case "devices":
      return hasDevices(access);
    case "events":
      return access.features.notifications;
    case "family":
      return access.features.location;
    case "rules":
      return access.viewRules;
  }
}

/** Ordem da navegação lateral no desktop. Regras ficam por último. */
export function visiblePages(access: Access): Page[] {
  return (
    ["overview", "devices", "events", "family", "profile", "settings", "rules"] as Page[]
  ).filter((page) => pageAllowed(page, access));
}

/** Itens do dock do celular, como no app: o centro é a marca (dispositivos). */
export function dockPages(access: Access): Page[] {
  return (["overview", "family", "profile", "settings"] as Page[]).filter((page) =>
    pageAllowed(page, access),
  );
}

const aliases: Record<string, Page> = {
  cameras: "devices",
  lights: "devices",
  tv: "devices",
  places: "family",
  system: "settings",
  admin: "settings",
  account: "profile",
};

export function parsePage(hash: string): Page | null {
  const value = hash.replace(/^#\/?/, "").split(/[/?]/)[0].trim().toLowerCase();
  if (!value) return "overview";
  if (value in pageLabels) return value as Page;
  return aliases[value] || null;
}

/** Uma rota revogada nunca deixa a tela vazia: volta para a visão geral. */
export function resolvePage(hash: string, access: Access): Page {
  const parsed = parsePage(hash) || "overview";
  return pageAllowed(parsed, access) ? parsed : "overview";
}
