import { describe, expect, it, vi } from 'vitest';
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

const settings = vi.hoisted(() => ({ weatherEntity: '' }));

vi.mock('../settings', () => ({
  getSettings: () => settings,
}));

import { resolveWeatherId } from './weather';

function ent(id: string): HassEntity {
  return { entity_id: id, state: 'sunny', attributes: {}, last_changed: '', last_updated: '' } as HassEntity;
}

function entities(...ids: string[]): HassEntities {
  return Object.fromEntries(ids.map((id) => [id, ent(id)]));
}

describe('resolveWeatherId', () => {
  it('prefers a configured entity that still exists', () => {
    settings.weatherEntity = 'weather.backyard';
    expect(resolveWeatherId(entities('weather.aaa', 'weather.forecast_home', 'weather.backyard'))).toBe('weather.backyard');
  });

  it('ignores a configured entity that is gone and uses forecast_home', () => {
    settings.weatherEntity = 'weather.removed';
    expect(resolveWeatherId(entities('weather.aaa', 'weather.forecast_home'))).toBe('weather.forecast_home');
  });

  it('uses the first weather entity when forecast_home is absent', () => {
    settings.weatherEntity = '';
    expect(resolveWeatherId(entities('weather.zebra', 'weather.alpha'))).toBe('weather.alpha');
  });

  it('returns undefined when the instance has no weather entity', () => {
    settings.weatherEntity = '';
    expect(resolveWeatherId(entities('light.kitchen'))).toBeUndefined();
  });
});
