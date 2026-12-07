import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HassEntities } from 'home-assistant-js-websocket';
import type { AreaRegistryEntry, RoomEntity, TileAction, TileSize, FlyoutConfig } from '../types';
import { EntityPicker } from './DashboardView';
import { DetailPanel } from './DetailPanel';
import { isRoomTile, makeRoomTile, roomAreaId, roomDeviceDomains, roomShow, ROOM_DEVICE_DOMAINS } from '../lib/roomTile';
import { entitySummary } from '../lib/entityInfo';
import {
  haHomeLocation,
  parseCoord,
  parseThreatMap,
  resolveThreatMapConfig,
  resolveThreatMapHome,
  THREAT_MAP_DEFAULTS,
  THREAT_MAP_MAX_POINTS_LIMIT,
  THREAT_MAP_TILE_ID,
} from '../lib/threatMap';
import type { ThreatMapConfig, VoiceTimersConfig } from '../types';
import { useHaHomeLocation } from '../hooks/useHomeAssistant';
import {
  parseFinishedVisibleSec,
  resolveVoiceTimersConfig,
  sourceLabel,
  TIMER_LIST_DOMAIN,
  VOICE_TIMERS_DEFAULTS,
  VOICE_TIMERS_TILE_ID,
} from '../lib/voiceTimers';
import { useTimerListUnsupported } from '../hooks/useVoiceTimers';

const SIZES: TileSize[] = ['1x1', '2x1', '1x2', '2x2'];
const ROOM_SIZES: TileSize[] = ['2x1', '2x2'];

/** Common services offered per domain, used to populate the quick-action service dropdown. */
const SERVICE_CATALOG: Record<string, string[]> = {
  light: ['turn_on', 'turn_off', 'toggle'],
  switch: ['turn_on', 'turn_off', 'toggle'],
  fan: ['turn_on', 'turn_off', 'toggle', 'increase_speed', 'decrease_speed', 'oscillate'],
  input_boolean: ['turn_on', 'turn_off', 'toggle'],
  cover: ['open_cover', 'close_cover', 'stop_cover', 'toggle'],
  lock: ['lock', 'unlock', 'open'],
  climate: ['turn_on', 'turn_off', 'set_temperature', 'set_hvac_mode', 'set_fan_mode', 'set_preset_mode'],
  media_player: ['turn_on', 'turn_off', 'media_play', 'media_pause', 'media_stop', 'media_next_track', 'media_previous_track', 'volume_up', 'volume_down', 'volume_mute'],
  vacuum: ['start', 'pause', 'stop', 'return_to_base', 'locate', 'clean_spot'],
  scene: ['turn_on'],
  script: ['turn_on', 'toggle'],
  button: ['press'],
  automation: ['trigger', 'turn_on', 'turn_off', 'toggle'],
  number: ['set_value'],
  select: ['select_option', 'select_next', 'select_previous'],
  input_number: ['set_value'],
  input_select: ['select_option'],
};

/** Domains a quick action can target (anything we know services for). */
const ACTION_DOMAINS = Object.keys(SERVICE_CATALOG);

/**
 * Services that need an extra parameter to do anything. Maps service → the
 * data field name and the entity attribute that lists valid options (if any).
 * `numeric` marks free-number inputs.
 */
const SERVICE_PARAMS: Record<string, { field: string; optionsAttr?: string; numeric?: boolean; label: string }> = {
  set_preset_mode: { field: 'preset_mode', optionsAttr: 'preset_modes', label: 'Preset' },
  set_hvac_mode: { field: 'hvac_mode', optionsAttr: 'hvac_modes', label: 'Mode' },
  set_fan_mode: { field: 'fan_mode', optionsAttr: 'fan_modes', label: 'Fan mode' },
  set_temperature: { field: 'temperature', numeric: true, label: 'Temperature' },
  select_option: { field: 'option', optionsAttr: 'options', label: 'Option' },
  set_value: { field: 'value', numeric: true, label: 'Value' },
};

type CallHA = (domain: string, service: string, data?: Record<string, unknown>, target?: { entity_id: string | string[] }) => Promise<void>;

interface Props {
  re: RoomEntity;
  entities: HassEntities;
  areas?: AreaRegistryEntry[];
  /** Room tiles: every entity in the tile's area (before excludes). */
  roomEntityIds?: string[];
  /** Area name of an entity (voice timers default source labels). */
  getEntityAreaName?: (entityId: string) => string | undefined;
  onChange: (patch: Partial<RoomEntity>) => void;
  onRemove: () => void;
  onClose: () => void;
  callHA: CallHA;
  getHistory?: (entityId: string, hours?: number) => Promise<number[]>;
}

/** Per-tile settings popover: name, icon, size, camera, linked entities, quick actions. */
export function TileSettings({ re, entities, areas = [], roomEntityIds = [], getEntityAreaName, onChange, onRemove, onClose, callHA, getHistory }: Props) {
  const { t } = useTranslation();
  const [sub, setSub] = useState<'camera' | 'link' | 'artwork' | 'exclude' | 'threat' | 'voice' | null>(null);
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  // Local mirror for free-text fields so the caret doesn't jump to the end while
  // typing (the layout state round-trips asynchronously through the parent).
  const [nameDraft, setNameDraft] = useState(re.name ?? '');
  const [iconDraft, setIconDraft] = useState(re.icon ?? '');
  const room = isRoomTile(re.entity_id);
  const threat = re.entity_id === THREAT_MAP_TILE_ID;
  const voice = re.entity_id === VOICE_TIMERS_TILE_ID;
  const wide = room || threat || voice;
  const show = roomShow(re);
  const sizeOptions = wide ? ROOM_SIZES : SIZES;
  const excluded = re.exclude ?? [];
  const deviceDomains = roomDeviceDomains(re);
  const roomSensors = (deviceClass: string) =>
    roomEntityIds
      .map((id) => entities[id])
      .filter(
        (e): e is NonNullable<typeof e> =>
          !!e && e.entity_id.startsWith('sensor.') && e.attributes.device_class === deviceClass,
      )
      .sort((a, b) =>
        String(a.attributes.friendly_name ?? a.entity_id).localeCompare(
          String(b.attributes.friendly_name ?? b.entity_id),
        ),
      );

  // Re-seed drafts when a different tile is opened.
  useEffect(() => {
    setNameDraft(re.name ?? '');
    setIconDraft(re.icon ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [re.entity_id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const entity = entities[re.entity_id];
  const fallbackName = room
    ? areas.find((a) => a.area_id === roomAreaId(re))?.name || re.entity_id
    : threat
      ? t('tm_label')
      : voice
        ? t('vt_label')
        : (entity?.attributes.friendly_name as string) || re.entity_id;
  const links = re.links ?? [];
  const actions = re.actions ?? [];

  const nameOf = (id: string) =>
    (entities[id]?.attributes.friendly_name as string) || id;

  // Entities that can be targeted by a quick action (domain has known services), sorted by name.
  const actionEntityOptions = Object.values(entities)
    .filter((e) => ACTION_DOMAINS.includes(e.entity_id.split('.')[0]))
    .map((e) => ({
      id: e.entity_id,
      name: (e.attributes.friendly_name as string) || e.entity_id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const updateAction = (idx: number, patch: Partial<TileAction>) => {
    const next = actions.map((a, i) => (i === idx ? { ...a, ...patch } : a));
    onChange({ actions: next });
  };
  /** Set the target entity and derive its domain; reset service if it no longer applies. */
  const setActionTarget = (idx: number, target: string) => {
    const domain = target.split('.')[0];
    const services = SERVICE_CATALOG[domain] ?? [];
    const cur = actions[idx];
    const service = cur && services.includes(cur.service) ? cur.service : services[0] ?? '';
    const label = !cur?.label || cur.label === 'Action'
      ? nameOf(target)
      : cur.label;
    updateAction(idx, { target, domain, service, label, data: undefined });
  };
  /** Change the service and clear any parameter data tied to the previous service. */
  const setActionService = (idx: number, service: string) => {
    updateAction(idx, { service, data: undefined });
  };
  /** Set the parameter value for a parameterized service into action.data. */
  const setActionParam = (idx: number, field: string, value: unknown) => {
    updateAction(idx, { data: value === '' || value == null ? undefined : { [field]: value } });
  };
  const addAction = () =>
    onChange({ actions: [...actions, { label: 'Action', domain: '', service: '', target: undefined }] });
  const removeAction = (idx: number) =>
    onChange({ actions: actions.filter((_, i) => i !== idx) });

  return (
    <div className="ts-overlay" onClick={onClose}>
      <div className="ts-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ts-head">
          <h3>{t('tile_edit')}</h3>
          <button className="edit-icon-btn" title={t('tile_close')} onClick={onClose}>
            <span className="mdi mdi-close" />
          </button>
        </div>

        <div className="ts-body">
          <div className="ts-entity">{re.entity_id}</div>

          {/* Name */}
          <label className="ts-field">
            <span>{t('tile_name')}</span>
            <input
              value={nameDraft}
              placeholder={fallbackName}
              onChange={(e) => {
                setNameDraft(e.target.value);
                onChange({ name: e.target.value || undefined });
              }}
            />
          </label>

          {/* Icon */}
          <label className="ts-field">
            <span>{t('tile_icon')}</span>
            <div className="ts-icon-row">
              {iconDraft && <span className={`mdi ${iconDraft}`} />}
              <input
                value={iconDraft}
                placeholder="mdi-garage"
                onChange={(e) => {
                  setIconDraft(e.target.value);
                  onChange({ icon: e.target.value || undefined });
                }}
              />
            </div>
          </label>

          {/* Size */}
          <div className="ts-field">
            <span>{t('tile_size')}</span>
            <div className="ts-size-row">
              {sizeOptions.map((s) => (
                <button
                  key={s}
                  className={`ts-size-btn ${(re.size ?? (wide ? '2x1' : '1x1')) === s ? 'active' : ''}`}
                  onClick={() => onChange({ size: s })}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {room && (
            <>
              <label className="ts-field">
                <span>{t('room_area')}</span>
                <select
                  value={roomAreaId(re) ?? ''}
                  onChange={(e) => {
                    const area = areas.find((a) => a.area_id === e.target.value);
                    if (!area) return;
                    const next = makeRoomTile(area.area_id);
                    const oldAreaName = areas.find((a) => a.area_id === roomAreaId(re))?.name;
                    // Sensor picks and excludes belong to the old area's entities.
                    onChange({
                      entity_id: next.entity_id,
                      areaId: next.areaId,
                      type: 'room',
                      name: re.name && re.name !== oldAreaName ? re.name : undefined,
                      tempSource: undefined,
                      humiditySource: undefined,
                      exclude: undefined,
                    });
                  }}
                >
                  {areas.map((a) => (
                    <option key={a.area_id} value={a.area_id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ts-field">
                <span>{t('room_show')}</span>
                <div className="ts-toggle-stack">
                  {(
                    [
                      ['avgTemp', 'room_show_temp'],
                      ['avgHumidity', 'room_show_humidity'],
                      ['lightsOn', 'room_show_lights'],
                      ['problems', 'room_show_problems'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="ts-check">
                      <input
                        type="checkbox"
                        checked={show[key]}
                        onChange={(e) =>
                          onChange({ show: { ...re.show, [key]: e.target.checked } })
                        }
                      />
                      {t(label)}
                    </label>
                  ))}
                  <label className="ts-check">
                    <input
                      type="checkbox"
                      checked={re.flagUnavailable !== false}
                      disabled={!show.problems}
                      onChange={(e) =>
                        onChange({ flagUnavailable: e.target.checked ? undefined : false })
                      }
                    />
                    {t('room_flag_offline')}
                  </label>
                  <label className="ts-check">
                    <input
                      type="checkbox"
                      checked={re.collapseSegments !== false}
                      onChange={(e) =>
                        onChange({ collapseSegments: e.target.checked ? undefined : false })
                      }
                    />
                    {t('room_collapse_segments')}
                  </label>
                </div>
              </div>

              {(
                [
                  ['temperature', 'tempSource', 'room_temp_source'],
                  ['humidity', 'humiditySource', 'room_humidity_source'],
                ] as const
              ).map(([deviceClass, field, label]) => (
                <label key={field} className="ts-field">
                  <span>{t(label)}</span>
                  <select
                    value={re[field] ?? ''}
                    onChange={(e) => onChange({ [field]: e.target.value || undefined })}
                  >
                    <option value="">{t('room_source_auto')}</option>
                    {roomSensors(deviceClass).map((s) => (
                      <option key={s.entity_id} value={s.entity_id}>
                        {`${(s.attributes.friendly_name as string) || s.entity_id} — ${entitySummary(s)}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}

              <div className="ts-field">
                <span>{t('room_device_domains')}</span>
                <div className="ts-domain-row">
                  {ROOM_DEVICE_DOMAINS.map((d) => {
                    const on = deviceDomains.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        className={`ts-size-btn ${on ? 'active' : ''}`}
                        aria-pressed={on}
                        onClick={() =>
                          onChange({
                            deviceDomains: on
                              ? deviceDomains.filter((x) => x !== d)
                              : [...deviceDomains, d],
                          })
                        }
                      >
                        {t(`room_dom_${d}`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ts-field">
                <span>{t('room_excluded')}</span>
                <small className="ts-hint">{t('room_excluded_hint')}</small>
                <div className="ts-chip-row">
                  {excluded.map((id) => (
                    <span className="ts-chip" key={id}>
                      {nameOf(id)}
                      <button
                        onClick={() => {
                          const next = excluded.filter((x) => x !== id);
                          onChange({ exclude: next.length ? next : undefined });
                        }}
                        title={t('tile_close')}
                      >
                        <span className="mdi mdi-close" />
                      </button>
                    </span>
                  ))}
                  <button className="ts-add" onClick={() => setSub('exclude')}>
                    <span className="mdi mdi-eye-off-outline" /> {t('room_exclude_add')}
                  </button>
                </div>
              </div>
            </>
          )}

          {threat && (
            <ThreatMapFields
              re={re}
              entities={entities}
              onChange={(patch) => onChange({ threatMap: { ...re.threatMap, ...patch } })}
              onPickSource={() => setSub('threat')}
            />
          )}

          {voice && (
            <VoiceTimersFields
              re={re}
              entities={entities}
              getEntityAreaName={getEntityAreaName}
              onChange={(patch) => onChange({ voiceTimers: { ...re.voiceTimers, ...patch } })}
              onPickSource={() => setSub('voice')}
            />
          )}

          {!room && !threat && !voice && (
          <>
          {/* Slide to dim (lights only) — on by default */}
          {re.entity_id.split('.')[0] === 'light' && (
            <label className="ts-toggle-field">
              <div className="ts-toggle-text">
                <span>{t('tile_slide_dim')}</span>
                <small>{t('tile_slide_dim_desc')}</small>
              </div>
              <button
                className={`ts-switch ${re.slideDim !== false ? 'on' : ''}`}
                role="switch"
                aria-checked={re.slideDim !== false}
                onClick={() => onChange({ slideDim: re.slideDim === false ? undefined : false })}
              >
                <span className="ts-switch-knob" />
              </button>
            </label>
          )}

          {/* Slide to set position (covers only) — on by default */}
          {re.entity_id.split('.')[0] === 'cover' && (
            <label className="ts-toggle-field">
              <div className="ts-toggle-text">
                <span>Slide to set position</span>
                <small>Drag across the tile to open or close the cover to any position.</small>
              </div>
              <button
                className={`ts-switch ${re.slideDim !== false ? 'on' : ''}`}
                role="switch"
                aria-checked={re.slideDim !== false}
                onClick={() => onChange({ slideDim: re.slideDim === false ? undefined : false })}
              >
                <span className="ts-switch-knob" />
              </button>
            </label>
          )}

          {/* Reverse position slider (covers only) */}
          {re.entity_id.split('.')[0] === 'cover' && (
            <label className="ts-toggle-field">
              <div className="ts-toggle-text">
                <span>Reverse slider</span>
                <small>Flip the position slider direction so it matches how the cover moves.</small>
              </div>
              <button
                className={`ts-switch ${re.reverseSlider ? 'on' : ''}`}
                role="switch"
                aria-checked={!!re.reverseSlider}
                onClick={() => onChange({ reverseSlider: !re.reverseSlider })}
              >
                <span className="ts-switch-knob" />
              </button>
            </label>
          )}

          {/* Now-playing artwork background (media players only) — on by default */}
          {re.entity_id.split('.')[0] === 'media_player' && (
            <label className="ts-toggle-field">
              <div className="ts-toggle-text">
                <span>Show artwork</span>
                <small>Use the now-playing thumbnail as the tile background.</small>
              </div>
              <button
                className={`ts-switch ${re.mediaArtwork !== false ? 'on' : ''}`}
                role="switch"
                aria-checked={re.mediaArtwork !== false}
                onClick={() => onChange({ mediaArtwork: re.mediaArtwork === false ? undefined : false })}
              >
                <span className="ts-switch-knob" />
              </button>
            </label>
          )}

          {/* Artwork source entity (media players only) */}
          {re.entity_id.split('.')[0] === 'media_player' && re.mediaArtwork !== false && (
            <div className="ts-field">
              <span>Artwork source</span>
              <small className="ts-hint">Pull the thumbnail from a companion player (e.g. an Android TV/ADB entity) when this one has no artwork. Leave on Auto to detect it automatically.</small>
              <div className="ts-chip-row">
                {re.artworkEntity ? (
                  <span className="ts-chip">
                    {nameOf(re.artworkEntity)}
                    <button onClick={() => onChange({ artworkEntity: undefined })} title="Remove">
                      <span className="mdi mdi-close" />
                    </button>
                  </span>
                ) : (
                  <button className="ts-add" onClick={() => setSub('artwork')}>
                    <span className="mdi mdi-image-search" /> Auto
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Camera */}
          <div className="ts-field">
            <span>Camera feed</span>
            <div className="ts-chip-row">
              {re.camera ? (
                <span className="ts-chip">
                  {nameOf(re.camera)}
                  <button onClick={() => onChange({ camera: undefined })} title="Remove">
                    <span className="mdi mdi-close" />
                  </button>
                </span>
              ) : (
                <button className="ts-add" onClick={() => setSub('camera')}>
                  <span className="mdi mdi-cctv" /> Attach camera
                </button>
              )}
            </div>
          </div>

          {/* Linked entities */}
          <div className="ts-field">
            <span>Linked entities (shown in flyout)</span>
            <div className="ts-chip-row">
              {links.map((id) => (
                <span className="ts-chip" key={id}>
                  {nameOf(id)}
                  <button
                    onClick={() => onChange({ links: links.filter((l) => l !== id) })}
                    title="Remove"
                  >
                    <span className="mdi mdi-close" />
                  </button>
                </span>
              ))}
              <button className="ts-add" onClick={() => setSub('link')}>
                <span className="mdi mdi-link-variant" /> Add link
              </button>
            </div>
          </div>

          {/* Customize flyout */}
          <div className="ts-field">
            <span>Flyout contents</span>
            <button className="ts-flyout-btn" onClick={() => setFlyoutOpen(true)}>
              <span className="mdi mdi-tune-variant" /> Customize flyout…
            </button>
          </div>

          {/* Quick actions */}
          <div className="ts-field">
            <span>Quick actions (flyout buttons)</span>
            <div className="ts-actions">
              {actions.map((a, idx) => (
                <div className="ts-action" key={idx}>
                  <div className="ts-action-row">
                    <input
                      className="ts-action-label"
                      value={a.label}
                      placeholder="Label"
                      onChange={(e) => updateAction(idx, { label: e.target.value })}
                    />
                    <input
                      className="ts-action-icon"
                      value={a.icon ?? ''}
                      placeholder="mdi-flash"
                      onChange={(e) => updateAction(idx, { icon: e.target.value || undefined })}
                    />
                    <button className="edit-icon-btn danger" title="Remove" onClick={() => removeAction(idx)}>
                      <span className="mdi mdi-delete" />
                    </button>
                  </div>
                  <div className="ts-action-row">
                    <select
                      className="ts-action-select"
                      value={a.target ?? ''}
                      onChange={(e) => setActionTarget(idx, e.target.value)}
                    >
                      <option value="" disabled>
                        Choose entity…
                      </option>
                      {actionEntityOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                    <select
                      className="ts-action-select"
                      value={a.service}
                      disabled={!a.target}
                      onChange={(e) => setActionService(idx, e.target.value)}
                    >
                      {!a.target && <option value="">Pick entity first</option>}
                      {(SERVICE_CATALOG[a.target?.split('.')[0] ?? ''] ?? []).map((s) => (
                        <option key={s} value={s}>
                          {s.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(() => {
                    const param = SERVICE_PARAMS[a.service];
                    if (!param || !a.target) return null;
                    const ent = entities[a.target];
                    const opts = param.optionsAttr
                      ? ((ent?.attributes[param.optionsAttr] as string[]) ?? [])
                      : [];
                    const curVal = a.data?.[param.field];
                    return (
                      <div className="ts-action-row">
                        {param.numeric ? (
                          <input
                            className="ts-action-select"
                            type="number"
                            placeholder={param.label}
                            value={curVal != null ? String(curVal) : ''}
                            onChange={(e) =>
                              setActionParam(idx, param.field, e.target.value === '' ? '' : Number(e.target.value))
                            }
                          />
                        ) : (
                          <select
                            className="ts-action-select"
                            value={curVal != null ? String(curVal) : ''}
                            onChange={(e) => setActionParam(idx, param.field, e.target.value)}
                          >
                            <option value="" disabled>
                              {`Choose ${param.label.toLowerCase()}…`}
                            </option>
                            {opts.map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ))}
              <button className="ts-add" onClick={addAction}>
                <span className="mdi mdi-plus" /> Add action
              </button>
            </div>
          </div>
          </>
          )}
        </div>

        <div className="ts-footer">
          <button
            className="edit-icon-btn danger"
            onClick={() => {
              if (window.confirm(`Remove the "${nameDraft || fallbackName}" tile?`)) {
                onRemove();
                onClose();
              }
            }}
          >
            <span className="mdi mdi-delete" /> Remove tile
          </button>
          <button className="toolbar-btn primary" onClick={onClose}>
            <span className="mdi mdi-check" /> Done
          </button>
        </div>
      </div>

      {sub === 'camera' && (
        <EntityPicker
          entities={entities}
          existing={new Set()}
          domainFilter={['camera']}
          title="Search cameras…"
          onClose={() => setSub(null)}
          onPick={(id) => { onChange({ camera: id }); setSub(null); }}
        />
      )}
      {sub === 'link' && (
        <EntityPicker
          entities={entities}
          existing={new Set([re.entity_id, ...links])}
          title="Search entities to link…"
          onClose={() => setSub(null)}
          onPick={(id) => { onChange({ links: [...links, id] }); setSub(null); }}
        />
      )}
      {sub === 'exclude' && (
        <EntityPicker
          entities={Object.fromEntries(
            roomEntityIds.filter((id) => entities[id]).map((id) => [id, entities[id]!]),
          )}
          existing={new Set(excluded)}
          domainFilter={[...new Set(roomEntityIds.map((id) => id.split('.')[0]!))]}
          title={t('room_exclude_add')}
          onClose={() => setSub(null)}
          onPick={(id) => { onChange({ exclude: [...excluded, id] }); setSub(null); }}
        />
      )}
      {sub === 'threat' && (
        <EntityPicker
          entities={entities}
          existing={new Set(re.threatMap?.entity_id ? [re.threatMap.entity_id] : [])}
          domainFilter={['sensor']}
          title={t('tm_pick')}
          onClose={() => setSub(null)}
          onPick={(id) => { onChange({ threatMap: { ...re.threatMap, entity_id: id } }); setSub(null); }}
        />
      )}
      {sub === 'voice' && (
        <EntityPicker
          entities={entities}
          existing={new Set((re.voiceTimers?.sources ?? []).map((s) => s.entity_id))}
          domainFilter={[TIMER_LIST_DOMAIN]}
          title={t('vt_pick')}
          onClose={() => setSub(null)}
          onPick={(id) => {
            onChange({ voiceTimers: { ...re.voiceTimers, sources: [...(re.voiceTimers?.sources ?? []), { entity_id: id }] } });
            setSub(null);
          }}
        />
      )}
      {sub === 'artwork' && (
        <EntityPicker
          entities={entities}
          existing={new Set([re.entity_id])}
          domainFilter={['media_player']}
          title="Search media players for artwork…"
          onClose={() => setSub(null)}
          onPick={(id) => { onChange({ artworkEntity: id }); setSub(null); }}
        />
      )}

      {flyoutOpen && (
        <div onClick={(e) => e.stopPropagation()}>
          <DetailPanel
            entityId={re.entity_id}
            entities={entities}
            cameraEntityId={re.camera}
            links={re.links}
            actions={re.actions}
            flyoutConfig={re.flyout}
            reverseSlider={re.reverseSlider}
            artworkEntity={re.artworkEntity}
            editing
            onFlyoutConfigChange={(patch) =>
              onChange({ flyout: { ...(re.flyout ?? {}), ...patch } as FlyoutConfig })
            }
            onClose={() => setFlyoutOpen(false)}
            callHA={callHA}
            getHistory={getHistory}
          />
        </div>
      )}
    </div>
  );
}

/** Text input with a local draft so the caret doesn't jump while the layout
 *  round-trips. Empty input stores `undefined` (the default applies). */
function DraftField({
  label,
  value,
  placeholder,
  onCommit,
  type = 'text',
}: {
  label: string;
  value: string | number | undefined;
  placeholder: string;
  onCommit: (v: string) => void;
  type?: 'text' | 'number';
}) {
  const [draft, setDraft] = useState(value == null ? '' : String(value));
  return (
    <label className="ts-field">
      <span>{label}</span>
      <input
        type={type}
        value={draft}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="off"
        onChange={(e) => {
          setDraft(e.target.value);
          onCommit(e.target.value.trim());
        }}
      />
    </label>
  );
}

/** Threat map tile settings: source sensor, field mapping, masking, hiding, animation. */
function ThreatMapFields({
  re,
  entities,
  onChange,
  onPickSource,
}: {
  re: RoomEntity;
  entities: HassEntities;
  onChange: (patch: Partial<ThreatMapConfig>) => void;
  onPickSource: () => void;
}) {
  const { t } = useTranslation();
  const cfg = resolveThreatMapConfig(re.threatMap);
  const source = cfg.entity_id ? entities[cfg.entity_id] : undefined;
  const data = parseThreatMap(source, re.threatMap);
  const haConfigHome = useHaHomeLocation();
  const hasHome = !!resolveThreatMapHome(cfg, data.home, haHomeLocation(entities['zone.home'], haConfigHome));
  const D = THREAT_MAP_DEFAULTS;
  const textField = (key: 'listPath' | 'ipField' | 'countryField' | 'latField' | 'lonField' | 'homePath', label: string) => (
    <DraftField
      key={key}
      label={label}
      value={re.threatMap?.[key]}
      placeholder={D[key]}
      onCommit={(v) => onChange({ [key]: v || undefined })}
    />
  );

  return (
    <>
      <div className="ts-field">
        <span>{t('tm_source')}</span>
        <div className="ts-chip-row">
          {cfg.entity_id ? (
            <span className="ts-chip">
              {(source?.attributes.friendly_name as string) || cfg.entity_id}
              <button onClick={() => onChange({ entity_id: undefined })} title={t('tile_close')}>
                <span className="mdi mdi-close" />
              </button>
            </span>
          ) : (
            <button className="ts-add" onClick={onPickSource}>
              <span className="mdi mdi-earth" /> {t('tm_pick')}
            </button>
          )}
        </div>
        <small className="ts-hint">
          {data.status === 'ok'
            ? t('tm_status', { rows: data.total, placed: data.points.length, unplaced: data.unplaced.length })
            : data.status === 'no_entity'
              ? t('tm_not_configured')
              : data.status === 'missing'
                ? t('tm_status_missing')
                : data.status === 'unavailable'
                  ? t('tm_status_unavailable')
                  : `${t('tm_no_points')} — ${t('tm_path', { path: cfg.listPath })}`}
        </small>
      </div>

      {textField('listPath', t('tm_list_path'))}
      {textField('ipField', t('tm_ip_field'))}
      {textField('countryField', t('tm_country_field'))}
      {textField('latField', t('tm_lat_field'))}
      {textField('lonField', t('tm_lon_field'))}
      {textField('homePath', t('tm_home_path'))}
      <DraftField
        label={t('tm_max_points')}
        type="number"
        value={re.threatMap?.maxPoints}
        placeholder={String(D.maxPoints)}
        onCommit={(v) => {
          const n = Number(v);
          onChange({
            maxPoints:
              v && Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), THREAT_MAP_MAX_POINTS_LIMIT) : undefined,
          });
        }}
      />

      <label className="ts-toggle-field">
        <div className="ts-toggle-text">
          <span>{t('tm_mask_ip')}</span>
          <small>{t('tm_mask_ip_desc')}</small>
        </div>
        <button
          className={`ts-switch ${cfg.maskIp ? 'on' : ''}`}
          role="switch"
          aria-checked={cfg.maskIp}
          onClick={() => onChange({ maskIp: !cfg.maskIp })}
        >
          <span className="ts-switch-knob" />
        </button>
      </label>

      <label className="ts-toggle-field">
        <div className="ts-toggle-text">
          <span>{t('tm_hide_empty')}</span>
          <small>{t('tm_hide_empty_desc')}</small>
        </div>
        <button
          className={`ts-switch ${cfg.hideWhenEmpty ? 'on' : ''}`}
          role="switch"
          aria-checked={cfg.hideWhenEmpty}
          onClick={() => onChange({ hideWhenEmpty: !cfg.hideWhenEmpty })}
        >
          <span className="ts-switch-knob" />
        </button>
      </label>

      <label className="ts-toggle-field">
        <div className="ts-toggle-text">
          <span>{t('tm_animate')}</span>
          <small>{t('tm_animate_desc')}</small>
        </div>
        <button
          className={`ts-switch ${cfg.animate ? 'on' : ''}`}
          role="switch"
          aria-checked={cfg.animate}
          onClick={() => onChange({ animate: !cfg.animate })}
        >
          <span className="ts-switch-knob" />
        </button>
      </label>

      <DraftField
        label={t('tm_home_lat')}
        type="number"
        value={re.threatMap?.homeLat}
        placeholder={t('tm_home_from_ha')}
        onCommit={(v) => onChange({ homeLat: parseCoord(v, 90) })}
      />
      <DraftField
        label={t('tm_home_lon')}
        type="number"
        value={re.threatMap?.homeLon}
        placeholder={t('tm_home_from_ha')}
        onCommit={(v) => onChange({ homeLon: parseCoord(v, 180) })}
      />
      <small className="ts-hint">{t(hasHome ? 'tm_home_override_hint' : 'tm_no_home')}</small>

      <small className="ts-hint">{t('tm_coarse_hint')}</small>
    </>
  );
}

/** Voice timers tile settings: timer_list sources (with optional labels) and display options. */
function VoiceTimersFields({
  re,
  entities,
  getEntityAreaName,
  onChange,
  onPickSource,
}: {
  re: RoomEntity;
  entities: HassEntities;
  getEntityAreaName?: (entityId: string) => string | undefined;
  onChange: (patch: Partial<VoiceTimersConfig>) => void;
  onPickSource: () => void;
}) {
  const { t } = useTranslation();
  const cfg = resolveVoiceTimersConfig(re.voiceTimers);
  const unsupported = useTimerListUnsupported();
  const sources = re.voiceTimers?.sources ?? [];
  const anyTimerLists = Object.keys(entities).some((id) => id.startsWith(`${TIMER_LIST_DOMAIN}.`));
  const toggle = (key: 'hideWhenEmpty' | 'showCancelled', label: string, desc: string) => (
    <label className="ts-toggle-field">
      <div className="ts-toggle-text">
        <span>{label}</span>
        <small>{desc}</small>
      </div>
      <button
        className={`ts-switch ${cfg[key] ? 'on' : ''}`}
        role="switch"
        aria-checked={cfg[key]}
        onClick={() => onChange({ [key]: !cfg[key] })}
      >
        <span className="ts-switch-knob" />
      </button>
    </label>
  );

  return (
    <>
      <div className="ts-field">
        <span>{t('vt_sources_label')}</span>
        {sources.map((s) => {
          const fallback = sourceLabel(
            { entity_id: s.entity_id },
            getEntityAreaName?.(s.entity_id),
            entities[s.entity_id]?.attributes.friendly_name,
          );
          return (
            <div key={s.entity_id} className="vt-source-row">
              <span className="ts-chip" title={s.entity_id}>
                {(entities[s.entity_id]?.attributes.friendly_name as string) || s.entity_id}
                <button
                  onClick={() => onChange({ sources: sources.filter((x) => x.entity_id !== s.entity_id) })}
                  title={t('vt_remove_source')}
                >
                  <span className="mdi mdi-close" />
                </button>
              </span>
              <DraftField
                label={t('vt_source_label')}
                value={s.label}
                placeholder={fallback}
                onCommit={(v) =>
                  onChange({
                    sources: sources.map((x) =>
                      x.entity_id === s.entity_id ? { entity_id: x.entity_id, ...(v ? { label: v } : {}) } : x,
                    ),
                  })
                }
              />
            </div>
          );
        })}
        <div className="ts-chip-row">
          <button className="ts-add" onClick={onPickSource}>
            <span className="mdi mdi-timer-plus-outline" /> {t('vt_pick')}
          </button>
        </div>
        <small className="ts-hint">
          {unsupported ? t('vt_unsupported') : anyTimerLists ? t('vt_sources_hint') : t('vt_no_timer_lists')}
        </small>
      </div>

      {toggle('hideWhenEmpty', t('vt_hide_empty'), t('vt_hide_empty_desc'))}
      {toggle('showCancelled', t('vt_show_cancelled'), t('vt_show_cancelled_desc'))}
      <DraftField
        label={t('vt_finished_visible')}
        type="number"
        value={re.voiceTimers?.finishedVisibleSec}
        placeholder={String(VOICE_TIMERS_DEFAULTS.finishedVisibleSec)}
        onCommit={(v) => onChange({ finishedVisibleSec: parseFinishedVisibleSec(v) })}
      />
    </>
  );
}
