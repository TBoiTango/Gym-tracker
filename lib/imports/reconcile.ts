// Fitting imported workouts (Apple Health, workout files) into the log.
//
// Two rules, both pure so they can be unit-tested:
//
//  • Merge. An import that is the same session as a workout already in the
//    log (same kind, times overlap by at least half) is not added a second
//    time. Instead it fills in the measurements the existing workout is
//    missing: heart rate, calories, distance, power and the like. Anything already on
//    the workout, whether typed by the athlete or from an earlier import, is
//    kept as it is.
//
//  • Link. A newly imported workout completes the planned workout of the same
//    discipline on the same local day, but only when exactly one such planned
//    workout is still open. Anything less certain is left for the athlete.
import { overlapsExisting } from "@/lib/health/apple";
import { hasDistance, type ActivityType } from "@/lib/activity-types";
import { todayIn, type ISODate } from "@/lib/plan/dates";

/** Measurements an import may add to an existing workout. */
export const MERGE_FIELDS = ["distance_m", "elevation_m", "avg_hr", "max_hr", "energy_kcal", "avg_power_w", "avg_cadence", "environment"] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];
export type MergeValues = Partial<Record<MergeField, number | string>>;

/** An imported workout, from either source. Optional fields count as not recorded. */
export type ImportRow = {
  type: ActivityType;
  environment: string | null;
  title: string;
  started_at: string;
  ended_at: string;
  duration_s: number;
  distance_m: number | null;
  elevation_m?: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  avg_power_w?: number | null;
  avg_cadence?: number | null;
  energy_kcal?: number | null;
  source: string;
  external_id: string;
  notes: string | null;
};

/** A workout already in the log, as far as matching and merging need it. */
export type LoggedActivity = {
  id: string;
  type: string;
  source: string;
  started_at: string;
  ended_at: string | null;
  duration_s: number | null;
  planned_workout_id: string | null;
} & { [K in MergeField]?: number | string | null };

// Distance only where it means something; heart rate and calories only for the rest.
const takesDistance = (t: string) => t !== "brick" && hasDistance(t);
const hrOnly = (t: string) => !hasDistance(t);

function window(a: { started_at: string; ended_at: string | null; duration_s: number | null }): [number, number] | null {
  const s = Date.parse(a.started_at);
  const e = a.ended_at ? Date.parse(a.ended_at) : a.duration_s != null ? s + a.duration_s * 1000 : NaN;
  return Number.isNaN(e) ? null : [s, e];
}

/**
 * The logged workout this import is a recording of, or null.
 * With several candidates: the same type beats a brick, then the larger overlap.
 */
export function findMatch<T extends LoggedActivity>(row: ImportRow, logged: T[]): T | null {
  const s = Date.parse(row.started_at), e = Date.parse(row.ended_at);
  let best: T | null = null, bestScore = -Infinity;
  for (const x of logged) {
    if (!overlapsExisting(row, [x])) continue;
    const w = window(x);
    const overlap = w ? Math.min(e, w[1]) - Math.max(s, w[0]) : 0;
    const score = (x.type === row.type ? 1e12 : 0) + overlap;
    if (score > bestScore) { best = x; bestScore = score; }
  }
  return best;
}

/**
 * The values an import adds to a logged workout: only fields the workout
 * doesn't have yet, and only ones that make sense for it. A strength or
 * mobility session takes heart rate and calories only; a brick takes nothing, because one
 * leg's figures would misdescribe the whole session.
 */
export function mergeValues(target: LoggedActivity, row: ImportRow): MergeValues {
  if (target.type === "brick") return {};
  const out: MergeValues = {};
  for (const f of MERGE_FIELDS) {
    const incoming = (row as Record<string, unknown>)[f];
    if (incoming == null || incoming === "") continue;
    if (target[f] != null) continue;
    if (hrOnly(target.type) && f !== "avg_hr" && f !== "max_hr" && f !== "energy_kcal") continue;
    if (f === "distance_m" && !takesDistance(target.type)) continue;
    // Environment only when it fits the workout: pool/open water for swims, indoor/outdoor otherwise.
    if (f === "environment") {
      const swimEnv = incoming === "pool" || incoming === "open_water";
      if ((target.type === "swim") !== swimEnv) continue;
    }
    out[f] = incoming as number | string;
  }
  return out;
}

/**
 * The family an activity type or planned discipline belongs to for linking:
 * an activity completes a planned workout of the same family. Yoga and
 * recovery count as one; "other" never links automatically.
 */
export function planDiscipline(type: string): string | null {
  if (type === "other") return null;
  if (type === "mobility" || type === "recovery") return "recovery";
  if (type === "soccer") return "sports";
  return type || null;
}

/** The athlete's calendar day for an instant. */
export function localDate(iso: string, tz: string): ISODate {
  return todayIn(tz, new Date(iso));
}

export type OpenPlanned = { id: string; scheduled_date: string; discipline: string };

/**
 * Pair activities with planned workouts. Each planned workout is used once,
 * and only when it is the single open one of that discipline on that day.
 * Returns activity id → planned workout id.
 */
export function pickLinks(
  activities: { id: string; type: string; started_at: string }[],
  planned: OpenPlanned[],
  tz: string,
): Map<string, string> {
  const links = new Map<string, string>();
  const used = new Set<string>();
  const sorted = [...activities].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  for (const a of sorted) {
    const discipline = planDiscipline(a.type);
    if (!discipline) continue;
    const day = localDate(a.started_at, tz);
    const candidates = planned.filter((p) => p.scheduled_date === day && planDiscipline(p.discipline) === discipline);
    if (candidates.length !== 1 || used.has(candidates[0].id)) continue;
    // Two imports of that discipline the same day: neither is certain, so link neither.
    const rivals = sorted.filter((b) => b.id !== a.id && planDiscipline(b.type) === discipline && localDate(b.started_at, tz) === day);
    if (rivals.length) continue;
    links.set(a.id, candidates[0].id);
    used.add(candidates[0].id);
  }
  return links;
}

const LABELS: Record<MergeField, string> = {
  distance_m: "distance", elevation_m: "elevation", avg_hr: "heart rate", max_hr: "heart rate", energy_kcal: "calories",
  avg_power_w: "power", avg_cadence: "cadence", environment: "indoor/outdoor",
};

/** "heart rate and distance" from merged values (or null when nothing was added). */
export function describeMerged(values: MergeValues): string | null {
  const names = Array.from(new Set((Object.keys(values) as MergeField[]).map((f) => LABELS[f]).filter(Boolean)));
  if (!names.length) return null;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What undoing a merge sets back to empty: each added field whose value is
 * still the one the import added (the athlete may have edited it since).
 */
export function undoValues(current: Record<string, unknown>, added: MergeValues): Partial<Record<MergeField, null>> {
  const out: Partial<Record<MergeField, null>> = {};
  for (const [k, v] of Object.entries(added)) {
    if (!(MERGE_FIELDS as readonly string[]).includes(k)) continue;
    const now = current[k];
    if (now != null && String(now) === String(v)) out[k as MergeField] = null;
  }
  return out;
}
