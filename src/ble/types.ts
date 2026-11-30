export interface WifiNetwork {
  ssid: string; // empty string = hidden network
  bssid: string; // "AA:BB:CC:DD:EE:FF"
  rssi: number; // dBm
  channel: number;
  auth: number; // ESP-IDF wifi_auth_mode_t
}

export type ScanFrame =
  | { type: 'begin'; count: number }
  | { type: 'net'; network: WifiNetwork }
  | { type: 'end' };

const AUTH_LABELS: Record<number, string> = {
  0: 'OPEN',
  1: 'WEP',
  2: 'WPA_PSK',
  3: 'WPA2_PSK',
  4: 'WPA_WPA2_PSK',
  5: 'WPA2_ENTERPRISE',
  6: 'WPA3_PSK',
  7: 'WPA2_WPA3_PSK',
};

export const AUTH_OPEN = 0;

export function authLabel(auth: number): string {
  return AUTH_LABELS[auth] ?? 'Other';
}
