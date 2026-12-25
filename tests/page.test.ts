import { describe, expect, it } from 'vitest';
import { formatDuration, formatSize, prettyJson } from '../src/format';
import { link, parseRoute } from '../src/router';

describe('prettyJson', () => {
  it('lays out JSON like JSON.stringify does', () => {
    const value = { a: [1, { b: 'x, y: {z}' }], c: {}, d: [], e: 'quote " and \\ slash', f: null, g: -1.5e3 };
    expect(prettyJson(JSON.stringify(value))).toBe(JSON.stringify(value, null, 2));
    expect(prettyJson(JSON.stringify(value, null, 7))).toBe(JSON.stringify(value, null, 2));
  });
  it('does not change large numbers', () => expect(prettyJson('{"id":12345678901234567890}')).toContain('12345678901234567890'));
});

it('writes sizes and durations for people', () => {
  expect([formatSize(0), formatSize(1536), formatSize(null)]).toEqual(['0 B', '1.5 KB', '–']);
  expect([formatDuration('P14D'), formatDuration('PT1M'), formatDuration('P1DT2H'), formatDuration('P10675199DT2H48M5.4775807S')]).toEqual(['14 days', '1 minute', '1 day 2 hours', 'Never']);
});

it('keeps names with special characters in the address', () => {
  const queue = { queue: 'a/b %#?' };
  expect(parseRoute(link.entity('1', queue, 'properties'))).toEqual({ page: 'entity', id: '1', entity: queue, tab: 'properties' });
  const sub = { topic: 't/1', subscription: 's' };
  expect(parseRoute(link.entity('1', sub))).toEqual({ page: 'entity', id: '1', entity: sub, tab: 'explorer' });
  expect(parseRoute('#/%')).toEqual({ page: 'home' });
});