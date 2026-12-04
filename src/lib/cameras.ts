import type { HassEntities } from 'home-assistant-js-websocket';

export interface CameraEntry {
  entity_id: string;
  name?: string;
}

function friendlyName(entity: { attributes?: Record<string, unknown> } | undefined): string {
  const name = entity?.attributes?.friendly_name;
  return typeof name === 'string' ? name : '';
}

/**
 * Cameras to show on a cameras view.
 *
 * An explicit `cameras` list is used as stored (label falls back to
 * friendly_name, then the entity id). When the list is missing or empty, every
 * `camera.*` entity is discovered and sorted by friendly name.
 */
export function cameraEntries(
  cameras: CameraEntry[] | undefined,
  entities: HassEntities,
): { entity_id: string; name: string }[] {
  const explicit = (cameras ?? []).filter((c) => c.entity_id);
  if (explicit.length) {
    return explicit.map((c) => ({
      entity_id: c.entity_id,
      name: c.name || friendlyName(entities[c.entity_id]) || c.entity_id,
    }));
  }
  return Object.values(entities)
    .filter((e) => e.entity_id.startsWith('camera.'))
    .map((e) => ({
      entity_id: e.entity_id,
      name: friendlyName(e) || e.entity_id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.entity_id.localeCompare(b.entity_id));
}
