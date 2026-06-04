import type { SceneConfig, PersonConfig, Room, DashView } from './types';
import { getHaUrl, getHaToken } from './settings';

// Live bindings: ES module imports update when these are reassigned, so calling
// refreshConnection() after adopting a server-shared connection updates every
// consumer (image/camera URL builders, the WebSocket hook, etc.).
export let HA_URL = getHaUrl();
export let HA_TOKEN = getHaToken();

/** Re-read the effective connection (used after hydrating from the server). */
export function refreshConnection(): void {
  HA_URL = getHaUrl();
  HA_TOKEN = getHaToken();
}

export const scenes: SceneConfig[] = [
  // Global
  { entity_id: 'input_boolean.example_3594', name: 'Party', icon: 'mdi-party-popper', color: '#a855f7' },
  { entity_id: 'input_boolean.example_3384', name: 'Night', icon: 'mdi-bed', color: '#6366f1' },
  { entity_id: 'scene.example_3019', name: 'Lights On', icon: 'mdi-lightbulb-on', color: '#f59e0b' },
  { entity_id: 'scene.example_2914', name: 'Lights Off', icon: 'mdi-lightbulb-off', color: '#64748b' },
  { entity_id: 'input_boolean.example_2364', name: 'Away', icon: 'mdi-home-export-outline', color: '#10b981' },
  // Bedroom
  { entity_id: 'scene.example_2915', name: 'Lamps On', icon: 'mdi-lamp', color: '#f59e0b' },
  { entity_id: 'scene.example_2796', name: 'Lamps Off', icon: 'mdi-lamp', color: '#64748b' },
  { entity_id: 'scene.example_2370', name: 'Fan Light On', icon: 'mdi-ceiling-fan-light', color: '#f59e0b' },
  { entity_id: 'scene.example_2250', name: 'Fan Light Off', icon: 'mdi-ceiling-fan', color: '#64748b' },
  // Guest
  { entity_id: 'scene.example_3129', name: 'Lamps On', icon: 'mdi-lamp', color: '#f59e0b' },
  { entity_id: 'scene.example_2369', name: 'All Off', icon: 'mdi-lightbulb-off', color: '#64748b' },
  { entity_id: 'scene.example_2525', name: 'Bath Day', icon: 'mdi-shower', color: '#38bdf8' },
  { entity_id: 'scene.example_3020', name: 'Bath Night', icon: 'mdi-shower', color: '#6366f1' },
  // Office
  { entity_id: 'scene.example_3716', name: 'Office', icon: 'mdi-desktop-tower-monitor', color: '#3b82f6' },
  { entity_id: 'scene.example_3701', name: 'Office Off', icon: 'mdi-desktop-tower-monitor', color: '#64748b' },
  { entity_id: 'scene.example_2526', name: 'No Blinds', icon: 'mdi-blinds', color: '#3b82f6' },
  { entity_id: 'scene.example_3393', name: 'Blinds Up', icon: 'mdi-blinds-open', color: '#f59e0b' },
  { entity_id: 'scene.example_3235', name: 'Blinds Down', icon: 'mdi-blinds', color: '#64748b' },
  // Outdoor
  { entity_id: 'scene.example_1981', name: 'Backyard', icon: 'mdi-weather-sunset', color: '#f97316' },
  { entity_id: 'scene.example_3717', name: 'Pool Time', icon: 'mdi-pool', color: '#06b6d4' },
  { entity_id: 'scene.example_3604', name: 'Pool Off', icon: 'mdi-pool', color: '#64748b' },
];

export const persons: PersonConfig[] = [
  { entity_id: 'person.example_3798', name: 'Alex' },
  { entity_id: 'person.example_3728', name: 'Sam' },
];

export const rooms: Room[] = [
  {
    id: 'living_room',
    name: 'Living Room',
    icon: 'mdi-sofa',
    entities: [
      { entity_id: 'light.example_3387', name: 'Lamps' },
      { entity_id: 'light.example_2365', name: 'Overhead' },
      { entity_id: 'light.example_2904', name: 'Fan' },
      { entity_id: 'cover.living_room_blinds', name: 'Blinds' },
      { entity_id: 'media_player.example_2244', name: 'TV' },
    ],
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    icon: 'mdi-countertop',
    entities: [
      { entity_id: 'light.example_3517', name: 'Lights' },
      { entity_id: 'light.example_3119', name: 'Table' },
      { entity_id: 'light.example_3682', name: 'Dining' },
    ],
  },
  {
    id: 'hallway',
    name: 'Hallway & Foyer',
    icon: 'mdi-foot-print',
    entities: [
      { entity_id: 'light.example_3779', name: 'Foyer' },
      { entity_id: 'light.example_3515', name: 'Hallway' },
      { entity_id: 'light.example_3645', name: 'Hall Lamp' },
      { entity_id: 'light.example_3453', name: 'Bath' },
      { entity_id: 'switch.example_3667', name: 'Attic' },
    ],
  },
  {
    id: 'bedroom',
    name: 'Master Bedroom',
    icon: 'mdi-bed-king',
    entities: [
      { entity_id: 'light.example_2905', name: 'All Lights' },
      { entity_id: 'light.example_3595', name: 'Lamps' },
      { entity_id: 'light.example_3219', name: 'Fan' },
      { entity_id: 'light.example_3318', name: 'Overhead' },
      { entity_id: 'light.example_3765', name: 'Fan Light' },
      { entity_id: 'media_player.example_3325', name: 'TV' },
      { entity_id: 'climate.example_3638', name: 'Climate' },
    ],
  },
  {
    id: 'master_bath',
    name: 'Master Bath',
    icon: 'mdi-shower',
    entities: [
      { entity_id: 'light.example_3714', name: 'Toilet' },
      { entity_id: 'light.example_3683', name: 'Sink' },
    ],
  },
  {
    id: 'office',
    name: 'Office',
    icon: 'mdi-desktop-tower-monitor',
    entities: [
      { entity_id: 'light.example_3599', name: 'Lights' },
      { entity_id: 'light.example_3320', name: 'Fan' },
      { entity_id: 'light.example_3647', name: 'Lamps' },
      { entity_id: 'light.example_3790', name: 'WLED' },
      { entity_id: 'cover.example_3589', name: 'Blinds' },
      { entity_id: 'switch.example_2961', name: 'TV Center' },
      { entity_id: 'switch.example_3562', name: 'Printer' },
      { entity_id: 'media_player.example_3015', name: 'Shield' },
      { entity_id: 'climate.example_1853', name: 'Climate' },
      { entity_id: 'sensor.example_3480', name: 'Power' },
    ],
  },
  {
    id: 'cs_office',
    name: "C's Office",
    icon: 'mdi-laptop',
    entities: [
      { entity_id: 'light.example_3699', name: 'Lights' },
      { entity_id: 'switch.example_3357', name: 'Desk Lamp' },
    ],
  },
  {
    id: 'guest_room',
    name: 'Guest Room',
    icon: 'mdi-bed-double',
    entities: [
      { entity_id: 'light.example_2503', name: 'Fan Lights' },
      { entity_id: 'switch.example_3669', name: 'Lamps' },
      { entity_id: 'light.example_3514', name: 'Bathroom' },
      { entity_id: 'sensor.example_1765', name: 'Temperature' },
    ],
  },
  {
    id: 'outdoor',
    name: 'Outdoor',
    icon: 'mdi-tree',
    entities: [
      { entity_id: 'light.example_3508', name: 'Porch' },
      { entity_id: 'light.example_3117', name: 'Floodlight' },
      { entity_id: 'light.example_3118', name: 'Spotlights' },
    ],
  },
  {
    id: 'garage',
    name: 'Garage',
    icon: 'mdi-garage',
    entities: [
      { entity_id: 'cover.example_3446', name: 'Door' },
      { entity_id: 'light.example_3386', name: 'Door Light' },
      { entity_id: 'switch.example_2857', name: 'Overhead' },
    ],
  },
];

export const cameras = [
  { entity_id: 'camera.example_627', name: 'Front Door' },
  { entity_id: 'camera.example_628', name: 'Front Yard' },
  { entity_id: 'camera.example_789', name: 'Backyard' },
  { entity_id: 'camera.example_938', name: 'Garage' },
  { entity_id: 'camera.example_1355', name: 'Porch Camera' },
];

export const locks = [
  { entity_id: 'lock.example_3797', name: 'Front Door' },
  { entity_id: 'lock.example_3751', name: 'Back Door' },
];

export const climateEntities = [
  { entity_id: 'climate.example_3638', name: 'Downstairs' },
  { entity_id: 'climate.example_1853', name: 'Upstairs' },
];

export const sensorWidgets = [
  { entity_id: 'sensor.example_2679', name: 'Downstairs', icon: 'mdi-thermometer', unit: '°F' },
  { entity_id: 'sensor.example_3052', name: 'Humidity', icon: 'mdi-water-percent', unit: '%' },
  { entity_id: 'sensor.example_3480', name: 'Office Power', icon: 'mdi-flash', unit: 'W' },
  { entity_id: 'sensor.example_3256', name: 'Server', icon: 'mdi-server', unit: 'W' },
  { entity_id: 'sensor.example_2927', name: 'Energy Cycle', icon: 'mdi-currency-usd', unit: 'kWh' },
  { entity_id: 'sensor.example_2843', name: 'Unraid CPU', icon: 'mdi-chip', unit: '°C' },
];

/**
 * Dashboard views — mirrors the Home Assistant Lovelace dashboard tabs and their
 * titled sections. Generated from the live HA config (scripts/extract-views.mjs).
 */
export const views: DashView[] = [
  {
    id: 'main',
    name: 'Home',
    icon: 'mdi-home',
    scenes: [
      'input_boolean.example_3594',
      'input_boolean.example_3384',
      'scene.example_3019',
      'scene.example_2914',
      'scene.example_1981',
      'scene.example_3717',
      'input_boolean.example_2364',
    ],
    sections: [
      {
        title: 'Lighting',
        entities: [
          { entity_id: 'light.example_3387', name: 'Living Room' },
          { entity_id: 'light.example_2365', name: 'Overhead' },
          { entity_id: 'light.example_2904', name: 'Fan' },
          { entity_id: 'light.example_3517', name: 'Kitchen' },
          { entity_id: 'light.example_3119', name: 'Table' },
          { entity_id: 'light.example_3682', name: 'Dining' },
          { entity_id: 'light.example_3779', name: 'Foyer' },
          { entity_id: 'light.example_3515', name: 'Hallway' },
          { entity_id: 'light.example_3645', name: 'Hall Lamp' },
        ],
      },
      {
        title: 'Security & Access',
        entities: [
          { entity_id: 'lock.example_3797', name: 'Front Door' },
          { entity_id: 'lock.example_3751', name: 'Back Door' },
          { entity_id: 'cover.example_3446', name: 'Garage', camera: 'camera.example_938' },
          { entity_id: 'cover.living_room_blinds', name: 'Blinds' },
        ],
      },
      {
        title: 'Outdoor',
        entities: [
          { entity_id: 'light.example_3508', name: 'Porch' },
          { entity_id: 'light.example_3117', name: 'Floodlight' },
          { entity_id: 'light.example_3118', name: 'Spotlights' },
        ],
      },
      {
        title: 'Climate & Utilities',
        entities: [
          { entity_id: 'climate.example_3638', name: 'Downstairs' },
          { entity_id: 'light.example_3386', name: 'Garage Light' },
          { entity_id: 'switch.example_2857', name: 'Garage Overhead' },
          { entity_id: 'switch.example_3667', name: 'Attic' },
          { entity_id: 'light.example_3453', name: 'Downstairs Bath' },
        ],
      },
      {
        title: 'Quick Actions',
        entities: [
          { entity_id: 'script.example_2371', name: 'Find Remote' },
          { entity_id: 'input_boolean.example_3384', name: 'Night' },
          { entity_id: 'input_boolean.example_2364', name: 'Away' },
        ],
      },
    ],
  },
  {
    id: 'bedroom',
    name: 'Bedroom',
    icon: 'mdi-bed-king',
    scenes: [
      'scene.example_2915',
      'scene.example_2796',
      'scene.example_2370',
      'scene.example_2250',
      'input_boolean.example_3384',
    ],
    sections: [
      {
        title: 'Bedroom Lighting',
        entities: [
          { entity_id: 'light.example_2905', name: 'All Lights' },
          { entity_id: 'light.example_3595', name: 'Lamps' },
          { entity_id: 'light.example_3219', name: 'Fan' },
        ],
      },
      {
        title: 'Master Bath',
        entities: [
          { entity_id: 'light.example_3714', name: 'Toilet' },
          { entity_id: 'light.example_3683', name: 'Sink' },
          { entity_id: 'light.example_3318', name: 'Overhead' },
          { entity_id: 'light.example_3765', name: 'Fan' },
        ],
      },
      {
        title: 'Outdoor',
        entities: [
          { entity_id: 'light.example_3508', name: 'Porch' },
          { entity_id: 'light.example_3117', name: 'Floodlight' },
          { entity_id: 'light.example_3118', name: 'Spotlights' },
        ],
      },
      {
        title: 'Climate & Quick Actions',
        entities: [
          { entity_id: 'climate.example_3638', name: 'Downstairs' },
          { entity_id: 'script.example_1877', name: 'Find Remote' },
        ],
      },
    ],
  },
  {
    id: 'guest',
    name: 'Guest',
    icon: 'mdi-bed-double',
    scenes: [
      'scene.example_3129',
      'scene.example_2369',
      'scene.example_2525',
      'scene.example_3020',
    ],
    sections: [
      {
        title: 'Guest Room',
        entities: [
          { entity_id: 'light.example_2503', name: 'Fan Lights' },
          { entity_id: 'switch.example_3669', name: 'Lamps' },
        ],
      },
      {
        title: 'Climate',
        entities: [
          { entity_id: 'climate.example_1853', name: 'Upstairs' },
          { entity_id: 'sensor.example_1765', name: 'Temperature' },
        ],
      },
    ],
  },
  {
    id: 'office',
    name: 'Office',
    icon: 'mdi-desktop-tower-monitor',
    scenes: [
      'scene.example_3716',
      'scene.example_3701',
      'scene.example_2526',
      'scene.example_3393',
      'scene.example_3235',
    ],
    sections: [
      {
        title: 'Office Lighting',
        entities: [
          { entity_id: 'light.example_3599', name: 'Lights' },
          { entity_id: 'light.example_3320', name: 'Fan' },
          { entity_id: 'light.example_3647', name: 'Lamps' },
          { entity_id: 'light.example_3790', name: 'WLED' },
        ],
      },
      {
        title: 'Devices & Blinds',
        entities: [
          { entity_id: 'switch.example_2961', name: 'TV Center' },
          { entity_id: 'switch.example_3562', name: 'Printer' },
          { entity_id: 'cover.example_3589', name: 'Blinds' },
        ],
      },
      {
        title: 'Climate & Utilities',
        entities: [
          { entity_id: 'climate.example_1853', name: 'Upstairs' },
          { entity_id: 'light.example_3514', name: 'Guest Bath' },
          { entity_id: 'script.example_2798', name: 'Restart Matter' },
          { entity_id: 'input_boolean.example_720', name: 'Pause Auto Lights' },
        ],
      },
    ],
  },
  {
    id: 'cs_office',
    name: "C's Office",
    icon: 'mdi-laptop',
    scenes: [
      'scene.example_3716',
    ],
    sections: [
      {
        title: 'Lighting',
        entities: [
          { entity_id: 'light.example_3699', name: 'Lights' },
          { entity_id: 'switch.example_3357', name: 'Desk Lamp' },
        ],
      },
    ],
  },
  {
    id: 'radio',
    name: 'Media',
    icon: 'mdi-radio',
    kind: 'media',
    scenes: [
      'input_boolean.example_3594',
      'input_boolean.example_3384',
    ],
    sections: [
      {
        title: 'Media Players',
        entities: [
          { entity_id: 'media_player.example_2244', name: 'Living Room TV' },
          { entity_id: 'media_player.example_3325', name: 'Bedroom TV' },
        ],
      },
    ],
  },
  {
    id: 'vacuum',
    name: 'Vacuum',
    icon: 'mdi-robot-vacuum',
    sections: [
      {
        title: 'Robot',
        entities: [
          { entity_id: 'vacuum.example_3711', name: 'Robot Vacuum' },
          { entity_id: 'select.example_2528', name: 'Cleaning Mode' },
        ],
      },
    ],
  },
  {
    id: 'servers',
    name: 'Servers',
    icon: 'mdi-server-network',
    kind: 'sensors',
    sections: [
      {
        title: 'Temperatures',
        entities: [
          { entity_id: 'sensor.example_1803', name: 'UDM SE' },
          { entity_id: 'sensor.example_2953', name: 'UNVR' },
          { entity_id: 'sensor.example_1690', name: 'Switch' },
        ],
      },
      {
        title: 'Utilization',
        entities: [
          { entity_id: 'sensor.example_2437', name: 'UDM CPU' },
          { entity_id: 'sensor.example_2954', name: 'UNVR CPU' },
          { entity_id: 'sensor.example_1194', name: 'Switch CPU' },
          { entity_id: 'sensor.example_2040', name: 'UDM Mem' },
          { entity_id: 'sensor.example_2577', name: 'UNVR Mem' },
          { entity_id: 'sensor.example_891', name: 'Switch Mem' },
        ],
      },
      {
        title: 'Storage & Power',
        entities: [
          { entity_id: 'sensor.example_2440', name: 'NVR Storage' },
          { entity_id: 'sensor.example_1922', name: 'Rec. Days' },
          { entity_id: 'sensor.example_2686', name: 'Unraid Used' },
          { entity_id: 'sensor.example_3075', name: 'UPS Runtime' },
          { entity_id: 'sensor.example_2547', name: 'Pi UPS' },
        ],
      },
      {
        title: 'Network',
        entities: [
          { entity_id: 'sensor.example_1802', name: 'Cloudflare' },
          { entity_id: 'sensor.example_2297', name: 'Google' },
        ],
      },
    ],
  },
  {
    id: 'cameras',
    name: 'Cameras',
    icon: 'mdi-cctv',
    kind: 'cameras',
    sections: [],
  },
];
