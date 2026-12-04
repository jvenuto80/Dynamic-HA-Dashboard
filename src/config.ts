import type { DashView } from './types';
import { getHaUrl, getHaToken } from './settings';
import template from '../addon/layouts.template.json';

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

/**
 * Generic starter dashboard, shared with the add-on seed file
 * (`addon/layouts.template.json`). Reset and a brand-new install both start
 * here (`light.living_room`, `scene.good_morning`, and similar placeholders).
 * A saved layout replaces this once `/layout` responds.
 */
export const views = template as unknown as DashView[];
