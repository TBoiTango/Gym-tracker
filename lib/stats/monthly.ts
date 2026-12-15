// Monthly activity totals for the Stats tab. Pure functions so they can be
// unit-tested. Brick legs count toward their own sport; distances that were
// never recorded stay unknown (null) rather than being counted as zero.
import { todayIn } from "@/lib/plan/dates";

export type Sport = "swim" | "bike" | "run";
export type SplitKey = "push" | "pull" | "legs" | "upper" | "lower" | "full" | "other";

export const SPLIT_LABEL: Record<SplitKey, string> = {
  push: "Push", pull: "Pull", legs: "Legs", upper: "Upper", lower: "Lower", full: "Full body", other: "Other",
};

export interface ActivityInput {
  type: string;                 // swim | bike | run | brick | strength | other …
  title: string | null;
  started_at: string;           // ISO timestamp
  duration_s: number | null;
  distance_m: number | null;
}
export interface SegmentInput {
  started_at: string;           // parent activity start
  type: string;
  duration_s: number | null;
  distance_m: number | null;
}

export interface SportTotals {
  sessions: number;
  metres: number | null;        // null when no session in the month has a distance
  missingDistance: number;      // sessions without a recorded distance
  seconds: number;
  pacedSeconds: number;         // time of sessions that also have a distance (for pace)
  pacedMetres: number;
}
export interface MonthTotals {
  month: string;                // YYYY-MM
  sports: Record<Sport, SportTotals>;
  strength: number;
  strengthSeconds: number;
  split: Record<SplitKey, number>;
  other: number;                // e.g. yoga, hikes, AI-guided cardio of unknown sport
  activeDays: number;
  count: number;                // activities logged (a brick counts once)
  seconds: number;              // total training time (known durations only)
}

/** Which strength day a session was, from its title ("Push Day A" → push). */
export function classifySplit(title: string | null | undefined): SplitKey {
  const t = (title ?? "").toLowerCase();
  if (/\bpush\b|chest|shoulder/.test(t)) return "push";
  if (/\bpull\b|\bback\b/.test(t)) return "pull";
  if (/\blegs?\b|glute|quad|hamstring/.test(t)) return "legs";
  if (/\bupper\b/.test(t)) return "upper";
  if (/\blower\b/.test(t)) return "lower";
  if (/full|total body/.test(t)) return "full";
  return "other";
}

export function localMonth(ts: string, tz: string): string {
  return todayIn(tz, new Date(ts)).slice(0, 7);
}

/** "2026-12" shifted by n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function isValidMonth(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

function emptySport(): SportTotals {
  return { sessions: 0, metres: null, missingDistance: 0, seconds: 0, pacedSeconds: 0, pacedMetres: 0 };
}
function emptyMonth(month: string): MonthTotals {
  return {
    month,
    sports: { swim: emptySport(), bike: emptySport(), run: emptySport() },
    strength: 0,
    strengthSeconds: 0,
    split: { push: 0, pull: 0, legs: 0, upper: 0, lower: 0, full: 0, other: 0 },
    other: 0,
    activeDays: 0,
    count: 0,
    seconds: 0,
  };
}

function addSport(t: SportTotals, seconds: number | null, metres: number | null) {
  t.sessions += 1;
  if (seconds != null) t.seconds += seconds;
  if (metres != null && metres > 0) t.metres = (t.metres ?? 0) + metres;
  else t.missingDistance += 1;
  if (metres != null && metres > 0 && seconds != null && seconds > 0) { t.pacedSeconds += seconds; t.pacedMetres += metres; }
}

/** Totals for every month in `months` (others are ignored). */
export function monthlyTotals(
  activities: ActivityInput[],
  segments: SegmentInput[],
  months: string[],
  tz: string,
): Map<string, MonthTotals> {
  return bucketTotals(activities, segments, tz, months, (day) => day.slice(0, 7));
}

/** Totals for local dates from..to inclusive (e.g. a Monday–Sunday week). */
export function rangeTotals(
  activities: ActivityInput[],
  segments: SegmentInput[],
  tz: string,
  from: string,
  to: string,
): MonthTotals {
  return bucketTotals(activities, segments, tz, ["range"], (day) => (day >= from && day <= to ? "range" : null)).get("range")!;
}

function bucketTotals(
  activities: ActivityInput[],
  segments: SegmentInput[],
  tz: string,
  keys: string[],
  keyOf: (localDay: string) => string | null,
): Map<string, MonthTotals> {
  const out = new Map(keys.map((m) => [m, emptyMonth(m)]));
  const days = new Map<string, Set<string>>(keys.map((m) => [m, new Set()]));

  for (const a of activities) {
    const day = todayIn(tz, new Date(a.started_at));
    const key = keyOf(day);
    const t = key ? out.get(key) : undefined;
    if (!t) continue;
    days.get(t.month)!.add(day);
    t.count += 1;
    if (a.duration_s != null) t.seconds += a.duration_s;
    if (a.type === "swim" || a.type === "bike" || a.type === "run") addSport(t.sports[a.type], a.duration_s, a.distance_m);
    else if (a.type === "strength") { t.strength += 1; t.strengthSeconds += a.duration_s ?? 0; t.split[classifySplit(a.title)] += 1; }
    else if (a.type !== "brick") t.other += 1;
  }
  // Brick legs: each swim/bike/run leg counts toward that sport.
  for (const s of segments) {
    const key = keyOf(todayIn(tz, new Date(s.started_at)));
    const t = key ? out.get(key) : undefined;
    if (!t) continue;
    if (s.type === "swim" || s.type === "bike" || s.type === "run") addSport(t.sports[s.type], s.duration_s, s.distance_m);
  }
  days.forEach((set, m) => { out.get(m)!.activeDays = set.size; });
  return out;
}
