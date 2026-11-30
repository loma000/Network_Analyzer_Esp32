import type { ScanFrame, WifiNetwork } from './types';

/**
 * Accumulates BEGIN / NET / END frames into complete scans.
 * - BEGIN starts a new pending list (discarding any unfinished one).
 * - NET appends to the pending list (ignored if no BEGIN seen yet).
 * - END returns the pending list sorted by RSSI desc, then resets.
 */
export function createScanAssembler() {
  let pending: WifiNetwork[] | null = null;

  return {
    push(frame: ScanFrame): WifiNetwork[] | null {
      switch (frame.type) {
        case 'begin':
          pending = [];
          return null;
        case 'net':
          pending?.push(frame.network);
          return null;
        case 'end': {
          if (!pending) return null;
          const done = [...pending].sort((a, b) => b.rssi - a.rssi);
          pending = null;
          return done;
        }
      }
    },
    reset() {
      pending = null;
    },
  };
}
