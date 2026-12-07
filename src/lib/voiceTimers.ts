// Pure state / filtering / countdown math for the Voice Timers special tile.
// No React, no logging, no network — everything here is unit-testable and must
// never throw on malformed messages from Home Assistant's `timer_list` API.

import type { VoiceTimersConfig, VoiceTimersSource } from '../types';

/** Sentinel entity_id of the voice timers special tile. */
export const VOICE_TIMERS_TILE_ID = 'glance.voice_timers';

/** Home Assistant domain whose entities hold a voice satellite's timers. */
export const TIMER_LIST_DOMAIN = 'timer_list';

export type { VoiceTimersConfig, VoiceTimersSource };

export interface ResolvedVoiceTimersConfig {
  sources: VoiceTimersSource[];
  hideWhenEmpty: boolean;
  /** Seconds a finished (or shown cancelled) timer stays visible; 0 = never. */
  finishedVisibleSec: number;
  showCancelled: boolean;
}

export const VOICE_TIMERS_DEFAULTS: ResolvedVoiceTimersConfig = {
  sources: [],
  hideWhenEmpty: true,
  finishedVisibleSec: 300,
  showCancelled: false,
};

/** Upper bound for finishedVisibleSec (one day). */
export const VOICE_TIMERS_FINISHED_MAX_SEC = 86400;

/** Config written onto a freshly added tile. */
export function newVoiceTimersConfig(): VoiceTimersConfig {
  return { sources: [], hideWhenEmpty: true };
}

/** Clamp a user-entered "finished visible" value; undefined for invalid input. */
export function parseFinishedVisibleSec(v: unknown): number | undefined {
  if (v === '' || v == null) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.min(Math.floor(n), VOICE_TIMERS_FINISHED_MAX_SEC);
}

export function resolveVoiceTimersConfig(cfg: VoiceTimersConfig | undefined): ResolvedVoiceTimersConfig {
  const c = cfg ?? {};
  const seen = new Set<string>();
  const sources: VoiceTimersSource[] = [];
  for (const s of Array.isArray(c.sources) ? c.sources : []) {
    const id = typeof s?.entity_id === 'string' ? s.entity_id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const label = typeof s.label === 'string' && s.label.trim() ? s.label.trim() : undefined;
    sources.push(label ? { entity_id: id, label } : { entity_id: id });
  }
  return {
    sources,
    hideWhenEmpty: c.hideWhenEmpty !== false,
    finishedVisibleSec: parseFinishedVisibleSec(c.finishedVisibleSec) ?? VOICE_TIMERS_DEFAULTS.finishedVisibleSec,
    showCancelled: c.showCancelled === true,
  };
}

/** Display label for a source: explicit label, else area name, else friendly
 *  name, else the entity id. */
export function sourceLabel(
  source: VoiceTimersSource,
  areaName?: string | null,
  friendlyName?: unknown,
): string {
  const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  return pick(source.label) ?? pick(areaName) ?? pick(friendlyName) ?? source.entity_id;
}

// ── Timer model + reducer ──

export type VoiceTimerStatus = 'active' | 'paused' | 'finished' | 'cancelled';

/** A timer as sent by Home Assistant. */
export interface HaVoiceTimer {
  timer_id: string;
  name: string | null;
  status: VoiceTimerStatus;
  created_duration: number;
  total_duration: number;
  created_at: string;
  finishes_at: string | null;
  paused_remaining: number | null;
  ended_at: string | null;
  remaining: number;
}

/** A timer plus where/when we received it (client clock). */
export interface TrackedTimer extends HaVoiceTimer {
  source: string;
  /** Client time (ms) the message carrying this timer was received. */
  receivedAt: number;
  /** Client time (ms) it ended: receive time for live finished/cancelled
   *  events (skew-free), else parsed from ended_at. */
  endedAtMs?: number;
}

/** Subscription status per source. */
export type SourceStatus = 'pending' | 'ok' | 'error' | 'unsupported';

export interface SourceState {
  status: SourceStatus;
  timers: TrackedTimer[];
}

export type VoiceTimersState = Record<string, SourceState>;

export const CHANGE_EVENT_TYPES = [
  'created',
  'paused',
  'unpaused',
  'time_changed',
  'finished',
  'cancelled',
  'removed',
] as const;

const STATUSES: readonly VoiceTimerStatus[] = ['active', 'paused', 'finished', 'cancelled'];

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const numOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Validate/normalize one raw timer; null when unusable. */
export function normalizeTimer(raw: unknown): HaVoiceTimer | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = r.timer_id;
  if ((typeof id !== 'string' || !id) && typeof id !== 'number') return null;
  const status = STATUSES.includes(r.status as VoiceTimerStatus) ? (r.status as VoiceTimerStatus) : null;
  if (!status) return null;
  const created = Math.max(0, num(r.created_duration, 0));
  return {
    timer_id: String(id),
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : null,
    status,
    created_duration: created,
    total_duration: Math.max(0, num(r.total_duration, created)),
    created_at: typeof r.created_at === 'string' ? r.created_at : '',
    finishes_at: strOrNull(r.finishes_at),
    paused_remaining: numOrNull(r.paused_remaining),
    ended_at: strOrNull(r.ended_at),
    remaining: Math.max(0, num(r.remaining, 0)),
  };
}

const parseMs = (iso: string | null): number | undefined => {
  if (!iso) return undefined;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : undefined;
};

function track(t: HaVoiceTimer, source: string, at: number, endedNow: boolean, prev?: TrackedTimer): TrackedTimer {
  const ended = t.status === 'finished' || t.status === 'cancelled';
  const endedAtMs = !ended
    ? undefined
    : endedNow
      ? at
      : (prev?.endedAtMs ?? parseMs(t.ended_at) ?? at);
  return { ...t, source, receivedAt: at, ...(endedAtMs !== undefined ? { endedAtMs } : {}) };
}

export type VoiceTimersAction =
  | { type: 'message'; source: string; msg: unknown; at: number }
  | { type: 'status'; source: string; status: SourceStatus }
  | { type: 'clear'; source: string }
  | { type: 'prune'; keep: string[] };

const EMPTY: SourceState = { status: 'pending', timers: [] };

/** Apply one subscription event (`timers` snapshot or `change`) to a source. */
export function applyTimerMessage(state: VoiceTimersState, source: string, msg: unknown, at: number): VoiceTimersState {
  if (!msg || typeof msg !== 'object') return state;
  const m = msg as Record<string, unknown>;
  const cur = state[source] ?? EMPTY;
  if (m.type === 'timers') {
    // Snapshot (initial and after every reconnect): REPLACE, never merge.
    const list = Array.isArray(m.timers) ? m.timers : [];
    const prevById = new Map(cur.timers.map((t) => [t.timer_id, t]));
    const timers = list
      .map(normalizeTimer)
      .filter((t): t is HaVoiceTimer => t !== null)
      .map((t) => track(t, source, at, false, prevById.get(t.timer_id)));
    return { ...state, [source]: { status: 'ok', timers } };
  }
  if (m.type === 'change') {
    const timer = normalizeTimer(m.timer);
    if (!timer) return state;
    const rest = cur.timers.filter((t) => t.timer_id !== timer.timer_id);
    if (m.event_type === 'removed') {
      return { ...state, [source]: { ...cur, timers: rest } };
    }
    const prev = cur.timers.find((t) => t.timer_id === timer.timer_id);
    const endedNow = m.event_type === 'finished' || m.event_type === 'cancelled';
    return { ...state, [source]: { status: 'ok', timers: [...rest, track(timer, source, at, endedNow, prev)] } };
  }
  return state;
}

export function voiceTimersReducer(state: VoiceTimersState, action: VoiceTimersAction): VoiceTimersState {
  switch (action.type) {
    case 'message':
      return applyTimerMessage(state, action.source, action.msg, action.at);
    case 'status': {
      const cur = state[action.source] ?? EMPTY;
      if (cur.status === action.status) return state;
      // A failed (or unsupported) source shows nothing rather than stale data.
      const timers = action.status === 'error' || action.status === 'unsupported' ? [] : cur.timers;
      return { ...state, [action.source]: { status: action.status, timers } };
    }
    case 'clear': {
      const cur = state[action.source];
      if (!cur || cur.timers.length === 0) return state;
      return { ...state, [action.source]: { ...cur, timers: [] } };
    }
    case 'prune': {
      const keep = new Set(action.keep);
      const ids = Object.keys(state);
      if (ids.every((id) => keep.has(id))) return state;
      return Object.fromEntries(Object.entries(state).filter(([id]) => keep.has(id)));
    }
    default:
      return state;
  }
}

/** Classify a subscribe error from Home Assistant. */
export function subscribeErrorStatus(err: unknown): SourceStatus {
  const code = err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
  return code === 'unknown_command' ? 'unsupported' : 'error';
}

// ── Countdown math ──

/** Seconds left (fractional, never negative). Active timers count down from the
 *  `remaining` value relative to when it was received (immune to clock skew
 *  between HA and this device), falling back to finishes_at. */
export function timerRemaining(t: TrackedTimer, now: number): number {
  switch (t.status) {
    case 'active': {
      if (Number.isFinite(t.remaining) && t.receivedAt > 0) {
        return Math.max(0, t.remaining - (now - t.receivedAt) / 1000);
      }
      const fin = parseMs(t.finishes_at);
      return fin !== undefined ? Math.max(0, (fin - now) / 1000) : 0;
    }
    case 'paused':
      return Math.max(0, t.paused_remaining ?? t.remaining ?? 0);
    case 'cancelled':
      return Math.max(0, t.remaining ?? 0);
    default:
      return 0;
  }
}

/** Elapsed fraction 0..1 (1 - remaining / total_duration). Safe for total 0. */
export function timerProgress(t: TrackedTimer, now: number): number {
  if (t.status === 'finished') return 1;
  const total = t.total_duration;
  if (!(total > 0)) return 0;
  const p = 1 - timerRemaining(t, now) / total;
  return Math.min(1, Math.max(0, p));
}

/** "h:mm:ss" / "m:ss". Rounds up so a timer reads 0:00 only once it's done. */
export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(Number.isFinite(sec) ? sec - 1e-6 : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export interface DurationUnits {
  h: (n: number) => string;
  m: (n: number) => string;
  s: (n: number) => string;
}

/** Human duration for a default timer name, e.g. "1 h 30 min" / "45 s". */
export function formatDurationLabel(sec: number, units: DurationUnits): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const parts: string[] = [];
  if (h) parts.push(units.h(h));
  if (m) parts.push(units.m(m));
  if (r || parts.length === 0) parts.push(units.s(r));
  return parts.join(' ');
}

// ── Visibility / ordering ──

const RANK: Record<VoiceTimerStatus, number> = { active: 0, paused: 1, finished: 2, cancelled: 2 };

/** Active (soonest first), paused (least left first), then ended (most recent first). */
export function compareTimers(a: TrackedTimer, b: TrackedTimer, now: number): number {
  const r = RANK[a.status] - RANK[b.status];
  if (r) return r;
  if (RANK[a.status] < 2) {
    const d = timerRemaining(a, now) - timerRemaining(b, now);
    if (d) return d;
  } else {
    const d = (b.endedAtMs ?? 0) - (a.endedAtMs ?? 0);
    if (d) return d;
  }
  return a.timer_id < b.timer_id ? -1 : a.timer_id > b.timer_id ? 1 : 0;
}

/** Whether one timer should be shown right now. */
export function isTimerVisible(t: TrackedTimer, cfg: ResolvedVoiceTimersConfig, now: number): boolean {
  if (t.status === 'active' || t.status === 'paused') return true;
  if (t.status === 'cancelled' && !cfg.showCancelled) return false;
  if (cfg.finishedVisibleSec <= 0) return false;
  const ended = t.endedAtMs;
  if (ended === undefined) return false;
  return now - ended <= cfg.finishedVisibleSec * 1000;
}

/** Timers to show, across configured sources only, sorted for display. */
export function visibleTimers(
  state: VoiceTimersState,
  cfg: ResolvedVoiceTimersConfig,
  now: number,
): TrackedTimer[] {
  return cfg.sources
    .flatMap((s) => state[s.entity_id]?.timers ?? [])
    .filter((t) => isTimerVisible(t, cfg, now))
    .sort((a, b) => compareTimers(a, b, now));
}

/** Outside edit mode, render nothing when hide-when-empty is on and nothing shows. */
export function shouldHideVoiceTimers(visible: readonly TrackedTimer[], cfg: ResolvedVoiceTimersConfig): boolean {
  return cfg.hideWhenEmpty && visible.length === 0;
}

/** Earliest client time (ms) a currently visible ended timer drops off, so the
 *  tile can re-render then without a running ticker. */
export function nextExpiry(visible: readonly TrackedTimer[], cfg: ResolvedVoiceTimersConfig): number | undefined {
  let next: number | undefined;
  for (const t of visible) {
    if (t.endedAtMs === undefined || (t.status !== 'finished' && t.status !== 'cancelled')) continue;
    const at = t.endedAtMs + cfg.finishedVisibleSec * 1000 + 1;
    if (next === undefined || at < next) next = at;
  }
  return next;
}

/** Rows that fit: 2x1 shows 2, tall shows 4. On overflow one row becomes "+N more". */
export function timerRowsLayout(count: number, tall: boolean): { shown: number; more: number } {
  const cap = tall ? 4 : 2;
  if (count <= cap) return { shown: count, more: 0 };
  return { shown: cap - 1, more: count - (cap - 1) };
}

/** Auto size grows to two rows when more timers are shown than a 2x1 fits. */
export function voiceTimersAutoTall(count: number): boolean {
  return count > 2;
}
