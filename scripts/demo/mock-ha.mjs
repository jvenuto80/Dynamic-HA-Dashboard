// In-browser mock of the Home Assistant WebSocket + HTTP API for demo captures.
// Playwright intercepts the (non-existent) demo HA URL, so nothing ever talks
// to a real Home Assistant. Only generic demo data from demo-states.mjs is shown.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { DEMO_AREAS, DEMO_ENTITY_AREAS, DEMO_HA_URL, DEMO_TOKEN, demoStates, demoTimers } from './demo-states.mjs';
import { demoLayout, demoSettings } from './demo-layout.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const HA_VERSION = '2026.11.0';

// ── Generated artwork (SVG, no photos) ──────────────────────────────────────

function hash(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** A calm, abstract "camera view": sky gradient, horizon, a few soft shapes. */
export function cameraSvg(id) {
  const h = hash(id);
  const hue = h % 360;
  const night = id.includes('backyard');
  const sky1 = night ? `hsl(${hue},35%,12%)` : `hsl(${(hue + 200) % 360},45%,72%)`;
  const sky2 = night ? `hsl(${hue},30%,22%)` : `hsl(${(hue + 180) % 360},35%,88%)`;
  const ground = night ? `hsl(${(hue + 90) % 360},20%,14%)` : `hsl(${(hue + 100) % 360},25%,42%)`;
  const shapes = Array.from({ length: 5 }, (_, i) => {
    const x = ((h >> (i * 3)) % 1400) + 100;
    const w = 120 + ((h >> (i * 2)) % 220);
    const y = 520 - ((h >> i) % 140);
    return `<rect x="${x}" y="${y}" width="${w}" height="${1080 - y}" rx="18" fill="hsla(${(hue + i * 40) % 360},20%,${night ? 18 : 55}%,0.75)"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient></defs>
<rect width="1920" height="1080" fill="url(#s)"/><rect y="640" width="1920" height="440" fill="${ground}"/>${shapes}
<text x="40" y="1040" font-family="Helvetica, Arial" font-size="34" fill="rgba(255,255,255,0.8)">DEMO · ${id.replace('camera.', '').replace(/_/g, ' ')}</text></svg>`;
}

/** A floor-plan-like vacuum map. */
export function vacuumMapSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
<rect width="800" height="600" fill="#0b1020"/>
<g fill="#1f3b63" stroke="#4f8cc9" stroke-width="4">
<rect x="80" y="80" width="320" height="220" rx="8"/><rect x="400" y="80" width="300" height="160" rx="8"/>
<rect x="80" y="300" width="220" height="220" rx="8"/><rect x="300" y="300" width="400" height="220" rx="8"/></g>
<path d="M120 120 L360 120 L360 260 L120 260 L120 140 L340 140 L340 240 L140 240" fill="none" stroke="#7dd3fc" stroke-width="3" opacity="0.6"/>
<circle cx="640" cy="460" r="14" fill="#22c55e"/></svg>`;
}

/** Abstract album art. */
export function albumSvg(id) {
  const h = hash(id);
  const a = h % 360;
  const b = (a + 140) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${a},70%,55%)"/><stop offset="1" stop-color="hsl(${b},65%,35%)"/></linearGradient></defs>
<rect width="600" height="600" fill="url(#g)"/><circle cx="300" cy="300" r="170" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="22"/>
<circle cx="300" cy="300" r="60" fill="rgba(255,255,255,0.25)"/></svg>`;
}

// ── History / forecast helpers ──────────────────────────────────────────────

function wave(base, amp, n, seed) {
  return Array.from({ length: n }, (_, i) => base + amp * Math.sin(i / 3 + seed) + amp * 0.4 * Math.sin(i / 1.3 + seed * 2));
}

function forecast() {
  const conds = ['partlycloudy', 'sunny', 'cloudy', 'rainy', 'sunny', 'partlycloudy', 'cloudy'];
  const d0 = new Date();
  d0.setHours(12, 0, 0, 0);
  return conds.map((condition, i) => ({
    datetime: new Date(d0.getTime() + i * 86400000).toISOString(),
    condition, temperature: 60 + ((i * 7) % 9), templow: 44 + ((i * 5) % 7), precipitation_probability: condition === 'rainy' ? 70 : 10,
  }));
}

// ── WebSocket protocol ──────────────────────────────────────────────────────

const toCompressed = (st) => {
  const out = {};
  const t = Date.now() / 1000 - 600;
  for (const [id, v] of Object.entries(st)) out[id] = { s: v.state, a: v.attributes, c: `ctx-${id}`, lc: t };
  return out;
};

function applyService(states, domain, service, data, target) {
  const ids = [].concat(target?.entity_id ?? data?.entity_id ?? []);
  const changed = {};
  const set = (id, state, attrs) => {
    if (!states[id]) return;
    states[id] = { state, attributes: { ...states[id].attributes, ...(attrs || {}) } };
    changed[id] = { '+': { s: state, a: states[id].attributes, lc: Date.now() / 1000 } };
  };
  for (const id of ids) {
    const cur = states[id]?.state;
    if (service === 'toggle') set(id, cur === 'on' ? 'off' : 'on', cur === 'on' ? {} : { brightness: states[id]?.attributes.brightness || 180 });
    else if (service === 'turn_on') set(id, domain === 'scene' ? 'scening' : 'on', data?.brightness ? { brightness: data.brightness } : data?.rgb_color ? { rgb_color: data.rgb_color } : {});
    else if (service === 'turn_off') set(id, 'off');
    else if (service === 'lock') set(id, 'locked');
    else if (service === 'unlock') set(id, 'unlocked');
    else if (service === 'open_cover') set(id, 'open');
    else if (service === 'close_cover') set(id, 'closed');
    else if (service === 'media_play_pause') set(id, cur === 'playing' ? 'paused' : 'playing');
    else if (service === 'volume_set') set(id, cur, { volume_level: data.volume_level });
  }
  return changed;
}

/**
 * Wire the demo Home Assistant into a Playwright BrowserContext.
 * Seeds the app's connection settings, routes HA HTTP, and emulates the
 * WebSocket API (auth, states, registries, history, services, Assist).
 */
export async function installDemoHA(context) {
  const states = demoStates();
  const subs = new Set();

  await context.addInitScript(({ url, token }) => {
    try {
      const key = 'ha-dashboard-settings';
      const cur = JSON.parse(localStorage.getItem(key) || '{}');
      localStorage.setItem(key, JSON.stringify({ ...cur, haUrl: url, haToken: token }));
    } catch { /* ignore */ }
  }, { url: DEMO_HA_URL, token: DEMO_TOKEN });

  await context.route(`${DEMO_HA_URL}/**`, async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    const svg = (body) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body });
    if (p.startsWith('/api/camera_proxy')) {
      const id = p.split('/').pop();
      return svg(id.endsWith('_map') ? vacuumMapSvg() : cameraSvg(id));
    }
    if (p.startsWith('/api/media_player_proxy') || p.startsWith('/api/image_proxy')) return svg(albumSvg(p));
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await context.routeWebSocket(/\/api\/websocket/, (ws) => {
    const send = (m) => ws.send(JSON.stringify(m));
    const result = (id, res = null) => send({ id, type: 'result', success: true, result: res });
    send({ type: 'auth_required', ha_version: HA_VERSION });
    ws.onMessage((raw) => {
      let msgs;
      try { msgs = JSON.parse(String(raw)); } catch { return; }
      for (const m of [].concat(msgs)) handle(m);
    });
    const handle = (m) => {
      const { id, type } = m;
      switch (type) {
        case 'auth': return send({ type: 'auth_ok', ha_version: HA_VERSION });
        case 'ping': return send({ id, type: 'pong' });
        case 'supported_features': return result(id);
        case 'subscribe_entities':
          result(id);
          subs.add((ev) => send({ id, type: 'event', event: ev }));
          return send({ id, type: 'event', event: { a: toCompressed(states) } });
        case 'subscribe_events': return result(id);
        case 'unsubscribe_events': return result(id);
        case 'get_states':
          return result(id, Object.entries(states).map(([entity_id, v]) => ({ entity_id, state: v.state, attributes: v.attributes, last_changed: new Date().toISOString(), last_updated: new Date().toISOString(), context: { id: 'c' } })));
        case 'get_config':
          return result(id, { location_name: 'Demo Home', unit_system: { temperature: '°F', length: 'mi' }, time_zone: 'America/Chicago', version: HA_VERSION, components: ['music_assistant', 'conversation'], language: 'en', state: 'RUNNING' });
        case 'get_services': return result(id, {});
        case 'get_panels': return result(id, {});
        case 'auth/current_user': return result(id, { id: 'demo', name: 'Demo', is_admin: true, is_owner: true });
        case 'auth/sign_path': return result(id, { path: `${m.path}?authSig=demo` });
        case 'config/area_registry/list':
          return result(id, DEMO_AREAS.map(([area_id, name, icon]) => ({ area_id, name, icon, aliases: [], floor_id: null, labels: [], picture: null })));
        case 'config/device_registry/list': return result(id, []);
        case 'config/entity_registry/list':
          return result(id, Object.keys(states).map((entity_id) => ({
            entity_id, area_id: DEMO_ENTITY_AREAS[entity_id] ?? null, device_id: null, disabled_by: null, hidden_by: null,
            platform: entity_id.startsWith('media_player.') && entity_id !== 'media_player.bedroom_tv' ? 'music_assistant' : 'demo', name: null, icon: null,
          })));
        case 'config/entity_registry/list_for_display':
          return result(id, { entity_categories: {}, entities: Object.keys(states).map((ei) => ({ ei, ai: DEMO_ENTITY_AREAS[ei] })) });
        case 'config_entries/get': return result(id, [{ entry_id: 'demo-ma', domain: 'music_assistant', title: 'Music Assistant', state: 'loaded' }]);
        case 'history/history_during_period': {
          const out = {};
          const now = Date.now() / 1000;
          for (const eid of m.entity_ids || []) {
            const base = parseFloat(states[eid]?.state);
            const b = Number.isFinite(base) ? base : 50;
            out[eid] = wave(b, Math.max(1, Math.abs(b) * 0.08), 48, hash(eid) % 7).map((v, i) => ({ s: String(+v.toFixed(1)), lu: now - (47 - i) * 1800, ...(m.no_attributes === false ? { a: { current_temperature: +v.toFixed(1) } } : {}) }));
          }
          return result(id, out);
        }
        case 'recorder/statistics_during_period': return result(id, {});
        case 'timer_list/item/subscribe':
        case 'timer_list/item/list': {
          const timers = demoTimers(m.entity_id);
          if (!timers) return send({ id, type: 'result', success: false, error: { code: 'not_found', message: 'Entity not found' } });
          if (type === 'timer_list/item/list') return result(id, { timers });
          result(id);
          return send({ id, type: 'event', event: { type: 'timers', timers } });
        }
        case 'conversation/process':
          return result(id, { conversation_id: 'demo', response: { response_type: 'action_done', language: 'en', speech: { plain: { speech: `It's ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.` } }, data: { targets: [], success: [], failed: [] } } });
        case 'call_service': {
          const { domain, service } = m;
          if (domain === 'weather' && service === 'get_forecasts') {
            const eid = [].concat(m.target?.entity_id ?? 'weather.forecast_home')[0];
            return result(id, { context: { id: 'c' }, response: { [eid]: { forecast: forecast() } } });
          }
          if (domain === 'calendar' && service === 'get_events') {
            const t = new Date(); t.setHours(19, 0, 0, 0);
            return result(id, { context: { id: 'c' }, response: { 'calendar.family': { events: [
              { start: t.toISOString(), end: new Date(t.getTime() + 7200000).toISOString(), summary: 'Book club' },
              { start: new Date(t.getTime() + 86400000 - 36000000).toISOString(), end: new Date(t.getTime() + 86400000 - 32400000).toISOString(), summary: 'Farmers market' },
            ] } } });
          }
          if (domain === 'music_assistant' && service === 'search') {
            const item = (n, a) => ({ name: n, uri: `demo://${n}`, artists: [{ name: a }], image: null, media_type: 'track' });
            return result(id, { context: { id: 'c' }, response: { tracks: [item('Sunset Boulevard', 'The Demo Band'), item('Paper Lanterns', 'Placeholder Trio'), item('Night Drive', 'Example Ensemble')], albums: [], artists: [], playlists: [], radio: [] } });
          }
          const changed = applyService(states, domain, service, m.service_data || {}, m.target);
          result(id, { context: { id: 'c' } });
          if (Object.keys(changed).length) for (const fn of subs) fn({ c: changed });
          return;
        }
        default:
          if (id != null) return result(id, null);
      }
    };
  });
}

// ── Demo dev server ─────────────────────────────────────────────────────────

function freePort() {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Start `vite` on a free port with temp layout/settings/connection files
 *  holding the demo data, so the repo's own files are never touched. */
export async function startDemoServer() {
  const dir = await mkdtemp(join(tmpdir(), 'glance-demo-'));
  const files = { LAYOUT_FILE: join(dir, 'layouts.json'), SETTINGS_FILE: join(dir, 'settings.json'), CONNECTION_FILE: join(dir, 'connection.json') };
  await writeFile(files.LAYOUT_FILE, JSON.stringify(demoLayout, null, 2));
  await writeFile(files.SETTINGS_FILE, JSON.stringify(demoSettings, null, 2));
  const port = await freePort();
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT, env: { ...process.env, ...files, VITE_HA_URL: '', VITE_HA_TOKEN: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = `http://127.0.0.1:${port}`;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('demo server did not start')), 30000);
    const onData = (d) => { if (String(d).includes(String(port))) { clearTimeout(timer); resolve(); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => reject(new Error(`vite exited ${code}`)));
  });
  return { url, stop: () => child.kill() };
}

/** For scripts: use the demo unless the caller explicitly opted into a live
 *  instance (GLANCE_CAPTURE_LIVE=1 + BASE_URL). Live captures can expose a
 *  real home — never commit them. */
export async function captureTarget() {
  if (process.env.GLANCE_CAPTURE_LIVE === '1' && process.env.BASE_URL) {
    console.warn('WARNING: capturing a LIVE instance. Do not commit these images; they can show real names, rooms and network details.');
    return { url: process.env.BASE_URL, live: true, stop: () => {} };
  }
  const srv = await startDemoServer();
  return { ...srv, live: false };
}

/** Prepare a browser context for capture (demo HA unless live). */
export async function prepareContext(context, target) {
  if (!target.live) await installDemoHA(context);
}
