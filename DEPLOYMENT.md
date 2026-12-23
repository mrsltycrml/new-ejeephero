# EjeepHero Deployment & Cross-Platform Guide

EjeepHero v2 is a unified **Vite + React 19 + TypeScript + Tailwind CSS + MapLibre GL** Progressive Web App (PWA) deployed to **Cloudflare Workers + Static Assets** (`https://ejeephero.carlosbusuego15.workers.dev`) and backed by **Supabase** (`neifadvftploburrtfmb`).

One deployed HTTPS URL serves every role and device:
- **Commuter:** `/` (no login required)
- **Driver Cockpit:** `/driver` (requires approved driver account)
- **Supervisor Portal:** `/supervisor` (requires approved admin/supervisor account)
- **Account Sign-In / Sign-Up:** `/login` and `/register`

> **Important:** Live GPS (`navigator.geolocation`), Service Worker offline caching, Screen Wake Lock (`/driver`), and PWA "Install App" prompts all require **HTTPS** (or `localhost` during local development). Always test real mobile devices against the deployed Cloudflare Workers HTTPS URL.

---

## 1. Local Development & Checks

```sh
npm install
npm run typecheck
npm run test
npm run build
```

- Start dev server: `npm run dev`
- Preview built bundle on LAN (note: HTTP LAN IPs disable GPS/install on phones unless tunnelled over HTTPS): `npm run preview:lan`

Copy `.env.example` to `.env` for local development. `.env` is ignored by Git. Only expose public client variables (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_OPENWEATHER_API_KEY`, `EXPO_PUBLIC_R2_PUBLIC_URL`, `EXPO_PUBLIC_PWA_URL`) in frontend builds. Never expose server-side secrets (`DEEPSEEK_API_KEY`, `CLERK_SECRET_KEY`, Twilio credentials, or Supabase service-role keys).

---

## 2. Deploy to Cloudflare Workers (`npm run deploy`)

`wrangler.toml` deploys `./dist` via `cloudflare/worker.mjs` with SPA fallback routing, security headers, and R2 static asset support (`ejeephero-static`).

```sh
# 1. Authenticate Wrangler once (if not already signed in)
npx wrangler login

# 2. Build and deploy the v2 PWA to https://ejeephero.carlosbusuego15.workers.dev
npm run deploy
```

After deploying, all connected devices pick up the updated service worker (`ejeephero-pwa-v2`) automatically on reload.

---

## 3. Running & Installing on Each Platform

### Android (Commuter, Driver, and Supervisor)
1. Open **Google Chrome** or **Microsoft Edge** on Android.
2. Visit:
   - **Commuter:** `https://ejeephero.carlosbusuego15.workers.dev/`
   - **Supervisor:** `https://ejeephero.carlosbusuego15.workers.dev/supervisor`
   - **Driver:** `https://ejeephero.carlosbusuego15.workers.dev/driver`
3. Install as an app:
   - Tap **Settings → Install EjeepHero** (Commuter) or the **Install App** card inside the Supervisor sign-in gate / drawer (`Menu → Install EjeepHero Supervisor`).
   - Or tap Chrome's menu (**⋮**) → **Install app** / **Add to Home screen**.
4. Allow **Location (Precise)** when prompted for live GPS, geofence alerts, and Driver broadcasting. On mobile, Supervisor uses a compact KPI pill row, a stacked map + Life360 driver inspector, and a bottom navigation bar (`Live Map`, `SOS`, `Logs`, `Menu`).
5. Long-pressing the installed app icon exposes quick shortcuts to **Live Map**, **Fare Matrix**, **Driver**, and **Supervisor**.

*(Optional Android APK: if a native store-free `.apk` wrapper is needed, wrap the deployed HTTPS URL using PWABuilder — the manifest already includes `id`, `any`+`maskable` icons, `shortcuts`, and `display: standalone`.)*

### iOS / iPadOS (Commuter, Driver, and Supervisor — Safari)
No paid Apple Developer account is required.
1. Open the URL directly in **Safari** (not an in-app browser like Messenger/Facebook/Chrome, which cannot add PWAs to the Home Screen):
   - **Commuter:** `https://ejeephero.carlosbusuego15.workers.dev/`
   - **Supervisor:** `https://ejeephero.carlosbusuego15.workers.dev/supervisor`
   - **Driver:** `https://ejeephero.carlosbusuego15.workers.dev/driver`
2. Tap the **Share** button (`⬆`) in Safari.
3. Scroll down and tap **Add to Home Screen** → **Add**.
4. Launch **EjeepHero** from your Home Screen and allow **Precise Location** when prompted.
   - *Note on iOS SOS:* After the 5-second countdown, the alert dispatches to the Supervisor inbox automatically; if iOS Safari blocks an async `sms:` redirect, tap the large **"Tap to Send Cellular SMS Now"** button to open Messages pre-filled.
   - *Note on Driver mode:* Keep the phone awake on its dashboard mount during shifts (Screen Wake Lock is requested automatically while the app is open).

### Windows (Supervisor & Commuter Desktop App)
1. Open **Microsoft Edge** or **Google Chrome** on Windows 10/11.
2. Visit `https://ejeephero.carlosbusuego15.workers.dev/supervisor` (or `/` for Commuter preview).
3. Install as a standalone Windows desktop app:
   - Click the **Install** button inside the **Install EjeepHero Supervisor** card, or click the **Install icon** in the address bar (Edge: `Apps → Install this site as an app`; Chrome: `⋮ → Cast, save, and share → Install page as app`).
4. Windows creates a dedicated app window (resizable across monitors with `orientation: any` and `window-controls-overlay` support) plus a Start Menu / taskbar shortcut for full-screen Life360 fleet monitoring, SOS dispatch, compliance logs, scorecards, roster management, and the QA & Defense Lab.

---

## 4. Supabase Backend Checklist

1. Apply database migrations in order from `supabase/migrations/` (including `20261206030000_guest_passenger_read_access.sql` for guest commuter live tracking and `20261216010000_remake_auth_sos_and_qa.sql` for auth approval gates, guest `report_commuter_sos`, and `purge_qa_test_data`).
2. Verify `routes.coordinates` and `terminals` contain operator-verified coordinates, radii, and fare matrices (`passenger_fare_matrices`). While `routes.coordinates` is empty, the app displays the verified fallback Route 1 reference polyline.
3. Ensure Realtime is enabled for `vehicle_positions`, `vehicles`, `sos_events`, `speed_events`, and `trip_violations`.
4. To create a Supervisor account: sign up via `/register`, verify email if required, then promote that trusted user in the Supabase SQL Editor by setting `profiles.is_admin = true`, `role = 'supervisor'` (or `'admin'`), and `status = 'approved'`.
5. Keep `herobot-chat` Edge Function deployed with `DEEPSEEK_API_KEY` set as a Supabase Function secret.
6. Use **Supervisor → QA & Defense Lab → 1 · Life360 Replay (`TEST-01`)** to test smooth gliding markers, heading cones, trails, and overspeed alerts indoors across Windows, Android, and iOS simultaneously, then click **Purge All `[TEST-01]` Data** when finished.
