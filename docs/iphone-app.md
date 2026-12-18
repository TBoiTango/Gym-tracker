# Workout Buddy iPhone app

The iPhone app is a thin native shell (Capacitor) around the live website,
plus one native piece: reading workouts from Apple Health
(`@capgo/capacitor-health`). Web releases reach the app automatically; a new
app build is only needed when the native side changes (plugins, icon,
permissions, `capacitor.config.ts`).

- Bundle ID: `com.tboitango.workoutbuddy`
- Apple Health: read-only, workouts and heart rate (`ios/App/App/Info.plist`, `ios/App/App/App.entitlements`)
- Builds: Codemagic cloud macOS (`codemagic.yaml`), so no Mac is needed
- Distribution: TestFlight

## One-time setup (account owner)

These steps need your own Apple and Codemagic sign-ins; credentials never go in this repository.

1. **Register the App ID** at developer.apple.com → Certificates, IDs & Profiles → Identifiers → **+** → App IDs → App.
   - Description: `Workout Buddy`
   - Bundle ID (Explicit): `com.tboitango.workoutbuddy`
   - Capabilities: tick **HealthKit** (leave the rest)
2. **Create the app record** at appstoreconnect.apple.com → Apps → **+** → New App.
   - Platform iOS, name `Workout Buddy` (or any free name), primary language English,
     bundle ID `com.tboitango.workoutbuddy`, SKU `workoutbuddy`.
3. **Create an App Store Connect API key**: App Store Connect → Users and Access → Integrations →
   App Store Connect API → Team Keys → **+**, name `Codemagic`, access **App Manager**.
   Download the `.p8` file (only offered once) and note the Issuer ID and Key ID.
4. **Codemagic**: sign up at codemagic.io with GitHub and add the `Gym-tracker` repository.
   - Team settings → Integrations → Developer Portal → **Manage keys** → add the key from step 3,
     and name it exactly `Workout Buddy` (the name `codemagic.yaml` refers to).
   - Code signing: Codemagic creates or fetches the distribution certificate and profile using that key.
5. **Build**: in Codemagic choose the app → **Start new build** → branch `main` → workflow
   *iPhone app → TestFlight*. About 10–15 minutes later the build appears in App Store Connect → TestFlight.
6. **Install**: App Store Connect → TestFlight → Internal Testing → add yourself; install the
   TestFlight app on the iPhone and accept the invite.
7. **Rest timer countdown (Lock Screen / Dynamic Island)**: the app has a second piece, a widget
   extension with its own App ID. Codemagic picks up profiles for `com.tboitango.workoutbuddy.*`, but
   both must exist in the Apple Developer portal first:
   - Identifiers → **+** → App IDs → App → Description `Workout Buddy Timer`, Bundle ID (Explicit)
     `com.tboitango.workoutbuddy.timer`. No capabilities needed.
   - Profiles → **+** → Distribution → **App Store Connect** → App ID `com.tboitango.workoutbuddy.timer`
     → the distribution certificate Codemagic created → name `Workout Buddy Timer App Store`.

## In the app

Settings → **Apple Health** → *Connect Apple Health*. iOS shows its permission sheet once; the
first sync reads the last 90 days. Afterwards the dashboard quietly syncs new workouts when it
opens (at most every 30 minutes), and *Sync now* is always available.

- Each workout is stored once (its HealthKit id); syncing again never duplicates.
- A workout you already logged by hand at the same time is skipped.
- Deleting an imported workout keeps it deleted on later syncs.
- Figures Apple Health didn't record (distance, heart rate) show as "—".

## Friends (later)

External TestFlight testers need one Apple beta review. In-app account deletion (Apple guideline
5.1.1(v)) is in Settings → Delete account. Support URL: `/support`; privacy policy: `/privacy`. Both show
support@theworkoutbuddy.app (forwarded by ImprovMX; set in `lib/contact.ts`, overridable with
`NEXT_PUBLIC_SUPPORT_EMAIL` / `NEXT_PUBLIC_PRIVACY_CONTACT`).
