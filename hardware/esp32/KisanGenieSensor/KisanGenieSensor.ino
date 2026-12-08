#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <esp_task_wdt.h>
#include "config.h" // Copy config.example.h to config.h and fill in your values

HardwareSerial npkSerial(2);
unsigned long previousMillis = 0;

void initWatchdog() {
#if defined(ESP_IDF_VERSION) && ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  esp_task_wdt_config_t wdt_config = {
    .timeout_ms = WDT_TIMEOUT_SECONDS * 1000,
    .idle_core_mask = 0,
    .trigger_panic = true
  };
  esp_task_wdt_init(&wdt_config);
#else
  esp_task_wdt_init(WDT_TIMEOUT_SECONDS, true);
#endif
  esp_task_wdt_add(NULL);
}

void connectWiFi() {
  Serial.print("Connecting to WiFi");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED) {
    esp_task_wdt_reset();
    if (millis() - startAttempt >= (unsigned long)WIFI_TIMEOUT_SECONDS * 1000UL) {
      Serial.println("\nWiFi connection timed out. Restarting ESP32...");
      delay(500);
      ESP.restart();
    }
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected to WiFi!");
}

float readMoisture() {
  long sum = 0;
  for (int i = 0; i < MOISTURE_SAMPLES; i++) {
    sum += analogRead(MOISTURE_PIN);
    delay(10);
  }
  int raw = (int)(sum / MOISTURE_SAMPLES);

  if (AIR_VALUE == WATER_VALUE) {
    return 0.0f;
  }

  long pct = map(raw, AIR_VALUE, WATER_VALUE, 0, 100);
  return (float)constrain(pct, 0, 100);
}

uint16_t modbusCRC16(const uint8_t* buf, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t pos = 0; pos < len; pos++) {
    crc ^= (uint16_t)buf[pos];
    for (int i = 8; i != 0; i--) {
      if ((crc & 0x0001) != 0) {
        crc >>= 1;
        crc ^= 0xA001;
      } else {
        crc >>= 1;
      }
    }
  }
  return crc;
}

// Reads N, P, K (mg/kg) from a standard Modbus RTU RS485 NPK sensor (registers 0x001E..0x0020).
// Returns true only when a valid CRC-verified 11-byte response is received.
bool readNPK(int& nitrogen, int& phosphorus, int& potassium) {
  const uint8_t query[8] = {0x01, 0x03, 0x00, 0x1E, 0x00, 0x03, 0x65, 0xCD};

  while (npkSerial.available()) {
    npkSerial.read();
  }

  digitalWrite(NPK_DE_RE_PIN, HIGH);
  delay(5);
  npkSerial.write(query, sizeof(query));
  npkSerial.flush();
  digitalWrite(NPK_DE_RE_PIN, LOW);

  unsigned long start = millis();
  while (npkSerial.available() < 11 && (millis() - start) < 500) {
    delay(5);
  }

  if (npkSerial.available() < 11) {
    Serial.println("RS485 NPK sensor: no/incomplete response, skipping NPK fields.");
    return false;
  }

  uint8_t resp[11];
  for (int i = 0; i < 11; i++) {
    resp[i] = npkSerial.read();
  }

  if (resp[0] != 0x01 || resp[1] != 0x03 || resp[2] != 0x06) {
    Serial.println("RS485 NPK sensor: unexpected response header.");
    return false;
  }

  uint16_t expectedCrc = modbusCRC16(resp, 9);
  uint16_t receivedCrc = (uint16_t)resp[9] | ((uint16_t)resp[10] << 8);
  if (expectedCrc != receivedCrc) {
    Serial.println("RS485 NPK sensor: CRC mismatch.");
    return false;
  }

  nitrogen = ((int)resp[3] << 8) | resp[4];
  phosphorus = ((int)resp[5] << 8) | resp[6];
  potassium = ((int)resp[7] << 8) | resp[8];
  return true;
}

void setup() {
  Serial.begin(115200);
  initWatchdog();

  pinMode(MOISTURE_PIN, INPUT);
  pinMode(NPK_DE_RE_PIN, OUTPUT);
  digitalWrite(NPK_DE_RE_PIN, LOW);

  npkSerial.begin(NPK_BAUD_RATE, SERIAL_8N1, NPK_RX_PIN, NPK_TX_PIN);

  connectWiFi();
}

void sendData() {
  esp_task_wdt_reset();

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected. Reconnecting...");
    connectWiFi();
  }

  WiFiClientSecure client;
  // Provide the server's Root CA in config.h for strict TLS verification.
  client.setCACert(ROOT_CA_CERT);

  HTTPClient http;
  if (!http.begin(client, API_URL)) {
    Serial.println("Failed to initialize HTTPS client.");
    return;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-key", DEVICE_KEY);

  StaticJsonDocument<512> doc;
  doc["deviceId"] = DEVICE_ID;

  JsonObject readings = doc.createNestedObject("readings");
  readings["soilMoisture"] = readMoisture();

  // Only include NPK readings when the RS485 sensor returns a valid frame;
  // unimplemented sensors (temperature, pH, EC) are omitted rather than sending fake placeholders.
  int n = 0, p = 0, k = 0;
  if (readNPK(n, p, k)) {
    readings["nitrogen"] = n;
    readings["phosphorus"] = p;
    readings["potassium"] = k;
  }

  String requestBody;
  serializeJson(doc, requestBody);

  Serial.println("Sending data: " + requestBody);

  int httpResponseCode = http.POST(requestBody);
  esp_task_wdt_reset();

  if (httpResponseCode > 0) {
    String response = http.getString();
    Serial.println(httpResponseCode);
    Serial.println(response);
  } else {
    Serial.print("Error on sending POST: ");
    Serial.println(httpResponseCode);
  }

  http.end();
}

void loop() {
  esp_task_wdt_reset();
  unsigned long currentMillis = millis();

  if (currentMillis - previousMillis >= INTERVAL_MS) {
    previousMillis = currentMillis;
    sendData();
  }
}
