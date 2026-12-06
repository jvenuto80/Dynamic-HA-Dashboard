import { describe, expect, it } from 'vitest';
import {
  arcControlPoint,
  arcPath,
  haHomeLocation,
  maskIp,
  newThreatMapConfig,
  parseCoord,
  parseThreatMap,
  project,
  resolveThreatMapConfig,
  resolveThreatMapHome,
  resolveThreatMapMotion,
  selectThreatLines,
  shouldHideThreatMap,
  THREAT_MAP_MAX_LINES,
  threatPointKeys,
  toSvgPoint,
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

// Obviously fake coordinates only (0,0 / 10,20 / -10,-20).
describe('animation settings', () => {
  it('is off for new tiles and for existing tiles without the key', () => {
    expect(resolveThreatMapConfig(newThreatMapConfig()).animate).toBe(false);
    expect(resolveThreatMapConfig({ entity_id: ENTITY_ID }).animate).toBe(false);
    expect(resolveThreatMapConfig(undefined).animate).toBe(false);
    expect(resolveThreatMapConfig({ animate: 'yes' as never }).animate).toBe(false);
    expect(resolveThreatMapConfig({ animate: true }).animate).toBe(true);
  });

  it('never animates under prefers-reduced-motion, even when enabled', () => {
    expect(resolveThreatMapMotion({ entity_id: ENTITY_ID }, false)).toEqual({ pulse: false, lines: false });
    expect(resolveThreatMapMotion({ animate: true }, false)).toEqual({ pulse: true, lines: true });
    expect(resolveThreatMapMotion({ animate: true }, true)).toEqual({ pulse: false, lines: false });
  });

  it('applies a home override only when both coordinates are valid', () => {
    expect(resolveThreatMapConfig({ homeLat: 10, homeLon: 20 })).toMatchObject({ homeLat: 10, homeLon: 20 });
    for (const bad of [{ homeLat: 10 }, { homeLat: 91, homeLon: 0 }, { homeLat: 0, homeLon: -181 }, { homeLat: NaN, homeLon: 0 }]) {
      const r = resolveThreatMapConfig(bad);
      expect(r.homeLat).toBeUndefined();
      expect(r.homeLon).toBeUndefined();
    }
  });

  it('parses coordinate input, rejecting blanks, partial input and out-of-range values', () => {
    expect(parseCoord('10.5', 90)).toBe(10.5);
    expect(parseCoord('-20', 180)).toBe(-20);
    expect(parseCoord('', 90)).toBeUndefined();
    expect(parseCoord('-', 90)).toBeUndefined();
    expect(parseCoord('95', 90)).toBeUndefined();
  });

  it('adds no secret-looking keys, and export keeps the animation settings', () => {
    const tm: ThreatMapConfig = { entity_id: ENTITY_ID, animate: true, homeLat: 10, homeLon: 20 };
    const views: DashView[] = [
      { id: 'v', name: 'V', icon: 'mdi-earth', sections: [], rows: [{ columns: [{ entities: [{ entity_id: 'glance.threat_map', threatMap: tm }] }] }] } as never,
    ];
    const json = JSON.stringify(redactSecrets(syncSections(views)));
    expect(json).toContain('"animate":true');
    expect(json).toContain('"homeLat":10');
    expect(Object.keys(tm).some((k) => /token|secret|password|key/i.test(k))).toBe(false);
  });
});

describe('home location', () => {
  const sensorHome = { lat: -10, lon: -20, ...project(-10, -20) };

  it('prefers the tile override, then the sensor home, then Home Assistant', () => {
    const ha = { lat: 0, lon: 0 };
    expect(resolveThreatMapHome({ homeLat: 10, homeLon: 20 }, sensorHome, ha)).toMatchObject({ lat: 10, lon: 20 });
    expect(resolveThreatMapHome({}, sensorHome, ha)).toMatchObject({ lat: -10, lon: -20 });
    expect(resolveThreatMapHome({}, undefined, ha)).toEqual({ lat: 0, lon: 0, x: 0.5, y: 0.5 });
    expect(resolveThreatMapHome({}, undefined, undefined)).toBeUndefined();
  });

  it("reads Home Assistant's zone.home first, then the core config", () => {
    const zone = { attributes: { latitude: 10, longitude: 20 } };
    expect(haHomeLocation(zone, { latitude: 0, longitude: 0 })).toEqual({ lat: 10, lon: 20 });
    expect(haHomeLocation(undefined, { latitude: 0, longitude: 0 })).toEqual({ lat: 0, lon: 0 });
    expect(haHomeLocation({ attributes: {} }, {})).toBeUndefined();
    expect(haHomeLocation(undefined, null)).toBeUndefined();
  });
});

describe('arc geometry', () => {
  it('bows the control point north of the chord midpoint by bend x chord length', () => {
    // Horizontal chord, length 100: midpoint (60, 80), lifted 25 units.
    expect(arcControlPoint({ x: 10, y: 80 }, { x: 110, y: 80 })).toEqual({ x: 60, y: 55 });
    // Direction doesn't matter: still bows north.
    expect(arcControlPoint({ x: 110, y: 80 }, { x: 10, y: 80 })).toEqual({ x: 60, y: 55 });
    const c = arcControlPoint({ x: 10, y: 100 }, { x: 110, y: 60 }, 0.3);
    expect(c.y).toBeLessThan(80);
  });

  it('keeps the control point inside the visible map strip', () => {
    const c = arcControlPoint({ x: 0, y: 20 }, { x: 360, y: 20 });
    expect(c.y).toBeGreaterThanOrEqual(8);
  });

  it('builds a quadratic path string from source to home', () => {
    expect(arcPath({ x: 10, y: 80 }, { x: 110, y: 80 })).toBe('M10 80 Q60 55 110 80');
    expect(arcPath({ x: 1.234, y: 20 }, { x: 101.234, y: 20.005 }, 0)).toBe('M1.23 20 Q51.23 20 101.23 20.01');
  });

  it('returns null when source and home coincide or are not finite', () => {
    expect(arcPath({ x: 10, y: 20 }, { x: 10.1, y: 20.1 })).toBeNull();
    expect(arcPath({ x: NaN, y: 20 }, { x: 100, y: 20 })).toBeNull();
  });
});

describe('attack line selection', () => {
  const pt = (lat: number, lon: number) => project(lat, lon);
  const home = pt(0, 0);

  it('draws no lines without a home location', () => {
    expect(selectThreatLines([pt(10, 20)], undefined)).toEqual([]);
    const d = parseThreatMap(sensor({ threats: [{ ip: '203.0.113.1', lat: 10, lon: 20 }] }), cfg);
    const noHome = resolveThreatMapHome(cfg, d.home, undefined);
    expect(selectThreatLines(d.points, noHome)).toEqual([]);
  });

  it(`caps lines at ${THREAT_MAP_MAX_LINES}, taking the first (most recent) rows`, () => {
    const points = Array.from({ length: 30 }, (_, i) => pt(-20 + i, 20 + i * 2));
    const lines = selectThreatLines(points, home);
    expect(lines).toHaveLength(THREAT_MAP_MAX_LINES);
    const first = toSvgPoint(points[0]);
    const r = (n: number) => Math.round(n * 100) / 100;
    expect(lines[0].d.startsWith(`M${r(first.x)} ${r(first.y)} `)).toBe(true);
    expect(selectThreatLines(points, home, 3)).toHaveLength(3);
  });

  it('draws one line per source location and skips sources at home', () => {
    const lines = selectThreatLines([pt(10, 20), pt(10, 20), pt(0, 0), pt(-10, -20)], home);
    expect(lines).toHaveLength(2);
    expect(new Set(lines.map((l) => l.key)).size).toBe(2);
    for (const l of lines) {
      expect(l.d.endsWith(' 180 90')).toBe(true);
      expect(l.phase).toBeGreaterThanOrEqual(0);
      expect(l.phase).toBeLessThan(1);
    }
  });

  it('keeps line keys and phases stable across data updates', () => {
    const a = selectThreatLines([pt(10, 20)], home);
    const b = selectThreatLines([pt(-10, -20), pt(10, 20)], home);
    expect(b[1]).toEqual(a[0]);
  });
});

describe('point keys', () => {
  it('are content-based, so prepending a row keeps existing keys', () => {
    const p1 = { ip: '203.0.113.1', ...project(10, 20) };
    const p2 = { ip: '198.51.100.2', ...project(-10, -20) };
    const before = threatPointKeys([p1]);
    const after = threatPointKeys([p2, p1]);
    expect(after[1]).toBe(before[0]);
    expect(after[0]).not.toBe(after[1]);
  });

  it('disambiguates duplicate rows', () => {
    const p = { ip: '203.0.113.x', ...project(10, 20) };
    const keys = threatPointKeys([p, p, p]);
    expect(new Set(keys).size).toBe(3);
  });
});
