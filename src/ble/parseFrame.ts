import { FRAME_BEGIN, FRAME_END, FRAME_NET } from './constants';
import type { ScanFrame } from './types';

const utf8 = new TextDecoder('utf-8', { fatal: false });

/** Header bytes of a NET frame before the SSID payload: type, rssi, channel, auth, bssid[6], ssidLen. */
const NET_HEADER_LEN = 11;

function toBytes(input: DataView | ArrayBuffer | Uint8Array): Uint8Array {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

function hex2(n: number): string {
  return n.toString(16).toUpperCase().padStart(2, '0');
}

/**
 * Parse one BLE notification payload into a scan frame.
 * Returns `null` for anything malformed (unknown type, wrong length, ...).
 * Pure function: no side effects, safe to unit-test.
 */
export function parseFrame(input: DataView | ArrayBuffer | Uint8Array): ScanFrame | null {
  const b = toBytes(input);
  if (b.length === 0) return null;

  switch (b[0]) {
    case FRAME_BEGIN:
      if (b.length !== 2) return null;
      return { type: 'begin', count: b[1] };

    case FRAME_END:
      if (b.length !== 1) return null;
      return { type: 'end' };

    case FRAME_NET: {
      if (b.length < NET_HEADER_LEN) return null;
      const rssi = (b[1] << 24) >> 24; // sign-extend int8
      const channel = b[2];
      const auth = b[3];
      const bssid = Array.from(b.subarray(4, 10), hex2).join(':');
      const ssidLen = b[10];
      if (ssidLen > 32) return null; // 802.11 SSIDs are at most 32 bytes
      if (b.length !== NET_HEADER_LEN + ssidLen) return null;
      const ssid = utf8.decode(b.subarray(NET_HEADER_LEN));
      return { type: 'net', network: { ssid, bssid, rssi, channel, auth } };
    }

    default:
      return null;
  }
}

/** Inverse of parseFrame for NET frames; used by mock mode and tests. */
export function encodeNetFrame(n: {
  ssid: string;
  bssid: string;
  rssi: number;
  channel: number;
  auth: number;
}): Uint8Array {
  const ssid = new TextEncoder().encode(n.ssid).subarray(0, 32);
  const out = new Uint8Array(NET_HEADER_LEN + ssid.length);
  out[0] = FRAME_NET;
  out[1] = n.rssi & 0xff;
  out[2] = n.channel;
  out[3] = n.auth;
  n.bssid.split(':').forEach((h, i) => (out[4 + i] = parseInt(h, 16)));
  out[10] = ssid.length;
  out.set(ssid, NET_HEADER_LEN);
  return out;
}

export const encodeBeginFrame = (count: number) => Uint8Array.of(FRAME_BEGIN, count & 0xff);
export const encodeEndFrame = () => Uint8Array.of(FRAME_END);
