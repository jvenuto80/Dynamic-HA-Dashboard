import { describe, expect, it } from 'vitest';
import {
  canRefreshOnFocus,
  classifySaveResponse,
  ifMatchHeaders,
  parseEtag,
  revisionFromLoad,
  shouldAdoptRemote,
} from './layoutRevision';

describe('layout revision helpers', () => {
  it('parses strong ETags and ignores weak or missing ones', () => {
    expect(parseEtag('"abc123"')).toBe('abc123');
    expect(parseEtag(' abc123 ')).toBe('abc123');
    expect(parseEtag('W/"abc123"')).toBeNull();
    expect(parseEtag(null)).toBeNull();
    expect(parseEtag('""')).toBeNull();
  });

  it('sends If-Match only when a revision is known', () => {
    expect(ifMatchHeaders('abc123')).toEqual({ 'If-Match': '"abc123"' });
    expect(ifMatchHeaders(null)).toEqual({});
  });

  it('keeps no revision after a 204, empty or failed load', () => {
    expect(revisionFromLoad(200, '"abc"', true)).toBe('abc');
    expect(revisionFromLoad(204, '"abc"', false)).toBeNull();
    expect(revisionFromLoad(200, '"abc"', false)).toBeNull();
  });

  it('classifies save responses', () => {
    expect(classifySaveResponse(409, '"new"', { error: 'layout changed', revision: 'new' })).toEqual({ type: 'conflict' });
    expect(classifySaveResponse(503, null, null)).toEqual({ type: 'error', status: 503 });
    expect(classifySaveResponse(200, '"etag-rev"', { ok: true, revision: 'body-rev' })).toEqual({ type: 'saved', revision: 'etag-rev' });
    expect(classifySaveResponse(200, null, { ok: true, revision: 'body-rev' })).toEqual({ type: 'saved', revision: 'body-rev' });
    expect(classifySaveResponse(200, null, null)).toEqual({ type: 'saved', revision: null });
  });

  it('refreshes on focus only when nothing local could be lost', () => {
    const idle = { loaded: true, visible: true, editing: false, pendingSave: false };
    expect(canRefreshOnFocus(idle)).toBe(true);
    expect(canRefreshOnFocus({ ...idle, editing: true })).toBe(false);
    expect(canRefreshOnFocus({ ...idle, pendingSave: true })).toBe(false);
    expect(canRefreshOnFocus({ ...idle, loaded: false })).toBe(false);
    expect(canRefreshOnFocus({ ...idle, visible: false })).toBe(false);
  });

  it('adopts the remote layout only when the revision moved', () => {
    expect(shouldAdoptRemote('a', 'a')).toBe(false);
    expect(shouldAdoptRemote('a', 'b')).toBe(true);
    expect(shouldAdoptRemote(null, 'b')).toBe(true);
    expect(shouldAdoptRemote('a', null)).toBe(true);
    expect(shouldAdoptRemote(null, null)).toBe(false);
  });
});
