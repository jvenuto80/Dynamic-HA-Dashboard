import { describe, expect, it } from 'vitest';
import {
  buildDenylistMatcher,
  genericFindings,
  parseAllowlist,
  parseDenylist,
  pathExempt,
} from './privacy-lib.mjs';

const allow = parseAllowlist(`
# documented examples
192.168.1.10
192.168.1.50
10.0.0.10
172.30.32.0/23
fd00::1234
homeassistant.local
path:fixtures/*.txt
`);

const ip = (parts) => parts.join('.');
const host = (labels) => labels.join('.');
const v6 = (groups) => groups.join(':');

describe('generic address rules', () => {
  it('flags private IPv4 that is not on the allowlist', () => {
    const hidden = ip(['10', '1', '2', '3']);
    expect(genericFindings(`see ${hidden} today`, allow)).toEqual([`private IPv4 ${hidden}`]);
  });

  it('allows documented IPv4 examples and the supervisor CIDR', () => {
    expect(genericFindings('http://192.168.1.10:8123 and 10.0.0.10', allow)).toEqual([]);
    expect(genericFindings('172.30.32.2 and 172.30.33.9', allow)).toEqual([]);
    const outside = ip(['172', '30', '31', '1']);
    expect(genericFindings(outside, allow)).toEqual([`private IPv4 ${outside}`]);
  });

  it('ignores public addresses', () => {
    expect(genericFindings('1.1.1.1 8.8.8.8', allow)).toEqual([]);
  });

  it('flags private DNS suffixes and allows homeassistant.local', () => {
    const lan = host(['nas', 'lan']);
    const internal = host(['db', 'internal']);
    const arpa = host(['printer', 'home', 'arpa']);
    expect(genericFindings(`connect ${lan}`, allow)).toEqual([`private hostname ${lan}`]);
    expect(genericFindings(internal, allow)[0]).toContain('private hostname');
    expect(genericFindings(arpa, allow)[0]).toContain(arpa);
    expect(genericFindings('http://homeassistant.local:8123', allow)).toEqual([]);
    expect(genericFindings(host(['nas', 'lan', 'example', 'com']), allow)).toEqual([]);
  });

  it('flags ULA literals other than the documented example', () => {
    const other = v6(['fd12', '', '1']);
    expect(genericFindings(`[fd00::1234]`, allow)).toEqual([]);
    expect(genericFindings(other, allow)).toEqual([`private IPv6 ${other}`]);
    expect(genericFindings(v6(['fe80', '', '1']), allow)).toEqual([]);
  });
});

describe('denylist matching', () => {
  const text = '# ignore me\n\nperson.alex\nAlex Smith\n';
  const entries = parseDenylist(text);
  const match = buildDenylistMatcher(entries);

  it('skips blanks and comments and reports the denylist line number', () => {
    expect(entries.map((e) => e.line)).toEqual([3, 4]);
    expect(match('see person.alex today')).toEqual([3]);
    expect(match('Hello ALEX SMITH!')).toEqual([4]);
  });

  it('does not match inside a larger identifier', () => {
    expect(match('person.alex2')).toEqual([]);
    expect(match('xperson.alex')).toEqual([]);
    expect(match('Alex Smithson')).toEqual([]);
  });

  it('stays silent about the term itself and handles a few thousand terms', () => {
    const many = Array.from({ length: 2500 }, (_, i) => `sampleterm${i}`);
    many[1234] = 'needle.token';
    const matcher = buildDenylistMatcher(many.map((term, i) => ({ line: i + 1, term })));
    expect(matcher('prefix needle.token suffix')).toEqual([1235]);
    expect(matcher('needle.tokenX')).toEqual([]);
    expect(JSON.stringify(matcher('prefix needle.token suffix'))).not.toContain('needle');
  });
});

describe('path exemptions', () => {
  it('matches path globs from the allowlist', () => {
    expect(pathExempt('fixtures/notes.txt', allow.globs)).toBe(true);
    expect(pathExempt('src/fixtures/notes.txt', allow.globs)).toBe(false);
  });
});
