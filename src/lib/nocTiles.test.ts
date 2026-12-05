import { describe, expect, it } from 'vitest';
import type { DashView } from '../types';
import { hasTileAreaContent } from './nocTiles';

const entities = { 'sensor.demo_wan_latency': { entity_id: 'sensor.demo_wan_latency' } };
const noc = { nodes: [] };

function nocView(extra: Partial<DashView>): DashView {
  return { id: 'net', name: 'Network', icon: 'mdi-server-network', kind: 'sensors', noc, sections: [], ...extra };
}

describe('hasTileAreaContent', () => {
  it('hides when the page has no rows or sections', () => {
    expect(hasTileAreaContent(nocView({}), entities)).toBe(false);
    expect(hasTileAreaContent(nocView({ rows: [] }), entities)).toBe(false);
    expect(hasTileAreaContent(nocView({ rows: [{ title: '', columns: [{ title: '', entities: [] }] }] }), entities)).toBe(false);
  });

  it('hides when only non-rendering tiles (missing entities) are stored', () => {
    const view = nocView({ rows: [{ columns: [{ entities: [{ entity_id: 'sensor.demo_missing' }] }] }] });
    expect(hasTileAreaContent(view, entities)).toBe(false);
  });

  it('shows with an entity tile or a special tile', () => {
    expect(hasTileAreaContent(nocView({ rows: [{ columns: [{ entities: [{ entity_id: 'sensor.demo_wan_latency' }] }] }] }), entities)).toBe(true);
    expect(hasTileAreaContent(nocView({ rows: [{ columns: [{ entities: [{ entity_id: 'glance.threat_map' }] }] }] }), {})).toBe(true);
    expect(hasTileAreaContent(nocView({ rows: [{ columns: [{ entities: [{ entity_id: 'glance.calendar' }] }] }] }), {})).toBe(true);
  });

  it('reads legacy sections-only pages', () => {
    const legacy = nocView({ sections: [{ title: 'Extras', entities: [{ entity_id: 'sensor.demo_wan_latency' }] }] });
    expect(hasTileAreaContent(legacy, entities)).toBe(true);
    expect(hasTileAreaContent(nocView({ sections: [{ entities: [{ entity_id: 'sensor.demo_missing' }] }] }), entities)).toBe(false);
  });
});
