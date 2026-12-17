// Browser-side Apple Health sync. Only does anything inside the iPhone app
// (the Capacitor shell); on the web every function reports "not available".
// The plugin is loaded on demand so the website bundle stays small.
"use client";

import { heartRateSummary, PHONE_BATCH, type AppleWorkout } from "@/lib/health/apple";
import { bucketHeartRate, type Lap } from "@/lib/health/details";
import { STEPS_FIRST_DAYS, toDaySteps } from "@/lib/health/steps";

export type SyncResult = {
  received: number; imported: number; already: number; detailed?: number; merged: number; linked: number; deleted_before: number; rejected: number;
  /** Days of step counts sent; null when steps couldn't be read (no permission or an error). */
  stepDays?: number | null;
};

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
  await (await plugin()).Health.requestAuthorization({ read: ["workouts", "heartRate", "steps"] });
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
  return total;
}

/**
 * Daily step totals since the last sync (a few days of overlap, since a watch
 * can sync late). HealthKit merges iPhone and Watch so steps aren't counted
 * twice. Days without data are left out, so they show as unavailable, not 0.
 * Never throws: a steps problem must not fail the workout sync.
 */
async function syncSteps(Health: HealthPlugin, lastSyncedAt: string | null): Promise<number | null> {
  try {
    // Asks only the first time (iOS remembers); people who connected before steps existed see it once.
    await Health.requestAuthorization({ read: ["steps"] });
    const from = lastSyncedAt
      ? new Date(Date.parse(lastSyncedAt) - OVERLAP_DAYS * 86_400_000)
      : new Date(Date.now() - STEPS_FIRST_DAYS * 86_400_000);
    from.setHours(0, 0, 0, 0); // whole local days
    const { samples } = await Health.queryAggregated({
      dataType: "steps", startDate: from.toISOString(), endDate: new Date().toISOString(), bucket: "day", aggregation: "sum",
    });
    const days = toDaySteps(samples);
    if (!days.length) return 0;
    const res = await fetch("/api/sync/steps", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days }),
    });
    return res.ok ? days.length : null;
  } catch {
    return null;
  }
}
