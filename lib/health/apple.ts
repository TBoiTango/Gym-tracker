// Apple Health (HealthKit) workouts → Workout Buddy activities.
//
// Shared by the iPhone app (which reads HealthKit and sends a batch) and the
// sync API route (which checks the batch again before saving anything).
// Pure functions only, so they can be unit-tested.
//
// Rules carried over from the rest of the app:
//  • distances in metres, durations in seconds;
//  • a figure Apple Health did not record stays null, never 0;
//  • the HealthKit UUID is the external id, so a re-sync never duplicates.

export const APPLE_SOURCE = "import:apple_health";
export const MAX_BATCH = 200;
/** Workouts per request from the phone (each may carry a heart-rate trace). */
export const PHONE_BATCH = 25;

import { hasDistance, type ActivityType } from "@/lib/activity-types";
export type { ActivityType } from "@/lib/activity-types";
export type Environment = "indoor" | "outdoor" | "pool" | "open_water";

/** One workout as the iPhone app sends it. */
export type AppleWorkout = {
  id: string;               // HealthKit UUID
  type: string;             // plugin workoutType, e.g. "running", "swimmingPool"
  start: string;            // ISO 8601
  end: string;              // ISO 8601
  duration_s: number;
  distance_m?: number | null;
  energy_kcal?: number | null;
  avg_hr?: number | null;
  max_hr?: number | null;
  indoor?: boolean | null;  // HKIndoorWorkout
  swim_location?: "pool" | "open_water" | null; // HKSwimmingLocationType
  source_name?: string | null; // e.g. "Apple Watch", "Zwift"
  hr?: unknown;             // [[seconds from start, bpm], ...] (lib/health/details)
  laps?: unknown;           // [{ start_s, duration_s, distance_m }, ...]
};

export type ActivityRow = {
  type: ActivityType;
  environment: Environment | null;
  title: string;
  started_at: string;
  ended_at: string;
  duration_s: number;
  distance_m: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  energy_kcal: number | null; // active energy Apple Health recorded
  source: typeof APPLE_SOURCE;
  external_id: string;
  notes: string | null;
};

const RUN = new Set(["running", "runningTreadmill", "trackAndField", "wheelchairRunPace"]);
const BIKE = new Set(["cycling", "bikingStationary", "handCycling"]);
const SWIM = new Set(["swimming", "swimmingPool", "swimmingOpenWater"]);
const WALK = new Set(["walking", "wheelchairWalkPace"]);
const HIKE = new Set(["hiking", "snowshoeing"]);
const STRENGTH = new Set([
  "traditionalStrengthTraining", "functionalStrengthTraining", "strengthTraining", "weightlifting",
  "coreTraining", "calisthenics", "backExtension", "barbellShoulderPress", "benchPress", "benchSitUp",
  "crunch", "deadlift", "dumbbellCurlLeftArm", "dumbbellCurlRightArm", "dumbbellFrontRaise",
  "dumbbellLateralRaise", "dumbbellTricepsExtensionLeftArm", "dumbbellTricepsExtensionRightArm",
  "dumbbellTricepsExtensionTwoArm", "latPullDown", "lunge", "plank",
]);
const MOBILITY = new Set(["yoga", "flexibility", "stretching", "mindAndBody", "taiChi"]);
const PILATES = new Set(["pilates", "barre"]);
const HIIT = new Set(["highIntensityIntervalTraining", "crossTraining", "mixedCardio", "mixedMetabolicCardioTraining", "jumpRope", "kickboxing", "stepTraining"]);
const ROW = new Set(["rowing", "paddleSports"]);
const CLIMB = new Set(["climbing"]);
const SPORTS = new Set([
  "soccer", "basketball", "americanFootball", "australianFootball", "baseball", "softball", "volleyball",
  "handball", "hockey", "lacrosse", "rugby", "cricket", "discSports", "waterPolo",
]);
const RECOVERY = new Set(["cooldown", "preparationAndRecovery", "guidedBreathing", "meditation"]);
const INDOOR_BY_TYPE = new Set(["runningTreadmill", "bikingStationary"]);

/** "highIntensityIntervalTraining" → "High intensity interval training". */
export function humanize(type: string): string {
  const words = type.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function mapType(type: string): ActivityType {
  if (RUN.has(type)) return "run";
  if (BIKE.has(type)) return "bike";
  if (SWIM.has(type)) return "swim";
  if (WALK.has(type)) return "walk";
  if (HIKE.has(type)) return "hike";
  if (SPORTS.has(type)) return "sports";
  if (STRENGTH.has(type)) return "strength";
  if (HIIT.has(type)) return "crossfit";
  if (ROW.has(type)) return "row";
  if (CLIMB.has(type)) return "climb";
  if (PILATES.has(type)) return "pilates";
  if (MOBILITY.has(type)) return "mobility";
  if (RECOVERY.has(type)) return "recovery";
  return "other";
}

const TITLES: Partial<Record<ActivityType, string>> = {
  run: "Run", bike: "Ride", swim: "Swim", walk: "Walk", hike: "Hike", strength: "Strength",
  row: "Row", climb: "Climb", pilates: "Pilates", mobility: "Yoga",
};

export function mapEnvironment(w: Pick<AppleWorkout, "type" | "indoor" | "swim_location">, type: ActivityType): Environment | null {
  if (type === "swim") {
    if (w.type === "swimmingPool" || w.swim_location === "pool") return "pool";
    if (w.type === "swimmingOpenWater" || w.swim_location === "open_water") return "open_water";
    return null;
  }
  if (INDOOR_BY_TYPE.has(w.type)) return "indoor";
  if (w.indoor === true) return "indoor";
  if (w.indoor === false && (type === "run" || type === "bike" || type === "walk" || type === "hike" || type === "row")) return "outdoor";
  return null;
}

/** Positive finite number, else null (Apple Health sometimes reports 0 for "not measured"). */
function pos(n: unknown, max: number): number | null {
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= max ? n : null;
}

export function toActivityRow(w: AppleWorkout): ActivityRow {
  const type = mapType(w.type);
  const title = TITLES[type] && w.type !== "transition" ? TITLES[type]! : humanize(w.type);
  const distance = pos(w.distance_m, 1_000_000);
  // Distance means nothing for strength, mobility and the like.
  const keepDistance = type !== "brick" && hasDistance(type);
  return {
    type,
    environment: mapEnvironment(w, type),
    title,
    started_at: new Date(w.start).toISOString(),
    ended_at: new Date(w.end).toISOString(),
    duration_s: Math.round(w.duration_s),
    distance_m: keepDistance && distance != null ? Math.round(distance * 10) / 10 : null,
    avg_hr: pos(w.avg_hr, 250) == null ? null : Math.round(w.avg_hr!),
    max_hr: pos(w.max_hr, 250) == null ? null : Math.round(w.max_hr!),
    energy_kcal: pos(w.energy_kcal, 20_000) == null ? null : Math.round(w.energy_kcal!),
    source: APPLE_SOURCE,
    external_id: w.id,
    notes: w.source_name ? `Recorded by ${String(w.source_name).slice(0, 80)} (Apple Health)` : null,
  };
}

// ── Validation of what the phone sends ─────────────────────────────────────

const UUIDISH = /^[A-Za-z0-9-]{8,128}$/;
const TYPE_RE = /^[A-Za-z]{2,40}$/;

function isIso(s: unknown): s is string {
  return typeof s === "string" && s.length <= 40 && !Number.isNaN(Date.parse(s));
}
function optNum(v: unknown): boolean {
  return v == null || (typeof v === "number" && Number.isFinite(v));
}

export type ParsedBatch = { workouts: AppleWorkout[]; rejected: number };

/** Keep only well-formed workouts; count the rest. Throws only if the body itself is wrong. */
export function parseBatch(body: unknown): ParsedBatch {
  if (!body || typeof body !== "object" || !Array.isArray((body as { workouts?: unknown }).workouts)) {
    throw new Error("Expected { workouts: [...] }");
  }
  const list = (body as { workouts: unknown[] }).workouts;
  if (list.length > MAX_BATCH) throw new Error(`Send at most ${MAX_BATCH} workouts at a time`);
  const now = Date.now() + 10 * 60_000;
  const seen = new Set<string>();
  const workouts: AppleWorkout[] = [];
  let rejected = 0;
  for (const raw of list) {
    const w = raw as Record<string, unknown>;
    const ok =
      w && typeof w === "object" &&
      typeof w.id === "string" && UUIDISH.test(w.id) && !seen.has(w.id) &&
      typeof w.type === "string" && TYPE_RE.test(w.type) &&
      isIso(w.start) && isIso(w.end) &&
      Date.parse(w.end as string) >= Date.parse(w.start as string) &&
      Date.parse(w.start as string) <= now &&
      typeof w.duration_s === "number" && Number.isFinite(w.duration_s) && w.duration_s >= 0 && w.duration_s <= 7 * 86400 &&
      optNum(w.distance_m) && optNum(w.energy_kcal) && optNum(w.avg_hr) && optNum(w.max_hr) &&
      (w.indoor == null || typeof w.indoor === "boolean") &&
      (w.swim_location == null || w.swim_location === "pool" || w.swim_location === "open_water") &&
      (w.source_name == null || typeof w.source_name === "string") &&
      (w.hr == null || Array.isArray(w.hr)) && (w.laps == null || Array.isArray(w.laps));
    if (!ok) { rejected++; continue; }
    seen.add(w.id as string);
    workouts.push(w as unknown as AppleWorkout);
  }
  return { workouts, rejected };
}

// ── Duplicates of workouts logged by hand ──────────────────────────────────

export type ExistingActivity = { type: string; started_at: string; ended_at: string | null; duration_s: number | null };

/** Types that count as "the same workout" (a manual brick covers Apple's ride and run). */
function sameKind(a: string, b: string): boolean {
  if (a === b) return true;
  const multi = new Set(["bike", "run", "other"]);
  return (a === "brick" && multi.has(b)) || (b === "brick" && multi.has(a));
}

/**
 * Did the athlete already log this workout by hand (or as a strength session)?
 * Same kind and the time windows overlap by at least half of the shorter one.
 * A manual entry without an end time counts if it started within 30 minutes.
 */
export function overlapsExisting(row: Pick<ActivityRow, "type" | "started_at" | "ended_at">, existing: ExistingActivity[]): boolean {
  const s = Date.parse(row.started_at);
  const e = Date.parse(row.ended_at);
  return existing.some((x) => {
    if (!sameKind(row.type, x.type)) return false;
    const xs = Date.parse(x.started_at);
    const xe = x.ended_at ? Date.parse(x.ended_at) : x.duration_s != null ? xs + x.duration_s * 1000 : NaN;
    if (Number.isNaN(xe)) return Math.abs(xs - s) <= 30 * 60_000;
    const overlap = Math.min(e, xe) - Math.max(s, xs);
    const shorter = Math.max(1, Math.min(e - s, xe - xs));
    return overlap > 0 && overlap / shorter >= 0.5;
  });
}

/** Average and max of heart-rate samples (bpm), or nulls when there are none. */
export function heartRateSummary(values: number[]): { avg_hr: number | null; max_hr: number | null } {
  const v = values.filter((n) => Number.isFinite(n) && n > 20 && n < 250);
  if (!v.length) return { avg_hr: null, max_hr: null };
  return { avg_hr: Math.round(v.reduce((a, b) => a + b, 0) / v.length), max_hr: Math.round(Math.max(...v)) };
}
