import { encodeBeginFrame, encodeEndFrame, encodeNetFrame } from '../ble/parseFrame';
import type { WifiNetwork } from '../ble/types';

/** Base set of fake access points. RSSI is jittered on every scan. */
const BASE: WifiNetwork[] = [
  { ssid: 'HomeNet', bssid: 'A4:2B:B0:11:22:33', rssi: -38, channel: 1, auth: 3 },
  { ssid: 'HomeNet-Guest', bssid: 'A4:2B:B0:11:22:34', rssi: -45, channel: 1, auth: 0 },
  { ssid: 'TP-Link_8F2C', bssid: '50:C7:BF:8F:2C:10', rssi: -62, channel: 3, auth: 4 },
  { ssid: 'Office-5F', bssid: '00:1A:2B:3C:4D:5E', rssi: -55, channel: 6, auth: 5 },
  { ssid: 'Neighbour', bssid: 'F0:9F:C2:AA:01:02', rssi: -71, channel: 6, auth: 7 },
  { ssid: '', bssid: 'F0:9F:C2:AA:01:03', rssi: -77, channel: 7, auth: 3 },
  { ssid: 'CoffeeShop Free WiFi', bssid: '3C:84:6A:10:20:30', rssi: -68, channel: 9, auth: 0 },
  { ssid: 'ASUS_RT', bssid: '2C:FD:A1:55:66:77', rssi: -50, channel: 11, auth: 6 },
  { ssid: 'Printer-DIRECT', bssid: 'DA:A1:19:00:00:01', rssi: -84, channel: 11, auth: 3 },
  { ssid: 'บ้านสวน', bssid: '98:DA:C4:12:34:56', rssi: -80, channel: 13, auth: 2 },
  { ssid: 'OldRouter', bssid: '00:14:BF:01:02:03', rssi: -88, channel: 4, auth: 1 },
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** One fake scan, encoded as the exact binary frames the ESP32 would send. */
export function generateMockScanFrames(): Uint8Array[] {
  const visible = BASE.filter((n) => n.rssi > -80 || Math.random() > 0.3) // weak APs flicker
    .map((n) => ({ ...n, rssi: clamp(Math.round(n.rssi + (Math.random() - 0.5) * 8), -99, -20) }));
  return [encodeBeginFrame(visible.length), ...visible.map(encodeNetFrame), encodeEndFrame()];
}
