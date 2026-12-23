# EjeepHero deployment checklist

The Expo client, Supabase migrations, and build profiles are prepared in this repository. A production release still depends on applying the database migration and configuring operator-owned service data and accounts.

## Local checks

For the Codex desktop browser, run `npm run preview:codex` from this directory. Once Metro is ready, open `http://localhost:8091` in the Codex browser. Keep the command running while using the preview. If port 8091 is already in use, use the existing preview or stop the process that owns it. CI mode disables automatic reload; refresh the browser to see changes. This browser preview cannot replace device testing for GPS or SMS.

```sh
npm ci
npm test
npx tsc --noEmit
npx expo-doctor
```

Copy `.env.example` to `.env` for local work. `.env` is ignored by Git. Only Supabase URL/publishable key and the OpenWeather key are read by the Expo client. Never put DeepSeek, Twilio, or Supabase service-role credentials in `EXPO_PUBLIC_*` variables or a mobile bundle.

## Supabase setup

Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` separately in the EAS `preview` and `production` environments. Use different Supabase projects and configure each environment's Clerk and R2 values independently. The repository does not create these projects or prevent two environments from being assigned the same URL; compare their values before building. The existing project is not automatically assigned to either environment.

1. Review the target project's migration history and apply the pending migrations in order. The fleet monitor uses measured GPS fields and the `vehicle_positions` Realtime publication. See [Supabase migration guidance](supabase/MIGRATIONS.md).
2. Confirm the `routes` and `terminals` tables contain operator-verified stops, coordinates, fare rates, discount fares, and an effective date/source for each fare. The checked-in route data is starter data and must be verified before public use.
3. Confirm eSAKAY's configured 20 km/h operator cap with the operator before the pilot. The current detector records operator-cap events after two eligible measured readings above 22 km/h. Road-specific monitoring would require official limits, their geographic coverage, and detector support.
4. Create the initial admin through Supabase Authentication, verify the email, then promote that specific trusted account from the SQL Editor by setting its `profiles.is_admin` to `true` and `status` to `approved`. Do not allow public sign-up to assign admin access.
5. Email confirmation is currently required. Configure the production Auth site URL, redirect URLs, email provider, and password reset settings before testing account creation.
6. Deploy both Edge Functions: `herobot-chat` and `emergency-dispatch`. Add `DEEPSEEK_API_KEY` as a Supabase Function secret. For automated SOS SMS, add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER` as Function secrets. Configure a Twilio sender approved for the destination countries. Set `SOS_AUTO_DISPATCH_ENABLED=true` only after operator approval. Otherwise, users can open the Messages composer and send the SMS themselves. Provider acceptance does not confirm delivery; partial or uncertain results offer the Messages fallback and may produce duplicates.
7. Verify Edge Function JWT checks are enabled. The functions validate the signed-in user and use the user-scoped Supabase client; no service-role key is required in the app.

## Native builds

The app identifiers are `com.ejeephero.mobile` for Android and iOS. Confirm ownership and store availability before publishing. Create EAS environment variables for the production and preview environments, then use the `preview` profile for internal APK distribution and `production` for store builds.

Store submissions also need signed store accounts, privacy disclosures for location and emergency-contact data, final icons/screenshots, and a user-facing privacy policy. Location collection is foreground-only in this release; do not describe the app as tracking drivers in the background.

## Objective validation

- Fares use effective route-specific matrices and sourced ride distances. Load operator-approved LTFRB matrices, ride segments, and walking links before testing the fare, nearby boarding, and Walk & Save flows.
- Waiting alerts use repeated stationary foreground GPS fixes inside sourced no-loading zones. Measure zone boundaries and verify designated stop guidance in the field.
- Fleet accident and breakdown reports require passenger consent to share a current GPS fix. Verify the supervisor inbox, acknowledge and dispatch actions, and the resolution flow using approved staging accounts.
- At shift close, each measured departure is checked separately against verified stop order. Uncertain trails or interrupted runs go to supervisor review. Use the disposable database fixture to test above-cap events and compare live speed with the vehicle speedometer during an authorized drive within the cap.
- HeroBot uses the current fare matrix and verified route and stop data. A live arrival estimate requires a fresh, accurate, moving GPS fix on the verified direction. Check arrival predictions against observed arrivals in both directions.
- Run `load-tests/supabase-read-load.js` against the passenger fleet snapshot with k6, a dedicated approved test account, and a production-like non-production project before claiming the 500-request-per-second target. Do not run load traffic against the live commuter database without operator approval.
- Conduct field GPS tests, SMS delivery tests on real devices, integration tests against the deployed Supabase schema, and UAT/SUS with actual commuters and supervisors. These require real devices, production-like service configuration, and participants and cannot be established by a local bundle build.
