/**
 * Live timers for the Voice Timers tile, from Home Assistant's `timer_list`
 * WebSocket API (HA 2026.12+). One subscription per configured source over the
 * shared app connection; all state handling lives in the pure reducer in
 * src/lib/voiceTimers.ts.
 *
 * Reconnects: subscriptions use `resubscribe: true`, so home-assistant-js-websocket
 * re-sends them; HA then pushes a fresh `timers` snapshot that REPLACES the
 * source's list. A watchdog restarts any source whose snapshot doesn't arrive.
 * Failures (entity unavailable / not found) leave that source empty, quietly,
 * and are retried when the entity's state changes or the socket reconnects.
 * `unknown_command` (older HA) marks the feature unsupported.
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import type { Connection, HassEntities } from 'home-assistant-js-websocket';
import { useHaConnection } from './useHomeAssistant';
import {
  subscribeErrorStatus,
  voiceTimersReducer,
  type SourceStatus,
  type VoiceTimersState,
} from '../lib/voiceTimers';

const SNAPSHOT_WATCHDOG_MS = 10_000;
const noop = () => undefined;

// Module-level "HA lacks timer_list" flag, shared with the settings panel.
let timerListUnsupported = false;
const SUPPORT_EVENT = 'glance:timer-list-support';
function setTimerListUnsupported(value: boolean) {
  if (timerListUnsupported === value) return;
  timerListUnsupported = value;
  window.dispatchEvent(new CustomEvent(SUPPORT_EVENT, { detail: value }));
}

/** True once Home Assistant rejected the timer_list command (older HA). */
export function useTimerListUnsupported(): boolean {
  const [v, setV] = useState(timerListUnsupported);
  useEffect(() => {
    const on = (e: Event) => setV((e as CustomEvent<boolean>).detail);
    window.addEventListener(SUPPORT_EVENT, on);
    setV(timerListUnsupported);
    return () => window.removeEventListener(SUPPORT_EVENT, on);
  }, []);
  return v;
}

/** The connection object survives reconnects, so keep the last live one; the
 *  library resubscribes on it and our subscriptions stay put while offline. */
function useStableConnection(): Connection | null {
  const live = useHaConnection();
  const ref = useRef<Connection | null>(null);
  if (live) ref.current = live;
  return ref.current;
}

interface Sub {
  cancelled: boolean;
  status: SourceStatus;
  /** Waiting for a `timers` snapshot (after subscribe / reconnect). */
  awaiting: boolean;
  unsub?: () => Promise<void>;
}

const OFFLINE_STATES = new Set(['unavailable', 'unknown']);

export function useVoiceTimers(sourceIds: string[], entities: HassEntities): VoiceTimersState {
  const conn = useStableConnection();
  const [state, dispatch] = useReducer(voiceTimersReducer, {});
  const key = sourceIds.join('\n');
  const ctl = useRef<{ onEntityChange: (id: string, offline: boolean) => void } | null>(null);

  useEffect(() => {
    const ids = key ? key.split('\n') : [];
    dispatch({ type: 'prune', keep: ids });
    if (!conn || ids.length === 0) {
      ctl.current = null;
      return;
    }
    const subs = new Map<string, Sub>();
    let watchdog: ReturnType<typeof setTimeout> | undefined;

    const stop = (id: string) => {
      const sub = subs.get(id);
      if (!sub) return;
      sub.cancelled = true;
      subs.delete(id);
      if (sub.unsub) void sub.unsub().catch(noop);
    };

    const start = (id: string) => {
      stop(id);
      const sub: Sub = { cancelled: false, status: 'pending', awaiting: true };
      subs.set(id, sub);
      // While offline, wait for 'ready' (a subscribe sent now would be lost).
      if (!conn.connected) return;
      conn
        .subscribeMessage<unknown>(
          (msg) => {
            if (sub.cancelled) {
              // A late resubscribe of a stopped source: drop it server-side too.
              void sub.unsub?.().catch(noop);
              return;
            }
            if ((msg as { type?: unknown })?.type === 'timers') sub.awaiting = false;
            dispatch({ type: 'message', source: id, msg, at: Date.now() });
          },
          { type: 'timer_list/item/subscribe', entity_id: id },
          { resubscribe: true },
        )
        .then((unsub) => {
          sub.unsub = unsub;
          if (sub.cancelled) {
            void unsub().catch(noop);
            return;
          }
          sub.status = 'ok';
          setTimerListUnsupported(false);
        })
        .catch((err: unknown) => {
          if (sub.cancelled) return;
          const status = subscribeErrorStatus(err);
          sub.status = status;
          sub.awaiting = false;
          dispatch({ type: 'status', source: id, status });
          if (status === 'unsupported') setTimerListUnsupported(true);
        });
    };

    for (const id of ids) start(id);

    const onReady = () => {
      for (const [id, sub] of [...subs]) {
        if (sub.status !== 'ok') start(id);
        else sub.awaiting = true;
      }
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        // The library's resubscribe can fail silently; restart those sources.
        for (const [id, sub] of [...subs]) if (sub.status === 'ok' && sub.awaiting) start(id);
      }, SNAPSHOT_WATCHDOG_MS);
    };
    conn.addEventListener('ready', onReady);

    ctl.current = {
      onEntityChange: (id, offline) => {
        const sub = subs.get(id);
        if (!sub || !conn.connected || sub.status === 'pending') return;
        if (sub.status === 'error') {
          if (!offline) start(id);
        } else if (sub.status === 'ok' && offline) {
          // Source went away: show nothing now, retry when it comes back.
          dispatch({ type: 'clear', source: id });
          start(id);
        }
      },
    };

    return () => {
      ctl.current = null;
      clearTimeout(watchdog);
      conn.removeEventListener('ready', onReady);
      for (const id of [...subs.keys()]) stop(id);
    };
  }, [conn, key]);

  // Retry failed sources when their entity's state changes (e.g. becomes available).
  const hasEntities = Object.keys(entities).length > 0;
  const sig = hasEntities ? key.split('\n').map((id) => `${id}=${entities[id]?.state ?? '∅'}`).join('\n') : '';
  const lastSig = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!sig) return;
    const next: Record<string, string> = {};
    for (const line of sig.split('\n')) {
      const i = line.lastIndexOf('=');
      const id = line.slice(0, i);
      const st = line.slice(i + 1);
      next[id] = st;
      if (lastSig.current[id] !== undefined && lastSig.current[id] !== st) {
        ctl.current?.onEntityChange(id, st === '∅' || OFFLINE_STATES.has(st));
      }
    }
    lastSig.current = next;
  }, [sig]);

  return state;
}

// ── One shared 1 s ticker for every visible countdown ──

const tickListeners = new Set<(now: number) => void>();
let tickHandle: ReturnType<typeof setInterval> | undefined;

function subscribeTick(fn: (now: number) => void): () => void {
  tickListeners.add(fn);
  if (!tickHandle) {
    tickHandle = setInterval(() => {
      const now = Date.now();
      for (const l of tickListeners) l(now);
    }, 1000);
  }
  return () => {
    tickListeners.delete(fn);
    if (tickListeners.size === 0 && tickHandle) {
      clearInterval(tickHandle);
      tickHandle = undefined;
    }
  };
}

/**
 * Re-render driver for countdowns: ticks each second only while `running`
 * (some active timer is displayed); otherwise no interval exists. `wakeAt`
 * schedules a single re-render (e.g. when a finished timer should drop off).
 * Returns the current time, read at render so fresh data never sees a stale
 * clock between ticks.
 */
export function useCountdownNow(running: boolean, wakeAt?: number): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!running) return;
    return subscribeTick(setTick);
  }, [running]);
  useEffect(() => {
    if (wakeAt === undefined) return;
    const delay = Math.max(0, wakeAt - Date.now());
    const h = setTimeout(() => setTick(Date.now()), Math.min(delay, 2 ** 31 - 1));
    return () => clearTimeout(h);
  }, [wakeAt]);
  return Date.now();
}
