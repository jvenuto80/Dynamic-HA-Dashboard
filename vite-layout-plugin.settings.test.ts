import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Uses real files in a temp directory (no fs mocks) to verify what actually
// lands on disk for /settings, /layout, and /connection writes.

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => unknown;

let dir: string;
let settingsFile: string;
let layoutFile: string;
let connectionFile: string;

async function send(path: string, method: string, rawBody?: string) {
  const { layoutApi } = await import('./vite-layout-plugin');
  const handlers: Middleware[] = [];
  const configure = layoutApi().configureServer as (server: ViteDevServer) => void;
  configure({ middlewares: { use: (handler: Middleware) => handlers.push(handler) } } as unknown as ViteDevServer);
  const req = Object.assign(new EventEmitter(), {
    url: path,
    method,
    headers: {},
    socket: { remoteAddress: '127.0.0.1' },
  }) as IncomingMessage;
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const response = {
      statusCode: 200,
      setHeader: vi.fn(),
      end(body = '') { resolve({ status: response.statusCode, body }); },
    };
    const res = response as unknown as ServerResponse;
    const dispatch = (index: number) => {
      if (index >= handlers.length) return reject(new Error('No middleware matched'));
      Promise.resolve(handlers[index](req, res, () => dispatch(index + 1))).catch(reject);
    };
    dispatch(0);
    queueMicrotask(() => {
      if (rawBody !== undefined) req.emit('data', Buffer.from(rawBody));
      req.emit('end');
    });
  });
}

const readJson = async (file: string) => JSON.parse(await readFile(file, 'utf8'));

const demoSettings = {
  people: [
    { entity: 'person.alex', name: 'Alex' },
    { entity: 'person.sam', name: 'Sam' },
  ],
  theme: 'daylight',
  clock24h: true,
  weatherEntity: 'weather.demo_home',
};

describe('settings API server-side merge', () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ha-dash-settings-'));
    settingsFile = join(dir, 'settings.json');
    layoutFile = join(dir, 'layouts.json');
    connectionFile = join(dir, 'connection.json');
    vi.resetModules();
    vi.stubEnv('SETTINGS_FILE', settingsFile);
    vi.stubEnv('LAYOUT_FILE', layoutFile);
    vi.stubEnv('CONNECTION_FILE', connectionFile);
    vi.stubEnv('ALLOW_LAN_CONNECTION', '');
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it.each(['POST', 'PUT'])('%s with a partial body keeps omitted keys such as people', async (method) => {
    await writeFile(settingsFile, JSON.stringify(demoSettings), 'utf8');
    const result = await send('/settings', method, JSON.stringify({ theme: 'midnight' }));
    expect(result.status).toBe(200);
    expect(await readJson(settingsFile)).toEqual({ ...demoSettings, theme: 'midnight' });
    // Atomic write leaves no temp files behind.
    expect(await readdir(dir)).toEqual(['settings.json']);
  });

  it('deletes a key sent as null and keeps the rest', async () => {
    await writeFile(settingsFile, JSON.stringify(demoSettings), 'utf8');
    const result = await send('/settings', 'POST', JSON.stringify({ weatherEntity: null, clock24h: false }));
    expect(result.status).toBe(200);
    const { weatherEntity: _removed, ...rest } = demoSettings;
    expect(await readJson(settingsFile)).toEqual({ ...rest, clock24h: false });
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['not valid JSON', '{not json'],
    ['a JSON array', '[1,2]'],
  ])('treats a %s settings file as {}', async (_label, contents) => {
    if (contents !== undefined) await writeFile(settingsFile, contents, 'utf8');
    const result = await send('/settings', 'POST', JSON.stringify({ theme: 'midnight', gone: null }));
    expect(result.status).toBe(200);
    expect(await readJson(settingsFile)).toEqual({ theme: 'midnight' });
  });

  it.each([
    ['an array', '[{"theme":"midnight"}]'],
    ['null', 'null'],
    ['a string', '"midnight"'],
    ['a number', '42'],
    ['malformed JSON', '{"theme":'],
  ])('rejects %s body with 400 and leaves the file unchanged', async (_label, body) => {
    const before = JSON.stringify(demoSettings);
    await writeFile(settingsFile, before, 'utf8');
    const result = await send('/settings', 'POST', body);
    expect(result.status).toBe(400);
    expect(JSON.parse(result.body).error).toMatch(/invalid/);
    expect(await readFile(settingsFile, 'utf8')).toBe(before);
  });

  it('keeps both keys from concurrent partial saves', async () => {
    await writeFile(settingsFile, JSON.stringify(demoSettings), 'utf8');
    const [a, b] = await Promise.all([
      send('/settings', 'POST', JSON.stringify({ theme: 'midnight' })),
      send('/settings', 'POST', JSON.stringify({ clock24h: false })),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await readJson(settingsFile)).toEqual({ ...demoSettings, theme: 'midnight', clock24h: false });
  });

  it('still replaces /layout instead of merging', async () => {
    await writeFile(layoutFile, JSON.stringify({ views: ['home'], extra: true }), 'utf8');
    const result = await send('/layout', 'POST', JSON.stringify({ views: ['demo'] }));
    expect(result.status).toBe(200);
    expect(await readJson(layoutFile)).toEqual({ views: ['demo'] });
  });

  it('still replaces /connection instead of merging', async () => {
    await writeFile(connectionFile, JSON.stringify({ haUrl: 'http://ha.example.test', haToken: 'old-fake-token' }), 'utf8');
    const result = await send('/connection', 'POST', JSON.stringify({ haUrl: 'http://ha.example.test' }));
    expect(result.status).toBe(200);
    expect(await readJson(connectionFile)).toEqual({ haUrl: 'http://ha.example.test' });
  });
});
