# EjeepHero Remake Design Specification

**Date:** 2026-12-16  
**Project:** EjeepHero — AI-Assisted & GPS-Enabled Real-Time E-Jeepney Tracking, Commuter Guide, and Fleet Compliance System for e-Sakay (Makati City)  
**Status:** Draft (Pending Builder Check & User Approval)

---

## 1. Intent and the Why

The existing EjeepHero frontend became unusable because a single Expo + React Native Web bundle tried to serve three very different roles (Commuter, Driver, Supervisor), two competing authentication providers (Clerk dev keys + legacy Supabase Auth), and two map engines (MapLibre + Leaflet), concentrating ~4,900 lines into three monolithic screens and triggering a signed-in `bootstrap_clerk_profile` infinite RPC loop.

Meanwhile, the **Supabase backend (`neifadvftploburrtfmb`)** already holds verified Makati Route 1 geometry (`MRT Buendia / Zodiac Street ↔ Maysilo Circle / Mandaluyong City Hall`), designated stops (`terminals`), the official **September 28, 2026 LTFRB 1–50 km fare matrix** (`passenger_fare_matrices`), live telemetry & compliance triggers (`vehicles`, `vehicle_positions`, `speed_events`, `trip_violations`, `sos_events`, `emergency_contacts`), and Deno Edge Functions.

This remake **keeps and hardens the existing Supabase backend** while **replacing the entire frontend** with a clean, purpose-built **Modern Web Platform (`Vite + React 19 + TypeScript + Tailwind CSS + MapLibre GL`)** deployed on Cloudflare Workers:
- **Mobile PWA (`/` and `/driver`)** — installable to Home Screen on iOS Safari and Android Chrome with zero App Store or paid Apple Developer account required.
- **PC Supervisor Web Portal (`/supervisor`)** — native widescreen desktop HTML/CSS control portal for fleet supervisors on PC and laptop browsers.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals (Mapped 1-to-1 to the 6 Study Objectives)
1. **Real-Time Geofencing & Designated Stop Guidance (Objective 1):**
   - Continuously evaluate commuter GPS against the active e-Sakay Makati Route 1 polyline corridor and verified `terminals` (`geofence_radius_meters`, `passenger_use`).
   - Trigger an immediate, non-intrusive educational warning banner/modal when a commuter dwells inside the route boarding corridor (`≤ 60 m` from route polyline, speed `< 6 km/h`, dwell `≥ 8 s`) outside all designated boarding stops, showing walking distance and direction to the nearest legal stop.
2. **Discount-Aware LTFRB Fare Engine & Walk-to-Save Optimizer (Objective 2):**
   - Compute exact fares from `passenger_fare_matrices` (Sept 28, 2026 LTFRB matrix) across `Regular`, `Student`, `Senior Citizen`, and `PWD` (20% statutory discount).
   - Auto-quote default/nearest trip on open (`MRT Buendia / Zodiac St → Maysilo Circle / Mandaluyong City Hall` = `₱19.50` Regular / `₱15.50` Discounted at `5.00 km`, or nearest GPS stop when within 5 km of Route 1).
   - **Distance-Saver ("Walk & Save"):** Evaluate adjacent valid boarding/alighting stops within `≤ 600 m` walking distance; whenever walking drops the ride distance into a cheaper 1-km LTFRB bracket, display the exact walk distance, alternate stop name, and peso savings.
3. **5-Second Panic SOS, Auto-Recorded Ride Identity & Fleet Incident Dispatch (Objective 3):**
   - **Auto-Record Active Ride:** Automatically detect and display an **"On Ride: [Body] · [Plate]"** badge when commuter GPS moves alongside an active `vehicles` unit (`≤ 40 m` distance across 2+ consecutive fixes at `≥ 6 km/h`), with 1-tap manual unit selection/clear fallback and local persistence during the ride.
   - **5-Second Cancellable SOS:** Persistent top-right red `SOS` pill opens a 5-second countdown sheet (`TAP TO CANCEL`). If uncancelled:
     - Opens the phone's cellular `sms:` composer addressed to pre-saved emergency contacts (up to 5, stored locally on-device for guests and synced to `public.emergency_contacts` when signed in) containing live GPS Google Maps link, timestamp, and recorded e-jeep body & plate numbers (matching the study's cellular SMS load scope, plus optional server `emergency-dispatch` Twilio fan-out when configured).
     - Transmits an emergency / fleet incident alert (`accident`, `breakdown`, or `passenger_sos`) with live GPS and vehicle details to the Supervisor PC `SOS & Incidents` inbox (`public.sos_events`).
     - Displays 1-tap `tel:` direct dialing for Makati City emergency hotlines (Makati Command Center `(02) 8870-1923`, National `911`, Makati Police, Ospital ng Makati).
4. **Driver Trip-Cutting & Overspeeding Compliance + Safety Scorecards (Objective 4):**
   - **Overspeeding:** Enforce operator speed cap (`20 km/h`, plus any active verified `road_speed_limits` zone). Driver Cockpit warns visually at `≥ 18 km/h`, flashes red + audible chime above `20 km/h`, and inserts a debounced `public.speed_events` row (`policy_type = 'operator_cap'`, `limit_kph = 20`, `score_deduction = 5`, cooldown `30 s` per episode). Supervisor map renders speeding units with pulsing red markers.
   - **Trip-Cutting:** Driver Cockpit displays ordered route stops (`terminals.sequence_order`) and checks them off via GPS geofence arrival. Ending a shift or reversing to origin without visiting required stops triggers `public.flag_incomplete_driver_route()` into `public.trip_violations` (`confirmed` `-15 pts` or `pending_review` for supervisor confirm/dismiss).
   - **Driver Safety Scorecards:** Compute per-driver score (`100` base minus period deductions from `speed_events` and confirmed `trip_violations`), viewable and CSV-exportable on the Supervisor PC portal.
5. **HeroBot AI Commuter Assistant (Objective 5):**
   - English/Taglish conversational tab backed by the `herobot-chat` Supabase Edge Function, grounded in live `get_passenger_fleet_snapshot()` vehicle positions/ETAs, verified `terminals`, route hours (`4:00 AM – 12:00 MN`), and the Sept 28, 2026 LTFRB fare calculator.
   - Works for **guest commuters without login** via IP-based rate limiting (`12 req/min/IP` + `20 req/min/user`) with a deterministic local transit-data fallback if the upstream LLM times out.
6. **Structured Software Quality Testing & Supervisor `🧪 QA & Defense Lab` (Objective 6):**
   - Built-in 6th Supervisor Sidebar page providing reproducible test runners and CSV exports for Chapter 4 evaluation:
     - Geolocation Accuracy calculator (live GPS vs. known benchmark coordinates, radial error meters, mean/RMSE/95th percentile).
     - System Load & Latency benchmark (configurable concurrent snapshot/fare/telemetry requests measuring p50, p95, max ms, and success rate).
     - UI, Functional, and Cross-Device Compatibility verification matrix.
     - **Indoor Defense Replay (`[TEST]` mode):** Supervisor-only scenario runner that moves a dedicated `[TEST]` vehicle (`body_number = 'TEST-01'`, `plate_number = 'TEST-LAB'`) along real Makati Route 1 coordinates to demonstrate normal ETA, `> 20 km/h` overspeeding, trip-cutting, and commuter unauthorized-zone geofencing across all connected phones and PCs indoors, with a **1-click "Purge All `[TEST]` Data"** button.

### Non-Goals
- Seat reservation, ride-hailing dispatch, or advance booking (commuters board at designated stops; clarify paper title vs. Makati tracking guide scope).
- In-app wallets, QR tickets, GCash/card payments, or fare collection.
- Tracking traditional jeepneys, buses, UV Express, or tricycles outside the e-Sakay Makati fleet.
- Native App Store iOS binary distribution (iPhones install via Safari PWA *Add to Home Screen*).

### Anti-Goals (Must Never Happen)
- **Zero silent fake data:** When no real driver (and no explicitly activated `[TEST-01]` defense lab run) is active, the commuter app honestly shows `0 live e-jeeps` — never fabricated background vehicles, fake speeds, or fake battery percentages.
- **Zero commuter login wall:** Commuters never have to create an account to view the live map, stops, geofence alerts, fares, hotlines, device SMS SOS, or HeroBot AI.
- **Zero button clutter:** Maximum 3 bottom tabs on Commuter mobile, 1 shift screen on Driver mobile, and clean single-purpose sidebar pages on Supervisor PC.
- **Zero dual-auth or uncontrolled RPC loops:** Clerk is completely removed; profile bootstrap never runs inside an unguarded render effect.

---

## 3. Hardware, Platform, and Operational Constraints

- **Test & Defense Fleet:** `1 Android phone`, `2 iPhones` (no paid Apple Developer account), `1 PC`, and `1 Laptop`.
- **Hosting:** Existing Cloudflare Worker + Static Assets pipeline (`https://ejeephero.carlosbusuego15.workers.dev`, `wrangler.toml`).
- **Backend:** Existing Supabase project `neifadvftploburrtfmb` (PostgreSQL, PostgREST, Realtime, Auth, Deno Edge Functions).
- **Driver Mobile Screen Persistence:** Mobile browsers pause geolocation when locked; the Driver Cockpit uses the Web **Screen Wake Lock API** (`navigator.wakeLock.request('screen')`, re-acquired on `visibilitychange`) plus an explicit "Keep Screen On Mounted" status indicator.
- **Cellular SMS Scope:** Browser apps invoke the device's native cellular SMS client via `sms:<recipients>?body=<encoded>` (handling iOS `sms:/open?addresses=...&body=...` vs. Android `sms:num1,num2?body=...` URI syntax differences) so distress texts use the commuter's own cellular SMS load.
- **Bilingual & Theme Support:** English (`EN`) and Filipino (`FIL`) strings + `Auto / Light / Dark` theme across every single screen (no unstyled white flashes).

---

## 4. Approaches Considered

1. **Option 1 — Pure Modern Web Platform: Installable Mobile PWA + Widescreen PC Supervisor Portal (`Vite + React + TypeScript + Tailwind + MapLibre GL` + Supabase) [CHOSEN]**
   - *Pros:* Runs natively in the browser and installs to Home Screen on **both iPhones** (zero Apple Developer account), the **Android phone**, and **PC/Laptop** from one clean TypeScript codebase; eliminates React Native Web click lag and layout bugs; deploys to Cloudflare in ~15 seconds; compliant PWA manifest can still wrap into an Android `.apk` via PWABuilder if needed.
   - *Trade-offs:* Driver phone must remain awake on the dashboard during an active shift (solved via Screen Wake Lock API), and SOS SMS requires 1 final tap inside the pre-filled native OS SMS sheet unless server Twilio is enabled.
2. **Option 2 — Hybrid Monorepo: Expo Android `.apk` + Separate Vite PC Supervisor Web App**
   - *Pros:* True background Android GPS when screen is locked.
   - *Trade-offs:* Leaves **both iPhones** unable to install a native build (forcing a web app anyway), requires maintaining two UI stacks, and slows iteration via cloud `.apk` builds because Android SDK/ADB is not installed on the host Windows PC.
3. **Option 3 — Surgical Refactor of Existing Expo + React Native Web Repo**
   - *Pros:* Reuses existing React Native components.
   - *Trade-offs:* Keeps the PC Supervisor portal trapped inside React Native Web `View`/`Text` emulation and carries high regression debt across ~4,900 lines of monolithic screens.

**Why Option 1 was chosen:** The team owns `2 iPhones + 1 Android + 1 PC + 1 Laptop` with no Apple Developer account, and needs a fast, uncluttered mobile UI for commuters/drivers alongside a true desktop portal for supervisors.

---

## 5. User-Approved UX & Screen Architecture

### A. Role Routing & Single Auth Stack (Pure Supabase Auth)
- `/` — **Commuter Mobile PWA** (default entry on mobile viewports or direct `/`; works immediately as guest; optional sign-in inside header profile sheet to sync emergency contacts across devices).
- `/driver` — **Driver Mobile Cockpit** (email/password sign-in via Supabase Auth; requires `profiles.role = 'driver'` and `profiles.status = 'approved'`; shows a clean "Pending Supervisor Approval" screen if `status = 'pending'`).
- `/supervisor` — **Supervisor PC Admin Portal** (email/password sign-in via Supabase Auth; requires `is_ejeephero_admin()` — `profiles.status = 'approved'` and `is_admin = true` or `role in ('admin', 'supervisor')`). On desktop viewports (`≥ 1024 px`), signing in as an admin routes straight to `/supervisor`; header also provides a 1-click switcher between Commuter Preview and Supervisor Portal.
- `/login` & `/register` — Clean unified Supabase Auth forms (`Passenger` vs. `Driver` self-service signup; `Passenger` activates immediately, `Driver` enters `pending` queue for Supervisor approval).

### B. Commuter Mobile PWA (Option B — 3 Tabs + Top-Right `SOS`)
- **Persistent Compact Top Bar:**
  - Left: `e-Sakay · Route 1` live status pill (`N Live` green dot or `0 Live`).
  - Right: Compact `Account / Settings` icon (houses `EN | FIL` language switch, `Auto | Light | Dark` theme, Saved Emergency Contacts manager, and Sign In / Driver / Supervisor link) + high-contrast red **`SOS`** pill.
- **Contextual Auto-Banners (appear below top bar only when active):**
  - **Amber Geofence Warning (*Obj. 1*):** Appears automatically when commuter GPS dwells in the Route 1 corridor outside all designated boarding stops' `geofence_radius_meters`; shows nearest legal stop name, distance in meters, and a `"Highlight Stop"` action on the map.
  - **Blue On-Ride Badge (*Scope / Obj. 3*):** Appears automatically when riding an active e-jeep (`On Ride: EJEEP-04 · Plate NBO-4821 · Auto-linked to SOS`), with a small `"Change / Not on ride"` tap target.
- **Tab 1 — `Live Map`:**
  - Full-bleed MapLibre GL vector map with directional Route 1 polylines, verified green stop pins (`A`..`N` in route order), commuter live GPS blue dot, and live e-jeep markers showing `km/h` speed pills and heading.
  - Draggable/collapsible bottom card showing **Nearest Official Stop**, walking distance, and **Next E-Jeep ETA** (computed from real route-projected distance along polyline divided by rolling live/corridor speed, never fabricated).
- **Tab 2 — `Fare & Saver`:**
  - 4-way discount segmented control (`Regular` | `Student` | `Senior` | `PWD`).
  - Hero fare card (`₱19.50` / `₱15.50`, km distance, effective date `2026-09-28`, discount saved).
  - `A (Start)` and `B (Drop-off)` stop/landmark selectors + Swap button + interactive route mini-map (`A` pin at start, `B` pin at drop-off — fixing the old inverted `B → A` bug).
  - **Walk-to-Save Recommendation Card (*Obj. 2*):** Automatically highlights if walking `≤ 600 m` from a nearby origin or to a nearby alighting stop drops the ride into a lower km bracket and saves money.
  - Collapsible `Official 1–50 km LTFRB Fare Matrix` table (+ `/fare-matrix` zoomable photo reference).
- **Tab 3 — `HeroBot AI`:**
  - Clean chat interface with quick-prompt chips (*"Next e-jeep ETA?"*, *"Student fare Buendia to Maysilo?"*, *"Nearest legal loading stop?"*, *"Operating hours?"*), streaming/fast replies from `herobot-chat`, and clickable citations when referencing fares or stops.
- **Top-Right `SOS` Sheet (*Obj. 3*):**
  - Immediate **5-second circular countdown** with a large `"Cancel Alert"` button.
  - On expiry (0s): dispatches incident row to Supervisor `SOS & Incidents` (`sos_events`) and triggers pre-filled native `sms:` to saved contacts with GPS Google Maps URL + recorded `body_number` and `plate_number` (plus a conspicuous `"Open SMS App Again"` button in case iOS Safari blocks an async popup after the 5s timer!).
  - Quick buttons to report **Vehicular Accident** or **Mechanical Breakdown** to e-Sakay Fleet Ops, manage up to 5 Trusted Contacts, and 1-tap call Makati Emergency Hotlines.

### C. Driver Mobile Cockpit (`/driver` — 1 Glare-Free Dark Screen)
- **Pre-Shift Card:** Select available fleet unit from `public.fleet_units` / active registry (`body_number`, `plate_number`, `max_capacity`), select Route 1 direction, verify live GPS lock (`accuracy ≤ 50 m`), and tap **`Start Shift`**.
- **In-Shift Cockpit (Single Screen, Zero Sub-Menus):**
  - Header: `Unit Body · Plate` + green `● Screen Awake & GPS Live` badge (Wake Lock status + last publish age).
  - **Giant Speedometer Card:** Current GPS speed in `km/h` vs. `Cap 20 km/h` and live period Safety Score (`100 pts`). Turns amber at `18–20 km/h` and red pulsing `> 20 km/h` with audio beep + automatic `speed_events` logging.
  - **Ordered Anti-Trip-Cutting Stop Checklist:** Lists Route 1 designated stops in sequence; auto-marks `✓ Visited` as GPS enters each stop's `geofence_radius_meters`, highlighting the next required stop so drivers never accidentally miss a stop.
  - **Occupancy Stepper:** Large `−` / `Passengers: X / Max` / `+` buttons updating `vehicles.passenger_count`.
  - **Bottom Action Pair:** `⚠ Report Breakdown / Accident` (sends `report_fleet_incident` straight to Supervisor PC) and `■ End Shift` (confirmation sheet warning if turnaround terminal hasn't been reached yet).

### D. Supervisor PC Web Portal (`/supervisor` — Option B Left-Sidebar Multi-Page Portal)
Persistent left sidebar (`240 px` on desktop, collapsible drawer on narrow laptop windows) with live badge counts on `SOS & Incidents` and `Trip-Cutting & Speed Log`:
1. **`🗺️ Live Fleet Map`:** Full-screen MapLibre fleet monitor with color-coded unit pins (`Green ≤ 18 km/h`, `Amber 18–20 km/h`, `Red pulsing > 20 km/h` or active alert), unit detail inspector drawer (driver name, plate, live speed, occupancy, stop progress, GPS accuracy), and active service notice broadcaster.
2. **`🚨 SOS & Incidents`:** Real-time inbox (`Supabase Realtime` + 5s poll fallback) of commuter SOS dispatches and driver/commuter Accident & Mechanical Breakdown reports (`open → acknowledged → dispatched → resolved` workflow via `advance_fleet_incident`, map pin preview, and coordinate copy).
3. **`✂️ Trip-Cutting & Speed Log`:** Filterable table of `public.trip_violations` (showing missed stops array, departure timestamp, `confirmed` vs. `pending_review`, with Confirm / Dismiss actions) and `public.speed_events` (`speed_kph`, `limit_kph`, location, deduction), plus CSV export.
4. **`🏆 Safety Scorecards`:** Driver ranking table for the selected reporting period (`Base 100 − Overspeed Deductions − Confirmed Trip-Cut Deductions`), trip counts, status badges, and 1-click **Export Scorecards CSV** for management & thesis Chapter 4 tables.
5. **`🚌 Units & Drivers`:** Approve/suspend pending driver registrations (`profiles`), manage `fleet_units` (`body_number`, `plate_number`, capacity), and inspect verified Route 1 stops.
6. **`🧪 QA & Defense Lab` (Option A — Supervisor-Only):**
   - **Indoor Defense Scenario Simulator:** Runs a clearly tagged `[TEST-01]` unit along actual Route 1 coordinates with 1-click triggers for *(a) Normal On-Route Approach*, *(b) Overspeeding `27 km/h` Spike*, *(c) Mid-Route Trip-Cutting U-Turn & End Shift*, and *(d) Commuter Illegal Loading-Zone Geofence Preview* — visible live on the 2 iPhones, Android phone, and PC, plus a **1-click "Purge All `[TEST]` Data"** button.
   - **Objective 6 Evaluation Suite:** Automated in-browser runners + CSV exporters for **Geolocation Accuracy Testing** (comparing live device fixes against reference Makati benchmark points) and **System Load Testing** (measuring concurrent `get_passenger_fleet_snapshot`, `herobot-chat`, and fare engine response times: `N`, `p50`, `p95`, `mean`, `error %`).

---

## 6. Technical & Database Adjustments (Builder Calls)

To keep the existing Supabase database intact while eliminating legacy auth bugs and security gaps found during audit:

1. **Frontend Workspace Layout (Builder Call):**
   - Move legacy Expo / React Native source (`App.tsx`, `app.json`, `index.ts`, `metro.config.js`, old RN `src/`) into `legacy-expo/` (or replace cleanly in-place, preserving `supabase/`, `cloudflare/`, `docs/`, and git history) and set up a clean root **Vite 6 + React 19 + TypeScript + Tailwind CSS v4 (or v3) + MapLibre GL** web app that outputs static assets to `dist/` for `cloudflare/worker.mjs`.
   - Keep zero React Native or Clerk packages in `package.json` (`@supabase/supabase-js`, `react`, `react-dom`, `maplibre-gl`, `lucide-react` for crisp icons, `i18next` / lightweight typed EN+FIL dictionary).
2. **Important iOS Safari Popup Constraint on 5-Second SOS (Builder Call):**
   - iOS Safari blocks `window.location.href = 'sms:...'` if triggered asynchronously inside `setTimeout` 5 seconds after a tap without a fresh user gesture.
   - Solution: During the 5-second countdown, if uncancelled at `0s`, immediately fire the Supabase `sos_events` network alert automatically **and** attempt `sms:` navigation while morphing the countdown ring into a giant pulsing green/red **`"Tap to Send Cellular SMS Now"`** `<a href="sms:...">` anchor fallback so iOS Safari guaranteed-opens Messages in 1 tap even under strict popup blocking.
3. **Additive Supabase Migration (`20261216010000_remake_auth_sos_and_qa.sql`):**
   - **Driver Approval Gate:** Update `public.handle_new_user()` and `public.activate_verified_legacy_account()` so `role = 'passenger'` auto-approves (`status = 'approved'`), while `role = 'driver'` remains `status = 'pending'` until an admin approves them in `/supervisor` (`Units & Drivers`).
   - **Guest Commuter SOS to Supervisor Inbox:** Add a rate-limited `public.report_commuter_sos(...)` RPC (`anon, authenticated`, capped per minute with strict coordinate & length validation) inserting `incident_type = 'passenger_sos'` (expanding `sos_events_incident_type_check` to `('accident', 'breakdown', 'passenger_sos')`) so even an unauthenticated iPhone commuter pressing SOS appears live on the Supervisor PC `SOS & Incidents` screen!
   - **QA Lab Cleanup & Rate-Limit Hardening:** Add `public.purge_qa_test_data()` (restricted to `is_ejeephero_admin()`, deleting only `body_number = 'TEST-01'` shifts and their child `vehicle_positions`, `speed_events`, `trip_violations`, and `[TEST]` `sos_events`), and add a size/rate guard to `public.log_diagnostic_event`.
4. **Edge Functions Hardening (`herobot-chat` & `cloudflare/worker.mjs`):**
   - Update `herobot-chat` to allow guest (`anon`) and signed-in commuters with IP + user rate limiting, parse auth/size before `req.json()`, add `AbortSignal.timeout(12000)` on DeepSeek requests, and include a fast deterministic transit answerer (live ETA + Sept 28, 2026 LTFRB fare + nearest stop) if the LLM API key is absent or times out.
   - Add `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'` to `cloudflare/worker.mjs`, and serve Dark-Mode-aware `/privacy`, `/support` (with concrete support contact), and `/fare-matrix` routes.

---

## 7. What Is Left to the Builder

- Exact Tailwind component breakdown, file/folder modularization under `src/` (keeping every file under ~250 lines — no new monolith screens).
- Exact visual tokens (Apple-clean cobalt `#0066CC` / slate palette in Light & Dark modes, high-contrast tabular numerals for fares, ETAs, speeds, and scorecards).
- Service Worker caching strategy (network-first for live APIs, cache-first for static shell + last-known Route 1 polyline/stops/fare matrix so Fare & Stop Directory still work during brief cellular dead spots).
- Unit & integration test suite (`vitest` or Node `--experimental-strip-types`) covering LTFRB discount fare math, Walk-to-Save recommendations, unauthorized-zone corridor geofencing, `sms:` iOS/Android URI formatting, overspeed debouncing, and scorecard point deductions.
