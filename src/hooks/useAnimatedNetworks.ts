import { useEffect, useRef, useState } from 'react';
import type { WifiNetwork } from '../ble/types';

export interface AnimatedNetwork {
  network: WifiNetwork;
  /** Currently displayed RSSI (tweened). */
  rssi: number;
  /** 0..1, used to fade networks in and out. */
  opacity: number;
}

interface Track {
  network: WifiNetwork;
  fromRssi: number;
  toRssi: number;
  fromOpacity: number;
  toOpacity: number;
  rssi: number;
  opacity: number;
}

const FLOOR = -100;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * Tweens each network's RSSI between scans (keyed by BSSID) so curves glide
 * instead of jumping. New networks rise from the floor; vanished ones sink and fade out.
 */
export function useAnimatedNetworks(networks: WifiNetwork[], durationMs = 700): AnimatedNetwork[] {
  const tracks = useRef(new Map<string, Track>());
  const [frame, setFrame] = useState<AnimatedNetwork[]>([]);

  useEffect(() => {
    const map = tracks.current;
    const seen = new Set<string>();

    for (const n of networks) {
      seen.add(n.bssid);
      const t = map.get(n.bssid);
      map.set(n.bssid, {
        network: n,
        fromRssi: t ? t.rssi : FLOOR,
        toRssi: n.rssi,
        fromOpacity: t ? t.opacity : 0,
        toOpacity: 1,
        rssi: t ? t.rssi : FLOOR,
        opacity: t ? t.opacity : 0,
      });
    }
    for (const [bssid, t] of map) {
      if (!seen.has(bssid)) {
        Object.assign(t, { fromRssi: t.rssi, toRssi: FLOOR, fromOpacity: t.opacity, toOpacity: 0 });
      }
    }

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let raf = 0;

    const step = (now: number) => {
      const p = reduceMotion ? 1 : Math.min(1, (now - start) / durationMs);
      const e = easeInOut(p);
      const out: AnimatedNetwork[] = [];
      for (const [bssid, t] of map) {
        t.rssi = t.fromRssi + (t.toRssi - t.fromRssi) * e;
        t.opacity = t.fromOpacity + (t.toOpacity - t.fromOpacity) * e;
        if (p >= 1 && t.toOpacity === 0) {
          map.delete(bssid);
          continue;
        }
        out.push({ network: t.network, rssi: t.rssi, opacity: t.opacity });
      }
      // Draw weak networks first so strong ones sit on top.
      out.sort((a, b) => a.network.rssi - b.network.rssi);
      setFrame(out);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [networks, durationMs]);

  return frame;
}
