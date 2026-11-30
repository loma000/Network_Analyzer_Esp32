/*
 * ESP32-WiFiScan
 * Scans 2.4 GHz Wi-Fi every ~3 s and streams the results over BLE notifications
 * to the Web Bluetooth app in this repo.
 *
 * Board : any ESP32 with BLE (ESP32, ESP32-S3, ESP32-C3, ...)
 * Core  : esp32 by Espressif 3.x  (tested to compile with 3.3.7)
 * Lib   : NimBLE-Arduino 2.x by h2zero (Library Manager)
 *
 * Protocol (one frame per notification):
 *   0x01 BEGIN : [0x01][count u8]
 *   0x02 NET   : [0x02][rssi i8][channel u8][auth u8][bssid 6][ssidLen u8][ssid UTF-8]
 *   0x03 END   : [0x03]
 */

#include <WiFi.h>
#include <NimBLEDevice.h>

static const char* DEVICE_NAME = "ESP32-WiFiScan";
static const char* SERVICE_UUID = "8f3a0001-5b1e-4c8a-9d2e-3a7f6c1b2d00";
static const char* CHAR_UUID    = "8f3a0002-5b1e-4c8a-9d2e-3a7f6c1b2d00";

static const uint8_t FRAME_BEGIN = 0x01;
static const uint8_t FRAME_NET   = 0x02;
static const uint8_t FRAME_END   = 0x03;

static const uint32_t SCAN_PERIOD_MS      = 3000; // start a scan every 3 s
static const uint32_t SCAN_MS_PER_CHANNEL = 120;  // active scan dwell: ~1.7 s per scan
static const uint8_t  MAX_NETWORKS        = 60;   // cap per scan (protocol allows 255)
static const uint8_t  NET_HEADER_LEN      = 11;   // bytes before the SSID
static const uint8_t  SSID_MAX_BYTES        = 32;

static NimBLECharacteristic* scanChar = nullptr;
static volatile uint8_t  subscribers = 0;
static volatile uint16_t peerMtu     = 23; // BLE default until the client negotiates

// ---------------------------------------------------------------- BLE callbacks

class ServerCallbacks : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* server, NimBLEConnInfo& info) override {
    peerMtu = info.getMTU();
    Serial.printf("[BLE] connected: %s (MTU %u)\n", info.getAddress().toString().c_str(), peerMtu);
  }

  void onDisconnect(NimBLEServer* server, NimBLEConnInfo& info, int reason) override {
    subscribers = 0;
    peerMtu = 23;
    Serial.printf("[BLE] disconnected (reason %d), advertising again\n", reason);
    // advertiseOnDisconnect(true) restarts advertising automatically.
  }

  void onMTUChange(uint16_t mtu, NimBLEConnInfo& info) override {
    peerMtu = mtu;
    Serial.printf("[BLE] MTU -> %u\n", mtu);
  }
};

class CharCallbacks : public NimBLECharacteristicCallbacks {
  void onSubscribe(NimBLECharacteristic* c, NimBLEConnInfo& info, uint16_t subValue) override {
    // subValue: 0 = unsubscribed, 1 = notify, 2 = indicate, 3 = both
    if (subValue & 0x01) {
      subscribers = 1;
      peerMtu = info.getMTU();
      Serial.println("[BLE] client subscribed to notifications");
    } else {
      subscribers = 0;
      Serial.println("[BLE] client unsubscribed");
    }
  }
};

// ---------------------------------------------------------------- helpers

/** Notify one frame, retrying briefly if the NimBLE buffer pool is full. */
static bool sendFrame(const uint8_t* data, size_t len) {
  for (int attempt = 0; attempt < 5; ++attempt) {
    if (!subscribers) return false;
    if (scanChar->notify(data, len)) {
      delay(8); // pace notifications so the controller queue doesn't overflow
      return true;
    }
    delay(20);
  }
  Serial.println("[BLE] notify failed, dropping frame");
  return false;
}

/** Largest SSID byte count that fits the current MTU without splitting a UTF-8 character. */
static size_t fitSsid(const uint8_t* ssid, size_t len) {
  int maxPayload = (int)peerMtu - 3; // ATT notification header
  int room = maxPayload - NET_HEADER_LEN;
  if (room < 0) room = 0;
  size_t limit = min((size_t)room, (size_t)SSID_MAX_BYTES);
  if (len <= limit) return len;
  size_t cut = limit;
  while (cut > 0 && (ssid[cut] & 0xC0) == 0x80) --cut; // back up to a char boundary
  return cut;
}

static int8_t clampRssi(int32_t rssi) {
  if (rssi < -128) return -128;
  if (rssi > 127) return 127;
  return (int8_t)rssi;
}

// ---------------------------------------------------------------- scan + stream

static void scanAndSend() {
  uint32_t t0 = millis();
  int16_t n = WiFi.scanNetworks(/*async=*/false, /*show_hidden=*/true,
                                /*passive=*/false, SCAN_MS_PER_CHANNEL);
  if (n < 0) {
    Serial.printf("[WiFi] scan failed (%d)\n", n);
    WiFi.scanDelete();
    return;
  }

  uint8_t count = (uint8_t)min<int16_t>(n, MAX_NETWORKS);
  Serial.printf("[WiFi] %d networks in %lu ms, sending %u\n", n, millis() - t0, count);

  uint8_t begin[2] = {FRAME_BEGIN, count};
  if (!sendFrame(begin, sizeof(begin))) { WiFi.scanDelete(); return; }

  // scanNetworks() returns results sorted by RSSI, so the cap keeps the strongest.
  uint8_t buf[NET_HEADER_LEN + SSID_MAX_BYTES];
  for (uint8_t i = 0; i < count; ++i) {
    String ssid = WiFi.SSID(i);
    const uint8_t* bssid = WiFi.BSSID(i);
    size_t ssidLen = fitSsid((const uint8_t*)ssid.c_str(), ssid.length());

    buf[0] = FRAME_NET;
    buf[1] = (uint8_t)clampRssi(WiFi.RSSI(i));
    buf[2] = (uint8_t)WiFi.channel(i);
    buf[3] = (uint8_t)WiFi.encryptionType(i); // wifi_auth_mode_t
    if (bssid) memcpy(&buf[4], bssid, 6); else memset(&buf[4], 0, 6);
    buf[10] = (uint8_t)ssidLen;
    memcpy(&buf[NET_HEADER_LEN], ssid.c_str(), ssidLen);

    if (!sendFrame(buf, NET_HEADER_LEN + ssidLen)) { WiFi.scanDelete(); return; }
  }

  uint8_t end[1] = {FRAME_END};
  sendFrame(end, sizeof(end));
  WiFi.scanDelete();
}

// ---------------------------------------------------------------- setup / loop

void setup() {
  Serial.begin(115200);
  delay(1000); // give the USB-serial link time to come up so boot messages aren't lost
  Serial.println("\nESP32-WiFiScan starting");

  // Wi-Fi in station mode, not connected to anything: scanning only.
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();

  NimBLEDevice::init(DEVICE_NAME);
  NimBLEDevice::setMTU(247); // a NET frame is at most 43 bytes; ask for room

  NimBLEServer* server = NimBLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  server->advertiseOnDisconnect(true);

  NimBLEService* service = server->createService(SERVICE_UUID);
  scanChar = service->createCharacteristic(CHAR_UUID, NIMBLE_PROPERTY::NOTIFY);
  scanChar->setCallbacks(new CharCallbacks());
  service->start();

  // A 128-bit UUID plus the name won't fit in 31 bytes, so the UUID goes in
  // the advertisement (Web Bluetooth filters on it) and the name in the scan response.
  NimBLEAdvertisementData advData;
  advData.setFlags(BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP);
  advData.setCompleteServices(NimBLEUUID(SERVICE_UUID));

  NimBLEAdvertisementData scanData;
  scanData.setName(DEVICE_NAME);

  NimBLEAdvertising* adv = NimBLEDevice::getAdvertising();
  adv->setAdvertisementData(advData);
  adv->setScanResponseData(scanData);
  adv->enableScanResponse(true);
  adv->start();

  Serial.println("[BLE] advertising as ESP32-WiFiScan");
}

void loop() {
  static uint32_t lastScan = 0;
  static uint32_t lastHeartbeat = 0;

  // Only scan while someone is listening: saves power and radio time.
  if (!subscribers) {
    // Heartbeat so the Serial Monitor shows the board is alive even if it
    // was opened after the boot messages were printed.
    if (millis() - lastHeartbeat >= 5000) {
      lastHeartbeat = millis();
      Serial.printf("[idle] advertising as %s, waiting for the web app to connect (uptime %lus)\n",
                    DEVICE_NAME, millis() / 1000);
    }
    delay(100);
    return;
  }

  uint32_t now = millis();
  if (lastScan == 0 || now - lastScan >= SCAN_PERIOD_MS) {
    lastScan = now;
    scanAndSend();
  }
  delay(20);
}
