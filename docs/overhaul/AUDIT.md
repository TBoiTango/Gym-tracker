# Workout Buddy — Platform Overhaul Audit

*Prepared 15 Dec 2026 against `main` @ `0c64816`. Response to spec §28. Nothing has been changed yet.*

---

## 1. Current architecture

| Layer | What's there |
|---|---|
| Framework | Next.js **14.2** App Router, React 18, TypeScript, Tailwind. ~10.5k lines. |
| Rendering | Mix of server components (dashboard, history, summaries) and large client components (`ActiveSession.tsx` 1,009 lines, `ExerciseCard.tsx` 733, `workout/page.tsx` 709, `cardio/page.tsx` 685). |
| Auth | Supabase email/password via **`@supabase/auth-helpers-nextjs`** (deprecated package). Middleware + `(protected)/layout.tsx` gate pages. |
| Data | Supabase Postgres, accessed directly from the browser with the anon key + RLS. No Supabase Storage in use. |
| AI | 8 Next.js API routes call Claude (`lib/claude.ts`, model `claude-sonnet-4-6`) for plan generation, daily workout generation, swaps, warm-ups, cardio suggestions, rest-day tips. |
| Domain logic | `program-bank.ts` (curated exercise bank), `exercise-classifier.ts` (muscle-group classifier), `exercise-matcher.ts`, `exercise-library.ts`. |
| PWA | `manifest.ts`, hand-written `public/sw.js` (shell caching, update notice), `/offline` page. |
| Hosting | Vercel (`main` → production). `/api/health` self-test endpoint behind a secret. |
| Tests | One Playwright spec (`workout-screen.spec.ts`) that intercepts Supabase writes; no unit tests; no CI. |

## 2. What can be preserved

- **Strength engine** — active session flow, set logging, rest timer, previous-performance lookup, exercise swap, skip tracking + 4-week freshness rotation, cancel-with-reason, history + edit, per-exercise history, PR list. This becomes the "Strength" discipline inside the new Train tab.
- **Exercise library / program bank / classifier** — reused as-is for strength templates (including your Push/Pull/Legs days).
- **Supabase auth + all 18 accounts**, all 177 sessions / 1,166 exercise logs (Jun–Sep 2026, 8 active users).
- **AI routes** — kept, but put behind auth (see §13) and later folded into the coach.
- **PWA shell** — kept for the web version; the iOS app wraps the same UI.

What gets replaced: the dashboard, navigation, onboarding (`/setup`, `/welcome`), the analytics page, and the ad-hoc `cardio_data` JSON blob (migrated into the new activity model, not deleted).

## 3. Current database (live project "TBoiTango's Project", Supabase **Pro**)

| Table | Rows (approx) | Notes |
|---|---:|---|
| `profiles` | 15 | name, experience, goal, duration, cardio flag, `workout_style`, `week_start_at` |
| `workout_plans` | 34 | strength split as JSON (`plan_data`) |
| `workout_sessions` | 177 | strength sessions; 1 cardio session stores data in `cardio_data` JSON |
| `exercise_logs` | 1,166 | parallel arrays `reps_per_set` / `weight_per_set` (lbs), `felt`, `user_added` |
| `user_exercise_pool` | 26 | per-user exercise additions |
| `user_exercise_preferences` | 192 | skip counts |
| `plan_suggestions`, `gyms`, `user_gyms` | small | |

All tables have RLS with owner-only policies. **Schema drift:** the live DB has columns/tables that `supabase/schema.sql` doesn't (`felt`, `user_added`, `exercise_logs.created_at`, `profiles.workout_style`, `profiles.week_start_at`, `cardio_data`, the whole `user_exercise_pool` table, `get_table_columns()` function). There is **no migration history** — schema changes have been pasted into the SQL editor by hand.

## 4. Required schema changes (all additive)

Existing tables stay; new tables sit alongside. Existing strength sessions are linked into the new model by backfill, not moved.

**Profile & preferences**
- extend `profiles`: units, DOB, height, weight (private), experience per discipline, pool length, availability by day, rest days, strength frequency, timezone, onboarding state.

**Universal activity model**
- `activities` — one row per real-world workout: type, indoor/outdoor, start/end (UTC + tz), duration_s, distance_m, elevation_m, avg/max HR, power, cadence, RPE, notes, status, `planned_workout_id`, `strength_session_id` (→ existing `workout_sessions`), `source`, `dedupe_group_id`. Base units only (metres, seconds, kg); nulls mean "not recorded".
- `activity_segments` — brick legs, swim sets, intervals, transitions.
- `activity_sources` — provenance per import (provider, external id, raw payload hash) for idempotent sync and cross-provider dedupe.

**Planning**
- `training_plans` (owner, template flag, start date, race link, paused, current-week override)
- `plan_versions` (snapshot on each material edit)
- `plan_phases`, `plan_weeks` (recovery flag, targets)
- `planned_workouts` (stable id, date, discipline, targets, structured steps JSON, required/optional, status: planned/completed/partial/skipped/moved, history)
- `strength_templates` (exercise lists like Monday Push) — reuses program-bank shapes.

**Goals & races**: `races` (provisional flag), `race_results`, `goals`, `milestones`.

**Groups**: `groups`, `group_members` (role), `group_invites` (hashed token, expiry), `group_events`, `event_rsvps`, `shared_activity_cards` (snapshot of only the fields the athlete chose to share), `reactions`, `comments`, `challenges`.

**Privacy & ops**: `sharing_settings`, `consents`, `integrations`, `sync_state` (anchors), `audit_log`. Later phases: `equipment`, `weekly_reviews`, `coach_messages`, `recovery_metrics`.

## 5. Native iOS + HealthKit strategy

**Constraint:** the app is server-rendered Next.js with API routes, so it cannot be bundled as a static Capacitor app without a large rewrite.

**Recommendation: Capacitor shell that loads the Vercel app, plus a native HealthKit plugin.**
- Capacitor iOS project inside this repo (`/ios`), `server.url` pointing at the production/preview domain. Same accounts, same Supabase, same code.
- HealthKit via **`@capgo/capacitor-health`** (actively maintained, reads workouts, HR, HRV, sleep) — or a small custom Swift plugin if it lacks a metric we need (e.g. cycling power, swim stroke count, anchored queries). The bridge is only exposed inside the app; the browser never touches HealthKit.
- Sync: native code runs `HKAnchoredObjectQuery` → normalises → POSTs to an authenticated `/api/ingest/healthkit` route → upserts `activities` keyed on HealthKit UUID. Anchors stored per user. Deletions handled via the anchored query's deleted-objects list.
- Session: Supabase session persisted in iOS Keychain (Capacitor Preferences/secure storage).

**Risks**
- **App Store guideline 4.2 (minimum functionality):** Apple has rejected Capacitor apps that mainly show a hosted website. HealthKit sync, offline logging and native notifications help, but public App Store approval is not guaranteed. **TestFlight for you + friends is low-risk** (internal testers need no review; external testers need a lighter beta review). If we later want the public App Store, we may need to move more of the UI into the bundled app.
- **You're on Windows.** Xcode only runs on macOS. Options: (a) borrow/buy a Mac, (b) cloud Mac (~$30–50/mo), (c) build in CI (GitHub Actions macOS runners or Codemagic) and install via TestFlight. (c) works but makes native debugging slow.

## 6. Multi-user & group security architecture

- Every private table: `user_id = auth.uid()` RLS, as today.
- Group members **never** get RLS access to another member's `activities`, `profiles` or health tables. Instead, when an athlete finishes/syncs a workout and has sharing turned on, a server-side function writes a **`shared_activity_cards`** row containing only permitted fields (e.g. type, distance, duration, completed, PR flag). Group RLS: readable if you are a member of that group.
- Leaderboards/totals computed from shared cards only, via `security definer` functions that check membership and return aggregates.
- Group admin ≠ data access. App owner has no special read policy; service-role key is used only server-side for sync/ingest.
- Invites: random token stored hashed, expiry, single/multi use.
- Provider restrictions encoded per source (e.g. Strava-sourced data never becomes a shared card).
- Tests: two-user isolation suite hitting Supabase REST directly with each user's JWT.

## 7. External integrations — feasibility now

| Integration | Status | Notes |
|---|---|---|
| **Manual entry** | ✅ Build now | Works for everyone, no watch. |
| **Plan import (paste text / JSON / CSV)** | ✅ Build now | JSON schema we publish; Claude parses plain English into it; preview before save. |
| **File import FIT / TCX / GPX / CSV** | ✅ Feasible | Parsed server-side; no partner approval. Garmin users can export FIT today. |
| **Apple Health (HealthKit)** | ✅ Feasible, Phase 2 | Requires native app + Apple Developer account. Covers Garmin/Oura/WHOOP/etc. *to the extent they write to Apple Health* (Garmin writes workouts, HR, distance, but not full power/training-load detail). |
| **Garmin Connect API** | ⚠️ Uncertain | Garmin reportedly reopened its developer program in Oct 2026 with a **Personal** tier (your own data only) and an org **Starter** tier (push-only, no history, ≤1,000 users). Personal access does not cover friends. Needs verification on Garmin's portal and an application. |
| **Strava** | ❌ Not recommended for groups/AI | Strava's API policy only allows showing a user's data to that same user and restricts third-party AI use. Could import for private stats at most. |
| Oura, WHOOP, Polar, COROS, Wahoo, Suunto, Fitbit, Zwift | ⏸ Later | Each has its own developer program; most reachable indirectly via Apple Health first. |
| Android Health Connect | ⏸ Phase 5 | Same Capacitor shell; `@capgo/capacitor-health` supports it. |

## 8. Credentials, accounts, approvals needed

| Item | When | Who |
|---|---|---|
| Supabase service-role key in Vercel env (already used by `/api/health`) | Phase 1 | You (Vercel dashboard) |
| Vercel preview deployments for the dev branch | Phase 1 | Already on by default with GitHub integration |
| Anthropic API key | Exists | — |
| Apple Developer Program ($99/yr) | Phase 2 | You — enrol with Apple ID |
| Mac / cloud Mac / CI macOS build | Phase 2 | Your choice (see §5) |
| HealthKit capability on the App ID + privacy policy URL | Phase 2 | You (Apple portal); I draft the policy |
| Garmin developer application | Phase 4 | You |
| Enable Supabase "leaked password protection" | Phase 1 | One toggle in Supabase Auth settings |

## 9. Estimated running costs

| Service | Now | After overhaul (≈10–30 users) |
|---|---|---|
| Supabase | Pro, $25/mo (org already on Pro; daily backups included) | same; branch DBs ~$0.32/day while open if we use Supabase Branching |
| Vercel | Hobby (free, non-commercial) | Hobby is fine for a friends group; Pro $20/mo if you outgrow it or go commercial |
| Anthropic API | low, pay-per-use | ~$5–20/mo with coach + imports for a small group; deterministic engine means zero AI cost for core features |
| Apple Developer | — | $99/yr |
| macOS build | — | $0 (own Mac / GitHub Actions free minutes) to ~$30–50/mo (cloud Mac) |
| Push notifications | — | $0 (APNs direct) |

## 10. Phased roadmap

Your §25 phases stand, with Phase 1 split so each slice ships working:

- **1A — Foundations:** dev branch, Supabase CLI migrations + baseline of live schema, security fixes (§13), auth package upgrade, design system (dark default, discipline colours), new 5-tab nav (Home / Plan / Train / Stats / Groups + profile menu), preferences & units.
- **1B — Plan & Train:** training-plan data model, calendar (day/week/month), La Quinta template (8 weeks + roadmap + milestones + strength templates), plan controls (move/skip/edit/repeat week/start date), endurance logging (swim/bike/run/brick, manual), strength integrated as a discipline, free workouts, backfill of existing history into `activities`.
- **1C — Home & Stats:** new dashboard (today's workouts, week progress, countdown, discipline totals with date filters, weighted averages), basic analytics, goals & milestones, onboarding rewrite.
- **1D — Groups:** groups, invites, sharing settings, shared cards, feed + reactions/comments, consistency leaderboard, group calendar + RSVP.
- **1E — Import/Export:** versioned plan JSON schema + docs, paste-in import with preview, CSV/JSON export.
- **Phase 2–5** as in your spec.

## 11. Testing strategy

- **Unit (Vitest — new):** unit conversion, weighted pace/speed, training-week calculation, time zones, dedupe matching, leaderboard/consistency math, plan import parser.
- **Database:** RLS isolation tests with two real test users against a Supabase branch/staging DB — every table, direct REST calls.
- **E2E (Playwright — existing):** extend to onboarding, start scheduled workout, log swim/bike/run/strength, move a workout, group invite → share → feed. Mobile viewport.
- **Regression:** existing strength flow and history must pass unchanged.
- **CI:** GitHub Actions on every push to the dev branch: typecheck, lint, unit, then E2E against the Vercel preview.

## 12. Migration & rollback

1. Before any schema change: confirm today's Pro daily backup and take an extra `pg_dump` snapshot.
2. Adopt `supabase/migrations/`. Migration `0000_baseline` captures the **live** schema as-is (fixing the drift) — no-op against prod.
3. All new migrations are additive (`create table`, `add column`, backfills that insert into new tables). No drops or renames of existing columns during the overhaul.
4. Each migration ships with a matching `down` script (drop the new objects) kept in `supabase/rollback/`.
5. Test on a Supabase branch (or a separate staging project) wired to the Vercel preview; apply to production only after you approve.
6. App rollback = Vercel "promote previous deployment"; data rollback = down script, or point-in-time restore as last resort.

## 13. Problems, conflicts and assumptions to flag

**Security issues in the current app (fix first, in 1A):**
- 🔴 **All 8 AI API routes are unauthenticated.** Anyone who finds the URL can call `/api/generate-day` etc. and spend your Anthropic credits. Fix: require a Supabase session + per-user rate limit.
- 🟠 `get_table_columns()` and `handle_new_user()` are `SECURITY DEFINER` functions callable by anonymous users; mutable `search_path` on both (Supabase advisor warnings). Fix: revoke public execute, set `search_path`.
- 🟠 Server code uses `getSession()`, which trusts the cookie without re-verifying; Supabase recommends `getUser()` server-side. Moving to `@supabase/ssr` fixes this and the login-redirect bug you've been fighting.
- 🟡 Leaked-password protection is off.

**Technical debt:** no migration history (schema drift); deprecated auth package; very large client components; one cardio row in an untyped JSON blob; no unit tests or CI; uncommitted `LoginForm.tsx` change on `main`; model id is outdated.

**Spec conflicts / unsupported assumptions:**
1. **"Combine TrainingPeaks, Garmin, Strava, Strong, Oura"** — we'll build original features in that category, not copy their designs or branding.
2. **Garmin "Personal API"** only covers *your* data. Friends' Garmin data would need the org tier, or flow through Apple Health / FIT upload.
3. **Strava** forbids showing a user's data to other users, so Strava-imported activities can't power group feeds or leaderboards — and its AI restrictions likely block the coach from using Strava data.
4. **HealthKit data in Supabase:** allowed with consent and a privacy policy, but Apple forbids using it for advertising/data mining and requires clear disclosure. We'll store only what's needed and keep it out of AI prompts unless you opt in. I'll re-check current App Review guideline 5.1.3 text before Phase 2.
5. **"Do not claim the native app is ready until tested on a physical device"** — this needs a Mac or CI macOS build plus your iPhone; I can't do that step for you.
6. **Background sync** — iOS decides when HealthKit background delivery fires; we'll show "last synced" and never promise real-time.
7. **Readiness/recovery** — we'll show raw metrics and trends, never an invented score.
8. **AI-generated plan import** — plain-English parsing uses Claude (costs a few cents per import); JSON/CSV import is free and deterministic.
9. **Race date 5 Dec 2027** stored as provisional; changeable without touching history.
10. **Scope:** Phases 1–5 are many months of work. Phase 1 alone is the bulk of it. I'll ship it in the 1A–1E slices above, each working end-to-end on a preview URL before moving on.

---

## Proposed first step: Phase 1A — Foundations

1. Create branch `overhaul/platform`; commit the pending login fix there.
2. Set up `supabase/migrations/` with a baseline of the live schema; take a backup.
3. Fix the security issues above (auth on API routes, rate limiting, function grants, `@supabase/ssr`, `getUser()`).
4. Update the AI model id.
5. Build the new design system + 5-tab navigation shell (dark default, discipline colours), keeping every existing strength screen working inside it.
6. Add user preferences (units, timezone) and the Vitest + GitHub Actions CI setup.
7. Deliver on a Vercel preview URL for you to try. No production deploy without your OK.

Sources checked for §5/§7: [Garmin program 2026 (DC Rainmaker)](https://www.dcrainmaker.com/2026/10/garmin-connect-api-revamps-connect-developer.html), [Garmin developer portal](https://developerportal.garmin.com/developer-programs/connect-developer-api), [Strava API policy](https://www.strava.com/legal/api_policy), [Strava display rules](https://support.strava.com/en-us/articles/15401608-api-agreement-update-how-data-appears-on-3rd-party-apps), [@capgo/capacitor-health](https://cdn.jsdelivr.net/npm/@capgo/capacitor-health@8.7.0/README.md), [Apple forums on guideline 4.2 web wrappers](https://developer.apple.com/forums/thread/806726).
