// Personal records for swims, rides and runs, found from the whole history.
//
// Only whole workouts count (and brick legs on their own), so "Fastest 5K or
// Longer" is the best average pace on any run of at least 5 km, not a fastest
// stretch inside a longer run. Recordings with an impossible pace (GPS
// glitches, typos) are skipped, and indoor rides don't count for speed because
// a trainer's speed isn't road speed. A record nobody has set yet is left out,
// never shown as zero.
import { isPlausible, type LegSport } from "@/lib/plan/race-estimate";
import { addDays, mondayOf, type ISODate } from "@/lib/plan/dates";

export type RecordEffort = {
  activityId: string;
  sport: LegSport;
  day: ISODate;
  seconds: number | null;
  metres: number | null;
  indoor: boolean;
  brickLeg: boolean;
};

export type RecordKind = "longest" | "fastest";

export type PersonalRecord = {
  key: string;            // stable id, e.g. "run-5k"
  sport: LegSport;
  kind: RecordKind;
  label: string;          // "Fastest 5K or Longer"
  minMetres?: number;     // for fastest records
  activityId: string;
  day: ISODate;
  seconds: number;
  metres: number;
  isNew: boolean;         // set in the last 7 days
};

type Threshold = { key: string; label: string; metres: number };

const FASTEST: Record<LegSport, Threshold[]> = {
  run: [
    { key: "run-mile", label: "Fastest Mile or Longer", metres: 1609.344 },
    { key: "run-5k", label: "Fastest 5K or Longer", metres: 5000 },
    { key: "run-10k", label: "Fastest 10K or Longer", metres: 10000 },
    { key: "run-half", label: "Fastest Half Marathon or Longer", metres: 21097.5 },
    { key: "run-marathon", label: "Fastest Marathon or Longer", metres: 42195 },
  ],
  bike: [
    { key: "bike-20k", label: "Fastest 20 km or Longer", metres: 20000 },
    { key: "bike-40k", label: "Fastest 40 km or Longer", metres: 40000 },
    { key: "bike-90k", label: "Fastest 90 km or Longer", metres: 90000 },
    { key: "bike-century", label: "Fastest Century or Longer", metres: 160934 },
  ],
  swim: [
    { key: "swim-400", label: "Fastest 400 m or Longer", metres: 400 },
    { key: "swim-1000", label: "Fastest 1,000 m or Longer", metres: 1000 },
    { key: "swim-1900", label: "Fastest 1.2 mi or Longer", metres: 1900 },
  ],
};

const LONGEST: Record<LegSport, string> = { swim: "Longest Swim", bike: "Longest Ride", run: "Longest Run" };
export const RECORD_SPORTS: LegSport[] = ["swim", "bike", "run"];

/** Records for each sport, longest first then fastest by distance. Ties go to the earlier workout. */
export function personalRecords(efforts: RecordEffort[], today: ISODate): PersonalRecord[] {
  const newSince = addDays(today, -6);
  const valid = efforts
    .filter((e) => e.seconds != null && e.metres != null && isPlausible(e.sport, e.seconds, e.metres))
    .sort((a, b) => a.day.localeCompare(b.day));
  const make = (e: RecordEffort, key: string, kind: RecordKind, label: string, minMetres?: number): PersonalRecord => ({
    key, sport: e.sport, kind, label, minMetres, activityId: e.activityId, day: e.day,
    seconds: e.seconds!, metres: e.metres!, isNew: e.day >= newSince,
  });

  const out: PersonalRecord[] = [];
  for (const sport of RECORD_SPORTS) {
    const mine = valid.filter((e) => e.sport === sport);
    let longest: RecordEffort | null = null;
    for (const e of mine) if (!longest || e.metres! > longest.metres!) longest = e;
    if (longest) out.push(make(longest, `${sport}-longest`, "longest", LONGEST[sport]));

    for (const t of FASTEST[sport]) {
      let best: RecordEffort | null = null;
      for (const e of mine) {
        if (e.metres! < t.metres || (sport === "bike" && e.indoor)) continue;
        if (!best || e.seconds! / e.metres! < best.seconds! / best.metres!) best = e;
      }
      if (best) out.push(make(best, t.key, "fastest", t.label, t.metres));
    }
  }
  return out;
}

export type WeekRecord = { week: ISODate; seconds: number; sessions: number; isNew: boolean };

/** The week (Monday start) with the most training time across every kind of workout. */
export function biggestWeek(acts: { day: ISODate; seconds: number | null }[], today: ISODate): WeekRecord | null {
  const weeks = new Map<ISODate, { seconds: number; sessions: number }>();
  for (const a of acts) {
    if (!a.seconds || a.seconds <= 0) continue;
    const w = mondayOf(a.day);
    const cur = weeks.get(w) ?? { seconds: 0, sessions: 0 };
    weeks.set(w, { seconds: cur.seconds + a.seconds, sessions: cur.sessions + 1 });
  }
  let best: WeekRecord | null = null;
  for (const [week, v] of Array.from(weeks).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!best || v.seconds > best.seconds) best = { week, ...v, isNew: week === mondayOf(today) };
  }
  return best;
}
