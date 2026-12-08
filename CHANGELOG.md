# Changelog

All notable bug fixes, security hardening, and feature updates for KisanGenie are documented below.

## Group 1: Confirmed Bugs
- **User password hook & email normalization** (`backend/models/User.js`): Converted the `pre('save')` middleware to an async hook without `next` so unmodified passwords return early instead of re-hashing existing password hashes on profile updates. Added `lowercase: true` and `trim: true` on `email`.
- **Soil alert generation** (`backend/routes/iotRoutes.js`, `backend/services/soilAnalysisService.js`):
  - Computed `previousAnalysis` from `field.latestSoilStatus` via `analyzeSoil()` when `lastUpdated` exists.
  - Updated `generateAlertsIfNeeded` to check all 7 parameters (`moisture`, `temperature`, `ph`, `nitrogen`, `phosphorus`, `potassium`, `ec`), assign `EXCESS` for `HIGH` and `DEFICIENCY` for `LOW`, create initial alerts on the first bad reading, and prevent duplicate alerts while a parameter remains in the same bad state.
  - Updated `evaluateParameter` to emit `CRITICAL` severity when a reading deviates beyond 50% of the range span outside `[min, max]`.
- **Empty field state** (`backend/routes/iotRoutes.js`, `frontend/src/pages/FieldsDashboard.jsx`): Returned `data: null` from `GET /api/iot/fields/:fieldId/latest` when `lastUpdated` is missing, guarded `soilData.status` before calling `.toLowerCase()`, and rendered the empty-state message until readings arrive.
- **Field override guards in AI recommendations** (`backend/controllers/cropController.js`, `backend/controllers/fertilizerController.js`): Scoped field lookups to `{ _id: fieldId, user: req.user._id }` and only overrode manual inputs when field values are actually defined.

## Group 2: Security
- **IoT route authentication & device keys** (`backend/routes/iotRoutes.js`):
  - Protected all `/api/iot` routes except `POST /readings` with `protect`, scoped all queries/mutations to `req.user._id`, and removed the hardcoded fallback user ID.
  - Excluded `deviceKey` from responses (`.select('-deviceKey')`), hashed `deviceKey` with SHA-256 on registration, and verified incoming keys with `crypto.timingSafeEqual`.
  - Required `readings` in `POST /readings`, handled missing/deleted fields gracefully, and set `timestamp` server-side.
- **Google OAuth hardening** (`backend/controllers/authController.js`, `.env.example`): Lazily initialized `OAuth2Client`, refused Google login (`503`) if `GOOGLE_CLIENT_ID` is missing, and required `payload.email_verified === true`. Added `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` to `.env.example`.
- **Express & environment hardening** (`backend/config/env.js`, `backend/server.js`, `backend/config/db.js`, `backend/app.js`, `backend/middleware/uploadMiddleware.js`):
  - Loaded root `.env` relative to file location before importing env-dependent modules.
  - Restricted CORS to `CLIENT_URL`, the Hostinger frontend (`https://skilled-slategray-bee-55.hostingersite.com`), and localhost dev origins (`5173`), enabled `trust proxy` in production, and applied Express 5-safe in-place `express-mongo-sanitize` sanitization.
  - Returned `400` for `multer` file size/type errors and suppressed `err.message` and `err.stack` in production error responses.
- **Cross-origin frontend API base URL** (`frontend/src/services/api.js`): Configured Axios `baseURL` to read `import.meta.env.VITE_API_URL` (falling back to `/api`) so separate-origin frontend hosting on Hostinger routes API calls to the backend server.
- **Auth middleware & gitignore** (`backend/middleware/authMiddleware.js`, `.gitignore`): Returned `401` when `req.user` no longer exists, and added root `.gitignore` ignoring `.env`, `node_modules/`, and `dist/`.
- **Profile update validation** (`backend/routes/authRoutes.js`, `backend/controllers/authController.js`): Added `express-validator` checks on `PUT /api/auth/profile`, checked email uniqueness before updating, used `!== undefined` so fields can be cleared or set to `0`, and enforced a ~200 KB cap on `photo`.

## Group 3: Functional & Wiring
- **Port consistency** (`frontend/src/pages/FertilizerRecommendation.jsx`, `backend/server.js`, `backend/scripts/simulate_sensor.js`): Switched fertilizer requests to shared `api.post('/fertilizer/recommend')` and standardized default backend port references to `5050`.
- **Device pairing** (`frontend/src/pages/DeviceManagement.jsx`): Removed hardcoded `userId`, added a field selector to the modal, and called `POST /iot/devices/pair` after registration when a field is chosen.
- **Real device & parameter status** (`backend/routes/iotRoutes.js`, `frontend/src/pages/FieldsDashboard.jsx`): Computed `ONLINE`/`OFFLINE`/`INACTIVE` status from `lastSeen` (offline after 3 minutes), returned `deviceStatus` and `parameterAnalysis` from `/fields/:fieldId/latest`, displayed real status badges in `FieldsDashboard.jsx`, and wired `"Request Full AI Analysis"` to `/fertilizer` with the field preselected.
- **Rate limiting** (`backend/app.js`, `backend/routes/authRoutes.js`, `backend/routes/iotRoutes.js`):
  - `/api/iot/readings`: 120 requests per 15 min per `deviceId`.
  - `/api/iot/fields/:fieldId/latest`: 300 requests per 15 min per authenticated user.
  - `/api/auth/login` & `/api/auth/google`: 10 failed attempts per 15 min per IP (`skipSuccessfulRequests: true`).
  - `/api/auth/register`: 10 requests per hour per IP.
  - Other `/api/` routes: 300 requests per 15 min per IP.
- **Weather & registration location** (`backend/controllers/authController.js`, `frontend/src/pages/Register.jsx`, `frontend/src/pages/Dashboard.jsx`): Added `state` and `district` inputs to `Register.jsx`, returned them from auth responses, URL-encoded OpenWeather queries as `<city>,IN`, and surfaced clear weather lookup error messages.
- **Routing & dead code cleanup** (`frontend/src/App.jsx`, `frontend/src/pages/Settings.jsx`, `frontend/src/pages/NotFound.jsx`, `frontend/src/components/Footer.jsx`, `frontend/src/components/Navbar.jsx`): Added `/settings` (using `PUT /api/auth/profile`) and `*` NotFound pages, removed `/refund-policy` and `/cookie-policy` placeholder routes/links, deleted unused `UnifiedDashboard.jsx` and `HomeOrDashboard.jsx`, and uninstalled unused packages (`mongodb`, `chart.js`, `react-chartjs-2`, `react-router`).
- **Auth interceptor & admin role guard** (`frontend/src/services/api.js`, `frontend/src/routes/ProtectedRoute.jsx`): Added a 401 response interceptor clearing `localStorage` and redirecting to `/login`, and added `requiredRole="admin"` enforcement on `/admin`.
- **Chat improvements** (`backend/controllers/chatController.js`, `backend/routes/chatRoutes.js`, `frontend/src/pages/Chat.jsx`): Returned metadata-only list from `GET /chat/history`, added `GET /chat/:id`, capped AI history to 10 messages (image on latest message only), validated base64 and chat document sizes, fixed title truncation, prevented image upscaling with `img.onerror`, localized speech recognition (`hi-IN` / `en-IN`), and surfaced backend error messages in toasts.
- **Disease detection & AI timeout** (`backend/models/DiseaseReport.js`, `backend/controllers/diseaseController.js`, `backend/services/openRouterService.js`): Made `imageUrl` optional and removed placeholder string, removed `//` comments from JSON prompt example, clamped `confidence` (0–100) and `severity` (`Low`/`Medium`/`High`), and added a 60s axios timeout in `openRouterService.js`.
- **Prompt injection hygiene** (`backend/utils/language.js`, `backend/controllers/chatController.js`, `diseaseController.js`, `cropController.js`, `fertilizerController.js`): Whitelisted `language` strictly to `'en'` or `'hi'` without raw interpolation, removed the `"searching every database"` instruction, and instructed the chat model to state uncertainty.

## Group 4: Calculations & Data Correctness
- **Crop Recommender** (`frontend/src/pages/CropRecommendation.jsx`, `backend/controllers/cropController.js`): Added visible inputs for `budget` (₹), `farmSize` (acres), `availableWater`, and a field selector; aligned default season with `'Kharif (Monsoon)'`; standardized yield and profit outputs to **per acre**.
- **Fertilizer Recommender** (`frontend/src/pages/FertilizerRecommendation.jsx`, `backend/controllers/fertilizerController.js`, `backend/models/FertilizerReport.js`): Replaced `per katha` with selectable `acre` / `hectare` output units and sent field area in acres.
- **Soil health scoring & validation** (`backend/services/soilAnalysisService.js`, `backend/utils/cropRequirements.js`): Added `soilTemperature` validation (-10 to 70 °C), partial reading support, and distance-weighted deductions capped at 25 points per parameter (documented in comments); annotated `cropRequirements.js` as placeholder values pending agronomist review.
- **Unit tests** (`backend/tests/soilAnalysis.test.js`, `backend/tests/userHook.test.js`, `backend/package.json`): Added `node:test` suites covering `validateSensorData`, `analyzeSoil`, `generateAlertsIfNeeded`, and `User` password hook behavior via `npm test`.

## Group 5: ESP32 Firmware & Documentation
- **ESP32 firmware** (`hardware/esp32/KisanGenieSensor/KisanGenieSensor.ino`, `config.example.h`, `.gitignore`):
  - Removed hardcoded fake placeholders for temperature, pH, NPK, and EC; implemented calibrated multi-sample moisture reading (`AIR_VALUE` / `WATER_VALUE` + `constrain(0, 100)`) and CRC-checked Modbus RTU reading for the RS485 NPK sensor (omitting NPK if no valid frame is received).
  - Switched to `#include "config.h"` (gitignored), added `WiFiClientSecure` HTTPS support with Root CA certificate configuration, 20s WiFi timeout with `ESP.restart()` fallback, and ESP32 task watchdog timer.
- **Documentation**: Added `.env.example`, `CHANGELOG.md`, and setup instructions in `README.md`.
