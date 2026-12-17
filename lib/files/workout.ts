// Workouts read from files (FIT, GPX, TCX) → Workout Buddy activities.
//
// Files are read in the browser; only the workout summary is sent to the
// server (never the GPS track), so large files are fine and no location
// history is stored. The server checks every summary again before saving.
//
// Same rules as the rest of the app: metres and seconds; a figure the file
// did not record stays null, never 0.
import type { Environment } from "@/lib/health/apple";
import { LOGGABLE, hasDistance, type ActivityType } from "@/lib/activity-types";

export const FILE_SOURCE = "import:file";
export const MAX_FILE_BATCH = 50;
/** Types a file workout can be saved as. */
export const ACTIVITY_TYPES: ActivityType[] = ["strength", ...LOGGABLE, "soccer"];
const ENVIRONMENTS: Environment[] = ["indoor", "outdoor", "pool", "open_water"];
export type FileFormat = "fit" | "gpx" | "tcx";

/** One workout found in a file. `type` is null when the file doesn't say. */
export type FileWorkout = {
  format: FileFormat;
  type: ActivityType | null;
  environment: Environment | null;
  title: string | null;
  start: string;           // ISO 8601
  end: string;             // ISO 8601
  duration_s: number;      // moving/timer time when the file has it, else elapsed
  distance_m: number | null;
  elevation_m: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  avg_power_w: number | null;
  avg_cadence: number | null;
  energy_kcal: number | null; // calories the device recorded, never estimated
  device: string | null;
};

export type FileActivityRow = {
  type: ActivityType;
  environment: Environment | null;
  title: string;
  started_at: string;
  ended_at: string;
  duration_s: number;
  distance_m: number | null;
  elevation_m: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  avg_power_w: number | null;
  avg_cadence: number | null;
  energy_kcal: number | null;
  source: typeof FILE_SOURCE;
  external_id: string;
  notes: string;
};

/** What happened to each workout sent to /api/import/files. */
export type FileImportStatus = "imported" | "already" | "merged" | "deleted_before" | "rejected";
/** id: the workout it is now part of. fields: what a merge added. linked: the planned workout it completed. */
export type FileImportResult = { status: FileImportStatus; id?: string; fields?: string[]; linked?: string };

export const DEFAULT_TITLES: Record<ActivityType, string> = {
  run: "Run", bike: "Ride", swim: "Swim", walk: "Walk", hike: "Hike", soccer: "Team Sports", strength: "Strength",
  brick: "Brick", mobility: "Yoga & Mobility", recovery: "Recovery", other: "Workout",
  hyrox: "HYROX", crossfit: "CrossFit & HIIT", row: "Row", climb: "Climb", sports: "Team Sports", pilates: "Pilates",
};

/** Positive finite number no larger than max, else null. */
export function pos(n: unknown, max: number): number | null {
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= max ? n : null;
}
const round1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
const roundI = (n: number | null) => (n == null ? null : Math.round(n));

/**
 * The same workout exported twice (or as FIT and as GPX) gets the same id:
 * its type and start time to the minute.
 */
export function fileExternalId(type: ActivityType, start: string): string {
  return `${type}:${new Date(start).toISOString().slice(0, 16)}`;
}

export function toFileActivityRow(w: FileWorkout & { type: ActivityType }): FileActivityRow {
  const keepDistance = hasDistance(w.type);
  const environment = w.type === "swim"
    ? (w.environment === "pool" || w.environment === "open_water" ? w.environment : null)
    : (w.environment === "indoor" || w.environment === "outdoor" ? w.environment : null);
  return {
    type: w.type,
    environment,
    title: (w.title?.trim() || DEFAULT_TITLES[w.type]).slice(0, 80),
    started_at: new Date(w.start).toISOString(),
    ended_at: new Date(w.end).toISOString(),
    duration_s: Math.round(w.duration_s),
    distance_m: keepDistance ? round1(pos(w.distance_m, 1_000_000)) : null,
    elevation_m: roundI(pos(w.elevation_m, 20_000)),
    avg_hr: roundI(pos(w.avg_hr, 250)),
    max_hr: roundI(pos(w.max_hr, 250)),
    avg_power_w: roundI(pos(w.avg_power_w, 3000)),
    avg_cadence: roundI(pos(w.avg_cadence, 300)),
    energy_kcal: roundI(pos(w.energy_kcal, 20_000)),
    source: FILE_SOURCE,
    external_id: fileExternalId(w.type, w.start),
    notes: `Imported from a ${w.format.toUpperCase()} file${w.device ? ` (${w.device.slice(0, 60)})` : ""}`,
  };
}

// ── Checking what the browser sends ────────────────────────────────────────

function isIso(s: unknown): s is string {
  return typeof s === "string" && s.length <= 40 && !Number.isNaN(Date.parse(s));
}
function optNum(v: unknown): boolean {
  return v == null || (typeof v === "number" && Number.isFinite(v));
}
function optStr(v: unknown, max: number): boolean {
  return v == null || (typeof v === "string" && v.length <= max);
}

export type ParsedFileBatch = { workouts: (FileWorkout & { type: ActivityType })[]; rejected: number[] };

/** Keep well-formed workouts; return the indexes of the rest. Throws only if the body itself is wrong. */
export function parseFileBatch(body: unknown, now = Date.now()): ParsedFileBatch {
  if (!body || typeof body !== "object" || !Array.isArray((body as { workouts?: unknown }).workouts)) {
    throw new Error("Expected { workouts: [...] }");
  }
  const list = (body as { workouts: unknown[] }).workouts;
  if (list.length > MAX_FILE_BATCH) throw new Error(`Send at most ${MAX_FILE_BATCH} workouts at a time`);
  const latest = now + 10 * 60_000;
  const earliest = Date.UTC(1990, 0, 1);
  const workouts: ParsedFileBatch["workouts"] = [];
  const rejected: number[] = [];
  list.forEach((raw, i) => {
    const w = raw as Record<string, unknown>;
    const ok =
      w && typeof w === "object" &&
      (w.format === "fit" || w.format === "gpx" || w.format === "tcx") &&
      ACTIVITY_TYPES.includes(w.type as ActivityType) &&
      (w.environment == null || ENVIRONMENTS.includes(w.environment as Environment)) &&
      isIso(w.start) && isIso(w.end) &&
      Date.parse(w.end as string) >= Date.parse(w.start as string) &&
      Date.parse(w.start as string) <= latest && Date.parse(w.start as string) >= earliest &&
      typeof w.duration_s === "number" && Number.isFinite(w.duration_s) && w.duration_s > 0 && w.duration_s <= 7 * 86400 &&
      optNum(w.distance_m) && optNum(w.elevation_m) && optNum(w.avg_hr) && optNum(w.max_hr) &&
      optNum(w.avg_power_w) && optNum(w.avg_cadence) && optNum(w.energy_kcal) &&
      optStr(w.title, 200) && optStr(w.device, 200);
    if (!ok) { rejected.push(i); return; }
    workouts.push({
      format: w.format as FileFormat,
      type: w.type as ActivityType,
      environment: (w.environment ?? null) as Environment | null,
      title: (w.title ?? null) as string | null,
      start: w.start as string,
      end: w.end as string,
      duration_s: w.duration_s as number,
      distance_m: (w.distance_m ?? null) as number | null,
      elevation_m: (w.elevation_m ?? null) as number | null,
      avg_hr: (w.avg_hr ?? null) as number | null,
      max_hr: (w.max_hr ?? null) as number | null,
      avg_power_w: (w.avg_power_w ?? null) as number | null,
      avg_cadence: (w.avg_cadence ?? null) as number | null,
      energy_kcal: (w.energy_kcal ?? null) as number | null,
      device: (w.device ?? null) as string | null,
    });
  });
  return { workouts, rejected };
}

// ── Shared track maths (GPX and TCX) ───────────────────────────────────────

/** Great-circle distance in metres. */
export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Total climb, ignoring wobbles under 3 m (GPS and barometers are noisy). */
export function elevationGain(alts: number[]): number | null {
  const v = alts.filter((a) => Number.isFinite(a));
  if (v.length < 2) return null;
  let gain = 0;
  let anchor = v[0];
  for (const a of v.slice(1)) {
    if (a - anchor >= 3) { gain += a - anchor; anchor = a; }
    else if (anchor - a >= 3) anchor = a;
  }
  return Math.round(gain);
}

/** Max/min of a list without spreading it into arguments (tracks can have 100k points). */
export function maxOf(v: number[]): number { let m = -Infinity; for (const n of v) if (n > m) m = n; return m; }
export function minOf(v: number[]): number { let m = Infinity; for (const n of v) if (n < m) m = n; return m; }

export function average(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** Map a sport word used by GPX/TCX exporters (Garmin, Strava, others). */
export function sportFromWord(word: string | null | undefined): ActivityType | null {
  if (!word) return null;
  const w = word.trim().toLowerCase();
  // Strava's GPX exports use numbers: 1 = ride, 9 = run, 4 = hike, 10 = walk, 16 = swim.
  const numeric: Record<string, ActivityType> = { "1": "bike", "9": "run", "4": "hike", "10": "walk", "16": "swim" };
  if (numeric[w]) return numeric[w];
  if (/run|jog/.test(w)) return "run";
  if (/bik|cycl|ride|spin/.test(w)) return "bike";
  if (/swim/.test(w)) return "swim";
  if (/hik/.test(w)) return "hike";
  if (/walk/.test(w)) return "walk";
  if (/strength|weight/.test(w)) return "strength";
  if (/yoga|pilates|stretch|mobility/.test(w)) return "mobility";
  if (/soccer|football/.test(w)) return "soccer";
  return null;
}
