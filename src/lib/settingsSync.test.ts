import { describe, expect, it } from 'vitest';
import { mergeSettingsForPush } from '../settings';

describe('mergeSettingsForPush', () => {
  const server = {
    theme: 'dark',
    weatherEntity: 'weather.forecast_home',
    people: [{ entity_id: 'person.alex', name: 'Alex' }],
    futureKey: { anything: 1 },
  };

  it('keeps keys this version does not sync', () => {
    const out = mergeSettingsForPush(server, { theme: 'light' });
    expect(out.futureKey).toEqual({ anything: 1 });
    expect(out.people).toEqual([{ entity_id: 'person.alex', name: 'Alex' }]);
    expect(out.theme).toBe('light');
  });

  it('does not wipe a shared value with an undefined local one', () => {
    const out = mergeSettingsForPush(server, { people: undefined, weatherEntity: undefined });
    expect(out.people).toEqual(server.people);
    expect(out.weatherEntity).toBe('weather.forecast_home');
  });

  it('lets a defined local value win', () => {
    const people = [{ entity_id: 'person.sam' }];
    expect(mergeSettingsForPush(server, { people }).people).toEqual(people);
  });

  it('round-trips through JSON unchanged when nothing changed locally', () => {
    const out = mergeSettingsForPush(JSON.parse(JSON.stringify(server)), {});
    expect(JSON.parse(JSON.stringify(out))).toEqual(server);
  });

  it('handles a missing or invalid server copy', () => {
    expect(mergeSettingsForPush(null, { theme: 'dark' })).toEqual({ theme: 'dark' });
    expect(mergeSettingsForPush([] as unknown as Record<string, unknown>, { a: 1 })).toEqual({ a: 1 });
  });
});
