// Generic demo dashboard (layouts.json) and shared settings for the demo home.

const e = (entity_id, name, extra = {}) => ({ entity_id, name, ...extra });
const col = (title, entities) => ({ title, entities });
const row = (title, columns) => ({ title, columns });

const glance = [
  { id: 'g-lights', metric: 'lights', flyout: true },
  { id: 'g-climate', metric: 'climate', flyout: true },
  { id: 'g-people', metric: 'people', flyout: true },
  { id: 'g-media', metric: 'media', flyout: true },
];

const sceneStyles = {
  'scene.good_morning': { name: 'Morning', icon: 'mdi-weather-sunny', color: '#f59e0b' },
  'scene.movie_time': { name: 'Movie', icon: 'mdi-movie-open', color: '#a855f7' },
  'scene.good_night': { name: 'Night', icon: 'mdi-weather-night', color: '#6366f1' },
  'scene.all_off': { name: 'All Off', icon: 'mdi-lightbulb-off', color: '#64748b' },
  'scene.focus': { name: 'Focus', icon: 'mdi-head-lightbulb', color: '#3b82f6' },
};

const room = (areaId, name) => ({ entity_id: `glance.room.${areaId}`, areaId, name, size: '2x1', type: 'room' });

export const demoLayout = [
  {
    id: 'main', name: 'Home', icon: 'mdi-home', glance,
    scenes: ['scene.good_morning', 'scene.movie_time', 'scene.good_night', 'scene.all_off'], sceneStyles,
    sections: [],
    rows: [
      row('Rooms', [col('Overview', [room('living_room', 'Living Room'), room('kitchen', 'Kitchen'), room('bedroom', 'Bedroom'), room('office', 'Office')])]),
      row('Living Room', [
        col('Lights', [e('light.living_room', 'Ceiling'), e('light.reading_lamp', 'Reading Lamp'), e('light.hallway', 'Hallway')]),
        col('Security & Access', [e('lock.front_door', 'Front Door'), e('cover.garage_door', 'Garage'), e('cover.living_room_blinds', 'Blinds'), e('alarm_control_panel.home_alarm', 'Alarm')]),
        col('Climate', [e('climate.thermostat', 'Thermostat'), e('sensor.outdoor_temperature', 'Outside')]),
      ]),
      row('Kitchen', [
        col('Kitchen', [e('light.kitchen', 'Kitchen'), e('light.kitchen_island', 'Island'), e('switch.coffee_maker', 'Coffee Maker')]),
        col('Media', [e('media_player.living_room', 'Living Room Speaker')]),
      ]),
    ],
  },
  {
    id: 'bedroom', name: 'Bedroom', icon: 'mdi-bed', glance,
    scenes: ['scene.good_night', 'scene.all_off'], sceneStyles,
    sections: [],
    rows: [row('Bedroom', [
      col('Lights', [e('light.bedroom', 'Ceiling'), e('light.bedside', 'Bedside Lamp'), e('fan.bedroom_ceiling', 'Ceiling Fan')]),
      col('Comfort', [e('climate.thermostat', 'Thermostat'), e('sensor.bedroom_temperature', 'Temperature'), e('sensor.bedroom_humidity', 'Humidity')]),
      col('Media', [e('media_player.bedroom_tv', 'TV')]),
    ])],
  },
  {
    id: 'office', name: 'Office', icon: 'mdi-desk', glance,
    scenes: ['scene.focus', 'scene.all_off'], sceneStyles,
    sections: [],
    rows: [row('Office', [
      col('Lights', [e('light.office', 'Ceiling'), e('light.office_strip', 'Desk Strip'), e('switch.office_fan', 'Fan')]),
      col('Sensors', [e('sensor.office_temperature', 'Temperature'), e('sensor.home_power', 'Home Power'), e('glance.calendar', 'Up Next')]),
      col('Network', [
        e('glance.threat_map', 'Blocked Threats', { threatMap: { entity_id: 'sensor.demo_blocked_threats', maskIp: true, hideWhenEmpty: true } }),
        e('glance.voice_timers', 'Voice Timers', { voiceTimers: { sources: [
          { entity_id: 'timer_list.demo_kitchen_timers', label: 'Kitchen' },
          { entity_id: 'timer_list.demo_office_timers', label: 'Office' },
        ], hideWhenEmpty: true } }),
      ]),
    ])],
  },
  {
    id: 'media', name: 'Media', icon: 'mdi-music', kind: 'media',
    sections: [],
    rows: [row('Music', [col('Search', [e('music_assistant.search', 'Music Search')])])],
  },
  {
    id: 'vacuum', name: 'Vacuum', icon: 'mdi-robot-vacuum',
    sections: [],
    rows: [row('Cleaning', [
      col('Robot', [e('vacuum.robot', 'Robot Vacuum')]),
      col('Status', [e('sensor.robot_battery', 'Battery'), e('sensor.robot_cleaning_area', 'Last Area')]),
    ])],
  },
  {
    id: 'cameras', name: 'Cameras', icon: 'mdi-cctv', kind: 'cameras', sections: [], rows: [],
    cameras: [
      { entity_id: 'camera.front_porch', name: 'Front Porch' },
      { entity_id: 'camera.driveway', name: 'Driveway' },
      { entity_id: 'camera.backyard', name: 'Backyard' },
      { entity_id: 'camera.garage', name: 'Garage' },
    ],
  },
  {
    id: 'servers', name: 'Servers', icon: 'mdi-server', kind: 'sensors', sections: [], rows: [],
    hideGreeting: true,
    noc: {
      clientsEntity: 'sensor.network_clients',
      wanLatency: ['sensor.ping_dns_a', 'sensor.ping_dns_b', 'sensor.wan_latency'],
      nodes: [
        {
          id: 'gw', name: 'Gateway', sub: 'Router / firewall', icon: 'mdi-router-network', accent: '#3b82f6',
          metrics: [
            { id: 'cpu', entity_id: 'sensor.gateway_cpu', label: 'CPU', warn: 70, crit: 90 },
            { id: 'mem', entity_id: 'sensor.gateway_memory', label: 'Memory', warn: 80, crit: 95 },
            { id: 'lat', entity_id: 'sensor.wan_latency', label: 'WAN Latency', max: 100, warn: 60, crit: 120 },
          ],
          tempEntity: 'sensor.gateway_temperature', uptimeEntity: 'sensor.gateway_uptime',
        },
        {
          id: 'sw', name: 'Core Switch', sub: '8-port PoE switch', icon: 'mdi-switch', accent: '#06b6d4',
          metrics: [
            { id: 'cpu', entity_id: 'sensor.core_switch_cpu', label: 'CPU', warn: 70, crit: 90 },
            { id: 'mem', entity_id: 'sensor.core_switch_memory', label: 'Memory', warn: 80, crit: 95 },
          ],
          tempEntity: 'sensor.core_switch_temperature',
          ports: Array.from({ length: 8 }, (_, i) => ({
            id: `p${i + 1}`, num: String(i + 1), speed: i === 0 ? '10gbe' : 'gbe', ...(i > 0 && i < 5 ? { poe: 'poe+' } : {}),
            linkEntity: `binary_sensor.switch_port_${i + 1}_link`, poeEntity: `switch.switch_port_${i + 1}_poe`,
            client: ['Uplink', 'Access Point', 'Camera', 'Camera', 'NAS', 'Spare', 'Media Server', 'Desk'][i],
            ...(i === 0 ? { role: 'uplink', linkNodeId: 'gw' } : {}),
          })),
        },
        {
          id: 'nas', name: 'NAS', sub: 'Storage server', icon: 'mdi-nas', accent: '#22c55e',
          metrics: [
            { id: 'cpu', entity_id: 'sensor.nas_cpu', label: 'CPU', warn: 70, crit: 90 },
            { id: 'mem', entity_id: 'sensor.nas_memory', label: 'Memory', warn: 80, crit: 95 },
            { id: 'arr', entity_id: 'sensor.nas_array_used', label: 'Array Used', warn: 80, crit: 92 },
          ],
          tempEntity: 'sensor.nas_temperature',
        },
        {
          id: 'ms', name: 'Media Server', sub: 'Docker host', icon: 'mdi-server', accent: '#a855f7',
          metrics: [
            { id: 'cpu', entity_id: 'sensor.media_server_cpu', label: 'CPU', warn: 70, crit: 90 },
            { id: 'mem', entity_id: 'sensor.media_server_memory', label: 'Memory', warn: 80, crit: 95 },
          ],
          dockerWatch: ['binary_sensor.container_reverse_proxy', 'binary_sensor.container_photo_library', 'binary_sensor.container_media_library', 'binary_sensor.container_home_backup'],
          pills: [{ id: 'ct', entity_id: 'sensor.media_server_containers', icon: 'mdi-docker', label: 'containers' }],
        },
        {
          id: 'ups', name: 'UPS', sub: 'Battery backup', icon: 'mdi-battery-charging', accent: '#f59e0b',
          metrics: [
            { id: 'bat', entity_id: 'sensor.ups_battery', label: 'Battery', higherIsWorse: false, warn: 50, crit: 25 },
            { id: 'load', entity_id: 'sensor.demo_ups_load', label: 'Load', warn: 70, crit: 90 },
            { id: 'rt', entity_id: 'sensor.ups_runtime', label: 'Runtime', max: 60, higherIsWorse: false, warn: 15, crit: 8 },
          ],
          statusEntity: 'sensor.demo_ups_status', statusCrit: ['on battery', 'low battery'],
        },
      ],
      panels: [
        { id: 'wan', type: 'wan', title: 'Internet', subtitle: 'Gateway · live latency', span: 1.5,
          stats: [
            { id: 's1', entity_id: 'sensor.ping_dns_a', label: 'DNS A', unit: 'ms' },
            { id: 's2', entity_id: 'sensor.ping_dns_b', label: 'DNS B', unit: 'ms' },
            { id: 's3', entity_id: 'sensor.wan_download', label: 'Download', unit: 'Mbps' },
            { id: 's4', entity_id: 'sensor.wan_upload', label: 'Upload', unit: 'Mbps' },
          ],
          series: ['sensor.ping_dns_a', 'sensor.ping_dns_b'] },
        { id: 'st', type: 'storage', title: 'Storage', subtitle: 'NAS array',
          donuts: [{ id: 'd1', entity_id: 'sensor.nas_array_used', label: 'Array' }] },
        { id: 'pw', type: 'power', title: 'Power', subtitle: 'Battery backup',
          units: [{ id: 'u1', name: 'UPS', batteryEntity: 'sensor.ups_battery', runtimeEntity: 'sensor.ups_runtime', loadEntity: 'sensor.demo_ups_load', statusEntity: 'sensor.demo_ups_status' }] },
      ],
    },
  },
];

export const demoSettings = {
  weatherEntity: 'weather.forecast_home',
  people: [
    { entity_id: 'person.alex', name: 'Alex' },
    { entity_id: 'person.sam', name: 'Sam' },
  ],
  calendarChip: true,
  nowPlayingTakeover: false,
  calendarEntities: ['calendar.family'],
};
