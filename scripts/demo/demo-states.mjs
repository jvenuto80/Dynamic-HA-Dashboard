// Generic demo home used by the screenshot / clip scripts. Every name here is
// made up: no real household, network or device. Edit freely.

export const DEMO_HA_URL = 'http://homeassistant.local:8123';
export const DEMO_TOKEN = 'demo-token';

const now = () => Date.now() / 1000;

/** entity_id -> [state, attributes] */
export function demoStates() {
  const s = {};
  const add = (id, state, attrs = {}) => {
    s[id] = { state: String(state), attributes: attrs };
  };
  const light = (id, name, on, extra = {}) =>
    add(id, on ? 'on' : 'off', {
      friendly_name: name,
      supported_color_modes: extra.rgb ? ['rgb', 'color_temp'] : ['brightness'],
      color_mode: on ? (extra.rgb ? 'rgb' : 'brightness') : null,
      brightness: on ? (extra.brightness ?? 180) : null,
      rgb_color: on && extra.rgb ? extra.rgb : null,
      min_color_temp_kelvin: 2000,
      max_color_temp_kelvin: 6500,
      supported_features: 32,
      ...(extra.attrs || {}),
    });

  // People (no pictures: the header shows initials)
  add('person.alex', 'home', { friendly_name: 'Alex' });
  add('person.sam', 'home', { friendly_name: 'Sam' });

  // Lights
  light('light.living_room', 'Living Room', true, { rgb: [255, 150, 80], brightness: 200 });
  light('light.reading_lamp', 'Reading Lamp', true, { brightness: 120 });
  light('light.kitchen', 'Kitchen', true, { brightness: 255 });
  light('light.kitchen_island', 'Island Pendants', false);
  light('light.bedroom', 'Bedroom', false);
  light('light.bedside', 'Bedside Lamp', true, { rgb: [120, 110, 255], brightness: 90 });
  light('light.hallway', 'Hallway', false);
  light('light.office', 'Office', true, { brightness: 230 });
  light('light.office_strip', 'Desk Light Strip', true, { rgb: [40, 200, 255], brightness: 160 });
  light('light.patio', 'Patio String Lights', false);

  // Switches & fans
  add('switch.coffee_maker', 'off', { friendly_name: 'Coffee Maker', icon: 'mdi:coffee-maker' });
  add('switch.office_fan', 'on', { friendly_name: 'Office Fan', icon: 'mdi:fan' });
  add('fan.bedroom_ceiling', 'off', { friendly_name: 'Ceiling Fan', percentage: 0, supported_features: 1 });

  // Covers & lock
  add('cover.garage_door', 'closed', { friendly_name: 'Garage', device_class: 'garage', supported_features: 3 });
  add('cover.living_room_blinds', 'open', { friendly_name: 'Blinds', device_class: 'blind', current_position: 45, supported_features: 15 });
  add('lock.front_door', 'locked', { friendly_name: 'Front Door' });
  add('alarm_control_panel.home_alarm', 'armed_home', { friendly_name: 'Alarm', supported_features: 63, code_format: null });

  // Climate & sensors
  add('climate.thermostat', 'heat_cool', {
    friendly_name: 'Thermostat', current_temperature: 71, target_temp_low: 68, target_temp_high: 75,
    hvac_modes: ['off', 'heat', 'cool', 'heat_cool'], hvac_action: 'idle', min_temp: 50, max_temp: 90,
    target_temp_step: 1, supported_features: 2, current_humidity: 44,
  });
  const sensor = (id, name, val, unit, dc, extra = {}) =>
    add(id, val, { friendly_name: name, unit_of_measurement: unit, device_class: dc, state_class: 'measurement', ...extra });
  sensor('sensor.living_room_temperature', 'Living Room Temperature', 71.2, '°F', 'temperature');
  sensor('sensor.living_room_humidity', 'Living Room Humidity', 44, '%', 'humidity');
  sensor('sensor.kitchen_temperature', 'Kitchen Temperature', 72.4, '°F', 'temperature');
  sensor('sensor.bedroom_temperature', 'Bedroom Temperature', 68.9, '°F', 'temperature');
  sensor('sensor.bedroom_humidity', 'Bedroom Humidity', 47, '%', 'humidity');
  sensor('sensor.office_temperature', 'Office Temperature', 73.1, '°F', 'temperature');
  sensor('sensor.outdoor_temperature', 'Outdoor Temperature', 58.3, '°F', 'temperature');
  sensor('sensor.home_power', 'Home Power', 1240, 'W', 'power');
  add('binary_sensor.front_door', 'off', { friendly_name: 'Front Door Contact', device_class: 'door' });
  add('binary_sensor.back_door', 'off', { friendly_name: 'Back Door Contact', device_class: 'door' });
  add('binary_sensor.kitchen_leak', 'off', { friendly_name: 'Kitchen Leak', device_class: 'moisture' });
  add('binary_sensor.hallway_motion', 'on', { friendly_name: 'Hallway Motion', device_class: 'motion' });

  // Scenes
  add('scene.good_morning', 'scening', { friendly_name: 'Good Morning', icon: 'mdi:weather-sunny' });
  add('scene.movie_time', 'scening', { friendly_name: 'Movie Time', icon: 'mdi:movie-open' });
  add('scene.good_night', 'scening', { friendly_name: 'Good Night', icon: 'mdi:weather-night' });
  add('scene.all_off', 'scening', { friendly_name: 'All Off', icon: 'mdi:lightbulb-off' });
  add('scene.focus', 'scening', { friendly_name: 'Focus', icon: 'mdi:head-lightbulb' });

  // Media
  const t = now();
  add('media_player.living_room', 'playing', {
    friendly_name: 'Living Room Speaker', volume_level: 0.32, is_volume_muted: false,
    media_content_type: 'music', media_title: 'Sunset Boulevard', media_artist: 'The Demo Band',
    media_album_name: 'Placeholder Nights', media_duration: 243, media_position: 61,
    media_position_updated_at: new Date(t * 1000).toISOString(),
    entity_picture: '/api/media_player_proxy/media_player.living_room?token=demo&cache=1',
    supported_features: 152463, app_id: 'music_assistant', mass_player_type: 'player',
  });
  add('media_player.kitchen_speaker', 'idle', { friendly_name: 'Kitchen Speaker', volume_level: 0.2, supported_features: 152463, mass_player_type: 'player' });
  add('media_player.bedroom_tv', 'off', { friendly_name: 'Bedroom TV', supported_features: 21437 });

  // Vacuum (+ companion map camera)
  add('vacuum.robot', 'docked', {
    friendly_name: 'Robot Vacuum', battery_level: 92, fan_speed: 'Standard',
    fan_speed_list: ['Quiet', 'Standard', 'Strong', 'Turbo'], status: 'Charging complete', supported_features: 13436,
  });
  sensor('sensor.robot_battery', 'Robot Vacuum Battery', 92, '%', 'battery');
  sensor('sensor.robot_cleaning_area', 'Robot Cleaning Area', 54, 'm²', null);
  add('camera.robot_map', 'idle', { friendly_name: 'Robot Vacuum Map', access_token: 'demo', entity_picture: '/api/camera_proxy/camera.robot_map?token=demo' });

  // Cameras
  for (const [id, name] of [
    ['camera.front_porch', 'Front Porch'],
    ['camera.driveway', 'Driveway'],
    ['camera.backyard', 'Backyard'],
    ['camera.garage', 'Garage'],
  ]) {
    add(id, 'streaming', { friendly_name: name, access_token: 'demo', entity_picture: `/api/camera_proxy/${id}?token=demo`, supported_features: 2 });
  }

  // Weather & calendar
  add('weather.forecast_home', 'partlycloudy', {
    friendly_name: 'Forecast Home', temperature: 58, temperature_unit: '°F', humidity: 62,
    wind_speed: 8, wind_speed_unit: 'mph', pressure: 30.1, pressure_unit: 'inHg', supported_features: 3,
  });
  add('calendar.family', 'off', { friendly_name: 'Family', message: 'Book club', start_time: '2026-12-05 19:00:00' });

  // Servers / network (generic homelab)
  sensor('sensor.gateway_cpu', 'Gateway CPU', 23, '%', null);
  sensor('sensor.gateway_memory', 'Gateway Memory', 58, '%', null);
  sensor('sensor.gateway_temperature', 'Gateway Temperature', 52, '°C', 'temperature');
  sensor('sensor.gateway_uptime', 'Gateway Uptime', 1123200, 's', 'duration');
  sensor('sensor.wan_latency', 'WAN Latency', 14, 'ms', null);
  sensor('sensor.wan_download', 'WAN Download', 612, 'Mbit/s', 'data_rate');
  sensor('sensor.wan_upload', 'WAN Upload', 48, 'Mbit/s', 'data_rate');
  sensor('sensor.ping_dns_a', 'Ping DNS A', 11, 'ms', null);
  sensor('sensor.ping_dns_b', 'Ping DNS B', 17, 'ms', null);
  sensor('sensor.core_switch_cpu', 'Core Switch CPU', 9, '%', null);
  sensor('sensor.core_switch_memory', 'Core Switch Memory', 31, '%', null);
  sensor('sensor.core_switch_temperature', 'Core Switch Temperature', 44, '°C', 'temperature');
  for (let p = 1; p <= 8; p++) {
    add(`binary_sensor.switch_port_${p}_link`, p === 6 ? 'off' : 'on', { friendly_name: `Port ${p} Link`, device_class: 'connectivity' });
    add(`switch.switch_port_${p}_poe`, p <= 4 ? 'on' : 'off', { friendly_name: `Port ${p} PoE` });
  }
  sensor('sensor.nas_cpu', 'NAS CPU', 17, '%', null);
  sensor('sensor.nas_memory', 'NAS Memory', 46, '%', null);
  sensor('sensor.nas_array_used', 'NAS Array Used', 62, '%', null);
  sensor('sensor.nas_temperature', 'NAS Temperature', 39, '°C', 'temperature');
  sensor('sensor.media_server_cpu', 'Media Server CPU', 34, '%', null);
  sensor('sensor.media_server_memory', 'Media Server Memory', 61, '%', null);
  sensor('sensor.media_server_containers', 'Media Server Containers', 18, null, null);
  sensor('sensor.ups_battery', 'UPS Battery', 100, '%', 'battery');
  sensor('sensor.demo_ups_load', 'UPS Load', 27, '%', null);
  sensor('sensor.ups_runtime', 'UPS Runtime', 38, 'min', null);
  add('sensor.demo_ups_status', 'Online', { friendly_name: 'UPS Status' });
  sensor('sensor.network_clients', 'Network Clients', 37, null, null);
  // Threat map demo: documentation-range IPs only (RFC 5737 / RFC 3849).
  const threats = [
    { ip: '203.0.113.24', country: 'Brazil', cc: 'BR' },
    { ip: '198.51.100.77', country: 'Germany', cc: 'DE', lat: 50.1, lon: 8.7 },
    { ip: '192.0.2.143', cc: 'JP' },
    { ip: '2001:db8:4c2:9::17', country: 'Australia', cc: 'AU' },
    { ip: '203.0.113.201', country: 'South Africa' },
    { ip: '198.51.100.5', country: 'Canada', cc: 'CA' },
  ];
  add('sensor.demo_blocked_threats', String(threats.length), {
    friendly_name: 'Blocked Threats', icon: 'mdi:shield-alert', threats, home: { lat: 39.8, lon: -98.6 },
  });
  // Voice satellite timer lists (HA 2026.12 timer_list); state = active timer count.
  for (const [id, name] of DEMO_TIMER_LISTS) {
    add(id, String(demoTimers(id).filter((t) => t.status === 'active').length), { friendly_name: name, icon: 'mdi:timer-outline' });
  }
  for (const c of ['reverse_proxy', 'photo_library', 'media_library', 'home_backup']) {
    add(`binary_sensor.container_${c}`, 'on', { friendly_name: `Container ${c.replace(/_/g, ' ')}`, device_class: 'running' });
  }

  return s;
}

/** Demo voice satellite timer lists: [entity_id, friendly name]. */
export const DEMO_TIMER_LISTS = [
  ['timer_list.demo_kitchen_timers', 'Kitchen Satellite Timers'],
  ['timer_list.demo_office_timers', 'Office Satellite Timers'],
];

/** Timers for a demo timer_list, relative to now (HA timer_list payload shape). */
export function demoTimers(entityId) {
  const t = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const timer = (o) => ({ name: null, finishes_at: null, paused_remaining: null, ended_at: null, ...o });
  if (entityId === 'timer_list.demo_kitchen_timers') {
    return [
      timer({ timer_id: 'demo-pasta', name: 'pasta', status: 'active', created_duration: 600, total_duration: 600,
        created_at: iso(t - 180_000), finishes_at: iso(t + 420_000), remaining: 420 }),
      timer({ timer_id: 'demo-eggs', status: 'finished', created_duration: 300, total_duration: 300,
        created_at: iso(t - 360_000), ended_at: iso(t - 60_000), remaining: 0 }),
    ];
  }
  if (entityId === 'timer_list.demo_office_timers') {
    return [
      timer({ timer_id: 'demo-tea', name: 'tea', status: 'paused', created_duration: 240, total_duration: 240,
        created_at: iso(t - 600_000), paused_remaining: 95, remaining: 95 }),
    ];
  }
  return null;
}

export const DEMO_AREAS = [
  ['living_room', 'Living Room', 'mdi:sofa'],
  ['kitchen', 'Kitchen', 'mdi:silverware-fork-knife'],
  ['bedroom', 'Bedroom', 'mdi:bed'],
  ['office', 'Office', 'mdi:desk'],
  ['patio', 'Patio', 'mdi:flower'],
];

/** entity_id -> area_id, for room summary tiles. */
export const DEMO_ENTITY_AREAS = {
  'light.living_room': 'living_room', 'light.reading_lamp': 'living_room', 'cover.living_room_blinds': 'living_room',
  'sensor.living_room_temperature': 'living_room', 'sensor.living_room_humidity': 'living_room', 'media_player.living_room': 'living_room',
  'light.kitchen': 'kitchen', 'light.kitchen_island': 'kitchen', 'switch.coffee_maker': 'kitchen', 'sensor.kitchen_temperature': 'kitchen',
  'binary_sensor.kitchen_leak': 'kitchen', 'media_player.kitchen_speaker': 'kitchen',
  'light.bedroom': 'bedroom', 'light.bedside': 'bedroom', 'fan.bedroom_ceiling': 'bedroom', 'sensor.bedroom_temperature': 'bedroom',
  'sensor.bedroom_humidity': 'bedroom', 'media_player.bedroom_tv': 'bedroom',
  'light.office': 'office', 'light.office_strip': 'office', 'switch.office_fan': 'office', 'sensor.office_temperature': 'office',
  'light.patio': 'patio', 'sensor.outdoor_temperature': 'patio',
};
