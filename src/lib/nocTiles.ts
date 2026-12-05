import type { DashView } from '../types';
import { viewRows } from './layout';
import { isSpecialTile } from './musicAssistant';

/** A stored tile renders in the read-only grid when its entity exists or it is
 *  a special (non-entity) card such as glance.calendar or glance.threat_map. */
export function isRenderableTile(entityId: string, entities: Record<string, unknown>): boolean {
  return Boolean(entities[entityId]) || isSpecialTile(entityId);
}

/** Whether a network-monitor (NOC) page has any regular tiles to show below its
 *  monitor panels. Reads `rows`, falling back to legacy `sections`. When false
 *  the tile area is omitted entirely so tile-less NOC pages render as before. */
export function hasTileAreaContent(view: DashView, entities: Record<string, unknown>): boolean {
  return viewRows(view).some((row) =>
    (row.columns ?? []).some((col) => (col.entities ?? []).some((e) => isRenderableTile(e.entity_id, entities))),
  );
}
