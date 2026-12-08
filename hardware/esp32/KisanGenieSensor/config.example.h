#ifndef CONFIG_H
#define CONFIG_H

// Copy this file to config.h (which is gitignored) and fill in your credentials.

// WiFi Configuration
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// API Configuration (Use HTTPS in production; port 5050 for local backend)
const char* API_URL = "https://your-domain.example.com/api/iot/readings";

// TLS Root CA Certificate (PEM format) for HTTPS verification.
// Replace with the Root CA certificate for your API server (e.g., ISRG Root X1 for Let's Encrypt).
const char* ROOT_CA_CERT = R"EOF(
-----BEGIN CERTIFICATE-----
REPLACE_WITH_YOUR_SERVER_ROOT_CA_CERTIFICATE
-----END CERTIFICATE-----
)EOF";

// Device Authentication
const char* DEVICE_ID = "KG-ESP32-001";
const char* DEVICE_KEY = "your-secure-device-key";

// Data Sending Interval & Watchdog
const unsigned long INTERVAL_MS = 60000; // 60 seconds
const int WIFI_TIMEOUT_SECONDS = 20;
const int WDT_TIMEOUT_SECONDS = 30;

// Analog Capacitive Moisture Sensor Pin & Calibration
// How to calibrate:
// 1. Hold the dry sensor in open air and record raw analogRead(MOISTURE_PIN) -> AIR_VALUE.
// 2. Submerge the sensor up to its mark in water and record raw analogRead(MOISTURE_PIN) -> WATER_VALUE.
#define MOISTURE_PIN 34
const int AIR_VALUE = 3200;
const int WATER_VALUE = 1400;
const int MOISTURE_SAMPLES = 10;

// RS485 Soil NPK Sensor Configuration (Modbus RTU over UART2 + MAX485/SP485 transceiver)
// Confirm baud rate (commonly 4800 or 9600) and register addresses with your sensor datasheet.
#define NPK_RX_PIN 16
#define NPK_TX_PIN 17
#define NPK_DE_RE_PIN 4
const unsigned long NPK_BAUD_RATE = 4800;

#endif // CONFIG_H
