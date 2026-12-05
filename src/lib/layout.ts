import type { DashRow, DashSection, DashView } from '../types';

/** Normalize a view to its row/column model.
 *  Falls back to one full-width column per legacy section. */
export function viewRows(view: DashView): DashRow[] {
  if (Array.isArray(view.rows)) return view.rows;
  return (view.sections ?? []).map((s) => ({ columns: [{ title: s.title, entities: s.entities }] }));
}

/** Ensure every view in a list carries a populated `rows` array. */
export function withRows(views: DashView[]): DashView[] {
  return views.map((v) => ({ ...v, rows: viewRows(v) }));
}

/** Flatten a view's canonical `rows` into the legacy flat `sections` list
 *  (one section per column). */
export function rowsToSections(view: DashView): DashSection[] {
  return viewRows(view).map((r) =>
    r.columns.map((c) => ({ title: c.title, entities: c.entities })),
  ).flat();
}

/** Keep the legacy `sections` field in lock-step with the canonical `rows`.
 *  Edits only ever touch `rows`, so without this `sections` goes stale and any
 *  consumer that reads it (legacy clients, the export file) resurrects removed
 *  tiles or drops added ones. Rebuilds `sections` from `rows` for every view. */
export function syncSections(views: DashView[]): DashView[] {
  return views.map((v) => {
    const rows = viewRows(v);
    return { ...v, rows, sections: rowsToSections(v) };
  });
}

/** Config keys treated as secrets and never written to an exported layout
 *  (e.g. `NocApiStat.token`, `apiKey`, `client_secret`, `password`). */
const SECRET_KEY = /(token|secret|password|passwd|api[_-]?key|authorization|bearer)$/i;
/** Credential-looking query parameters inside URL strings. */
const SECRET_QUERY = /([?&](?:[a-z_-]*token|api[_-]?key|apikey|key|secret|password|auth)=)[^&#]*/gi;

/** Deep-copy a layout with every secret-like key removed and credential query
 *  parameters blanked inside URLs. Used by layout export only — the on-disk
 *  layout keeps its tokens so the running dashboard keeps working. */
export function redactSecrets<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, child] of Object.entries(v as Record<string, unknown>)) {
        // Entity-id keys (e.g. sceneStyles, mediaOverrides) contain a dot and are never secrets.
        if (!k.includes('.') && SECRET_KEY.test(k)) continue;
        out[k] = walk(child);
      }
      return out;
    }
    if (typeof v === 'string' && /^https?:\/\//i.test(v)) return v.replace(SECRET_QUERY, '$1');
    return v;
  };
  return walk(value) as T;
}
