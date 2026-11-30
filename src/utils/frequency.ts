/**
 * Centre frequency in MHz for an IEEE 802.11 channel number.
 * 2.4 GHz: ch 1–13 = 2407 + 5·ch, ch 14 = 2484 (Japan, 802.11b only).
 * 5 GHz:   ch 32–177 = 5000 + 5·ch.
 * Returns null for anything else.
 */
export function channelToMHz(channel: number): number | null {
  if (!Number.isInteger(channel)) return null;
  if (channel >= 1 && channel <= 13) return 2407 + 5 * channel;
  if (channel === 14) return 2484;
  if (channel >= 32 && channel <= 177) return 5000 + 5 * channel;
  return null;
}

export function formatMHz(channel: number): string {
  const f = channelToMHz(channel);
  return f === null ? '—' : `${f} MHz`;
}
