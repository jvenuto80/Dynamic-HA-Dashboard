import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { views as defaultViews } from '../config';
import { redactSecrets, syncSections, withRows } from '../lib/layout';
import { applyMediaOverride } from '../lib/mediaDevices';
import {
  canRefreshOnFocus,
  classifySaveResponse,
  ifMatchHeaders,
  revisionFromLoad,
  shouldAdoptRemote,
} from '../lib/layoutRevision';
import { getExportableSettings, applyImportedSettings } from '../settings';
import type { DashRow, DashView, GlanceButtonConfig, GlanceMetric, MediaTileConfig, NocConfig, NocMetric, NocNode, RoomEntity, TileSize } from '../types';

// Resolve the layout API relative to the app's base path so it works behind
// HA Ingress (served under /api/hassio_ingress/<token>/) as well as at root.
const ENDPOINT = `${import.meta.env.BASE_URL}layout`.replace(/\/\/+/g, '/');
const SIZE_CYCLE: TileSize[] = ['1x1', '2x1', '1x2', '2x2'];

function clone<T>(v: T): T {
  return typeof structuredClone === 'function'
    ? structuredClone(v)
    : JSON.parse(JSON.stringify(v));
}

type RemoteLayout = { revision: string | null; views: DashView[] | null };

/** GET /layout. `views` is null when nothing usable is stored (204/empty). */
async function fetchRemoteLayout(): Promise<RemoteLayout> {
  const res = await fetch(ENDPOINT, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Layout load failed (HTTP ${res.status}).`);
  let data: unknown = null;
  let parsed = false;
  if (res.status !== 204) {
    try {
      data = await res.json();
      parsed = true;
    } catch {
      /* empty/invalid file → defaults */
    }
  }
  const usable = Array.isArray(data) && data.length > 0;
  return {
    revision: revisionFromLoad(res.status, res.headers.get('ETag'), parsed),
    views: usable ? (data as DashView[]) : null,
  };
}

const FOCUS_REFRESH_DEBOUNCE_MS = 400;

/** @param editing Whether the dashboard is in edit mode (suppresses the quiet
 *  stale-tab refresh so an in-progress edit is never replaced). */
export function useLayout(editing = false) {
  const [views, setViews] = useState<DashView[]>(() => withRows(clone(defaultViews)));
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Set when a save was rejected because the layout changed elsewhere. */
  const [layoutConflict, setLayoutConflict] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSequence = useRef(0);
  const pendingSave = useRef<DashView[] | null | undefined>(undefined);
  // Revision (server ETag) of the layout this tab is editing; null = unversioned.
  const revision = useRef<string | null>(null);
  // Saves run one at a time so each sends the revision returned by the last.
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const loadedRef = useRef(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const adoptRemote = useCallback((remote: RemoteLayout) => {
    revision.current = remote.revision;
    setViews(remote.views ? withRows(remote.views) : withRows(clone(defaultViews)));
  }, []);

  // Load saved layout (falls back to defaults on 204/error).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const remote = await fetchRemoteLayout();
        if (!cancelled) {
          revision.current = remote.revision;
          if (remote.views) setViews(withRows(remote.views));
        }
      } catch {
        /* keep defaults; no revision → first save is unversioned */
      } finally {
        if (!cancelled) {
          loadedRef.current = true;
          setLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Stale-tab refresh: when a tab/tablet becomes visible again and holds no
  // unsaved edit (and isn't in edit mode), quietly GET /layout and adopt it if
  // the revision moved. Read-only — this never POSTs.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    const canRefresh = () =>
      canRefreshOnFocus({
        loaded: loadedRef.current,
        visible: document.visibilityState === 'visible',
        editing: editingRef.current,
        pendingSave: pendingSave.current !== undefined,
      });
    const refresh = async () => {
      if (inFlight || !canRefresh()) return;
      inFlight = true;
      const before = revision.current;
      try {
        const remote = await fetchRemoteLayout();
        // Re-check: an edit may have started while the GET was in flight.
        if (canRefresh() && revision.current === before && shouldAdoptRemote(before, remote.revision)) {
          adoptRemote(remote);
        }
      } catch {
        /* offline — try again on the next focus */
      } finally {
        inFlight = false;
      }
    };
    const schedule = () => {
      if (document.visibilityState !== 'visible') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(refresh, FOCUS_REFRESH_DEBOUNCE_MS);
    };
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener('focus', schedule);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      window.removeEventListener('focus', schedule);
    };
  }, [adoptRemote]);

  /** A save was rejected (409): never resubmit the stale copy. Drop any queued
   *  save, reload the server layout, and tell the user to redo the edit. */
  const handleConflict = useCallback(async () => {
    saveSequence.current++;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    pendingSave.current = undefined;
    setSaving(false);
    setSaveError(null);
    setLayoutConflict(true);
    try {
      adoptRemote(await fetchRemoteLayout());
    } catch {
      // Keep the stale revision so the next edit hits 409 again and retries
      // the reload instead of overwriting the newer layout.
    }
  }, [adoptRemote]);

  const persist = useCallback((next: DashView[] | null) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const sequence = ++saveSequence.current;
    setSaving(true);
    setSaveError(null);
    setLayoutConflict(false);
    // Rebuild the legacy `sections` from the canonical `rows` before saving so
    // the on-disk file never carries stale sections (edits only touch `rows`).
    const payload = next === null ? null : syncSections(next);
    pendingSave.current = payload;
    saveTimer.current = setTimeout(() => {
      saveChain.current = saveChain.current.then(async () => {
        // A newer edit (or a conflict) superseded this payload while queued.
        if (saveSequence.current !== sequence) return;
        try {
          const headers = ifMatchHeaders(revision.current);
          const res = await fetch(ENDPOINT, payload === null ? { method: 'DELETE', headers } : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify(payload),
          });
          const body: unknown = res.status === 409 || res.ok ? await res.json().catch(() => null) : null;
          const outcome = classifySaveResponse(res.status, res.headers.get('ETag'), body);
          if (outcome.type === 'conflict') {
            await handleConflict();
            return;
          }
          if (outcome.type === 'error') throw new Error(`Layout save failed (HTTP ${outcome.status}).`);
          revision.current = outcome.revision;
          if (saveSequence.current === sequence) pendingSave.current = undefined;
        } catch (err) {
          if (saveSequence.current === sequence) {
            setSaveError(err instanceof Error ? err.message : 'Layout save failed.');
          }
        } finally {
          if (saveSequence.current === sequence) setSaving(false);
        }
      });
    }, 500);
  }, [handleConflict]);

  const retrySave = useCallback(() => {
    if (pendingSave.current !== undefined) persist(pendingSave.current);
  }, [persist]);

  const dismissLayoutConflict = useCallback(() => setLayoutConflict(false), []);

  /** Apply a mutation to one view, update state, and queue a save. */
  const mutateView = useCallback(
    (viewId: string, fn: (view: DashView) => void) => {
      setViews((prev) => {
        const next = clone(prev);
        const v = next.find((x) => x.id === viewId);
        if (v) {
          if (!v.rows) v.rows = [];
          fn(v);
        }
        persist(next);
        return next;
      });
    },
    [persist],
  );

  // ── Bulk (used by drag-and-drop to commit a whole reorder) ──
  const setRows = useCallback(
    (viewId: string, rows: DashRow[]) => {
      mutateView(viewId, (v) => {
        v.rows = rows;
      });
    },
    [mutateView],
  );

  // ── Rows ──
  const addRow = useCallback(
    (viewId: string) => {
      mutateView(viewId, (v) => {
        v.rows!.push({ title: '', columns: [{ title: '', entities: [] }] });
      });
    },
    [mutateView],
  );

  const removeRow = useCallback(
    (viewId: string, rowIdx: number) => {
      mutateView(viewId, (v) => {
        v.rows!.splice(rowIdx, 1);
      });
    },
    [mutateView],
  );

  const renameRow = useCallback(
    (viewId: string, rowIdx: number, title: string) => {
      mutateView(viewId, (v) => {
        if (v.rows![rowIdx]) v.rows![rowIdx].title = title;
      });
    },
    [mutateView],
  );

  const moveRow = useCallback(
    (viewId: string, fromIdx: number, toIdx: number) => {
      mutateView(viewId, (v) => {
        const [r] = v.rows!.splice(fromIdx, 1);
        if (r) v.rows!.splice(toIdx, 0, r);
      });
    },
    [mutateView],
  );

  // ── Columns ──
  const addColumn = useCallback(
    (viewId: string, rowIdx: number) => {
      mutateView(viewId, (v) => {
        v.rows![rowIdx]?.columns.push({ title: '', entities: [] });
      });
    },
    [mutateView],
  );

  const removeColumn = useCallback(
    (viewId: string, rowIdx: number, colIdx: number) => {
      mutateView(viewId, (v) => {
        v.rows![rowIdx]?.columns.splice(colIdx, 1);
      });
    },
    [mutateView],
  );

  const renameColumn = useCallback(
    (viewId: string, rowIdx: number, colIdx: number, title: string) => {
      mutateView(viewId, (v) => {
        const col = v.rows![rowIdx]?.columns[colIdx];
        if (col) col.title = title;
      });
    },
    [mutateView],
  );

  const setColumnNoCollapse = useCallback(
    (viewId: string, rowIdx: number, colIdx: number, noCollapse: boolean) => {
      mutateView(viewId, (v) => {
        const col = v.rows![rowIdx]?.columns[colIdx];
        if (col) col.noCollapse = noCollapse;
      });
    },
    [mutateView],
  );

  // ── Tiles ──
  const cycleTileSize = useCallback(
    (viewId: string, rowIdx: number, colIdx: number, entIdx: number) => {
      mutateView(viewId, (v) => {
        const e = v.rows![rowIdx]?.columns[colIdx]?.entities[entIdx];
        if (!e) return;
        const cur = e.size ?? '1x1';
        const i = SIZE_CYCLE.indexOf(cur);
        e.size = SIZE_CYCLE[(i + 1) % SIZE_CYCLE.length];
      });
    },
    [mutateView],
  );

  const removeTile = useCallback(
    (viewId: string, rowIdx: number, colIdx: number, entIdx: number) => {
      mutateView(viewId, (v) => {
        v.rows![rowIdx]?.columns[colIdx]?.entities.splice(entIdx, 1);
      });
    },
    [mutateView],
  );

  const addTile = useCallback(
    (viewId: string, rowIdx: number, colIdx: number, entity: RoomEntity) => {
      mutateView(viewId, (v) => {
        v.rows![rowIdx]?.columns[colIdx]?.entities.push(entity);
      });
    },
    [mutateView],
  );

  /** Patch an existing tile's fields (name, icon, size, camera, links, actions…). */
  const updateTile = useCallback(
    (viewId: string, rowIdx: number, colIdx: number, entIdx: number, patch: Partial<RoomEntity>) => {
      mutateView(viewId, (v) => {
        const e = v.rows![rowIdx]?.columns[colIdx]?.entities[entIdx];
        if (e) Object.assign(e, patch);
      });
    },
    [mutateView],
  );

  // ── Scenes (per-view list of scene entity_ids shown in the Scenes card) ──
  const addScene = useCallback(
    (viewId: string, entityId: string) => {
      mutateView(viewId, (v) => {
        if (!v.scenes) v.scenes = [];
        if (!v.scenes.includes(entityId)) v.scenes.push(entityId);
      });
    },
    [mutateView],
  );

  const removeScene = useCallback(
    (viewId: string, entityId: string) => {
      mutateView(viewId, (v) => {
        if (v.scenes) v.scenes = v.scenes.filter((s) => s !== entityId);
      });
    },
    [mutateView],
  );

  const moveScene = useCallback(
    (viewId: string, fromIdx: number, toIdx: number) => {
      mutateView(viewId, (v) => {
        if (!v.scenes) return;
        const [s] = v.scenes.splice(fromIdx, 1);
        v.scenes.splice(toIdx, 0, s);
      });
    },
    [mutateView],
  );

  // ── Cameras (explicit list on a kind: 'cameras' view; empty = auto-discover) ──
  const addCamera = useCallback(
    (viewId: string, entityId: string) => {
      mutateView(viewId, (v) => {
        const current = v.cameras ?? [];
        if (current.some((c) => c.entity_id === entityId)) return;
        // No explicit list yet: the saved list is exactly what the user picked,
        // not a snapshot of every auto-discovered camera plus the new one.
        v.cameras = current.length === 0 ? [{ entity_id: entityId }] : [...current, { entity_id: entityId }];
      });
    },
    [mutateView],
  );

  const removeCamera = useCallback(
    (viewId: string, entityId: string, fallbackIds: string[] = []) => {
      mutateView(viewId, (v) => {
        const base = v.cameras && v.cameras.length > 0
          ? v.cameras
          : fallbackIds.map((id) => ({ entity_id: id }));
        const next = base.filter((c) => c.entity_id !== entityId);
        if (next.length) v.cameras = next;
        else delete v.cameras;
      });
    },
    [mutateView],
  );

  // ── Glance summary buttons ──
  const setGlance = useCallback(
    (viewId: string, glance: GlanceButtonConfig[]) => {
      mutateView(viewId, (v) => {
        v.glance = glance;
      });
    },
    [mutateView],
  );

  // A glance button's exclusions (e.g. tablet "screen" lights omitted from the
  // "lights on" count) are global per metric: excluding an entity on one page
  // hides it from every button of that metric on every page, so the number is
  // consistent everywhere. The shared set is the union of each button's stored
  // `exclude` (which `setGlanceExclude` keeps in sync across all pages).
  const glanceExcludes = useMemo<Partial<Record<GlanceMetric, string[]>>>(() => {
    const map: Partial<Record<GlanceMetric, string[]>> = {};
    for (const v of views) {
      for (const b of v.glance ?? []) {
        if (!b.exclude?.length) continue;
        const cur = map[b.metric] ?? (map[b.metric] = []);
        for (const id of b.exclude) if (!cur.includes(id)) cur.push(id);
      }
    }
    return map;
  }, [views]);

  /** Set a metric's exclusions globally: every glance button of that metric, on
   *  every page, gets the same exclude list so the count matches everywhere. */
  const setGlanceExclude = useCallback(
    (metric: GlanceMetric, exclude: string[]) => {
      setViews((prev) => {
        const next = clone(prev);
        for (const v of next) {
          if (!v.glance) continue;
          for (const b of v.glance) {
            if (b.metric === metric) {
              b.exclude = exclude.length ? [...exclude] : undefined;
            }
          }
        }
        persist(next);
        return next;
      });
    },
    [persist],
  );

  // ── Views (pages) ──
  /** Append a new empty tile page and return its id so callers can navigate to it. */
  const addView = useCallback((): string => {
    const id = `view-${Date.now().toString(36)}`;
    setViews((prev) => {
      const next = clone(prev);
      next.push({
        id,
        name: 'New Page',
        icon: 'mdi-view-dashboard-outline',
        sections: [],
        rows: [{ title: '', columns: [{ title: '', entities: [] }] }],
      });
      persist(next);
      return next;
    });
    return id;
  }, [persist]);

  /** Remove a page. The last remaining page is never removed. */
  const removeView = useCallback(
    (viewId: string) => {
      setViews((prev) => {
        if (prev.length <= 1) return prev;
        const next = clone(prev).filter((v) => v.id !== viewId);
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const renameView = useCallback(
    (viewId: string, name: string) => {
      mutateView(viewId, (v) => {
        v.name = name;
      });
    },
    [mutateView],
  );

  const updateViewIcon = useCallback(
    (viewId: string, icon: string) => {
      mutateView(viewId, (v) => {
        v.icon = icon;
      });
    },
    [mutateView],
  );

  const moveView = useCallback(
    (fromIdx: number, toIdx: number) => {
      setViews((prev) => {
        if (toIdx < 0 || toIdx >= prev.length || fromIdx === toIdx) return prev;
        const next = clone(prev);
        const [v] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, v);
        persist(next);
        return next;
      });
    },
    [persist],
  );

  /** Switch a page between a normal tile grid and the auto "Now Playing" media view. */
  const setViewKind = useCallback(
    (viewId: string, kind: DashView['kind']) => {
      mutateView(viewId, (v) => {
        if (kind === 'tiles') delete v.kind;
        else v.kind = kind;
      });
    },
    [mutateView],
  );

  /** Hide/show a specific media_player on a `kind: 'media'` page. */
  /** Hide/show media_player(s) on a `kind: 'media'` page. Pass all of a device's
   *  member entity_ids so the whole device toggles together. With `hidden`
   *  omitted it toggles based on the first id's current state. */
  const toggleMediaExclude = useCallback(
    (viewId: string, entityId: string | string[], hidden?: boolean) => {
      const ids = Array.isArray(entityId) ? entityId : [entityId];
      mutateView(viewId, (v) => {
        const set = new Set(v.mediaExclude ?? []);
        const makeHidden = hidden ?? !set.has(ids[0]);
        for (const id of ids) {
          if (makeHidden) set.add(id);
          else set.delete(id);
        }
        v.mediaExclude = [...set];
      });
    },
    [mutateView],
  );

  /** Toggle the Music Assistant search button on a `kind: 'media'` page. */
  const toggleMediaSearch = useCallback(
    (viewId: string) => {
      mutateView(viewId, (v) => {
        if (v.mediaHideSearch) delete v.mediaHideSearch;
        else v.mediaHideSearch = true;
      });
    },
    [mutateView],
  );

  /** Manually merge the given media_player entity_ids into one device, folding in
   *  any existing merge group that overlaps them. */
  const mergeMediaDevices = useCallback(
    (viewId: string, entityIds: string[]) => {
      mutateView(viewId, (v) => {
        const existing = v.mediaMerge ?? [];
        const union = new Set(entityIds);
        const rest: string[][] = [];
        for (const g of existing) {
          if (g.some((id) => union.has(id))) g.forEach((id) => union.add(id));
          else rest.push(g);
        }
        rest.push([...union]);
        v.mediaMerge = rest;
      });
    },
    [mutateView],
  );

  /** Split a manually-merged device back apart (remove merge groups overlapping
   *  any of the given entity_ids). */
  const unmergeMediaDevices = useCallback(
    (viewId: string, entityIds: string[]) => {
      mutateView(viewId, (v) => {
        if (!v.mediaMerge) return;
        const ids = new Set(entityIds);
        v.mediaMerge = v.mediaMerge.filter((g) => !g.some((id) => ids.has(id)));
        if (!v.mediaMerge.length) delete v.mediaMerge;
      });
    },
    [mutateView],
  );

  /** Set the media page tile width. */
  const setMediaTileSize = useCallback(
    (viewId: string, size: DashView['mediaTileSize']) => {
      mutateView(viewId, (v) => {
        if (!size || size === 'medium') delete v.mediaTileSize;
        else v.mediaTileSize = size;
      });
    },
    [mutateView],
  );

  /** Toggle whether synchronized speaker groups are collapsed to one card
   *  (default) or shown as separate cards on a `kind: 'media'` page. */
  const toggleMediaSplitGroups = useCallback(
    (viewId: string) => {
      mutateView(viewId, (v) => {
        if (v.mediaSplitGroups) delete v.mediaSplitGroups;
        else v.mediaSplitGroups = true;
      });
    },
    [mutateView],
  );

  /** Patch artwork settings for every entity that belongs to a media device. */
  const updateMediaDevices = useCallback(
    (viewId: string, entityIds: string[], patch: Partial<MediaTileConfig>) => {
      mutateView(viewId, (v) => {
        const overrides = applyMediaOverride(v.mediaOverrides ?? {}, entityIds, patch);
        if (Object.keys(overrides).length === 0) delete v.mediaOverrides;
        else v.mediaOverrides = overrides;
      });
    },
    [mutateView],
  );

  // ── Per-board header widget visibility ──
  const setHeaderVisibility = useCallback(
    (viewId: string, patch: Partial<Pick<DashView, 'hideGreeting' | 'hideWeather' | 'hidePeople'>>) => {
      mutateView(viewId, (v) => {
        for (const k of ['hideGreeting', 'hideWeather', 'hidePeople'] as const) {
          if (k in patch) {
            if (patch[k]) v[k] = true;
            else delete v[k];
          }
        }
      });
    },
    [mutateView],
  );

  // ── NOC (enterprise servers overview) ──
  /** Replace the whole NOC config for a sensors view. */
  const setNoc = useCallback(
    (viewId: string, noc: NocConfig | undefined) => {
      mutateView(viewId, (v) => {
        if (!noc) delete v.noc;
        else v.noc = noc;
      });
    },
    [mutateView],
  );

  /** Append a blank NOC node and return its id. */
  const addNocNode = useCallback(
    (viewId: string): string => {
      const id = `node-${Date.now().toString(36)}`;
      mutateView(viewId, (v) => {
        if (!v.noc) v.noc = { nodes: [] };
        v.noc.nodes.push({ id, name: 'New Device', icon: 'mdi-server', accent: '#3b82f6', metrics: [] });
      });
      return id;
    },
    [mutateView],
  );

  const removeNocNode = useCallback(
    (viewId: string, nodeId: string) => {
      mutateView(viewId, (v) => {
        if (v.noc) v.noc.nodes = v.noc.nodes.filter((n) => n.id !== nodeId);
      });
    },
    [mutateView],
  );

  const moveNocNode = useCallback(
    (viewId: string, fromIdx: number, toIdx: number) => {
      mutateView(viewId, (v) => {
        if (!v.noc) return;
        if (toIdx < 0 || toIdx >= v.noc.nodes.length) return;
        const [n] = v.noc.nodes.splice(fromIdx, 1);
        v.noc.nodes.splice(toIdx, 0, n);
      });
    },
    [mutateView],
  );

  /** Patch a NOC node's own fields (name, sub, icon, accent, pill/status entities…). */
  const updateNocNode = useCallback(
    (viewId: string, nodeId: string, patch: Partial<NocNode>) => {
      mutateView(viewId, (v) => {
        const n = v.noc?.nodes.find((x) => x.id === nodeId);
        if (n) Object.assign(n, patch);
      });
    },
    [mutateView],
  );

  const addNocMetric = useCallback(
    (viewId: string, nodeId: string, entityId: string) => {
      mutateView(viewId, (v) => {
        const n = v.noc?.nodes.find((x) => x.id === nodeId);
        if (!n) return;
        const id = `m-${Date.now().toString(36)}-${n.metrics.length}`;
        const primaryCount = n.metrics.filter((m) => m.primary).length;
        n.metrics.push({ id, entity_id: entityId, label: '', primary: primaryCount < 3 });
      });
    },
    [mutateView],
  );

  const updateNocMetric = useCallback(
    (viewId: string, nodeId: string, metricId: string, patch: Partial<NocMetric>) => {
      mutateView(viewId, (v) => {
        const m = v.noc?.nodes.find((x) => x.id === nodeId)?.metrics.find((y) => y.id === metricId);
        if (m) Object.assign(m, patch);
      });
    },
    [mutateView],
  );

  const removeNocMetric = useCallback(
    (viewId: string, nodeId: string, metricId: string) => {
      mutateView(viewId, (v) => {
        const n = v.noc?.nodes.find((x) => x.id === nodeId);
        if (n) n.metrics = n.metrics.filter((m) => m.id !== metricId);
      });
    },
    [mutateView],
  );

  /** Set the watched Docker container entity_ids on a NOC (server) node. */
  const setNocDockerWatch = useCallback(
    (viewId: string, nodeId: string, entityIds: string[]) => {
      mutateView(viewId, (v) => {
        const n = v.noc?.nodes.find((x) => x.id === nodeId);
        if (!n) return;
        if (entityIds.length) n.dockerWatch = entityIds;
        else delete n.dockerWatch;
      });
    },
    [mutateView],
  );

  const resetLayout = useCallback(() => {
    setViews(withRows(clone(defaultViews)));
    persist(null);
  }, [persist]);

  /** Replace the layout with a minimal, generic starter so a new user can build
   *  from a clean slate with no code: one empty Home page plus a zero-config
   *  Media page that auto-fills with whatever is playing. */
  const startBlank = useCallback(() => {
    const blank: DashView[] = [
      {
        id: 'main',
        name: 'Home',
        icon: 'mdi-home',
        sections: [],
        rows: [{ title: '', columns: [{ title: '', entities: [] }] }],
      },
      {
        id: 'media',
        name: 'Media',
        icon: 'mdi-speaker',
        kind: 'media',
        sections: [],
      },
    ];
    setViews(withRows(clone(blank)));
    persist(withRows(clone(blank)));
  }, [persist]);

  /** Serialize the current dashboard to a pretty JSON string for export/download.
   *
   *  The file is a self-describing backup bundling BOTH halves of a user's
   *  configuration so a restore reproduces the dashboard exactly:
   *    • `views`    — the canonical `rows` (real, edited tile layout, incl. every
   *                   NOC node/pill/panel and per-board header toggles). Legacy
   *                   `sections` are rebuilt from `rows` so the file is internally
   *                   consistent (earlier this stripped `rows` and shipped stale
   *                   `sections`, silently dropping tiles).
   *    • `settings` — appearance preferences (theme, accent, weather source,
   *                   ambient/compact toggles, date & duration formats). The
   *                   connection (URL/token) is deliberately excluded — secrets
   *                   never travel in a shareable file.
   *  Secret-like keys inside views (e.g. NOC API-stat `token`) are stripped too
   *  via `redactSecrets`; after an import the user re-enters those tokens.
   *  Older exports were a bare `views` array; `importLayout` still accepts those. */
  const exportLayout = useCallback(() => {
    const backup = {
      _type: 'glance-dashboard-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: getExportableSettings(),
      views: redactSecrets(syncSections(views)),
    };
    return JSON.stringify(backup, null, 2);
  }, [views]);

  /** Replace the entire dashboard from imported JSON. Accepts either the modern
   *  wrapped backup object `{ settings, views }` or a legacy bare `views` array
   *  (or an already-parsed array). Appearance settings, when present, are applied
   *  before the layout so the restored board matches the original look. */
  const importLayout = useCallback(
    (data: string | DashView[]) => {
      const parsed = typeof data === 'string' ? JSON.parse(data) : data;

      let viewsRaw: unknown;
      let settingsRaw: unknown;
      if (Array.isArray(parsed)) {
        viewsRaw = parsed; // legacy bare-array export
      } else if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { views?: unknown }).views)
      ) {
        viewsRaw = (parsed as { views: unknown }).views;
        settingsRaw = (parsed as { settings?: unknown }).settings;
      } else {
        throw new Error('Unrecognized file — expected a Glance layout export.');
      }

      if (!Array.isArray(viewsRaw) || viewsRaw.length === 0) {
        throw new Error('Layout must be a non-empty array of views.');
      }
      if (!viewsRaw.every((v) => v && typeof (v as DashView).id === 'string')) {
        throw new Error('Each view needs a string "id".');
      }

      if (settingsRaw) applyImportedSettings(settingsRaw);
      const next = withRows(viewsRaw as DashView[]);
      setViews(next);
      persist(next);
    },
    [persist],
  );

  return {
    views,
    loaded,
    saving,
    saveError,
    retrySave,
    layoutConflict,
    dismissLayoutConflict,
    setRows,
    addRow,
    removeRow,
    renameRow,
    moveRow,
    addColumn,
    removeColumn,
    renameColumn,
    setColumnNoCollapse,
    cycleTileSize,
    removeTile,
    addTile,
    updateTile,
    addScene,
    removeScene,
    moveScene,
    addCamera,
    removeCamera,
    setGlance,
    glanceExcludes,
    setGlanceExclude,
    addView,
    removeView,
    renameView,
    updateViewIcon,
    moveView,
    setViewKind,
    toggleMediaExclude,
    toggleMediaSearch,
    mergeMediaDevices,
    unmergeMediaDevices,
    setMediaTileSize,
    toggleMediaSplitGroups,
    updateMediaDevices,
    setHeaderVisibility,
    setNoc,
    addNocNode,
    removeNocNode,
    moveNocNode,
    updateNocNode,
    addNocMetric,
    updateNocMetric,
    removeNocMetric,
    setNocDockerWatch,
    resetLayout,
    startBlank,
    exportLayout,
    importLayout,
  };
}
