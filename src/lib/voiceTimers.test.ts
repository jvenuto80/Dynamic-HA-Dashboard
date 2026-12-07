import { describe, expect, it } from 'vitest';
import {
  applyTimerMessage,
  compareTimers,
  formatCountdown,
  formatDurationLabel,
  isTimerVisible,
  newVoiceTimersConfig,
  nextExpiry,
  parseFinishedVisibleSec,
  resolveVoiceTimersConfig,
  shouldHideVoiceTimers,
  sourceLabel,
  subscribeErrorStatus,
  timerProgress,
  timerRemaining,
  timerRowsLayout,
  visibleTimers,
  voiceTimersReducer,
  type HaVoiceTimer,
  type TrackedTimer,
  type VoiceTimersState,
} from './voiceTimers';

const A = 'timer_list.demo_kitchen_timers';
const B = 'timer_list.demo_office_timers';
const T0 = Date.parse('2026-12-07T12:00:00Z');

function raw(id: string, over: Partial<HaVoiceTimer> = {}): HaVoiceTimer {
  return {
    timer_id: id,
    name: null,
    status: 'active',
    created_duration: 600,
    total_duration: 600,
    created_at: '2026-12-07T11:55:00Z',
    finishes_at: '2026-12-07T12:05:00Z',
    paused_remaining: null,
    ended_at: null,
    remaining: 300,
    ...over,
  };
}

const tracked = (id: string, over: Partial<TrackedTimer> = {}): TrackedTimer => ({
  ...raw(id),
  source: A,
  receivedAt: T0,
  ...over,
});

const snapshot = (timers: unknown[]) => ({ type: 'timers', timers });
const change = (event_type: string, timer: unknown) => ({ type: 'change', event_type, timer });

describe('config', () => {
  it('resolves defaults', () => {
    expect(resolveVoiceTimersConfig(undefined)).toEqual({
      sources: [],
      hideWhenEmpty: true,
      finishedVisibleSec: 300,
      showCancelled: false,
    });
    expect(resolveVoiceTimersConfig(newVoiceTimersConfig()).hideWhenEmpty).toBe(true);
  });

  it('keeps explicit values, drops blank/duplicate sources and trims labels', () => {
    const cfg = resolveVoiceTimersConfig({
      sources: [{ entity_id: A, label: '  Kitchen ' }, { entity_id: ' ' }, { entity_id: A }, { entity_id: B, label: '' }],
      hideWhenEmpty: false,
      finishedVisibleSec: 0,
      showCancelled: true,
    });
    expect(cfg.sources).toEqual([{ entity_id: A, label: 'Kitchen' }, { entity_id: B }]);
    expect(cfg).toMatchObject({ hideWhenEmpty: false, finishedVisibleSec: 0, showCancelled: true });
  });

  it('falls back on invalid finishedVisibleSec and clamps huge values', () => {
    expect(resolveVoiceTimersConfig({ finishedVisibleSec: -5 }).finishedVisibleSec).toBe(300);
    expect(resolveVoiceTimersConfig({ finishedVisibleSec: Number.NaN }).finishedVisibleSec).toBe(300);
    expect(parseFinishedVisibleSec('')).toBeUndefined();
    expect(parseFinishedVisibleSec('90.7')).toBe(90);
    expect(parseFinishedVisibleSec('99999999')).toBe(86400);
  });

  it('labels a source: explicit, area, friendly name, entity id', () => {
    expect(sourceLabel({ entity_id: A, label: 'Island' }, 'Kitchen', 'Kitchen satellite')).toBe('Island');
    expect(sourceLabel({ entity_id: A }, 'Kitchen', 'Kitchen satellite')).toBe('Kitchen');
    expect(sourceLabel({ entity_id: A }, undefined, 'Kitchen satellite')).toBe('Kitchen satellite');
    expect(sourceLabel({ entity_id: A }, '', undefined)).toBe(A);
  });
});

describe('reducer', () => {
  it('snapshot replaces the source list (no merge with stale timers)', () => {
    let s: VoiceTimersState = {};
    s = applyTimerMessage(s, A, snapshot([raw('1'), raw('2')]), T0);
    s = applyTimerMessage(s, A, snapshot([raw('3')]), T0 + 1000);
    expect(s[A].timers.map((t) => t.timer_id)).toEqual(['3']);
    expect(s[A].status).toBe('ok');
    expect(s[A].timers[0]).toMatchObject({ source: A, receivedAt: T0 + 1000 });
  });

  it('change upserts by timer_id and removed deletes', () => {
    let s = applyTimerMessage({}, A, snapshot([raw('1')]), T0);
    s = applyTimerMessage(s, A, change('created', raw('2')), T0);
    s = applyTimerMessage(s, A, change('paused', raw('1', { status: 'paused', paused_remaining: 120 })), T0);
    expect(s[A].timers).toHaveLength(2);
    expect(s[A].timers.find((t) => t.timer_id === '1')?.status).toBe('paused');
    s = applyTimerMessage(s, A, change('removed', raw('2')), T0);
    expect(s[A].timers.map((t) => t.timer_id)).toEqual(['1']);
  });

  it('keeps sources isolated', () => {
    let s = applyTimerMessage({}, A, snapshot([raw('1')]), T0);
    s = applyTimerMessage(s, B, snapshot([raw('1'), raw('2')]), T0);
    s = applyTimerMessage(s, B, change('removed', raw('1')), T0);
    expect(s[A].timers.map((t) => t.timer_id)).toEqual(['1']);
    expect(s[B].timers.map((t) => t.timer_id)).toEqual(['2']);
    s = applyTimerMessage(s, A, snapshot([]), T0);
    expect(s[B].timers).toHaveLength(1);
  });

  it('ignores malformed messages and timers', () => {
    const s = applyTimerMessage({}, A, snapshot([raw('1')]), T0);
    expect(applyTimerMessage(s, A, null, T0)).toBe(s);
    expect(applyTimerMessage(s, A, { type: 'weird' }, T0)).toBe(s);
    expect(applyTimerMessage(s, A, change('created', { name: 'x' }), T0)).toBe(s);
    const bad = applyTimerMessage({}, A, snapshot([{ timer_id: 'x', status: 'nope' }, 42, raw('ok')]), T0);
    expect(bad[A].timers.map((t) => t.timer_id)).toEqual(['ok']);
  });

  it('stamps live finished events with the receive time (skew-free)', () => {
    const s = applyTimerMessage({}, A, change('finished', raw('1', { status: 'finished', ended_at: '2020-01-01T00:00:00Z', remaining: 0 })), T0);
    expect(s[A].timers[0].endedAtMs).toBe(T0);
    const snap = applyTimerMessage({}, A, snapshot([raw('2', { status: 'finished', ended_at: '2026-12-07T11:59:00Z' })]), T0);
    expect(snap[A].timers[0].endedAtMs).toBe(T0 - 60_000);
  });

  it('error status clears a source, prune drops removed sources', () => {
    let s = applyTimerMessage({}, A, snapshot([raw('1')]), T0);
    s = applyTimerMessage(s, B, snapshot([raw('1')]), T0);
    s = voiceTimersReducer(s, { type: 'status', source: A, status: 'error' });
    expect(s[A]).toEqual({ status: 'error', timers: [] });
    s = voiceTimersReducer(s, { type: 'prune', keep: [A] });
    expect(Object.keys(s)).toEqual([A]);
    expect(voiceTimersReducer(s, { type: 'prune', keep: [A] })).toBe(s);
  });

  it('classifies subscribe errors', () => {
    expect(subscribeErrorStatus({ code: 'unknown_command', message: 'Unknown command.' })).toBe('unsupported');
    expect(subscribeErrorStatus({ code: 'not_found' })).toBe('error');
    expect(subscribeErrorStatus({ code: 'home_assistant_error' })).toBe('error');
    expect(subscribeErrorStatus(undefined)).toBe('error');
  });
});

describe('remaining / progress', () => {
  it('counts an active timer down from the received remaining', () => {
    const t = tracked('1', { remaining: 300 });
    expect(timerRemaining(t, T0)).toBe(300);
    expect(timerRemaining(t, T0 + 10_500)).toBeCloseTo(289.5);
    expect(timerProgress(t, T0)).toBeCloseTo(0.5);
  });

  it('clamps at 0 once past the end', () => {
    const t = tracked('1', { remaining: 5 });
    expect(timerRemaining(t, T0 + 60_000)).toBe(0);
    expect(timerProgress(t, T0 + 60_000)).toBe(1);
  });

  it('freezes paused timers at paused_remaining', () => {
    const t = tracked('1', { status: 'paused', paused_remaining: 120, finishes_at: null, remaining: 120 });
    expect(timerRemaining(t, T0 + 3_600_000)).toBe(120);
    expect(timerProgress(t, T0 + 3_600_000)).toBeCloseTo(0.8);
  });

  it('is safe with total_duration 0 and finished timers', () => {
    expect(timerProgress(tracked('1', { total_duration: 0, remaining: 0 }), T0)).toBe(0);
    expect(timerProgress(tracked('1', { status: 'finished', remaining: 0 }), T0)).toBe(1);
    expect(timerRemaining(tracked('1', { status: 'finished', remaining: 0 }), T0)).toBe(0);
  });

  it('uses total_duration (time added) as the denominator', () => {
    const t = tracked('1', { created_duration: 300, total_duration: 900, remaining: 450 });
    expect(timerProgress(t, T0)).toBeCloseTo(0.5);
  });
});

describe('formatting', () => {
  it('formats m:ss and h:mm:ss, rounding up', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(0.2)).toBe('0:01');
    expect(formatCountdown(59.9)).toBe('1:00');
    expect(formatCountdown(65)).toBe('1:05');
    expect(formatCountdown(3600)).toBe('1:00:00');
    expect(formatCountdown(3661)).toBe('1:01:01');
    expect(formatCountdown(-3)).toBe('0:00');
    expect(formatCountdown(Number.NaN)).toBe('0:00');
  });

  it('formats a default timer duration label', () => {
    const units = { h: (n: number) => `${n} h`, m: (n: number) => `${n} min`, s: (n: number) => `${n} s` };
    expect(formatDurationLabel(300, units)).toBe('5 min');
    expect(formatDurationLabel(5400, units)).toBe('1 h 30 min');
    expect(formatDurationLabel(45, units)).toBe('45 s');
    expect(formatDurationLabel(0, units)).toBe('0 s');
  });
});

describe('visibility and sorting', () => {
  const cfg = resolveVoiceTimersConfig({ sources: [{ entity_id: A }, { entity_id: B }] });

  it('shows finished timers only within finishedVisibleSec of ending', () => {
    const fin = tracked('f', { status: 'finished', endedAtMs: T0 });
    expect(isTimerVisible(fin, cfg, T0 + 299_000)).toBe(true);
    expect(isTimerVisible(fin, cfg, T0 + 301_000)).toBe(false);
    expect(isTimerVisible(fin, { ...cfg, finishedVisibleSec: 0 }, T0)).toBe(false);
    expect(nextExpiry([fin], cfg)).toBe(T0 + 300_001);
  });

  it('hides cancelled timers unless enabled', () => {
    const c = tracked('c', { status: 'cancelled', endedAtMs: T0 });
    expect(isTimerVisible(c, cfg, T0)).toBe(false);
    expect(isTimerVisible(c, { ...cfg, showCancelled: true }, T0)).toBe(true);
  });

  it('sorts active (soonest), paused, then ended (most recent first)', () => {
    const list = [
      tracked('old', { status: 'finished', endedAtMs: T0 - 120_000 }),
      tracked('p', { status: 'paused', paused_remaining: 50 }),
      tracked('late', { remaining: 900 }),
      tracked('new', { status: 'finished', endedAtMs: T0 - 10_000 }),
      tracked('soon', { remaining: 60 }),
    ];
    expect([...list].sort((a, b) => compareTimers(a, b, T0)).map((t) => t.timer_id)).toEqual([
      'soon',
      'late',
      'p',
      'new',
      'old',
    ]);
  });

  it('merges configured sources only and decides hide-when-empty', () => {
    let s = applyTimerMessage({}, A, snapshot([raw('1', { remaining: 500 })]), T0);
    s = applyTimerMessage(s, B, snapshot([raw('2', { remaining: 100 })]), T0);
    s = applyTimerMessage(s, 'timer_list.demo_other', snapshot([raw('3')]), T0);
    const v = visibleTimers(s, cfg, T0);
    expect(v.map((t) => `${t.source}/${t.timer_id}`)).toEqual([`${B}/2`, `${A}/1`]);
    expect(shouldHideVoiceTimers(v, cfg)).toBe(false);
    expect(shouldHideVoiceTimers([], cfg)).toBe(true);
    expect(shouldHideVoiceTimers([], { ...cfg, hideWhenEmpty: false })).toBe(false);
  });

  it('caps rows with a "+N more" line', () => {
    expect(timerRowsLayout(2, false)).toEqual({ shown: 2, more: 0 });
    expect(timerRowsLayout(3, false)).toEqual({ shown: 1, more: 2 });
    expect(timerRowsLayout(4, true)).toEqual({ shown: 4, more: 0 });
    expect(timerRowsLayout(7, true)).toEqual({ shown: 3, more: 4 });
  });
});
