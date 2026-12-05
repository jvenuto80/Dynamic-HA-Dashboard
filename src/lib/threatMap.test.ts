import { describe, expect, it } from 'vitest';
import {
  maskIp,
  newThreatMapConfig,
  parseThreatMap,
  project,
  resolveThreatMapConfig,
  shouldHideThreatMap,
  type EntityLike,
} from './threatMap';
import { countryCentroid } from './countryCentroids';
import { redactSecrets, syncSections } from './layout';
import type { DashView, ThreatMapConfig } from '../types';

// Demo data only: documentation-range IPs and demo entity ids.
const ENTITY_ID = 'sensor.demo_blocked_threats';
const cfg: ThreatMapConfig = { entity_id: ENTITY_ID, maskIp: false };
const sensor = (attributes: Record<string, unknown>, state = '3'): EntityLike => ({ state, attributes });

describe('parseThreatMap', () => {
  it('plots rows that carry lat/lon at those coordinates', () => {
    const d = parseThreatMap(
      sensor({ threats: [{ ip: '192.0.2.10', country: 'Demo', lat: 10, lon: 20 }] }),
      cfg,
    );
    expect(d.status).toBe('ok');
    expect(d.points).toHaveLength(1);
    expect(d.points[0]).toMatchObject({ ip: '192.0.2.10', lat: 10, lon: 20, source: 'latlon' });
    expect(d.points[0].x).toBeCloseTo((20 + 180) / 360);
    expect(d.points[0].y).toBeCloseTo((90 - 10) / 180);
  });

  it('falls back to a country centroid via the cc field', () => {
    const d = parseThreatMap(sensor({ threats: [{ ip: '198.51.100.7', cc: 'de' }] }), cfg);
    const de = countryCentroid('DE')!;
    expect(d.points).toEqual([
      expect.objectContaining({ ip: '198.51.100.7', lat: de.lat, lon: de.lon, source: 'centroid' }),
    ]);
  });

  it('falls back to a country centroid via the country name', () => {
    const d = parseThreatMap(sensor({ threats: [{ ip: '203.0.113.5', country: 'Netherlands' }] }), cfg);
    const nl = countryCentroid('NL')!;
    expect(d.points[0]).toMatchObject({ country: 'Netherlands', lat: nl.lat, lon: nl.lon });
    expect(d.unplaced).toEqual([]);
  });

  it('lists unknown countries in the text fallback without inventing coordinates', () => {
    const d = parseThreatMap(
      sensor({ threats: [{ ip: '203.0.113.9', country: 'Atlantis' }, { ip: '192.0.2.1', cc: 'ZZ' }] }),
      cfg,
    );
    expect(d.status).toBe('ok');
    expect(d.points).toEqual([]);
    expect(d.unplaced).toEqual([
      { ip: '203.0.113.9', country: 'Atlantis' },
      { ip: '192.0.2.1', country: 'ZZ' },
    ]);
  });

  it('honours custom field names and nested list paths', () => {
    const d = parseThreatMap(
      sensor({ data: { blocked: [{ addr: '192.0.2.44', where: 'FR', y: 1, x: 2 }] } }),
      { ...cfg, listPath: 'data.blocked', ipField: 'addr', countryField: 'where', latField: 'y', lonField: 'x' },
    );
    expect(d.points[0]).toMatchObject({ ip: '192.0.2.44', country: 'FR', lat: 1, lon: 2, source: 'latlon' });
  });

  it('yields no points (and never throws) for a wrong path or malformed attributes', () => {
    const bad: unknown[] = [
      { other: [] },
      { threats: 'not a list' },
      { threats: { ip: '192.0.2.1' } },
      { threats: '[not json' },
      null,
      42,
    ];
    for (const attributes of bad) {
      const run = () =>
        parseThreatMap({ state: 'ok', attributes: attributes as Record<string, unknown> }, cfg);
      expect(run).not.toThrow();
      const d = run();
      expect(d.points).toEqual([]);
      expect(d.status).toBe('bad_path');
    }
    expect(parseThreatMap(sensor({ threats: [null, 7, 'x'] }), cfg).status).toBe('empty');
    expect(parseThreatMap(sensor({ threats: [] }), { ...cfg, listPath: '__proto__.constructor' }).status).toBe(
      'bad_path',
    );
  });

  it('accepts a list serialized as a JSON string', () => {
    const d = parseThreatMap(sensor({ threats: JSON.stringify([{ ip: '192.0.2.3', cc: 'JP' }]) }), cfg);
    expect(d.points).toHaveLength(1);
  });

  it('reads an optional home marker and skips it when absent', () => {
    const rows = [{ ip: '192.0.2.1', cc: 'US' }];
    expect(parseThreatMap(sensor({ threats: rows, home: { lat: 1.5, lon: -2.5 } }), cfg).home).toMatchObject({
      lat: 1.5,
      lon: -2.5,
    });
    expect(parseThreatMap(sensor({ threats: rows }), cfg).home).toBeUndefined();
  });

  it('slices to maxPoints before painting', () => {
    const threats = Array.from({ length: 80 }, (_, i) => ({ ip: `198.51.100.${i}`, cc: 'BR' }));
    const def = parseThreatMap(sensor({ threats }), cfg);
    expect(def.points).toHaveLength(50);
    expect(def.total).toBe(80);
    expect(def.truncated).toBe(30);
    const five = parseThreatMap(sensor({ threats }), { ...cfg, maxPoints: 5 });
    expect(five.points.map((p) => p.ip)).toEqual(threats.slice(0, 5).map((r) => r.ip));
  });
});

describe('IP masking', () => {
  it('masks the last IPv4 octet', () => {
    expect(maskIp('203.0.113.77')).toBe('203.0.113.x');
    expect(maskIp('192.0.2.200:443')).toBe('192.0.2.x');
  });

  it('masks the IPv6 interface id, keeping the /64 prefix', () => {
    expect(maskIp('2001:db8:abcd:12:1:2:3:4')).toBe('2001:db8:abcd:12::/64');
    expect(maskIp('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(maskIp('[2001:db8:1:2::99]:8443')).toBe('2001:db8:1:2::/64');
  });

  it('fully hides values that are not IPs', () => {
    expect(maskIp('not-an-ip')).toBe('(hidden)');
  });

  it('applies masking per the toggle (default on)', () => {
    const attrs = { threats: [{ ip: '198.51.100.23', cc: 'GB' }, { ip: '2001:db8:5:6:a:b:c:d', cc: 'AU' }] };
    const masked = parseThreatMap(sensor(attrs), { entity_id: ENTITY_ID });
    expect(masked.points.map((p) => p.ip)).toEqual(['198.51.100.x', '2001:db8:5:6::/64']);
    const raw = parseThreatMap(sensor(attrs), { entity_id: ENTITY_ID, maskIp: false });
    expect(raw.points.map((p) => p.ip)).toEqual(['198.51.100.23', '2001:db8:5:6:a:b:c:d']);
  });
});

describe('projection and config defaults', () => {
  it('projects equirectangularly', () => {
    expect(project(90, -180)).toEqual({ x: 0, y: 0 });
    expect(project(0, 0)).toEqual({ x: 0.5, y: 0.5 });
    expect(project(-90, 180)).toEqual({ x: 1, y: 1 });
  });

  it('new tiles default to masking and hide-when-empty on', () => {
    const r = resolveThreatMapConfig(newThreatMapConfig());
    expect(r).toMatchObject({ listPath: 'threats', ipField: 'ip', countryField: 'country', maskIp: true, hideWhenEmpty: true, maxPoints: 50 });
  });
});

describe('hideWhenEmpty', () => {
  const rows = { threats: [{ ip: '192.0.2.1', cc: 'CA' }] };
  const hidden = (entity: EntityLike | undefined, c: ThreatMapConfig = { entity_id: ENTITY_ID }, editing = false) =>
    shouldHideThreatMap(parseThreatMap(entity, c), c, editing);

  it('hides on empty list, missing entity, unavailable/unknown state, or no entity configured', () => {
    expect(hidden(sensor({ threats: [] }))).toBe(true);
    expect(hidden(undefined)).toBe(true);
    expect(hidden(sensor(rows, 'unavailable'))).toBe(true);
    expect(hidden(sensor(rows, 'unknown'))).toBe(true);
    expect(hidden(sensor(rows), {})).toBe(true);
    expect(hidden(sensor(rows))).toBe(false);
  });

  it('never hides in edit mode or when the toggle is off', () => {
    expect(hidden(sensor({ threats: [] }), { entity_id: ENTITY_ID }, true)).toBe(false);
    expect(hidden(sensor({ threats: [] }), { entity_id: ENTITY_ID, hideWhenEmpty: false })).toBe(false);
    expect(hidden(sensor(rows, 'unavailable'), { entity_id: ENTITY_ID, hideWhenEmpty: false })).toBe(false);
  });
});

describe('layout export redaction', () => {
  it('exports a layout containing demo tokens with no token values', () => {
    const views: DashView[] = [
      {
        id: 'servers',
        name: 'Servers',
        icon: 'mdi-server',
        kind: 'sensors',
        sections: [],
        rows: [
          {
            columns: [
              {
                entities: [
                  { entity_id: 'glance.threat_map', threatMap: { entity_id: ENTITY_ID } },
                  { entity_id: 'sensor.demo_secret_sauce', password: 'demo-password-value' } as never,
                ],
              },
            ],
          },
        ],
        sceneStyles: { 'scene.demo_token': { name: 'Kept' } },
        noc: {
          nodes: [],
          panels: [
            {
              id: 'p1',
              type: 'wan',
              title: 'Internet',
              apiStats: [
                {
                  id: 'a1',
                  label: 'Download',
                  url: 'https://speedtest.example.com/api?api_key=demo-query-key&x=1',
                  token: 'demo-api-token-value',
                  path: 'data.download',
                },
              ],
              clientSecret: 'demo-client-secret-value',
            },
          ],
        } as never,
      },
    ];
    const json = JSON.stringify(redactSecrets(syncSections(views)));
    for (const secret of ['demo-api-token-value', 'demo-password-value', 'demo-client-secret-value', 'demo-query-key']) {
      expect(json).not.toContain(secret);
    }
    expect(json).not.toMatch(/"token"\s*:/);
    // Non-secret config survives, including entity-id keys that merely look secret-ish.
    expect(json).toContain('data.download');
    expect(json).toContain('scene.demo_token');
    expect(json).toContain(ENTITY_ID);
    // The input layout is untouched (the on-disk copy keeps working).
    expect(JSON.stringify(views)).toContain('demo-api-token-value');
  });
});
