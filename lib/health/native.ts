// Browser-side Apple Health sync. Only does anything inside the iPhone app
// (the Capacitor shell); on the web every function reports "not available".
// The plugin is loaded on demand so the website bundle stays small.
"use client";

import { heartRateSummary, PHONE_BATCH, type AppleWorkout } from "@/lib/health/apple";
import { bucketHeartRate, type Lap } from "@/lib/health/details";
import { STEPS_FIRST_DAYS, STEP_PREF_KEY, localDay, pickDaySteps, toDaySteps, type StepPreference, type StepSample } from "@/lib/health/steps";
import { dailyLatest, dailyMean, dailySum, lowestFiveMinuteHr, sleepNights, sleepWindows, type MetricKey, type MetricRow, type Sample } from "@/lib/health/metrics";

export type SyncResult = {
  received: number; imported: number; already: number; detailed?: number; merged: number; linked: number; deleted_before: number; rejected: number;
  /** Days of step counts sent; null when steps couldn't be read (no permission or an error). */
  stepDays?: number | null;
  /** Daily health values saved (resting HR, HRV, sleep…); null when they couldn't be read. */
  metricRows?: number | null;
};

/** Everything the app reads from Apple Health, apart from weight (only asked for when weight tracking is on). */
const READ_TYPES = [
  "workouts", "heartRate", "steps", "restingHeartRate", "heartRateVariability", "vo2Max",
  "respiratoryRate", "oxygenSaturation", "calories", "exerciseTime", "sleep",
] as const;
const WEIGHT_TYPES = ["weight", "bodyFat"] as const;
const METRICS_FIRST_DAYS = 90;

const FIRST_SYNC_DAYS = 90;   // how far back the first sync looks
const OVERLAP_DAYS = 3;       // later syncs re-read a few days, in case a watch synced late

/** True inside the iPhone app. Reads the bridge Capacitor injects into the page, so it can't hang. */
export async function isNativeIos(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  return !!cap?.isNativePlatform?.() && cap.getPlatform?.() === "ios";
}

// The plugin object is a Proxy that answers to every property, including
// `then`. Never resolve a promise with it directly (an async function
// returning it hangs forever): hand it back wrapped in a plain object.
async function plugin() {
  const mod = await import("@capgo/capacitor-health");
  return { Health: mod.Health };
}
type HealthPlugin = Awaited<ReturnType<typeof plugin>>["Health"];

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} didn't answer within ${ms / 1000} s`)), ms))]);
}

export type HealthStatus = { state: "web" } | { state: "ready" } | { state: "unavailable"; reason: string };

/** Whether Apple Health can be used here, and if not, why. Always settles. */
export async function appleHealthStatus(): Promise<HealthStatus> {
  try {
    if (!(await isNativeIos())) return { state: "web" };
    const { Health } = await withTimeout(plugin(), 8000, "Loading the Health plugin");
    const r = await withTimeout(Health.isAvailable(), 8000, "Apple Health");
    return r.available ? { state: "ready" } : { state: "unavailable", reason: "Apple Health isn't available on this device." };
  } catch (e) {
    return { state: "unavailable", reason: e instanceof Error ? e.message : String(e) };
  }
}

export async function appleHealthAvailable(): Promise<boolean> {
  return (await appleHealthStatus()).state === "ready";
}

/** Shows Apple's permission sheet (only the first time; iOS remembers the answer). */
export async function requestAppleHealth(): Promise<void> {
  await (await plugin()).Health.requestAuthorization({ read: [...READ_TYPES] });
}

type PluginWorkout = {
  workoutType: string; duration: number; totalDistance?: number; totalEnergyBurned?: number;
  startDate: string; endDate: string; sourceName?: string; platformId?: string; metadata?: Record<string, string>;
  workoutEvents?: { type: string; date: string; durationSeconds?: number; distanceMeters?: number }[];
};

async function toAppleWorkout(Health: HealthPlugin, w: PluginWorkout): Promise<AppleWorkout | null> {
  if (!w.platformId) return null;
  let hr: { avg_hr: number | null; max_hr: number | null } = { avg_hr: null, max_hr: null };
  let trace: [number, number][] | null = null;
  const startMs = Date.parse(w.startDate);
  try {
    const { samples } = await Health.readSamples({ dataType: "heartRate", startDate: w.startDate, endDate: w.endDate, limit: 20000 });
    hr = heartRateSummary(samples.map((s) => s.value));
    const pts = bucketHeartRate(samples.map((s) => ({ t: Date.parse(s.startDate), bpm: s.value })), startMs, Date.parse(w.endDate));
    trace = pts.length >= 2 ? pts : null;
  } catch {
    // No heart-rate permission or no samples: leave it unavailable.
  }
  const m = w.metadata ?? {};
  const laps: Lap[] = (w.workoutEvents ?? [])
    .filter((e) => e.type === "lap" && (e.durationSeconds ?? 0) > 0)
    .slice(0, 200)
    .map((e) => ({ start_s: Math.max(0, Math.round((Date.parse(e.date) - startMs) / 1000)), duration_s: Math.round(e.durationSeconds!), distance_m: e.distanceMeters ?? null }));
  const indoor = m.HKIndoorWorkout === "1" ? true : m.HKIndoorWorkout === "0" ? false : null;
  const swim = m.HKSwimmingLocationType === "1" ? "pool" : m.HKSwimmingLocationType === "2" ? "open_water" : null;
  return {
    id: w.platformId,
    type: w.workoutType,
    start: w.startDate,
    end: w.endDate,
    duration_s: w.duration,
    distance_m: w.totalDistance ?? null,
    energy_kcal: w.totalEnergyBurned ?? null,
    avg_hr: hr.avg_hr,
    max_hr: hr.max_hr,
    indoor,
    swim_location: swim,
    source_name: w.sourceName ?? null,
    hr: trace,
    laps: laps.length ? laps : null,
  };
}

/** Read workouts since the last sync and send them to the server in batches. */
export async function syncAppleHealth(lastSyncedAt: string | null, onProgress?: (msg: string) => void): Promise<SyncResult> {
  const { Health } = await plugin();
  const since = lastSyncedAt
    ? new Date(Date.parse(lastSyncedAt) - OVERLAP_DAYS * 86_400_000)
    : new Date(Date.now() - FIRST_SYNC_DAYS * 86_400_000);

  const raw: PluginWorkout[] = [];
  let anchor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const res = await Health.queryWorkouts({ startDate: since.toISOString(), endDate: new Date().toISOString(), limit: 100, ascending: true, anchor });
    raw.push(...(res.workouts as PluginWorkout[]));
    anchor = res.anchor ?? undefined;
    if (!anchor || res.workouts.length === 0) break;
  }

  const total: SyncResult = { received: 0, imported: 0, already: 0, merged: 0, linked: 0, deleted_before: 0, rejected: 0 };
  const step = PHONE_BATCH;
  for (let i = 0; i < raw.length || (i === 0 && raw.length === 0); i += step) {
    const slice = raw.slice(i, i + step);
    onProgress?.(raw.length ? `Reading workouts ${i + 1}–${i + slice.length} of ${raw.length}…` : "Checking…");
    const workouts = (await Promise.all(slice.map((w) => toAppleWorkout(Health, w)))).filter((w): w is AppleWorkout => w != null);
    const res = await fetch("/api/sync/apple-health", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workouts }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Sync failed (${res.status})`);
    const r = (await res.json()) as SyncResult;
    for (const k of ["received", "imported", "already", "detailed", "merged", "linked", "deleted_before", "rejected"] as const) {
      total[k] = (total[k] ?? 0) + (r[k] ?? 0);
    }
    if (raw.length === 0) break;
  }
  onProgress?.("Reading steps…");
  total.stepDays = await syncSteps(Health, lastSyncedAt);
  onProgress?.("Reading sleep, heart rate and fitness…");
  total.metricRows = await syncHealthMetrics(Health);
  return total;
}

/**
 * Resting heart rate, HRV, VO₂ max, sleep, respiratory rate, blood oxygen,
 * active energy and exercise minutes (and weight and body fat, if weight
 * tracking is on), as one value per day. The first time it looks back 90
 * days so there's a normal to compare against. Each type is read on its own,
 * so one that's denied or missing doesn't stop the rest. Never throws.
 */
async function syncHealthMetrics(Health: HealthPlugin): Promise<number | null> {
  try {
    const cfg = await fetch("/api/sync/health-metrics", { cache: "no-store" });
    if (!cfg.ok) return null;
    const { since, trackWeight } = (await cfg.json()) as { since: string | null; trackWeight: boolean };
    // Asks only for types not asked about before (iOS remembers each answer).
    await Health.requestAuthorization({ read: [...READ_TYPES, ...(trackWeight ? WEIGHT_TYPES : [])] });

    const from = since ? new Date(Date.parse(since) - OVERLAP_DAYS * 86_400_000) : new Date(Date.now() - METRICS_FIRST_DAYS * 86_400_000);
    from.setHours(0, 0, 0, 0);
    const startDate = from.toISOString();
    const endDate = new Date().toISOString();

    const read = async (dataType: string, limit = 20000): Promise<Sample[]> => {
      try {
        const r = await Health.readSamples({ dataType: dataType as never, startDate, endDate, limit, ascending: true });
        return r.samples as unknown as Sample[];
      } catch {
        return [];
      }
    };
    const rows: MetricRow[] = [];
    const add = (list: MetricRow[]) => rows.push(...list);
    const restingDays = dailyMean(await read("restingHeartRate"), "resting_hr");
    add(restingDays);
    add(dailyMean(await read("heartRateVariability"), "hrv"));
    add(dailyLatest(await read("vo2Max"), "vo2max"));
    add(dailyMean(await read("respiratoryRate"), "respiratory_rate"));
    add(dailyMean(await read("oxygenSaturation"), "spo2"));
    add(dailySum(await read("exerciseTime", 50000), "exercise_min"));
    const sleep = await read("sleep");
    add(sleepNights(sleep).filter((r) => r.day > localDay(startDate)));

    // No resting heart rate from a watch (e.g. an Oura ring): work it out from
    // that night's heart rate, the lowest 5-minute average while asleep.
    const haveResting = new Set(restingDays.map((r) => r.day));
    for (const w of sleepWindows(sleep).filter((w) => w.day > localDay(startDate) && !haveResting.has(w.day)).slice(-120)) {
      try {
        const r = await Health.readSamples({ dataType: "heartRate", startDate: w.start, endDate: w.end, limit: 5000, ascending: true });
        const v = lowestFiveMinuteHr(r.samples as unknown as Sample[], w);
        if (v != null) rows.push({ day: w.day, metric: "resting_hr", value: v });
      } catch {
        // No heart-rate permission: leave resting heart rate unavailable.
      }
    }
    if (trackWeight) {
      add(dailyLatest(await read("weight"), "weight_kg"));
      add(dailyLatest(await read("bodyFat"), "body_fat_pct"));
    }
    try {
      const { samples } = await Health.queryAggregated({ dataType: "calories", startDate, endDate, bucket: "day", aggregation: "sum" });
      for (const x of samples) rows.push({ day: localDay(x.startDate), metric: "active_kcal" as MetricKey, value: Math.round(x.value) });
    } catch {
      // No permission for active energy: leave it unavailable.
    }

    let saved = 0;
    for (let i = 0; i < rows.length || i === 0; i += 2500) {
      const res = await fetch("/api/sync/health-metrics", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: rows.slice(i, i + 2500) }),
      });
      if (!res.ok) return null;
      saved += ((await res.json()) as { saved: number }).saved;
      if (!rows.length) break;
    }
    return saved;
  } catch {
    return null;
  }
}

/** Where steps come from on this phone (Settings → Apple Health). Wearable first unless changed. */
export function getStepPreference(): StepPreference {
  try { return localStorage.getItem(STEP_PREF_KEY) === "health" ? "health" : "wearable"; } catch { return "wearable"; }
}
export function setStepPreference(p: StepPreference) {
  try { localStorage.setItem(STEP_PREF_KEY, p); } catch {}
}
const STEP_PREF_SYNCED = "wb_steps_source_synced";

/**
 * Daily step totals since the last sync (a few days of overlap, since a ring or
 * watch can sync late). By default a day uses the wearable's own count (Oura,
 * Apple Watch, Garmin…) when it has one, since a phone left on a treadmill
 * misses the run; otherwise Apple Health's merged total, which never double
 * counts. Days without data are left out, so they show as unavailable, not 0.
 * Never throws: a steps problem must not fail the workout sync.
 */
async function syncSteps(Health: HealthPlugin, lastSyncedAt: string | null): Promise<number | null> {
  try {
    // Asks only the first time (iOS remembers); people who connected before steps existed see it once.
    await Health.requestAuthorization({ read: ["steps"] });
    const pref = getStepPreference();
    let prefSynced: string | null = null;
    try { prefSynced = localStorage.getItem(STEP_PREF_SYNCED); } catch {}
    // A changed choice re-reads the whole first window, so past days switch too.
    const fresh = !lastSyncedAt || prefSynced !== pref;
    const from = fresh
      ? new Date(Date.now() - STEPS_FIRST_DAYS * 86_400_000)
      : new Date(Date.parse(lastSyncedAt!) - OVERLAP_DAYS * 86_400_000);
    from.setHours(0, 0, 0, 0); // whole local days
    const range = { startDate: from.toISOString(), endDate: new Date().toISOString() };
    const { samples } = await Health.queryAggregated({ dataType: "steps", ...range, bucket: "day", aggregation: "sum" });
    let raw: StepSample[] = [];
    if (pref === "wearable") {
      try {
        raw = (await Health.readSamples({ dataType: "steps", ...range, limit: 50_000, ascending: true })).samples;
      } catch { raw = []; } // fall back to the merged totals
    }
    const days = pickDaySteps(toDaySteps(samples), raw, pref);
    if (!days.length) return 0;
    const res = await fetch("/api/sync/steps", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days }),
    });
    if (res.ok) try { localStorage.setItem(STEP_PREF_SYNCED, pref); } catch {}
    return res.ok ? days.length : null;
  } catch {
    return null;
  }
}
