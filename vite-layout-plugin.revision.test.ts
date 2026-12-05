import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ViteDevServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Layout revision (ETag / If-Match) tests against real files in a temp dir.

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => unknown;
type Reply = { status: number; body: string; headers: Record<string, string> };

let dir: string;
let layoutFile: string;

async function send(path: string, method: string, options: { body?: string; headers?: Record<string, string> } = {}) {
  const { layoutApi } = await import('./vite-layout-plugin');
  const handlers: Middleware[] = [];
  const configure = layoutApi().configureServer as (server: ViteDevServer) => void;
  configure({ middlewares: { use: (handler: Middleware) => handlers.push(handler) } } as unknown as ViteDevServer);
  const req = Object.assign(new EventEmitter(), {
    url: path,
    method,
    headers: options.headers ?? {},
    socket: { remoteAddress: '127.0.0.1' },
  }) as IncomingMessage;
  return new Promise<Reply>((resolve, reject) => {
    const headers: Record<string, string> = {};
    const response = {
      statusCode: 200,
      setHeader: (name: string, value: string) => { headers[name.toLowerCase()] = value; },
      end(body = '') { resolve({ status: response.statusCode, body, headers }); },
    };
    const res = response as unknown as ServerResponse;
    const dispatch = (index: number) => {
      if (index >= handlers.length) return reject(new Error('No middleware matched'));
      Promise.resolve(handlers[index](req, res, () => dispatch(index + 1))).catch(reject);
    };
    dispatch(0);
    queueMicrotask(() => {
      if (options.body !== undefined) req.emit('data', Buffer.from(options.body));
      req.emit('end');
    });
  });
}

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const unquote = (etag: string) => etag.replace(/^"|"$/g, '');
const demoLayout = (name: string) => [{ id: 'main', name, icon: 'mdi-home', rows: [{ columns: [{ entities: [{ entity_id: 'sensor.demo_temperature' }] }] }] }];
const post = (body: unknown, revision?: string, method = 'POST') =>
  send('/layout', method, { body: JSON.stringify(body), headers: revision ? { 'if-match': `"${revision}"` } : {} });

describe('layout API revisions', () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ha-dash-layout-'));
    layoutFile = join(dir, 'layouts.json');
    vi.resetModules();
    vi.stubEnv('LAYOUT_FILE', layoutFile);
    vi.stubEnv('SETTINGS_FILE', join(dir, 'settings.json'));
    vi.stubEnv('CONNECTION_FILE', join(dir, 'connection.json'));
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('GET returns a strong ETag of the file contents, also on 204', async () => {
    const missing = await send('/layout', 'GET');
    expect(missing.status).toBe(204);
    expect(missing.headers.etag).toBe(`"${sha256('')}"`);

    const contents = JSON.stringify(demoLayout('Home'));
    await writeFile(layoutFile, contents, 'utf8');
    const found = await send('/layout', 'GET');
    expect(found.status).toBe(200);
    expect(found.body).toBe(contents);
    expect(found.headers.etag).toBe(`"${sha256(contents)}"`);
  });

  it('POST with a matching If-Match succeeds and returns the new revision', async () => {
    await writeFile(layoutFile, JSON.stringify(demoLayout('Home')), 'utf8');
    const rev = unquote((await send('/layout', 'GET')).headers.etag);
    const saved = await post(demoLayout('Changed'), rev);
    expect(saved.status).toBe(200);
    const body = JSON.parse(saved.body);
    expect(body.ok).toBe(true);
    expect(body.revision).not.toBe(rev);
    expect(saved.headers.etag).toBe(`"${body.revision}"`);
    expect((await send('/layout', 'GET')).headers.etag).toBe(`"${body.revision}"`);
    expect(console.info).not.toHaveBeenCalled();
  });

  it('rejects a stale tab: A and B load, B saves, A saves with the old revision -> 409 and B survives', async () => {
    await writeFile(layoutFile, JSON.stringify(demoLayout('Home')), 'utf8');
    const revA = unquote((await send('/layout', 'GET')).headers.etag);
    const revB = unquote((await send('/layout', 'GET')).headers.etag);

    const fromB = await post([...demoLayout('Home'), { id: 'new', name: 'New tile page', icon: 'mdi-plus' }], revB);
    expect(fromB.status).toBe(200);
    const afterB = await readFile(layoutFile, 'utf8');

    const fromA = await post(demoLayout('Stale edit'), revA);
    expect(fromA.status).toBe(409);
    const conflict = JSON.parse(fromA.body);
    expect(conflict).toEqual({ error: 'layout changed', revision: JSON.parse(fromB.body).revision });
    expect(fromA.headers.etag).toBe(`"${conflict.revision}"`);
    expect(await readFile(layoutFile, 'utf8')).toBe(afterB);
  });

  it('PUT honors If-Match like POST', async () => {
    const result = await post(demoLayout('Home'), sha256('stale'), 'PUT');
    expect(result.status).toBe(409);
    expect(await readdir(dir)).toEqual([]);
  });

  it('accepts writes without If-Match (backward compatible) and logs them', async () => {
    await writeFile(layoutFile, JSON.stringify(demoLayout('Home')), 'utf8');
    const result = await post(demoLayout('Scripted'));
    expect(result.status).toBe(200);
    expect(JSON.parse(await readFile(layoutFile, 'utf8'))).toEqual(demoLayout('Scripted'));
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(console.info).mock.calls[0][0])).not.toContain('Scripted');
  });

  it('lets exactly one of two concurrent writes with the same revision win', async () => {
    await writeFile(layoutFile, JSON.stringify(demoLayout('Home')), 'utf8');
    const rev = sha256(await readFile(layoutFile, 'utf8'));
    const results = await Promise.all([post(demoLayout('One'), rev), post(demoLayout('Two'), rev)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200)!;
    expect(sha256(await readFile(layoutFile, 'utf8'))).toBe(JSON.parse(winner.body).revision);
  });

  it('DELETE honors If-Match', async () => {
    const contents = JSON.stringify(demoLayout('Home'));
    await writeFile(layoutFile, contents, 'utf8');
    const stale = await send('/layout', 'DELETE', { headers: { 'if-match': `"${sha256('stale')}"` } });
    expect(stale.status).toBe(409);
    expect(await readFile(layoutFile, 'utf8')).toBe(contents);

    const ok = await send('/layout', 'DELETE', { headers: { 'if-match': `"${sha256(contents)}"` } });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body)).toEqual({ ok: true, revision: sha256('') });
    expect(await readFile(layoutFile, 'utf8')).toBe('');
  });

  it('first save against a missing file works with the empty revision', async () => {
    const rev = unquote((await send('/layout', 'GET')).headers.etag);
    expect((await post(demoLayout('First'), rev)).status).toBe(200);
  });

  it('rejects invalid JSON without touching the file', async () => {
    const result = await send('/layout', 'POST', { body: '{nope' });
    expect(result.status).toBe(400);
    expect(await readdir(dir)).toEqual([]);
  });

  it('writes atomically and leaves no temp files', async () => {
    await post(demoLayout('One'));
    await post(demoLayout('Two'), sha256(await readFile(layoutFile, 'utf8')));
    await send('/layout', 'DELETE');
    expect(await readdir(dir)).toEqual(['layouts.json']);
  });
});
