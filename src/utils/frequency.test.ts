import { describe, expect, it } from 'vitest';
import { channelToMHz, formatMHz } from './frequency';

describe('channelToMHz', () => {
  it.each([
    [1, 2412],
    [6, 2437],
    [11, 2462],
    [13, 2472],
    [14, 2484],
    [36, 5180],
    [149, 5745],
  ])('channel %i -> %i MHz', (ch, mhz) => {
    expect(channelToMHz(ch)).toBe(mhz);
  });

  it.each([0, 15, 31, 178, 255, 6.5])('returns null for invalid channel %s', (ch) => {
    expect(channelToMHz(ch)).toBeNull();
  });

  it('formats with a unit', () => {
    expect(formatMHz(6)).toBe('2437 MHz');
    expect(formatMHz(0)).toBe('—');
  });
});
