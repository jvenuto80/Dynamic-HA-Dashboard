// Runtime app settings, persisted in localStorage. Connection values fall back
// to Vite env vars / defaults when not set so the app still works out of the box.

export type ThemeId = 'midnight' | 'slate' | 'black' | 'light';

export interface AppSettings {
  haUrl: string;
  haToken: string;
  theme: ThemeId;
  accent: string; // hex color used as the primary accent
  ambientEffects: boolean; // weather backdrop (rain/snow particles, lightning)
  compactSections: boolean; // flow sections into a masonry so short ones sit side-by-side (less wasted vertical space)
  rememberOnServer: boolean; // opt-in: store connection (URL + token) on the server so new devices auto-connect
  weatherEntity: string; // header weather entity; '' = auto-discover the first weather.* entity
  dateFormat: import('./lib/format').DateFormatId; // how timestamps render (browser timezone)
  durationStyle: import('./lib/format').DurationStyle; // how durations/uptime render
  screensaverMinutes: number; // idle minutes before the screensaver shows; 0 = off
  nowPlayingTakeover: boolean; // tap on a playing media tile opens the full-bleed lock screen (off = the detail flyout, as before)
  calendarChip: boolean; // at-a-glance calendar chip showing the next event (when any calendar.* exists)
  calendarEntities: string[]; // which calendar.* entities feed the agenda; [] = all discovered
  screensaverShortcut: string; // page (view id) the screensaver's shortcut button opens; '' = no button
  syncSettings: boolean; // sync shared preferences across devices via the add-on server (issue #8)
  statusDots: boolean; // quiet per-tile dots that pulse once when a value changes (issue #15)
  smartGrouping: boolean; // auto-collapse idle sections into a summary bar, expand on activity/tap (issue #16)
  sceneWash: import('./lib/sceneWash').SceneWashStyle; // full-screen color wash on scene activation (issue #17)
  pullToRefresh: boolean; // touch drag-down from the top reloads the app via an elastic indicator (issue #21)
  assistButton: boolean; // floating mic button that opens the HA Assist flyout (issue #19)
  /** Ordered people shown first in the header and glance strip. Empty = discover every person.*. */
  people?: { entity_id: string; name?: string }[];
}

const STORAGE_KEY = 'ha-dashboard-settings';

export const DEFAULT_ACCENT = '#ff6b35';

const ENV_URL = (import.meta.env.VITE_HA_URL as string) || 'http://homeassistant.local:8123';
const ENV_TOKEN = (import.meta.env.VITE_HA_TOKEN as string) || '';

export const THEMES: { id: ThemeId; name: string }[] = [
  { id: 'midnight', name: 'Midnight' },
  { id: 'slate', name: 'Slate' },
  { id: 'black', name: 'OLED Black' },
  { id: 'light', name: 'Light' },
];

export const ACCENT_SWATCHES = [
  '#ff6b35', // orange (default)
  '#3b82f6', // blue
  '#06b6d4', // cyan
  '#10b981', // green
  '#a855f7', // purple
  '#ec4899', // pink
  '#f59e0b', // amber
  '#ef4444', // red
];

const DEFAULTS: AppSettings = {
  haUrl: '',
  haToken: '',
  theme: 'midnight',
  accent: DEFAULT_ACCENT,
  ambientEffects: true,
  compactSections: true,
  rememberOnServer: false,
  weatherEntity: '',
  dateFormat: 'mdy12',
  durationStyle: 'compact',
  screensaverMinutes: 0,
  nowPlayingTakeover: true,
  calendarChip: true,
  calendarEntities: [],
  screensaverShortcut: '',
  syncSettings: true,
  statusDots: true,
  smartGrouping: false,
  sceneWash: 'burst',
  pullToRefresh: true,
  assistButton: true,
  // people: left undefined so an unsynced device never overwrites the shared list.
};

let cache: AppSettings | null = null;

export function getSettings(): AppSettings {
  if (cache) return cache;
  let loaded: AppSettings;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    loaded = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    loaded = { ...DEFAULTS };
  }
  cache = loaded;
  return loaded;
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...getSettings(), ...patch };
  cache = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota / privacy-mode failures */
  }
  applyTheme(next);
  return next;
}

/** The display preferences that travel inside an exported layout backup so a
 *  restore reproduces the *look* of the dashboard (theme, accent, weather
 *  source, ambient/compact toggles, date & duration formats) — not just the
 *  tiles. Deliberately EXCLUDES the connection (`haUrl`/`haToken`) and the
 *  server-share opt-in: those are credentials/device-specific and must never
 *  be written into a file the user may share or move between machines. */
export type ExportableSettings = Pick<
  AppSettings,
  | 'theme'
  | 'accent'
  | 'ambientEffects'
  | 'compactSections'
  | 'weatherEntity'
  | 'dateFormat'
  | 'durationStyle'
  | 'screensaverMinutes'
  | 'nowPlayingTakeover'
  | 'calendarChip'
  | 'calendarEntities'
  | 'screensaverShortcut'
  | 'statusDots'
  | 'smartGrouping'
  | 'sceneWash'
  | 'pullToRefresh'
  | 'assistButton'
>;

const EXPORTABLE_KEYS: (keyof ExportableSettings)[] = [
  'theme',
  'accent',
  'ambientEffects',
  'compactSections',
  'weatherEntity',
  'dateFormat',
  'durationStyle',
  'screensaverMinutes',
  'nowPlayingTakeover',
  'calendarChip',
  'calendarEntities',
  'screensaverShortcut',
  'statusDots',
  'smartGrouping',
  'sceneWash',
  'pullToRefresh',
  'assistButton',
];

/** Snapshot the appearance preferences for inclusion in a backup file. */
export function getExportableSettings(): ExportableSettings {
  const s = getSettings();
  return {
    theme: s.theme,
    accent: s.accent,
    ambientEffects: s.ambientEffects,
    compactSections: s.compactSections,
    weatherEntity: s.weatherEntity,
    dateFormat: s.dateFormat,
    durationStyle: s.durationStyle,
    screensaverMinutes: s.screensaverMinutes,
    nowPlayingTakeover: s.nowPlayingTakeover,
    calendarChip: s.calendarChip,
    calendarEntities: s.calendarEntities,
    screensaverShortcut: s.screensaverShortcut,
    statusDots: s.statusDots,
    smartGrouping: s.smartGrouping,
    sceneWash: s.sceneWash,
    pullToRefresh: s.pullToRefresh,
    assistButton: s.assistButton,
  };
}

/** Apply appearance preferences carried in an imported backup. Only the known,
 *  non-credential keys are honored; anything else (incl. a stray haUrl/haToken)
 *  is ignored. Returns the keys that were applied. */
export function applyImportedSettings(raw: unknown): (keyof ExportableSettings)[] {
  if (!raw || typeof raw !== 'object') return [];
  const src = raw as Record<string, unknown>;
  const patch: Partial<AppSettings> = {};
  const applied: (keyof ExportableSettings)[] = [];
  for (const k of EXPORTABLE_KEYS) {
    if (k in src && src[k] !== undefined) {
      (patch as Record<string, unknown>)[k] = src[k];
      applied.push(k);
    }
  }
  if (applied.length) saveSettings(patch);
  return applied;
}

/**
 * True when Glance is being served from *inside* Home Assistant — i.e. its
 * sidebar panel, proxied through Ingress (the path contains
 * `/api/hassio_ingress/<token>/`). In that case Home Assistant itself is
 * reachable at the very same origin the page was loaded from.
 */
export function isServedByHomeAssistant(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.location.pathname.includes('/api/hassio_ingress/')
  );
}

/**
 * Effective Home Assistant base URL.
 *
 * When Glance runs behind Ingress we connect to the page's own origin instead
 * of any saved/explicit URL. That single rule makes remote access work with no
 * extra setup:
 *   • the WebSocket (and the camera/image proxy URLs) inherit the page's
 *     scheme, so an HTTPS page yields `wss://` — the browser never blocks it as
 *     insecure mixed content (the cause of the "insecure websocket" error when
 *     reaching HA through Nabu Casa / a reverse proxy);
 *   • every request is proxied by Home Assistant itself, so Glance never has to
 *     be exposed to the internet on its own.
 * Outside Ingress (a LAN kiosk on the direct port, or local dev) we keep using
 * the explicitly configured URL → env default.
 */
export function getHaUrl(): string {
  if (isServedByHomeAssistant()) return window.location.origin;
  return getSettings().haUrl || ENV_URL;
}

/** Effective long-lived access token: saved setting → env var → empty. */
export function getHaToken(): string {
  return getSettings().haToken || ENV_TOKEN;
}

// ── Opt-in shared connection (stored on the server, shared across devices) ──

// Resolve the API relative to the app's base path so it works behind HA Ingress
// (served under /api/hassio_ingress/<token>/) as well as at the root.
const CONNECTION_ENDPOINT = `${import.meta.env.BASE_URL}connection`.replace(/\/\/+/g, '/');

interface ServerConnection {
  haUrl: string;
  haToken: string;
}

/** Read the shared connection from the server, or null if none is stored. */
export async function fetchServerConnection(): Promise<ServerConnection | null> {
  try {
    const res = await fetch(CONNECTION_ENDPOINT);
    if (!res.ok || res.status === 204) return null;
    const data = (await res.json()) as Partial<ServerConnection>;
    // Require BOTH a URL and a token — an incomplete entry would make a device
    // adopt a connection it can't use (e.g. empty URL → unreachable default host).
    if (
      data &&
      typeof data.haUrl === 'string' &&
      data.haUrl &&
      typeof data.haToken === 'string' &&
      data.haToken
    ) {
      return { haUrl: data.haUrl, haToken: data.haToken };
    }
  } catch {
    /* server connection is optional */
  }
  return null;
}

/** Store the shared connection on the server (opt-in). */
export async function saveServerConnection(haUrl: string, haToken: string): Promise<void> {
  // Never store an incomplete connection — it would poison other devices.
  if (!haUrl || !haToken) return;
  try {
    await fetch(CONNECTION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ haUrl, haToken }),
    });
  } catch {
    /* ignore */
  }
}

/** Remove the shared connection from the server. */
export async function clearServerConnection(): Promise<void> {
  try {
    await fetch(CONNECTION_ENDPOINT, { method: 'DELETE' });
  } catch {
    /* ignore */
  }
}

/**
 * On startup, if this browser doesn't already have a complete connection of its
 * own (URL + token) but the server has a shared one stored, adopt it so the
 * device auto-connects. Returns true if a server connection was applied.
 */
export async function hydrateConnectionFromServer(): Promise<boolean> {
  // "Complete" means both a URL and a token (from settings or env). A device
  // missing either (e.g. a tablet with a token but no URL) should adopt the
  // shared connection rather than fall back to an unreachable default host.
  if (getHaUrl() && getHaToken()) return false;
  const server = await fetchServerConnection();
  if (!server) return false;
  const local = getSettings();
  cache = { ...local, haUrl: server.haUrl, haToken: server.haToken, rememberOnServer: true };
  return true;
}

// ── Shared settings sync (issue #8) ──
// The preferences below sync across devices through the add-on server
// (`/settings` → /data/settings.json, which lives inside Home Assistant and is
// included in HA backups). Deliberately excluded:
//   • credentials (haUrl/haToken) — never leave this device's localStorage;
//   • screensaverMinutes — per-device by design (a wall tablet wants the
//     screensaver, a desktop browser doesn't);
//   • syncSettings itself — each device opts in/out on its own.
const SYNCED_KEYS: (keyof ExportableSettings)[] = [
  'theme',
  'accent',
  'ambientEffects',
  'compactSections',
  'weatherEntity',
  'dateFormat',
  'durationStyle',
  'screensaverShortcut',
];

const SETTINGS_ENDPOINT = `${import.meta.env.BASE_URL}settings`.replace(/\/\/+/g, '/');

const SYNCED_EXTRA: (keyof AppSettings)[] = ['nowPlayingTakeover', 'calendarChip', 'calendarEntities', 'statusDots', 'smartGrouping', 'sceneWash', 'pullToRefresh', 'assistButton', 'people'];

/** The last settings object read from the server (used to preserve unknown keys). */
let serverSettingsSeen: Record<string, unknown> | null = null;

/**
 * Body for POST /settings: everything already on the server, overlaid with
 * this device's synced keys. Unknown keys survive; known keys take the local
 * value. Pure so it can be unit-tested.
 */
export function mergeSettingsForPush(
  server: Record<string, unknown> | null | undefined,
  synced: Record<string, unknown>,
): Record<string, unknown> {
  const base = server && typeof server === 'object' && !Array.isArray(server) ? server : {};
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(synced)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function syncedSubset(s: AppSettings): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of [...SYNCED_KEYS, ...SYNCED_EXTRA]) out[k] = s[k];
  return out;
}

/** Push the shared preferences to the server (no-op when sync is off or the
 *  endpoint isn't there, e.g. a static deploy). */
export async function pushSettingsToServer(): Promise<void> {
  const s = getSettings();
  if (!s.syncSettings) return;
  try {
    // Keep keys this version doesn't know about (written by a newer version or
    // by hand), so saving from one device never drops another's settings.
    let server: unknown = null;
    try {
      const res = await fetch(SETTINGS_ENDPOINT);
      if (res.ok && res.status !== 204) server = await res.json();
    } catch {
      /* fall back to what this device last saw */
    }
    if (server && typeof server === 'object') serverSettingsSeen = server as Record<string, unknown>;
    await fetch(SETTINGS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mergeSettingsForPush(serverSettingsSeen, syncedSubset(s))),
    });
  } catch {
    /* sync is best-effort */
  }
}

/**
 * On startup, adopt the server's shared preferences (when sync is on). The
 * server copy wins for synced keys — it's the cross-device source of truth —
 * and the merged result is persisted locally so the device renders right even
 * if the server is unreachable next boot. Returns true when anything applied.
 */
export async function hydrateSettingsFromServer(): Promise<boolean> {
  if (!getSettings().syncSettings) return false;
  try {
    const res = await fetch(SETTINGS_ENDPOINT);
    if (!res.ok || res.status === 204) return false;
    const data = (await res.json()) as Record<string, unknown>;
    if (!data || typeof data !== 'object') return false;
    serverSettingsSeen = data;
    const patch: Partial<AppSettings> = {};
    let any = false;
    for (const k of [...SYNCED_KEYS, ...SYNCED_EXTRA]) {
      if (k in data && data[k] !== undefined) {
        (patch as Record<string, unknown>)[k] = data[k];
        any = true;
      }
    }
    if (any) saveSettings(patch);
    return any;
  } catch {
    return false;
  }
}

/** Apply theme + accent to the document root via data attribute and CSS vars. */
export function applyTheme(s: AppSettings = getSettings()): void {
  const root = document.documentElement;
  root.setAttribute('data-theme', s.theme);
  root.style.setProperty('--accent-orange', s.accent);
  root.style.setProperty('--accent-primary', s.accent);
  root.style.setProperty('--accent-rgb', hexToRgbTriplet(s.accent));
  root.style.setProperty('--accent-glow', hexToRgba(s.accent, 0.15));
  root.style.setProperty('--accent-soft', hexToRgba(s.accent, 0.15));
}

function hexToRgbTriplet(hex: string): string {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
