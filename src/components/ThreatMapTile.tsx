import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { HassEntities } from 'home-assistant-js-websocket';
import type { RoomEntity } from '../types';
import { effectiveSize, sizeToSpan } from '../lib/tileSize';
import {
  parseThreatMap,
  resolveThreatMapConfig,
  shouldHideThreatMap,
  type ThreatMapData,
} from '../lib/threatMap';
import { WORLD_PATHS } from '../lib/worldOutline';

// Map box in projected units (x = lon + 180, y = 90 - lat): latitudes 84°N to
// 58°S, which drops Antarctica and keeps the strip wide enough for a 2x1 tile.
const VIEW_TOP = 6;
const VIEW_HEIGHT = 142;

const clampY = (y: number) => Math.min(Math.max(y, VIEW_TOP + 2), VIEW_TOP + VIEW_HEIGHT - 2);

interface Props {
  re: RoomEntity;
  entities: HassEntities;
}

function useThreatMapData(re: RoomEntity, entities: HassEntities): ThreatMapData {
  const cfg = re.threatMap;
  const entity = cfg?.entity_id ? entities[cfg.entity_id] : undefined;
  return useMemo(() => parseThreatMap(entity, cfg), [entity, cfg]);
}

/**
 * Generic, opt-in threat map tile (`glance.threat_map`). Plots rows from a
 * user-chosen sensor's list attribute onto an inline SVG world outline — no
 * map tiles, fonts or images are fetched. Renders nothing at all when
 * "hide when empty" is on and there is nothing to show. Deliberately static:
 * no entrance cascade or pulsing markers.
 */
export function ThreatMapTile({ re, entities }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const data = useThreatMapData(re, entities);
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
        <ThreatMapSvg data={data} label={name} r={5.5} />
        {data.unplaced.length > 0 && (
          <div className="tm-fallback">
            {t('tm_unplaced')}:{' '}
            {data.unplaced
              .map((u) => `${u.ip} (${u.country || t('tm_unknown_country')})`)
              .join(', ')}
          </div>
        )}
      </div>
      {open && <ThreatMapFlyout name={name} data={data} onClose={() => setOpen(false)} />}
    </>
  );
}

/** `r` is the marker radius in map units; the compact tile uses larger dots
 *  so they stay visible when the whole world is ~100px tall. */
function ThreatMapSvg({ data, label, r = 3.2 }: { data: ThreatMapData; label: string; r?: number }) {
  const { t } = useTranslation();
  return (
    <svg
      className="tm-map"
      viewBox={`0 ${VIEW_TOP} 360 ${VIEW_HEIGHT}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label}
    >
      <g className="tm-land">
        {WORLD_PATHS.map((d, i) => (
          <path key={i} d={d} fillRule="evenodd" />
        ))}
      </g>
      {data.home && (
        <circle className="tm-home" cx={data.home.x * 360} cy={clampY(data.home.y * 180)} r={r * 1.15}>
          <title>{t('tm_home')}</title>
        </circle>
      )}
      {data.points.map((p, i) => (
        <circle
          key={i}
          className={`tm-pt ${p.source === 'centroid' ? 'tm-pt-centroid' : ''}`}
          cx={p.x * 360}
          cy={clampY(p.y * 180)}
          r={r}
        >
          <title>{`${p.ip} — ${p.country || t('tm_unknown_country')}`}</title>
        </circle>
      ))}
    </svg>
  );
}

function ThreatMapFlyout({
  name,
  data,
  onClose,
}: {
  name: string;
  data: ThreatMapData;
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
        <ThreatMapSvg data={data} label={name} />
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
