import { describe, expect, it } from 'vitest';
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { cameraEntries } from './cameras';

function ent(id: string, name?: string): HassEntity {
  return {
    entity_id: id,
    state: 'idle',
    attributes: name ? { friendly_name: name } : {},
    last_changed: '',
    last_updated: '',
  } as HassEntity;
}

function entities(...list: HassEntity[]): HassEntities {
  return Object.fromEntries(list.map((e) => [e.entity_id, e]));
}

describe('cameraEntries', () => {
  const discovered = entities(
    ent('camera.yard', 'Yard'),
    ent('camera.front_door', 'Front Door'),
    ent('light.kitchen', 'Kitchen'),
  );

  it('discovers every camera sorted by friendly name when the list is missing or empty', () => {
    const expected = [
      { entity_id: 'camera.front_door', name: 'Front Door' },
      { entity_id: 'camera.yard', name: 'Yard' },
    ];
    expect(cameraEntries(undefined, discovered)).toEqual(expected);
    expect(cameraEntries([], discovered)).toEqual(expected);
  });

  it('uses the entity id when a discovered camera has no friendly name', () => {
    const list = cameraEntries(undefined, entities(ent('camera.gate')));
    expect(list).toEqual([{ entity_id: 'camera.gate', name: 'camera.gate' }]);
  });

  it('keeps an explicit list in stored order and prefers a saved name', () => {
    const list = cameraEntries(
      [
        { entity_id: 'camera.yard', name: 'Back' },
        { entity_id: 'camera.missing' },
      ],
      discovered,
    );
    expect(list).toEqual([
      { entity_id: 'camera.yard', name: 'Back' },
      { entity_id: 'camera.missing', name: 'camera.missing' },
    ]);
  });

  it('falls back to friendly_name for an explicit camera without a saved name', () => {
    expect(cameraEntries([{ entity_id: 'camera.front_door' }], discovered)).toEqual([
      { entity_id: 'camera.front_door', name: 'Front Door' },
    ]);
  });
});
