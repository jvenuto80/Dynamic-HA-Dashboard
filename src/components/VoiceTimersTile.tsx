import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { HassEntities } from 'home-assistant-js-websocket';
import type { RoomEntity } from '../types';
import { sizeToSpan } from '../lib/tileSize';
import {
  formatCountdown,
  formatDurationLabel,
  nextExpiry,
  resolveVoiceTimersConfig,
  shouldHideVoiceTimers,
  sourceLabel,
  timerProgress,
  timerRemaining,
  timerRowsLayout,
  visibleTimers,
  voiceTimersAutoTall,
  type ResolvedVoiceTimersConfig,
  type TrackedTimer,
  type VoiceTimersState,
} from '../lib/voiceTimers';
import { useCountdownNow, useTimerListUnsupported, useVoiceTimers } from '../hooks/useVoiceTimers';

interface Props {
  re: RoomEntity;
  entities: HassEntities;
  /** Area name of an entity, from the area registry (when loaded). */
  areaNameOf?: (entityId: string) => string | undefined;
}

function useVoiceTimersData(re: RoomEntity, entities: HassEntities) {
  const cfg = useMemo(() => resolveVoiceTimersConfig(re.voiceTimers), [re.voiceTimers]);
  const ids = useMemo(() => cfg.sources.map((s) => s.entity_id), [cfg]);
  const state = useVoiceTimers(ids, entities);
  const unsupported = ids.some((id) => state[id]?.status === 'unsupported');
  return { cfg, state, unsupported };
}

/** Visible timers, re-rendered each second only while one is counting down. */
function useVisibleTimers(state: VoiceTimersState, cfg: ResolvedVoiceTimersConfig) {
  const first = visibleTimers(state, cfg, Date.now());
  const now = useCountdownNow(
    first.some((t) => t.status === 'active'),
    nextExpiry(first, cfg),
  );
  return { visible: visibleTimers(state, cfg, now), now };
}

function useLabels(cfg: ResolvedVoiceTimersConfig, entities: HassEntities, areaNameOf?: Props['areaNameOf']) {
  return new Map(
    cfg.sources.map((s) => [
      s.entity_id,
      sourceLabel(s, areaNameOf?.(s.entity_id), entities[s.entity_id]?.attributes.friendly_name),
    ]),
  );
}

/**
 * Opt-in Voice Timers tile (`glance.voice_timers`): live countdowns from Home
 * Assistant voice satellites' `timer_list` entities. Read-only. Renders nothing
 * at all when "hide when empty" is on and no timer is shown, and nothing when
 * Home Assistant doesn't support timer lists.
 */
export function VoiceTimersTile({ re, entities, areaNameOf }: Props) {
  const { t } = useTranslation();
  const { cfg, state, unsupported } = useVoiceTimersData(re, entities);
  const { visible, now } = useVisibleTimers(state, cfg);
  const labels = useLabels(cfg, entities, areaNameOf);
  if (unsupported || shouldHideVoiceTimers(visible, cfg)) return null;

  const name = re.name || t('vt_label');
  const icon = re.icon || 'mdi-timer-outline';
  const { span, tall } = sizeToSpan(re.size ?? (voiceTimersAutoTall(visible.length) ? '2x2' : '2x1'));
  const { shown, more } = timerRowsLayout(visible.length, tall);

  return (
    <div className={`tile voice-timers-tile ${span ? 'span' : ''} ${tall ? 'tall' : ''}`} aria-label={name}>
      {(tall || visible.length === 0) && (
        <div className="vt-head">
          <span className={`mdi ${icon} vt-icon`} />
          <span className="vt-title">{name}</span>
        </div>
      )}
      {visible.length === 0 ? (
        <div className="vt-empty">{t('vt_none')}</div>
      ) : (
        <ul className={`vt-list ${shown === 1 && more === 0 && !tall ? 'vt-solo' : ''}`}>
          {visible.slice(0, shown).map((timer) => (
            <TimerRow key={`${timer.source}|${timer.timer_id}`} timer={timer} label={labels.get(timer.source) ?? timer.source} now={now} />
          ))}
          {more > 0 && <li className="vt-more">{t('vt_more', { count: more })}</li>}
        </ul>
      )}
    </div>
  );
}

function TimerRow({ timer, label, now }: { timer: TrackedTimer; label: string; now: number }) {
  const { t } = useTranslation();
  const remaining = timerRemaining(timer, now);
  const progress = timerProgress(timer, now);
  const title =
    timer.name ??
    t('vt_duration_timer', {
      duration: formatDurationLabel(timer.created_duration, {
        h: (n) => t('vt_unit_h', { n }),
        m: (n) => t('vt_unit_m', { n }),
        s: (n) => t('vt_unit_s', { n }),
      }),
    });
  const badge =
    timer.status === 'paused'
      ? t('vt_paused')
      : timer.status === 'finished'
        ? t('vt_done')
        : timer.status === 'cancelled'
          ? t('vt_cancelled')
          : null;
  return (
    <li className={`vt-row vt-${timer.status}`}>
      <div className="vt-text">
        <span className="vt-label">{label}</span>
        <span className="vt-name">{title}</span>
      </div>
      <div className="vt-right">
        {badge && <span className={`vt-badge vt-badge-${timer.status}`}>{badge}</span>}
        <span className="vt-countdown" role="timer">
          {timer.status === 'finished' ? '0:00' : formatCountdown(remaining)}
        </span>
      </div>
      <div className="vt-bar" aria-hidden="true">
        <div className="vt-bar-fill" style={{ transform: `scaleX(${progress.toFixed(4)})` }} />
      </div>
    </li>
  );
}

/** Edit-mode placeholder: always visible; shows how many sources are picked
 *  (or a hint to pick some) and whether Home Assistant supports timer lists. */
export function VoiceTimersEditFace({ re, entities, name }: { re: RoomEntity; entities: HassEntities; name: string }) {
  const { t } = useTranslation();
  const { cfg, state, unsupported } = useVoiceTimersData(re, entities);
  const globalUnsupported = useTimerListUnsupported();
  const { visible } = useVisibleTimers(state, cfg);
  const n = cfg.sources.length;
  return (
    <div className="tile ma-tile ma-tile-edit voice-timers-edit">
      <div className="tile-top">
        <span className={`mdi ${re.icon || 'mdi-timer-outline'} tile-icon ma-tile-icon`} />
      </div>
      <div className="tile-info">
        <div className="tile-name">{name}</div>
        <div className="tile-sub">
          {unsupported || globalUnsupported
            ? t('vt_unsupported')
            : n
              ? `${t('vt_sources', { count: n })} · ${t('vt_timers', { count: visible.length })}`
              : t('vt_pick_hint')}
        </div>
      </div>
    </div>
  );
}
