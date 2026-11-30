/** FNV-1a 32-bit hash. Deterministic, so a BSSID always maps to the same color. */
function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function bssidHue(bssid: string): number {
  return fnv1a(bssid.toUpperCase()) % 360;
}

export function bssidColor(bssid: string, alpha = 1): string {
  const h = bssidHue(bssid);
  // Slightly vary lightness by a second hash slice so similar hues stay distinguishable.
  const l = 58 + ((fnv1a(bssid) >>> 9) % 10);
  return `hsl(${h} 80% ${l}% / ${alpha})`;
}
