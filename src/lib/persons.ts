import type { HassEntities } from 'home-assistant-js-websocket';
import { getSettings } from '../settings';
import type { PersonConfig } from '../types';

/** Title-case a person entity id fragment, e.g. `alex_kim` -> `Alex Kim`. */
function prettyId(id: string): string {
  return id
    .split('.')[1]
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * The effective list of tracked people, requiring no configuration.
 *
 * Every `person.*` entity in Home Assistant is discovered automatically and
 * labelled with its friendly name, so a fresh install shows the right people
 * with zero code. Entries in the synced `people` setting still win for a
 * custom display name and for ordering: listed people come first (in that
 * order, when the entity exists), then any remaining `person.*` entities
 * sorted by entity id.
 */
export function resolvePersons(entities: HassEntities): PersonConfig[] {
  const listed = getSettings().people ?? [];
  const listedIds = new Set(listed.map((p) => p.entity_id));
  const names = new Map(listed.map((p) => [p.entity_id, p.name]));
  const discovered = Object.keys(entities).filter((id) => id.startsWith('person.'));

  const orderedIds = [
    ...listed.filter((p) => entities[p.entity_id]).map((p) => p.entity_id),
    ...discovered.filter((id) => !listedIds.has(id)).sort(),
  ];

  return orderedIds.map((id) => ({
    entity_id: id,
    name:
      names.get(id) ||
      (entities[id]?.attributes?.friendly_name as string | undefined) ||
      prettyId(id),
  }));
}
