import { describe, expect, it } from 'vitest';
import { encodeBeginFrame, encodeEndFrame, encodeNetFrame, parseFrame } from './parseFrame';
import { createScanAssembler } from './scanAssembler';
import { authLabel } from './types';

const bytes = (arr: number[]) => Uint8Array.from(arr);

describe('parseFrame', () => {
  it('parses BEGIN', () => {
    expect(parseFrame(bytes([0x01, 7]))).toEqual({ type: 'begin', count: 7 });
  });

  it('parses END', () => {
    expect(parseFrame(bytes([0x03]))).toEqual({ type: 'end' });
  });

  it('parses a NET frame with negative RSSI and a UTF-8 SSID', () => {
    const ssid = [...new TextEncoder().encode('Café')];
    const frame = bytes([0x02, 0xc4 /* -60 */, 6, 3, 0xaa, 0xbb, 0xcc, 0x01, 0x02, 0x0f, ssid.length, ...ssid]);
    expect(parseFrame(frame)).toEqual({
      type: 'net',
      network: { ssid: 'Café', bssid: 'AA:BB:CC:01:02:0F', rssi: -60, channel: 6, auth: 3 },
    });
  });

  it('parses a hidden network (ssidLen = 0)', () => {
    const r = parseFrame(bytes([0x02, 0xb0, 11, 0, 1, 2, 3, 4, 5, 6, 0]));
    expect(r).toMatchObject({ type: 'net', network: { ssid: '', rssi: -80, channel: 11, auth: 0 } });
  });

  it('accepts DataView (with offset) and ArrayBuffer inputs', () => {
    const backing = new Uint8Array([0xff, 0xff, 0x01, 5, 0xff]);
    expect(parseFrame(new DataView(backing.buffer, 2, 2))).toEqual({ type: 'begin', count: 5 });
    expect(parseFrame(Uint8Array.of(0x03).buffer)).toEqual({ type: 'end' });
  });

  it.each([
    ['empty', []],
    ['unknown type', [0x09]],
    ['BEGIN too short', [0x01]],
    ['BEGIN too long', [0x01, 1, 2]],
    ['END with payload', [0x03, 0]],
    ['NET truncated header', [0x02, 0xc4, 6, 3, 1, 2, 3]],
    ['NET ssidLen exceeds payload', [0x02, 0xc4, 6, 3, 1, 2, 3, 4, 5, 6, 4, 0x41, 0x42]],
    ['NET trailing bytes', [0x02, 0xc4, 6, 3, 1, 2, 3, 4, 5, 6, 1, 0x41, 0x42]],
    ['NET ssidLen > 32', [0x02, 0xc4, 6, 3, 1, 2, 3, 4, 5, 6, 33, ...new Array(33).fill(0x41)]],
  ])('returns null for malformed frame: %s', (_name, arr) => {
    expect(parseFrame(bytes(arr as number[]))).toBeNull();
  });

  it('round-trips through encodeNetFrame', () => {
    const n = { ssid: 'Home-5', bssid: 'DE:AD:BE:EF:00:01', rssi: -42, channel: 13, auth: 7 };
    expect(parseFrame(encodeNetFrame(n))).toEqual({ type: 'net', network: n });
  });
});

describe('createScanAssembler', () => {
  const a = { ssid: 'A', bssid: '00:00:00:00:00:01', rssi: -70, channel: 1, auth: 3 };
  const b = { ssid: 'B', bssid: '00:00:00:00:00:02', rssi: -40, channel: 6, auth: 0 };

  it('emits the list sorted by RSSI desc on END', () => {
    const asm = createScanAssembler();
    const frames = [encodeBeginFrame(2), encodeNetFrame(a), encodeNetFrame(b), encodeEndFrame()];
    const results = frames.map((f) => asm.push(parseFrame(f)!));
    expect(results.slice(0, 3)).toEqual([null, null, null]);
    expect(results[3]!.map((n) => n.ssid)).toEqual(['B', 'A']);
  });

  it('ignores NET/END before any BEGIN', () => {
    const asm = createScanAssembler();
    expect(asm.push({ type: 'net', network: a })).toBeNull();
    expect(asm.push({ type: 'end' })).toBeNull();
  });

  it('a new BEGIN discards an unfinished scan', () => {
    const asm = createScanAssembler();
    asm.push({ type: 'begin', count: 1 });
    asm.push({ type: 'net', network: a });
    asm.push({ type: 'begin', count: 1 });
    asm.push({ type: 'net', network: b });
    expect(asm.push({ type: 'end' })).toEqual([b]);
  });
});

describe('authLabel', () => {
  it('maps known and unknown values', () => {
    expect(authLabel(0)).toBe('OPEN');
    expect(authLabel(7)).toBe('WPA2_WPA3_PSK');
    expect(authLabel(42)).toBe('Other');
  });
});
