/**
 * Client side of the /layout optimistic-concurrency contract.
 *
 * useLayout loads /layout once and every edit POSTs the ENTIRE layout, so a tab
 * or wall tablet that loaded before another client changed the layout used to
 * overwrite the newer file on its next edit (a newly added tile was lost this
 * way). The server now tags each layout with a revision (strong ETag = sha256
 * of the file contents); writers echo it in If-Match and get 409 when stale.
 * These pure helpers hold the decisions so they are unit-testable.
 */

/** Strong entity tag → bare revision. Weak (W/…) or missing tags → null. */
export function parseEtag(value: string | null | undefined): string | null {
  const tag = value?.trim();
  if (!tag || tag.startsWith('W/')) return null;
  const quoted = /^"([^"]*)"$/.exec(tag);
  return (quoted ? quoted[1] : tag) || null;
}

/** Headers for a layout write. No known revision (first save, failed or 204
 *  load) → no If-Match, so the server accepts the write and creates the file. */
export function ifMatchHeaders(revision: string | null): Record<string, string> {
  return revision ? { 'If-Match': `"${revision}"` } : {};
}

/** Revision to remember after GET /layout. Only a 200 whose body parsed counts;
 *  204/empty/failed loads keep the client unversioned (no If-Match). */
export function revisionFromLoad(status: number, etag: string | null, parsed: boolean): string | null {
  return status === 200 && parsed ? parseEtag(etag) : null;
}

export type SaveOutcome =
  | { type: 'saved'; revision: string | null }
  | { type: 'conflict' }
  | { type: 'error'; status: number };

/** Classify a POST/DELETE /layout response. On success the new revision comes
 *  from the ETag header, else the JSON body; unknown → null (next save is
 *  unversioned rather than wrongly stale). */
export function classifySaveResponse(status: number, etag: string | null, body: unknown): SaveOutcome {
  if (status === 409) return { type: 'conflict' };
  if (status < 200 || status >= 300) return { type: 'error', status };
  const fromBody =
    body && typeof body === 'object' && typeof (body as { revision?: unknown }).revision === 'string'
      ? (body as { revision: string }).revision
      : null;
  return { type: 'saved', revision: parseEtag(etag) ?? fromBody };
}

/** Quiet stale-tab refresh is only safe when nothing local could be lost. */
export function canRefreshOnFocus(state: {
  loaded: boolean;
  visible: boolean;
  editing: boolean;
  pendingSave: boolean;
}): boolean {
  return state.loaded && state.visible && !state.editing && !state.pendingSave;
}

/** Adopt the server copy when its revision differs from the one we hold. */
export function shouldAdoptRemote(local: string | null, remote: string | null): boolean {
  return local !== remote;
}
