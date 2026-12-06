import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { HassEntities } from 'home-assistant-js-websocket';
import type { RoomEntity } from '../types';
import { effectiveSize, sizeToSpan } from '../lib/tileSize';
import {
  haHomeLocation,
  MAP_VIEW_HEIGHT,
  MAP_VIEW_TOP,
  parseThreatMap,
  resolveThreatMapConfig,
  resolveThreatMapHome,
  resolveThreatMapMotion,
  selectThreatLines,
  shouldHideThreatMap,
  THREAT_MAP_MAX_PULSES,
  threatPointKeys,
  animationPhase,
  toSvgPoint,
  type ThreatLine,
  type ThreatMapData,
  type ThreatMapMotion,
} from '../lib/threatMap';
import { WORLD_PATHS } from '../lib/worldOutline';
import { useHaHomeLocation } from '../hooks/useHomeAssistant';

// Pulse / line cycle lengths (seconds); per-item delays are fractions of these.
const PULSE_S = 2.4;
const LINE_S = 3.2;

interface Props {
  re: RoomEntity;
  entities: HassEntities;
}

function useThreatMapData(re: RoomEntity, entities: HassEntities): ThreatMapData {
  const cfg = re.threatMap;
  const entity = cfg?.entity_id ? entities[cfg.entity_id] : undefined;
  return useMemo(() => parseThreatMap(entity, cfg), [entity, cfg]);
}

function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const onChange = () => setMatch(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return match;
}

/** True while the tab is hidden, so CSS animations can be paused. Only
 *  subscribes while `active`, so static tiles add no listener. */
function useDocumentHidden(active: boolean): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!active) return;
    const onVis = () => setHidden(document.hidden);
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [active]);
  return active && hidden;
}

interface MapAnimation {
  motion: ThreatMapMotion;
  lines: ThreatLine[];
  paused: boolean;
}

/** Home marker + motion state for the map. Home Assistant's own home location
 *  is only consulted when animating, so static tiles render exactly as before. */
function useThreatMapAnimation(
  re: RoomEntity,
  entities: HassEntities,
  data: ThreatMapData,
): { home: ThreatMapData['home']; anim: MapAnimation } {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const motion = resolveThreatMapMotion(re.threatMap, reducedMotion);
  const haConfigHome = useHaHomeLocation();
  const zoneHome = entities['zone.home'];
  const haHome = motion.lines ? haHomeLocation(zoneHome, haConfigHome) : undefined;
  const home = resolveThreatMapHome(re.threatMap, data.home, haHome);
  const homeX = home?.x;
  const homeY = home?.y;
  const lines = useMemo(
    () =>
      motion.lines && homeX !== undefined && homeY !== undefined
        ? selectThreatLines(data.points, { x: homeX, y: homeY })
        : [],
    [motion.lines, data.points, homeX, homeY],
  );
  const paused = useDocumentHidden(motion.pulse);
  return { home, anim: { motion, lines, paused } };
}

/**
 * Generic, opt-in threat map tile (`glance.threat_map`). Plots rows from a
 * user-chosen sensor's list attribute onto an inline SVG world outline — no
 * map tiles, fonts or images are fetched. Renders nothing at all when
 * "hide when empty" is on and there is nothing to show. Static by default;
 * the opt-in animation is pure CSS (no timers), capped, and off under
 * prefers-reduced-motion.
 */
export function ThreatMapTile({ re, entities }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const data = useThreatMapData(re, entities);
  const { home, anim } = useThreatMapAnimation(re, entities, data);
  if (shouldHideThreatMap(data, re.threatMap)) return null;

  const name = re.name || t('tm_label');
  const icon = re.icon || 'mdi-earth';
  const { span, tall } = sizeToSpan(effectiveSize(re, undefined));
  const ok = data.status === 'ok';

  return (
    <>
      <div
        className={`tile threat-map-tile ${span ? 'span' : ''} ${tall ? 'tall' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => ok && setOpen(true)}
        onKeyDown={(e) => {
          if (ok && (e.key === 'Enter' || e.key === ' ')) setOpen(true);
        }}
      >
        <div className="tm-head">
          <span className={`mdi ${icon} tm-icon`} />
          <span className="tm-name">{name}</span>
          <span className="tm-count">
            {ok ? t('tm_points', { count: data.points.length }) : t('tm_no_points')}
          </span>
        </div>
        <ThreatMapSvg data={data} home={home} anim={anim} label={name} r={5.5} />
        {data.unplaced.length > 0 && (
          <div className="tm-fallback">
            {t('tm_unplaced')}:{' '}
            {data.unplaced
              .map((u) => `${u.ip} (${u.country || t('tm_unknown_country')})`)
              .join(', ')}
          </div>
        )}
      </div>
      {open && (
        <ThreatMapFlyout name={name} data={data} home={home} anim={anim} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

/** `r` is the marker radius in map units; the compact tile uses larger dots
 *  so they stay visible when the whole world is ~100px tall. */
function ThreatMapSvg({
  data,
  home,
  anim,
  label,
  r = 3.2,
}: {
  data: ThreatMapData;
  home: ThreatMapData['home'];
  anim: MapAnimation;
  label: string;
  r?: number;
}) {
  const { t } = useTranslation();
  const { pulse } = anim.motion;
  const keys = useMemo(() => threatPointKeys(data.points), [data.points]);
  const homePt = home ? toSvgPoint(home) : undefined;
  return (
    <svg
      className={['tm-map', pulse && 'tm-animated', anim.paused && 'tm-paused'].filter(Boolean).join(' ')}
      viewBox={`0 ${MAP_VIEW_TOP} 360 ${MAP_VIEW_HEIGHT}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label}
    >
      <g className="tm-land">
        {WORLD_PATHS.map((d, i) => (
          <path key={i} d={d} fillRule="evenodd" />
        ))}
      </g>
      {anim.lines.length > 0 && (
        <g className="tm-lines" aria-hidden="true">
          {anim.lines.map((l) => (
            <g key={l.key}>
              <path className="tm-line-base" d={l.d} />
              <path
                className="tm-line"
                d={l.d}
                pathLength={1}
                style={{ animationDelay: `${(-l.phase * LINE_S).toFixed(2)}s` }}
              />
            </g>
          ))}
        </g>
      )}
      {homePt && (
        <circle className="tm-home" cx={homePt.x} cy={homePt.y} r={r * 1.15}>
          <title>{t('tm_home')}</title>
        </circle>
      )}
      {data.points.map((p, i) => {
        const pt = toSvgPoint(p);
        return (
          <g key={keys[i]}>
            {pulse && i < THREAT_MAP_MAX_PULSES && (
              <circle
                className="tm-pulse"
                cx={pt.x}
                cy={pt.y}
                r={r}
                aria-hidden="true"
                style={{ animationDelay: `${(-animationPhase(keys[i]) * PULSE_S).toFixed(2)}s` }}
              />
            )}
            <circle
              className={`tm-pt ${p.source === 'centroid' ? 'tm-pt-centroid' : ''}`}
              cx={pt.x}
              cy={pt.y}
              r={r}
            >
              <title>{`${p.ip} — ${p.country || t('tm_unknown_country')}`}</title>
            </circle>
          </g>
        );
      })}
    </svg>
  );
}

function ThreatMapFlyout({
  name,
  data,
  home,
  anim,
  onClose,
}: {
  name: string;
  data: ThreatMapData;
  home: ThreatMapData['home'];
  anim: MapAnimation;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows = [
    ...data.points.map((p) => ({ ip: p.ip, country: p.country, placed: true })),
    ...data.unplaced.map((u) => ({ ip: u.ip, country: u.country, placed: false })),
  ];

  // Portal so the panel isn't clipped/transformed by the tile's glass styles.
  return createPortal(
    <>
      <div className="detail-overlay open" onClick={onClose} />
      <div className="detail-panel open tm-flyout">
        <div className="detail-header">
          <h2>
            <span className="mdi mdi-earth" style={{ color: 'var(--accent-primary)', marginRight: 8 }} />
            {name}
          </h2>
          <button className="detail-close" onClick={onClose}>
            <span className="mdi mdi-close" />
          </button>
        </div>
        <ThreatMapSvg data={data} home={home} anim={anim} label={name} />
        <table className="tm-table">
          <thead>
            <tr>
              <th>{t('tm_ip')}</th>
              <th>{t('tm_country')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={r.placed ? '' : 'tm-row-unplaced'}>
                <td className="tm-ip">{r.ip}</td>
                <td>
                  {r.country || t('tm_unknown_country')}
                  {!r.placed && ` · ${t('tm_unplaced')}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.truncated > 0 && <p className="tm-more">{t('tm_more', { count: data.truncated })}</p>}
      </div>
    </>,
    document.body,
  );
}

/** Edit-mode placeholder: always visible, shows the configured source + path
 *  and what was found there so a wrong path is easy to spot and fix. */
export function ThreatMapEditFace({ re, entities, name }: { re: RoomEntity; entities: HassEntities; name: string }) {
  const { t } = useTranslation();
  const data = useThreatMapData(re, entities);
  const cfg = resolveThreatMapConfig(re.threatMap);
  const status =
    data.status === 'no_entity'
      ? t('tm_not_configured')
      : data.status === 'missing'
        ? t('tm_status_missing')
        : data.status === 'unavailable'
          ? t('tm_status_unavailable')
          : data.status === 'ok'
            ? t('tm_points', { count: data.points.length })
            : t('tm_no_points');
  return (
    <div className="tile ma-tile ma-tile-edit threat-map-edit">
      <div className="tile-top">
        <span className={`mdi ${re.icon || 'mdi-earth'} tile-icon ma-tile-icon`} />
      </div>
      <div className="tile-info">
        <div className="tile-name">{name}</div>
        <div className="tile-sub">{status}</div>
        {cfg.entity_id && (
          <div className="tile-sub tm-edit-path" title={`${cfg.entity_id} → ${cfg.listPath}`}>
            {t('tm_path', { path: `${cfg.entity_id} → ${cfg.listPath}` })}
          </div>
        )}
      </div>
    </div>
  );
}
