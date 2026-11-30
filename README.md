# ESP32 Wi-Fi Analyzer (Web Bluetooth)

A React + TypeScript web app that draws a Wi-Fi channel graph, in the style of Android "WiFi Analyzer" apps, from scan results streamed by an ESP32 over **Web Bluetooth**. There is no backend: the browser talks to the ESP32 directly.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173  (localhost counts as a secure context)
npm test           # Vitest unit tests for the frame parser
npm run build      # type-check + production build into dist/
```

1. Power on the ESP32 running the `ESP32-WiFiScan` firmware.
2. Open the app in Chrome or Edge and click **Connect**, then choose the device in the browser's picker.
3. A new scan arrives about every 3 s. If the link drops, click **Reconnect** to reuse the same device without opening the picker again.

No ESP32 at hand? Turn on **Mock data**. Every 3 s it generates fake scans, encodes them as the same binary frames the firmware sends, and runs them through the real parser.

## Browser support

| Platform                                  | Works?                                                |
| ----------------------------------------- | ----------------------------------------------------- |
| Chrome / Edge on Windows, macOS, Linux, ChromeOS | ✅                                              |
| Chrome on Android                         | ✅                                                    |
| iPhone / iPad Safari (and every iOS browser) | ❌ Apple doesn't ship Web Bluetooth. Use [Bluefy](https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055). |
| Firefox                                   | ❌                                                    |

Web Bluetooth only works in a **secure context**: either `https://` or `http://localhost`. Opening the dev server through your LAN IP (`http://192.168.x.x:5173`) will **not** work, so use HTTPS for testing on a phone (see below).

On Linux you may need to enable `chrome://flags/#enable-experimental-web-platform-features`.

## BLE protocol (implemented by the firmware)

| Item           | Value                                  |
| -------------- | -------------------------------------- |
| Device name    | `ESP32-WiFiScan`                       |
| Service        | `8f3a0001-5b1e-4c8a-9d2e-3a7f6c1b2d00` |
| Characteristic | `8f3a0002-5b1e-4c8a-9d2e-3a7f6c1b2d00` (NOTIFY) |

Each notification carries one frame:

- `0x01` BEGIN: `[0x01][count u8]`
- `0x02` NET: `[0x02][rssi i8][channel u8][auth u8][bssid ×6][ssidLen u8][ssid UTF-8]`
- `0x03` END: `[0x03]`

The app ignores malformed frames. On END, the pending list (sorted by RSSI) replaces the displayed list.

## Firmware (ESP32 Arduino sketch)

The sketch is at [`firmware/ESP32-WiFiScan/ESP32-WiFiScan.ino`](firmware/ESP32-WiFiScan/ESP32-WiFiScan.ino).

**You need:**
- Arduino IDE 2.x with the **esp32 by Espressif** board package, version 3.x (Boards Manager)
- The **NimBLE-Arduino** 2.x library by h2zero (Library Manager). It uses less memory than the built-in BLE stack and handles the notification descriptor automatically.

**To flash it:**
1. Open the `.ino` file and choose your board, for example **ESP32 Dev Module**.
2. Upload, then open the Serial Monitor at 115200 baud.
3. You should see `[BLE] advertising as ESP32-WiFiScan`. When the web app connects, the monitor prints the connection, the negotiated MTU, and one line per scan.

From the command line:

```bash
arduino-cli compile --fqbn esp32:esp32:esp32 firmware/ESP32-WiFiScan
arduino-cli upload  --fqbn esp32:esp32:esp32 -p COM5 firmware/ESP32-WiFiScan
```

**How the sketch behaves:**
- **Scanning:** it only scans while a client is subscribed to notifications. Scans are active, with 120 ms per channel (about 1.7 s per scan), and start every 3 s.
- **Advertising:** the 128-bit service UUID goes in the advertisement, because that's what `requestDevice` filters on. The name goes in the scan response, since both together don't fit in 31 bytes. Advertising restarts automatically after a disconnect.
- **Hidden networks:** they're included and sent with `ssidLen = 0`.
- **Per-scan limit:** each scan sends at most 60 networks. The strongest ones are kept, because `scanNetworks()` returns results sorted by RSSI.
- **Frame size:** a NET frame is at most 43 bytes. If the client keeps the default 23-byte MTU (20-byte payload), the sketch shortens long SSIDs at a UTF-8 character boundary rather than sending a frame the app would reject. Chrome normally negotiates a larger MTU, so this rarely happens.
- **5 GHz:** on dual-band chips like the ESP32-C5, channels above 14 fall outside the chart's 1–14 range.

## Project layout

```
firmware/ESP32-WiFiScan/ESP32-WiFiScan.ino   ESP32 Arduino sketch (NimBLE)
src/
  ble/constants.ts         UUIDs and frame type bytes
  ble/types.ts             WifiNetwork, ScanFrame, auth-mode labels
  ble/parseFrame.ts        pure binary parser (+ encoder used by mock/tests)
  ble/scanAssembler.ts     BEGIN/NET/END → complete sorted scan
  ble/parseFrame.test.ts   Vitest tests
  hooks/useWifiScanner.ts  Web Bluetooth connect/notify/reconnect/disconnect + mock feed
  hooks/useAnimatedNetworks.ts  tweens RSSI per BSSID for smooth chart updates
  mock/mockScan.ts         fake scan generator
  utils/color.ts           BSSID → stable hue (FNV-1a hash)
  components/ChannelChart.tsx   plain SVG chart
  components/NetworkTable.tsx   network list
  components/StatusBar.tsx      header: status, last scan time, buttons, mock toggle
  components/UnsupportedBanner.tsx
```

### Chart math

A network on channel `c` with signal `rssi` is the parabola

```
y = rssi - (rssi + 100) * (dx / 2)^2,   dx = x - c,  |dx| ≤ 2
```

That curve is exactly a quadratic Bézier from `(c-2, -100)` to `(c+2, -100)` with its control point at `(c, 2·rssi + 100)`, so the chart draws each network as a single `Q` path command.

## Deploying over HTTPS

`vite.config.ts` uses `base: './'`, so the same build works at a domain root or under a sub-path.

### Vercel

1. Push the repo to GitHub.
2. In Vercel, choose **Add New → Project** and import the repo. It detects Vite automatically (build command `npm run build`, output directory `dist`).
3. Deploy. You get an `https://<name>.vercel.app` URL.

Or deploy from the CLI with `npx vercel` and then `npx vercel --prod`.

### Netlify

Use build command `npm run build` and publish directory `dist`. You can also drag the `dist/` folder onto app.netlify.com/drop.

### GitHub Pages (GitHub Actions)

Create `.github/workflows/deploy.yml`:

```yaml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
```

Then go to **Settings → Pages → Source** and choose **GitHub Actions**. The site will be served at `https://<user>.github.io/<repo>/`.

### Testing on a phone during development

Your LAN IP isn't a secure context, so do one of the following:

- Deploy a preview to Vercel or Netlify (the easiest option).
- Run a tunnel such as `npx cloudflared tunnel --url http://localhost:5173` and open the `https://…trycloudflare.com` URL it prints. You may need to add the host to `server.allowedHosts` in `vite.config.ts`.
- On Android, use Chrome remote debugging port forwarding (`chrome://inspect` → Port forwarding `5173 → localhost:5173`) and open `http://localhost:5173` on the phone.
