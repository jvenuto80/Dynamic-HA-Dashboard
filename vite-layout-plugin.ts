import type { Plugin, ViteDevServer } from 'vite';
import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { createHash } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { lookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { isIP } from 'node:net';

/**
 * SSRF guard for the /fetch-json proxy. The proxy is meant for the user's own
 * LAN services, so private ranges (10/8, 172.16–31, 192.168, ULA v6) stay
 * allowed — but loopback, link-local/cloud-metadata, the unspecified address,
 * and the Supervisor/hassio internal network (172.30.32.0/23) must never be
 * reachable through an unauthenticated proxy from inside the HA network.
 */
function isBlockedIp(addr: string): boolean {
  let ip = addr.toLowerCase();
  if (isIP(ip) === 6) {
    ip = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
    if (ip.startsWith('::ffff:')) {
      const [high, low] = ip.slice(7).split(':').map((part) => parseInt(part, 16));
      ip = [high >>> 8, high & 255, low >>> 8, low & 255].join('.');
    }
  }

  if (isIP(ip) === 4) {
    const [a, b, c] = ip.split('.').map(Number);
    if (a === 0) return true; // 0.0.0.0/8 "this host"
    if (a === 127) return true; // loopback
    if (a === 169 && b === 254) return true; // link-local + cloud metadata
    if (a === 172 && b === 30 && (c === 32 || c === 33)) return true; // hassio 172.30.32.0/23
    return false;
  }

  if (isIP(ip) !== 6) return true;
  if (ip === '::1' || ip === '::') return true; // loopback / unspecified
  if ((parseInt(ip.split(':')[0], 16) & 0xffc0) === 0xfe80) return true; // link-local
  // ULA (fc00::/7) is intentionally allowed — LAN IPv6 uses it.
  return false;
}

/** Resolve a hostname and retain only fully checked address sets, or return
 *  null if blocked/unresolvable. Literal 'supervisor'/'localhost' are
 *  rejected outright. */
async function resolveAllowedHost(hostname: string): Promise<LookupAddress[] | null> {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'supervisor' || host === 'localhost') return null;
  const family = isIP(host);
  if (family) return isBlockedIp(host) ? null : [{ address: host, family }];
  try {
    const results = await lookup(host, { all: true });
    return results.length === 0 || results.some((result) => isBlockedIp(result.address)) ? null : results;
  } catch {
    return null; // unresolvable — don't proxy
  }
}

function fetchProxyJson(target: URL, addresses: LookupAddress[], headers: Record<string, string>, signal: AbortSignal) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const request = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const upstream = request(target, {
      headers,
      signal,
      lookup: (_hostname, options, callback) => {
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
    }, (response) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      response.on('error', reject);
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > PROXY_MAX_BYTES) {
          response.destroy(new Error('upstream response too large'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({ status: response.statusCode ?? 502, text: Buffer.concat(chunks).toString('utf8') }));
    });
    upstream.on('error', reject);
    upstream.end();
  });
}

function headerValue(req: IncomingMessage, name: string): string {
  const h = req.headers[name];
  return (Array.isArray(h) ? h[0] : h ?? '').trim();
}

/** The Home Assistant user id the Supervisor injects on ingress-proxied
 *  requests. Empty when the request didn't arrive through ingress (e.g. the
 *  optional direct host port), which we treat as unauthenticated. */
function ingressUserId(req: IncomingMessage): string {
  const address = req.socket?.remoteAddress;
  if (address !== '172.30.32.2' && address !== '::ffff:172.30.32.2') return '';
  return headerValue(req, 'x-remote-user-id');
}

/** Loopback requests come from inside the container itself (local dev/preview),
 *  never from ingress or the published port — safe to treat as trusted so
 *  `npm run dev` keeps working without ingress headers. */
function isLoopback(req: IncomingMessage): boolean {
  const a = req.socket?.remoteAddress ?? '';
  return a === '::1' || a === '::ffff:127.0.0.1' || a.startsWith('127.');
}

/** Refuse obvious cross-site writes (CSRF). Modern browsers send
 *  Sec-Fetch-Site; when it's present and not same-origin we reject. Absent
 *  (older webviews) → allowed, so a legitimate kiosk is never broken. */
function isCrossSiteWrite(req: IncomingMessage): boolean {
  const site = headerValue(req, 'sec-fetch-site').toLowerCase();
  return site !== '' && site !== 'same-origin' && site !== 'none';
}

// Where the shared layout JSON lives. Override with LAYOUT_FILE so the HA
// add-on can point it at the persistent /data volume.
const LAYOUT_FILE = process.env.LAYOUT_FILE
  ? resolve(process.env.LAYOUT_FILE)
  : resolve(process.cwd(), 'layouts.json');
// Optional shared connection (URL + token) for the opt-in "remember connection
// on the server" feature. Override with CONNECTION_FILE (add-on → /data).
const CONNECTION_FILE = process.env.CONNECTION_FILE
  ? resolve(process.env.CONNECTION_FILE)
  : resolve(process.cwd(), 'connection.json');
// Shared (non-credential) app settings synced across devices (issue #8).
// Override with SETTINGS_FILE (add-on → /data).
const SETTINGS_FILE = process.env.SETTINGS_FILE
  ? resolve(process.env.SETTINGS_FILE)
  : resolve(process.cwd(), 'settings.json');
// Opt-in (add-on option `share_connection_on_lan`): also serve the stored
// connection over the direct host port, without the ingress-auth gate, so LAN
// kiosks at http://<ha-ip>:3000 auto-adopt the shared token seamlessly. This
// exposes the HA token to anyone on that network — only enable it on a trusted
// LAN. Off by default; the token stays ingress-only unless this is set.
const ALLOW_LAN_CONNECTION = process.env.ALLOW_LAN_CONNECTION === '1';
const ROUTE = '/layout';
const CONNECTION_ROUTE = '/connection';
const SETTINGS_ROUTE = '/settings';
const PROXY_ROUTE = '/fetch-json';
const MAX_BYTES = 512 * 1024;
const PROXY_MAX_BYTES = 256 * 1024;

type JsonObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Read the stored settings; a missing, empty, or malformed file is `{}`. */
async function readSettingsObject(file: string): Promise<JsonObject> {
  try {
    const parsed: unknown = JSON.parse(await readFile(file, 'utf8'));
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Write via a temp file in the same directory, then rename into place, so a
 *  crash mid-write never leaves a truncated settings/layout file behind. */
async function writeFileAtomic(file: string, data: string): Promise<void> {
  const tmp = join(dirname(file), `.${basename(file)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  try {
    await writeFile(tmp, data, 'utf8');
    await rename(tmp, file);
  } catch (err) {
    await unlink(tmp).catch(() => {});
    throw err;
  }
}

/** Shallow-merge `patch` into `base`. A key whose value is null is deleted;
 *  keys absent from `patch` are kept unchanged. */
function mergeSettings(base: JsonObject, patch: JsonObject): JsonObject {
  const merged: JsonObject = { ...base, ...patch };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete merged[key];
  }
  return merged;
}

// Serialize settings read-modify-write cycles so concurrent saves can't lose
// each other's keys.
let settingsQueue: Promise<unknown> = Promise.resolve();
function withSettingsLock<T>(task: () => Promise<T>): Promise<T> {
  const run = settingsQueue.then(task, task);
  settingsQueue = run.catch(() => {});
  return run;
}

// ── Layout revisions (optimistic concurrency) ──
// Clients load /layout once and every edit POSTs the whole layout, so a tab or
// wall tablet that loaded before another client changed the layout used to
// silently overwrite the newer file on its next edit. The revision is a strong
// ETag derived from the file contents (no separate storage); writers send it
// back in If-Match and a stale one gets 409 instead of clobbering the file.

/** sha256 hex of the layout file contents. A missing and an empty file share
 *  one fixed revision (the hash of zero bytes). */
export function layoutRevision(contents: string | null | undefined): string {
  return createHash('sha256').update(contents ?? '', 'utf8').digest('hex');
}

async function readLayoutContents(file: string): Promise<string> {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return '';
  }
}

/** RFC 9110 If-Match check: `*` or any listed (strong) entity tag matching the
 *  current revision passes. Weak tags (W/"…") never match a strong ETag. */
function ifMatchSatisfied(header: string, current: string): boolean {
  return header
    .split(',')
    .map((tag) => tag.trim())
    .some((tag) => tag === '*' || tag === `"${current}"` || tag === current);
}

// Serialize layout read-check-write cycles so two writers holding the same
// revision can't both pass the If-Match check (exactly one wins).
let layoutQueue: Promise<unknown> = Promise.resolve();
function withLayoutLock<T>(task: () => Promise<T>): Promise<T> {
  const run = layoutQueue.then(task, task);
  layoutQueue = run.catch(() => {});
  return run;
}

type LayoutWriteResult = { ok: true; revision: string } | { ok: false; revision: string };

/** Replace the layout file (atomically) unless If-Match names a stale revision. */
function writeLayout(file: string, data: string, ifMatch: string): Promise<LayoutWriteResult> {
  return withLayoutLock(async () => {
    const current = layoutRevision(await readLayoutContents(file));
    if (ifMatch && !ifMatchSatisfied(ifMatch, current)) return { ok: false, revision: current };
    await writeFileAtomic(file, data);
    return { ok: true, revision: layoutRevision(data) };
  });
}

/** Run a revision-checked layout write and send the 200/409/500 response. */
async function sendLayoutWrite(req: IncomingMessage, res: ServerResponse, file: string, data: string): Promise<void> {
  const ifMatch = headerValue(req, 'if-match');
  if (!ifMatch) {
    // Backward compatible, but unversioned writes can overwrite newer changes.
    console.info(`[layout] unversioned ${req.method} /layout (no If-Match)`);
  }
  res.setHeader('Content-Type', 'application/json');
  try {
    const result = await writeLayout(file, data, ifMatch);
    res.setHeader('ETag', `"${result.revision}"`);
    if (!result.ok) {
      res.statusCode = 409;
      res.end(JSON.stringify({ error: 'layout changed', revision: result.revision }));
      return;
    }
    res.end(JSON.stringify({ ok: true, revision: result.revision }));
  } catch {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'failed to save layout' }));
  }
}

/**
 * Tiny dev/preview middleware that lets the dashboard read and write its
 * custom layout to a JSON file in the project root (shared across devices).
 *   GET  /layout  -> 200 { ...layout } | 204 (no saved layout yet)
 *                    Always carries `ETag: "<revision>"` (sha256 hex of the
 *                    file contents; missing/empty file = hash of zero bytes).
 *   POST|PUT /layout -> 200 { ok: true, revision } (body is the layout JSON)
 *                    | 400 (invalid JSON)
 *                    | 409 { error: 'layout changed', revision } (stale If-Match)
 *   DELETE /layout -> 200 { ok: true, revision } (reset to defaults) | 409
 *   Writes are optimistic-concurrency checked: send `If-Match: "<revision>"`
 *   from the last GET/save; on mismatch the file is NOT modified and the
 *   response carries the current revision (re-GET, reapply, retry). If-Match
 *   is optional for backward compatibility: writes without it are accepted
 *   (and logged as unversioned). Successful writes return the new ETag. The
 *   layout file is replaced atomically (temp file + rename) under a lock.
 *
 * It also exposes an opt-in shared connection so new devices can auto-connect.
 * This route stores/returns the HA token, so it is gated behind an ingress-
 * authenticated Home Assistant user (the Supervisor's X-Remote-User-Id header);
 * requests over the optional direct host port are refused:
 *   GET  /connection  -> 200 { haUrl, haToken } | 204 (not stored) | 401
 *   POST /connection  -> 200 { ok: true } | 401
 *   DELETE /connection -> 200 { ok: true } | 401
 *
 * And the shared (non-credential) app settings, synced across devices (#8):
 *   GET  /settings  -> 200 { ...settings } | 204 (none stored)
 *   POST|PUT /settings -> 200 { ok: true } | 400 (body not a JSON object)
 *     The body is a partial update: its top-level keys are shallow-merged into
 *     the stored settings object. Keys omitted from the body are kept; a key
 *     set to null is deleted. (/layout and /connection replace the whole file.)
 *   DELETE /settings -> 200 { ok: true }
 */
export function layoutApi(): Plugin {
  const handler = (server: ViteDevServer) => {
    // Prevent kiosks/browsers from caching the HTML entry point. index.html
    // references content-hashed assets, so a stale cached index.html keeps the
    // old bundle alive after an add-on update. The hashed JS/CSS stay cacheable.
    server.middlewares.use((req, res, next) => {
      const accept = req.headers.accept || '';
      const path = (req.url || '').split('?')[0];
      const isDocument =
        accept.includes('text/html') || path === '/' || path.endsWith('.html');
      if (isDocument) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
      next();
    });

    // Server-side JSON fetch proxy. Lets the dashboard pull data from a
    // user-configured HTTP API (e.g. a Speedtest-Tracker container) without
    // tripping browser CORS. The browser POSTs { url, token? }; the server
    // fetches it and streams back the JSON. Only http/https, size-capped, with
    // a short timeout. Intended for the user's own LAN services.
    server.middlewares.use(async (req, res, next) => {
      const path = (req.url || '').split('?')[0];
      if (path !== PROXY_ROUTE) return next();
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'method not allowed' }));
        return;
      }
      if (isCrossSiteWrite(req)) {
        res.statusCode = 403;
        res.end(JSON.stringify({ error: 'cross-site request blocked' }));
        return;
      }
      let body = '';
      let tooBig = false;
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 8 * 1024) {
          tooBig = true;
          req.destroy();
        }
      });
      req.on('end', async () => {
        if (tooBig) {
          res.statusCode = 413;
          res.end(JSON.stringify({ error: 'request too large' }));
          return;
        }
        let target = '';
        let token = '';
        try {
          const parsed = JSON.parse(body || '{}');
          target = String(parsed.url || '');
          token = String(parsed.token || '');
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'invalid JSON body' }));
          return;
        }
        let parsedUrl: URL;
        try {
          parsedUrl = new URL(target);
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'invalid url' }));
          return;
        }
        if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'only http/https allowed' }));
          return;
        }
        // SSRF guard: never let this unauthenticated proxy reach loopback,
        // link-local/metadata, or the Supervisor/hassio internal network.
        const addresses = await resolveAllowedHost(parsedUrl.hostname);
        if (!addresses) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: 'target host not allowed' }));
          return;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const headers: Record<string, string> = { Accept: 'application/json' };
          if (token) headers.Authorization = `Bearer ${token}`;
          const upstream = await fetchProxyJson(parsedUrl, addresses, headers, controller.signal);
          const { text } = upstream;
          const ok = upstream.status >= 200 && upstream.status < 300;
          res.statusCode = ok ? 200 : 502;
          res.setHeader('Content-Type', 'application/json');
          // Pass the body through verbatim; the client extracts via JSON path.
          res.end(ok ? text : JSON.stringify({ error: `upstream ${upstream.status}`, body: text.slice(0, 500) }));
        } catch (err) {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: 'fetch failed', detail: String(err).slice(0, 200) }));
        } finally {
          clearTimeout(timer);
        }
      });
    });

    server.middlewares.use(async (req, res, next) => {
      const url = (req.url || '').split('?')[0];
      const file =
        url === ROUTE
          ? LAYOUT_FILE
          : url === CONNECTION_ROUTE
            ? CONNECTION_FILE
            : url === SETTINGS_ROUTE
              ? SETTINGS_FILE
              : null;
      if (!file) return next();

      // Block cross-site (CSRF) attempts before any state change.
      const method = req.method || 'GET';
      if ((method === 'POST' || method === 'PUT' || method === 'DELETE') && isCrossSiteWrite(req)) {
        res.statusCode = 403;
        res.end(JSON.stringify({ error: 'cross-site request blocked' }));
        return;
      }

      // The connection route stores/serves the HA token: gate it behind an
      // ingress-authenticated Home Assistant user and never cache it. Requests
      // that didn't come through ingress (e.g. the optional direct host port)
      // carry no user header and are refused — the token stays ingress-only,
      // UNLESS the operator opted into LAN sharing (`share_connection_on_lan`)
      // to let direct-port kiosks auto-adopt the connection on a trusted LAN.
      if (url === CONNECTION_ROUTE) {
        res.setHeader('Cache-Control', 'no-store');
        if (!ALLOW_LAN_CONNECTION && !isLoopback(req) && !ingressUserId(req)) {
          res.statusCode = 401;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'authentication required' }));
          return;
        }
      }

      if (req.method === 'GET' && url === ROUTE) {
        let data: string | null = null;
        try {
          data = await readFile(file, 'utf8');
        } catch {
          data = null;
        }
        res.setHeader('ETag', `"${layoutRevision(data)}"`);
        if (data === null) {
          res.statusCode = 204;
          res.end();
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(data);
        return;
      }

      if (req.method === 'GET') {
        try {
          const data = await readFile(file, 'utf8');
          res.setHeader('Content-Type', 'application/json');
          res.end(data);
        } catch {
          res.statusCode = 204;
          res.end();
        }
        return;
      }

      if (req.method === 'POST' || req.method === 'PUT') {
        let body = '';
        let tooBig = false;
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > MAX_BYTES) {
            tooBig = true;
            req.destroy();
          }
        });
        req.on('end', async () => {
          if (tooBig) {
            res.statusCode = 413;
            res.end(JSON.stringify({ error: 'payload too large' }));
            return;
          }
          if (file === SETTINGS_FILE) {
            // Settings are merged server-side, never replaced: a client that
            // saves one key (or never fetched first) must not wipe the rest.
            // Top-level keys in the body overwrite stored ones, omitted keys
            // are kept, and a key sent as JSON null is deleted.
            let patch: unknown;
            try {
              patch = JSON.parse(body);
            } catch {
              patch = undefined;
            }
            if (!isPlainObject(patch)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'invalid JSON body: expected an object' }));
              return;
            }
            try {
              await withSettingsLock(async () => {
                const merged = mergeSettings(await readSettingsObject(file), patch as JsonObject);
                await writeFileAtomic(file, JSON.stringify(merged, null, 2));
              });
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: true }));
            } catch {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: 'failed to save settings' }));
            }
            return;
          }
          if (url === ROUTE) {
            let data: string;
            try {
              data = JSON.stringify(JSON.parse(body), null, 2); // validate it's JSON
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'invalid JSON' }));
              return;
            }
            await sendLayoutWrite(req, res, file, data);
            return;
          }
          try {
            const parsed = JSON.parse(body); // validate it's JSON
            await writeFile(file, JSON.stringify(parsed, null, 2), 'utf8');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'invalid JSON' }));
          }
        });
        return;
      }

      if (req.method === 'DELETE' && url === ROUTE) {
        await sendLayoutWrite(req, res, file, '');
        return;
      }

      if (req.method === 'DELETE') {
        try {
          await writeFile(file, '', 'utf8');
        } catch {
          /* ignore */
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      next();
    });
  };

  return {
    name: 'ha-dashboard-layout-api',
    configureServer: handler,
    configurePreviewServer: handler as Plugin['configurePreviewServer'],
  };
}
