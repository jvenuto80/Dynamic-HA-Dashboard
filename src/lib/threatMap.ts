// Pure parsing / masking / projection for the generic threat map tile. No
// React, no logging, no network — everything here is unit-testable and must
// never throw on malformed attributes (a wrong path just yields "no points").

import type { ThreatMapConfig } from '../types';
import { countryCentroid } from './countryCentroids';

/** Sentinel entity_id of the threat map special tile. */
export const THREAT_MAP_TILE_ID = 'glance.threat_map';

export type { ThreatMapConfig };

export interface ResolvedThreatMapConfig {
  entity_id: string;
  listPath: string;
  ipField: string;
  countryField: string;
  latField: string;
  lonField: string;
  homePath: string;
  maskIp: boolean;
  hideWhenEmpty: boolean;
  maxPoints: number;
  /** Opt-in animation (pulsing dots + attack lines). */
  animate: boolean;
  /** Home override; only set when both values are valid coordinates. */
  homeLat?: number;
  homeLon?: number;
}

export const THREAT_MAP_DEFAULTS: ResolvedThreatMapConfig = {
  entity_id: '',
  listPath: 'threats',
  ipField: 'ip',
  countryField: 'country',
  latField: 'lat',
  lonField: 'lon',
  homePath: 'home',
  maskIp: true,
  hideWhenEmpty: true,
  maxPoints: 50,
  animate: false,
};

export const THREAT_MAP_MAX_POINTS_LIMIT = 500;

/** Config written onto a freshly added tile (privacy-friendly defaults explicit). */
export function newThreatMapConfig(): ThreatMapConfig {
  return { maskIp: true, hideWhenEmpty: true, animate: false };
}

const text = (v: unknown, fallback: string): string =>
  typeof v === 'string' && v.trim() ? v.trim() : fallback;

export function resolveThreatMapConfig(cfg: ThreatMapConfig | undefined): ResolvedThreatMapConfig {
  const c = cfg ?? {};
  const max = Number(c.maxPoints);
  const homeLat = toCoord(c.homeLat, 90);
  const homeLon = toCoord(c.homeLon, 180);
  const override = homeLat !== undefined && homeLon !== undefined;
  return {
    entity_id: text(c.entity_id, ''),
    listPath: text(c.listPath, THREAT_MAP_DEFAULTS.listPath),
    ipField: text(c.ipField, THREAT_MAP_DEFAULTS.ipField),
    countryField: text(c.countryField, THREAT_MAP_DEFAULTS.countryField),
    latField: text(c.latField, THREAT_MAP_DEFAULTS.latField),
    lonField: text(c.lonField, THREAT_MAP_DEFAULTS.lonField),
    homePath: text(c.homePath, THREAT_MAP_DEFAULTS.homePath),
    maskIp: c.maskIp !== false,
    hideWhenEmpty: c.hideWhenEmpty !== false,
    maxPoints:
      Number.isFinite(max) && max >= 1
        ? Math.min(Math.floor(max), THREAT_MAP_MAX_POINTS_LIMIT)
        : THREAT_MAP_DEFAULTS.maxPoints,
    animate: c.animate === true,
    ...(override ? { homeLat, homeLon } : {}),
  };
}

/** Walk a dotted path through own properties only (no prototype lookups).
 *  Numeric segments index arrays. Returns undefined on any miss. */
export function safePath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  let cur: unknown = obj;
  for (const seg of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      cur = Number.isInteger(idx) && idx >= 0 ? cur[idx] : undefined;
    } else {
      cur = Object.prototype.hasOwnProperty.call(cur, seg)
        ? (cur as Record<string, unknown>)[seg]
        : undefined;
    }
  }
  return cur;
}

// ── IP masking ──

const MASKED_UNKNOWN = '(hidden)';

function expandIpv6(input: string): number[] | null {
  let s = input.trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(s);
  if (bracketed) s = bracketed[1];
  s = s.replace(/%.*$/, '').replace(/\/\d{1,3}$/, '');
  if (!s.includes(':') || !/^[0-9a-f:.]+$/i.test(s)) return null;

  let v4: number[] | null = null;
  const m4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (m4) {
    const o = m4.slice(1).map(Number);
    if (o.some((x) => x > 255)) return null;
    v4 = [(o[0] << 8) | o[1], (o[2] << 8) | o[3]];
    s = `${s.slice(0, m4.index)}0:0`;
  }

  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if ([...head, ...tail].some((h) => !/^[0-9a-f]{1,4}$/i.test(h))) return null;
  let groups: string[];
  if (halves.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    groups = [...head, ...Array<string>(fill).fill('0'), ...tail];
  } else {
    if (head.length !== 8) return null;
    groups = head;
  }
  const out = groups.map((h) => parseInt(h, 16));
  if (v4) {
    out[6] = v4[0];
    out[7] = v4[1];
  }
  return out;
}

/** Mask an address: IPv4 keeps the first three octets ("203.0.113.x"); IPv6
 *  keeps the /64 network prefix and drops the interface id. Anything that
 *  isn't a recognizable IP is fully hidden. */
export function maskIp(raw: string): string {
  const s = raw.trim();
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::\d+)?(?:\/\d{1,2})?$/i.exec(s);
  if (v4 && v4.slice(1).every((o) => Number(o) <= 255)) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
  const v6 = expandIpv6(s);
  if (v6) return `${v6.slice(0, 4).map((h) => h.toString(16)).join(':')}::/64`;
  return MASKED_UNKNOWN;
}

// ── Projection ──

/** Equirectangular projection to unit coordinates (0..1 on both axes). */
export function project(lat: number, lon: number): { x: number; y: number } {
  return { x: (lon + 180) / 360, y: (90 - lat) / 180 };
}

function toCoord(v: unknown, limit: number): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : undefined;
}

// ── Parsing ──

export interface ThreatPoint {
  /** Display IP (already masked when masking is on). */
  ip: string;
  /** Display country (name as given, else the code). */
  country: string;
  lat: number;
  lon: number;
  x: number;
  y: number;
  /** Where the coordinates came from. */
  source: 'latlon' | 'centroid';
}

export interface UnplacedRow {
  ip: string;
  country: string;
}

export type ThreatMapStatus = 'ok' | 'no_entity' | 'missing' | 'unavailable' | 'bad_path' | 'empty';

export interface ThreatMapData {
  status: ThreatMapStatus;
  /** Usable rows found at the path (before the maxPoints slice). */
  total: number;
  /** Rows dropped by the maxPoints slice. */
  truncated: number;
  points: ThreatPoint[];
  unplaced: UnplacedRow[];
  home?: { lat: number; lon: number; x: number; y: number };
}

export interface EntityLike {
  state: string;
  attributes: Record<string, unknown>;
}

const NO_DATA_STATES = new Set(['unavailable', 'unknown']);
const MAX_JSON_ATTR = 512 * 1024;

const empty = (status: ThreatMapStatus): ThreatMapData => ({
  status,
  total: 0,
  truncated: 0,
  points: [],
  unplaced: [],
});

/** Template sensors sometimes serialize lists to JSON strings; accept those. */
function asArray(v: unknown): unknown[] | undefined {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.length <= MAX_JSON_ATTR && v.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(v);
      return Array.isArray(parsed) ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function scalar(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function parseHome(v: unknown): ThreatMapData['home'] {
  let lat: number | undefined;
  let lon: number | undefined;
  if (Array.isArray(v) && v.length >= 2) {
    lat = toCoord(v[0], 90);
    lon = toCoord(v[1], 180);
  } else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    lat = toCoord(o.lat ?? o.latitude, 90);
    lon = toCoord(o.lon ?? o.lng ?? o.longitude, 180);
  }
  if (lat === undefined || lon === undefined) return undefined;
  return { lat, lon, ...project(lat, lon) };
}

/** Parse an entity's attributes into map points per the tile config. */
export function parseThreatMap(
  entity: EntityLike | undefined,
  config: ThreatMapConfig | ResolvedThreatMapConfig | undefined,
): ThreatMapData {
  const cfg = resolveThreatMapConfig(config);
  if (!cfg.entity_id) return empty('no_entity');
  if (!entity) return empty('missing');
  if (NO_DATA_STATES.has(String(entity.state))) return empty('unavailable');
  try {
    const attrs = entity.attributes && typeof entity.attributes === 'object' ? entity.attributes : {};
    const list = asArray(safePath(attrs, cfg.listPath));
    if (!list) return empty('bad_path');

    const rows = list.filter(
      (r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r),
    );
    if (!rows.length) return { ...empty('empty'), home: parseHome(safePath(attrs, cfg.homePath)) };

    const sliced = rows.slice(0, cfg.maxPoints);
    const points: ThreatPoint[] = [];
    const unplaced: UnplacedRow[] = [];
    for (const row of sliced) {
      const rawIp = scalar(row[cfg.ipField]);
      const ip = rawIp ? (cfg.maskIp ? maskIp(rawIp) : rawIp) : '—';
      const candidates = [row[cfg.countryField], row.cc, row.country_code, row.country]
        .map(scalar)
        .filter(Boolean);
      const country = candidates[0] ?? '';

      const lat = toCoord(row[cfg.latField], 90);
      const lon = toCoord(row[cfg.lonField], 180);
      if (lat !== undefined && lon !== undefined) {
        points.push({ ip, country, lat, lon, ...project(lat, lon), source: 'latlon' });
        continue;
      }
      let centroid;
      for (const c of candidates) {
        centroid = countryCentroid(c);
        if (centroid) break;
      }
      if (centroid) {
        points.push({
          ip,
          country: country || centroid.code,
          lat: centroid.lat,
          lon: centroid.lon,
          ...project(centroid.lat, centroid.lon),
          source: 'centroid',
        });
      } else {
        unplaced.push({ ip, country });
      }
    }
    return {
      status: 'ok',
      total: rows.length,
      truncated: rows.length - sliced.length,
      points,
      unplaced,
      home: parseHome(safePath(attrs, cfg.homePath)),
    };
  } catch {
    return empty('bad_path');
  }
}

/** Whether the tile should take no space at all (never true in edit mode). */
export function shouldHideThreatMap(
  data: ThreatMapData,
  config: ThreatMapConfig | undefined,
  editing = false,
): boolean {
  if (editing) return false;
  return resolveThreatMapConfig(config).hideWhenEmpty && data.status !== 'ok';
}

// ── Animation: home resolution, arc geometry, line selection ──

/** Map box in SVG units (x = lon + 180, y = 90 - lat): latitudes 84°N to 58°S,
 *  which drops Antarctica and keeps the strip wide enough for a 2x1 tile. */
export const MAP_VIEW_TOP = 6;
export const MAP_VIEW_HEIGHT = 142;

/** Most attack lines drawn at once (wall tablets / Raspberry Pi budget). */
export const THREAT_MAP_MAX_LINES = 12;

/** Most pulsing rings drawn at once; further dots stay static. */
export const THREAT_MAP_MAX_PULSES = 50;

/** How far an arc bows out, as a fraction of the chord length. */
export const ARC_BEND = 0.25;

export interface SvgPoint {
  x: number;
  y: number;
}

export interface LatLon {
  lat: number;
  lon: number;
}

/** Keep a y coordinate inside the visible map strip. */
export function clampMapY(y: number): number {
  return Math.min(Math.max(y, MAP_VIEW_TOP + 2), MAP_VIEW_TOP + MAP_VIEW_HEIGHT - 2);
}

/** Unit-projected point (0..1) → SVG map units, clamped to the visible strip. */
export function toSvgPoint(p: { x: number; y: number }): SvgPoint {
  return { x: p.x * 360, y: clampMapY(p.y * 180) };
}

/** A latitude (limit 90) or longitude (limit 180) from user input; undefined
 *  for blanks, partial input like "-", and out-of-range values. */
export function parseCoord(v: unknown, limit: 90 | 180): number | undefined {
  return toCoord(v, limit);
}

/** Read `{ latitude, longitude }` (HA zone / core config shape) or `{ lat, lon }`. */
export function parseLatLon(v: unknown): LatLon | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const lat = toCoord(o.latitude ?? o.lat, 90);
  const lon = toCoord(o.longitude ?? o.lon ?? o.lng, 180);
  return lat === undefined || lon === undefined ? undefined : { lat, lon };
}

/** Home Assistant's home location at runtime: the zone.home entity's
 *  attributes first, then the core config's latitude/longitude. */
export function haHomeLocation(
  zoneHome: { attributes?: Record<string, unknown> } | undefined,
  haConfig: unknown,
): LatLon | undefined {
  return parseLatLon(zoneHome?.attributes) ?? parseLatLon(haConfig);
}

/** Home marker for the map. Precedence: tile override → the sensor's own home
 *  path → Home Assistant's home (only passed in when animating, so static
 *  tiles keep their pre-2.6 look). Undefined when none is available. */
export function resolveThreatMapHome(
  config: ThreatMapConfig | ResolvedThreatMapConfig | undefined,
  sensorHome: ThreatMapData['home'],
  haHome?: LatLon,
): ThreatMapData['home'] {
  const cfg = resolveThreatMapConfig(config);
  if (cfg.homeLat !== undefined && cfg.homeLon !== undefined) {
    return { lat: cfg.homeLat, lon: cfg.homeLon, ...project(cfg.homeLat, cfg.homeLon) };
  }
  if (sensorHome) return sensorHome;
  return haHome ? { ...haHome, ...project(haHome.lat, haHome.lon) } : undefined;
}

export interface ThreatMapMotion {
  /** Pulse the dots. */
  pulse: boolean;
  /** Draw animated lines to home (needs a home location too). */
  lines: boolean;
}

/** Whether to animate. Off unless the tile opted in; reduced motion always wins. */
export function resolveThreatMapMotion(
  config: ThreatMapConfig | ResolvedThreatMapConfig | undefined,
  prefersReducedMotion: boolean,
): ThreatMapMotion {
  const on = resolveThreatMapConfig(config).animate && !prefersReducedMotion;
  return { pulse: on, lines: on };
}

/** Quadratic-bezier control point: the chord midpoint pushed perpendicular by
 *  `bend` × chord length, always toward the north (smaller y), so arcs read
 *  like flight paths on the flat map. Clamped to the visible strip. */
export function arcControlPoint(a: SvgPoint, b: SvgPoint, bend = ARC_BEND): SvgPoint {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  // Perpendicular (dy, -dx) has length = chord length; flip it to point north.
  let px = dy;
  let py = -dx;
  if (py > 0 || (py === 0 && px > 0)) {
    px = -px;
    py = -py;
  }
  return { x: mx + px * bend, y: clampMapY(my + py * bend) };
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** SVG path for an arc from `a` to `b`, or null when the points (nearly)
 *  coincide and there is nothing to draw. */
export function arcPath(a: SvgPoint, b: SvgPoint, bend = ARC_BEND): string | null {
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return null;
  if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5) return null;
  const c = arcControlPoint(a, b, bend);
  return `M${fmt(a.x)} ${fmt(a.y)} Q${fmt(c.x)} ${fmt(c.y)} ${fmt(b.x)} ${fmt(b.y)}`;
}

/** Stable React keys for points: derived from content, not position, so an
 *  update that prepends a row doesn't restart every running animation.
 *  Duplicates get a #n suffix. */
export function threatPointKeys(points: ReadonlyArray<Pick<ThreatPoint, 'ip' | 'x' | 'y'>>): string[] {
  const seen = new Map<string, number>();
  return points.map((p) => {
    const base = `${p.ip}@${fmt(p.x * 360)},${fmt(p.y * 180)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}#${n}` : base;
  });
}

/** Small deterministic hash → animation delay fraction (0..1), so dots pulse
 *  out of step and a given dot keeps its phase across re-renders. */
export function animationPhase(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

export interface ThreatLine {
  key: string;
  d: string;
  phase: number;
}

/** Attack lines to draw: no home → none. Takes the first rows of the list
 *  (feeds list the most recent first), one line per distinct source location,
 *  capped at `cap`. */
export function selectThreatLines(
  points: ReadonlyArray<Pick<ThreatPoint, 'x' | 'y'>>,
  home: { x: number; y: number } | undefined,
  cap = THREAT_MAP_MAX_LINES,
): ThreatLine[] {
  if (!home || cap < 1) return [];
  const to = toSvgPoint(home);
  const out: ThreatLine[] = [];
  const seen = new Set<string>();
  for (const p of points) {
    if (out.length >= cap) break;
    const from = toSvgPoint(p);
    const key = `${fmt(from.x)},${fmt(from.y)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const d = arcPath(from, to);
    if (d) out.push({ key, d, phase: animationPhase(key) });
  }
  return out;
}
