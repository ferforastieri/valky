import type { FeatureSettings } from "./api";

export type Access = FeatureSettings["effective"];

export function navigation(requested: string, access: Access) {
  const visible: Record<string, boolean> = {
    overview: true,
    devices: access.lights || access.tv || access.camera,
    events: access.notifications,
    family: access.location,
    system: true,
  };
  const page = visible[requested] === true ? requested : "overview";
  return { page, visible, empty: !visible.devices && !visible.events && !visible.family };
}
