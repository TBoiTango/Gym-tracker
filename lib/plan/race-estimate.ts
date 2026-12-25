// Finish estimate: if the average pace of each sport logged over the last 30
// days holds on race day, how long would the race take?
//
// Pace is total time ÷ total distance for the sport (not an average of
// averages), so a long ride counts for more than a short one. A sport with no
// logged distance stays unavailable, and so does the total: never a zero.
import { parseLeveled } from "./level";
import { M_PER_MILE, M_PER_YARD, formatDuration } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";
import { addDays, type ISODate } from "./dates";

export type LegSport = "swim" | "bike" | "run";
export type RaceLeg = { sport: LegSport; metres: number };

const tri = (swim: number, bike: number, run: number): RaceLeg[] => [
  { sport: "swim", metres: swim }, { sport: "bike", metres: bike }, { sport: "run", metres: run },
];

/** Race distances by catalog plan key. Plans without a timed distance (HYROX, CrossFit, Run & Circuit) are left out. */
export const RACE_LEGS: Record<string, RaceLeg[]> = {
  "tri-sprint": tri(750, 20000, 5000),
  "tri-olympic": tri(1500, 40000, 10000),
  "tri-703": tri(1900, 90000, 21097.5),
  "tri-ironman": tri(3800, 180000, 42195),
  "run-5k": [{ sport: "run", metres: 5000 }],
  "run-10k": [{ sport: "run", metres: 10000 }],
  "run-half": [{ sport: "run", metres: 21097.5 }],
  "run-marathon": [{ sport: "run", metres: 42195 }],
  "bike-century": [{ sport: "bike", metres: 160934 }],
};

/** The race a plan builds to, from its template key. */
export function raceLegsFor(templateKey: string | null | undefined): RaceLeg[] | null {
  if (templateKey === "la-quinta-70.3-2027") return RACE_LEGS["tri-703"];
  const p = parseLeveled(templateKey);
  return p?.kind === "catalog" ? RACE_LEGS[p.plan.key] ?? null : null;
}

/** One logged swim, ride or run (a brick's bike and run legs count separately). */
export type Effort = { sport: string; seconds: number | null; metres: number | null };

// Seconds per metre outside which a recording is a GPS or entry mistake, not a pace.
const PLAUSIBLE: Record<LegSport, [number, number]> = {
  swim: [0.4, 6],         // 40 s to 10 min per 100 m
  bike: [3.6 / 80, 3.6 / 5], // 5 to 80 km/h
  run: [0.12, 1.2],       // 2 to 20 min per km
};

export const isPlausible = (sport: LegSport, seconds: number, metres: number) => {
  if (!(seconds > 0 && metres > 0)) return false;
  const p = seconds / metres;
  return p >= PLAUSIBLE[sport][0] && p <= PLAUSIBLE[sport][1];
};

export type LegEstimate = {
  sport: LegSport;
  metres: number;                 // race distance
  count: number;                  // efforts the pace comes from
  secPerMetre: number | null;     // null: nothing logged
  seconds: number | null;         // estimated leg time
};

export type FinishEstimate = { legs: LegEstimate[]; total: number | null };

export function estimateFinish(legs: RaceLeg[], efforts: Effort[]): FinishEstimate {
  const out = legs.map((leg): LegEstimate => {
    let secs = 0, metres = 0, count = 0;
    for (const e of efforts) {
      if (e.sport !== leg.sport || e.seconds == null || e.metres == null) continue;
      const m = Number(e.metres);
      if (!isPlausible(leg.sport, e.seconds, m)) continue;
      secs += e.seconds; metres += m; count++;
    }
    const secPerMetre = metres > 0 ? secs / metres : null;
    return { sport: leg.sport, metres: leg.metres, count, secPerMetre, seconds: secPerMetre == null ? null : secPerMetre * leg.metres };
  });
  const total = out.every((l) => l.seconds != null) ? out.reduce((t, l) => t + (l.seconds ?? 0), 0) : null;
  return { legs: out, total };
}

export type DatedEffort = Effort & { day: ISODate };
export type TrendPoint = { day: ISODate; total: number };

/** Days of workouts each estimate averages over. */
export const ESTIMATE_WINDOW_DAYS = 30;

/**
 * The estimate as it stood at the end of each of the last `weeks` weeks
 * (oldest first), each from the 30 days before that day. Weeks where some leg
 * had nothing logged are left out rather than shown as a made-up time.
 */
export function estimateTrend(legs: RaceLeg[], efforts: DatedEffort[], today: ISODate, weeks = 12): TrendPoint[] {
  const out: TrendPoint[] = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const end = addDays(today, -7 * k);
    const start = addDays(end, -(ESTIMATE_WINDOW_DAYS - 1));
    const est = estimateFinish(legs, efforts.filter((e) => e.day >= start && e.day <= end));
    if (est.total != null) out.push({ day: end, total: est.total });
  }
  return out;
}

// ── Display ──────────────────────────────────────────────────────────────────

/** Run: 9:45 /mi. Bike: 17.2 mph. Swim: 2:05 /100 yd. */
export function formatLegPace(sport: LegSport, secPerMetre: number, units: UnitSystem): string {
  const imperial = units === "imperial";
  if (sport === "bike") {
    const perHour = 3600 / secPerMetre / (imperial ? M_PER_MILE : 1000);
    return `${perHour.toFixed(1)} ${imperial ? "mph" : "km/h"}`;
  }
  if (sport === "swim") return `${formatDuration(secPerMetre * 100 * (imperial ? M_PER_YARD : 1))} /100 ${imperial ? "yd" : "m"}`;
  return `${formatDuration(secPerMetre * (imperial ? M_PER_MILE : 1000))} /${imperial ? "mi" : "km"}`;
}

/** Race distance for a leg: swims in yards or metres, the rest in miles or km. */
export function formatLegDistance(sport: LegSport, metres: number, units: UnitSystem): string {
  const imperial = units === "imperial";
  if (sport === "swim") return imperial ? `${Math.round(metres / M_PER_YARD).toLocaleString("en-US")} yd` : `${metres.toLocaleString("en-US")} m`;
  const v = metres / (imperial ? M_PER_MILE : 1000);
  return `${Number.isInteger(v) ? v : v.toFixed(1)} ${imperial ? "mi" : "km"}`;
}

/** Long races to the minute (5 h 42 min), short ones to the second (24:31). */
export function formatFinish(seconds: number): string {
  if (seconds >= 3600) {
    const m = Math.round(seconds / 60);
    return `${Math.floor(m / 60)} h ${m % 60} min`;
  }
  return formatDuration(seconds);
}
