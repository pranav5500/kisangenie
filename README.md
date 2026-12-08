# KisanGenie

AI-powered smart agriculture platform with real-time ESP32 soil telemetry, crop & fertilizer recommendations, plant disease detection, and multilingual advisory chat.

## Project Structure

- `frontend/` — React + Vite + Tailwind CSS client application
- `backend/` — Node.js + Express 5 + Mongoose REST API
- `hardware/esp32/KisanGenieSensor/` — ESP32 soil sensor firmware

## Prerequisites

- Node.js (v20+)
- MongoDB connection string
- OpenRouter API key
- OpenWeather API key (optional, for dashboard weather widget)
- Google OAuth Client ID (optional, for Google Sign-In)

## Environment Setup

Copy `.env.example` to `.env` in the repository root and fill in your values:

```bash
cp .env.example .env
```

### Environment Variables

| Variable | Description |
| --- | --- |
| `PORT` | Backend server port (default `5050`) |
| `NODE_ENV` | `development` or `production` |
| `CLIENT_URL` | Frontend origin allowed by CORS (e.g. `https://skilled-slategray-bee-55.hostingersite.com` in production, `http://localhost:5173` locally) |
| `MONGO_URI` | MongoDB connection string |
| `JWT_SECRET` | Secret key for signing JWT auth tokens |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID for backend token verification |
| `OPENROUTER_API_KEY` | OpenRouter API key for AI chat, crop, fertilizer, and disease vision |
| `OPENROUTER_BASE_URL` | OpenRouter API base URL (`https://openrouter.ai/api/v1`) |
| `VITE_API_URL` | API base URL used by Vite/frontend (`http://localhost:5050/api`) |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth Client ID for frontend Google Sign-In button |
| `VITE_OPENWEATHER_API_KEY` | OpenWeatherMap API key for dashboard weather |

## Running Locally

1. **Install dependencies:**
   ```bash
   npm run install-all
   ```

2. **Start the backend server (port `5050`):**
   ```bash
   npm start
   ```

3. **Start the frontend dev server (port `5173`, proxying `/api` to `http://127.0.0.1:5050`):**
   ```bash
   npm run dev --prefix frontend
   ```

4. **Run backend unit tests:**
   ```bash
   npm test --prefix backend
   ```

5. **Build frontend for production:**
   ```bash
   npm run build --prefix frontend
   ```

## Sensor Simulator

To simulate ESP32 soil telemetry locally without physical hardware:

1. Register a field and a device in the web UI (or via `/api/iot/devices/register` and `/api/iot/devices/pair`).
2. Update `DEVICE_ID` and `DEVICE_KEY` in `backend/scripts/simulate_sensor.js` to match your registered device.
3. Run the simulator from the project root:
   ```bash
   node backend/scripts/simulate_sensor.js
   ```

## ESP32 Firmware Setup

1. Copy `hardware/esp32/KisanGenieSensor/config.example.h` to `hardware/esp32/KisanGenieSensor/config.h` (`config.h` is gitignored).
2. Configure `WIFI_SSID`, `WIFI_PASSWORD`, `API_URL`, `ROOT_CA_CERT`, `DEVICE_ID`, and `DEVICE_KEY`.
3. Calibrate `AIR_VALUE` and `WATER_VALUE` for your capacitive moisture sensor and verify `NPK_BAUD_RATE` / `NPK_DE_RE_PIN` for your RS485 NPK sensor.
4. Flash `KisanGenieSensor.ino` to your ESP32 using the Arduino IDE or PlatformIO (with `ArduinoJson` installed).
