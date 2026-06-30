import { describe, it, expect } from 'vitest';
import { toIsoUtc } from '../../src/common/datetime';

describe('toIsoUtc', () => {
  it('converts a naive SQLite UTC timestamp to a Z-suffixed ISO string', () => {
    expect(toIsoUtc('2026-05-31 11:25:46')).toBe('2026-05-31T11:25:46.000Z');
  });

  it('preserves the instant (11:25 UTC stays 11:25 UTC, not shifted)', () => {
    const out = toIsoUtc('2026-05-31 11:25:46') as string;
    // 11:25:46 UTC is 1748690746000 ms since epoch.
    expect(new Date(out).getTime()).toBe(Date.UTC(2026, 4, 31, 11, 25, 46));
  });

  it('normalizes a value that already has a T but no zone', () => {
    expect(toIsoUtc('2026-05-31T11:25:46')).toBe('2026-05-31T11:25:46.000Z');
  });

  it('leaves an already Z-suffixed value at the same instant', () => {
    expect(toIsoUtc('2026-05-31T11:25:46.000Z')).toBe('2026-05-31T11:25:46.000Z');
  });

  it('passes null/empty through unchanged', () => {
    expect(toIsoUtc(null)).toBeNull();
    expect(toIsoUtc('')).toBe('');
  });

  it('returns the original string when it cannot be parsed', () => {
    expect(toIsoUtc('not-a-date')).toBe('not-a-date');
  });
});
