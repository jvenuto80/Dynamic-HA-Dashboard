import { describe, expect, it, vi } from 'vitest';
import type { HassEntities } from 'home-assistant-js-websocket';

const settings = vi.hoisted(() => ({
  people: [] as { entity_id: string; name?: string }[],
}));

vi.mock('../settings', () => ({
  getSettings: () => settings,
}));

import { resolvePersons } from './persons';

function entities(specs: [string, string?][]): HassEntities {
  return Object.fromEntries(
    specs.map(([id, name]) => [
      id,
      { entity_id: id, state: 'home', attributes: name ? { friendly_name: name } : {} },
    ]),
  ) as HassEntities;
}

describe('resolvePersons', () => {
  it('lists configured people first, then other person entities by id', () => {
    settings.people = [
      { entity_id: 'person.sam', name: 'Samantha' },
      { entity_id: 'person.alex' },
    ];
    const resolved = resolvePersons(entities([
      ['person.zoe', 'Zoe'],
      ['person.alex', 'Alexander'],
      ['person.sam', 'Samuel'],
      ['light.kitchen', 'Kitchen'],
    ]));
    expect(resolved.map((p) => p.entity_id)).toEqual(['person.sam', 'person.alex', 'person.zoe']);
    expect(resolved.map((p) => p.name)).toEqual(['Samantha', 'Alexander', 'Zoe']);
  });

  it('skips a listed person whose entity is absent and title-cases unknown ids', () => {
    settings.people = [{ entity_id: 'person.missing', name: 'Missing' }];
    const resolved = resolvePersons(entities([['person.alex_kim']]));
    expect(resolved).toEqual([{ entity_id: 'person.alex_kim', name: 'Alex Kim' }]);
  });

  it('discovers everyone when people is empty', () => {
    settings.people = [];
    const resolved = resolvePersons(entities([
      ['person.sam', 'Sam'],
      ['person.alex', 'Alex'],
    ]));
    expect(resolved.map((p) => p.entity_id)).toEqual(['person.alex', 'person.sam']);
  });
});
