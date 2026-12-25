// Loads the whole workout history for personal records.
import { todayIn, type ISODate } from "@/lib/plan/dates";
import type { LegSport } from "@/lib/plan/race-estimate";
import type { createServerClient } from "@/lib/supabase/server";
import { biggestWeek, personalRecords, type PersonalRecord, type RecordEffort, type WeekRecord } from "./records";

type Supa = ReturnType<typeof createServerClient>;
type Row = { id: string; type: string; started_at: string; duration_s: number | null; distance_m: number | string | null; environment: string | null };

const PAGE = 1000;
const SPORTS = new Set(["swim", "bike", "run"]);

export async function loadRecords(supabase: Supa, userId: string, today: ISODate, tz: string): Promise<{ records: PersonalRecord[]; week: WeekRecord | null }> {
  // Every workout, a page at a time (the API returns at most 1,000 rows per request).
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data } = await supabase.from("activities")
      .select("id, type, started_at, duration_s, distance_m, environment")
      .eq("user_id", userId).order("started_at").range(from, from + PAGE - 1);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE) break;
  }
  const dayOf = new Map(rows.map((a) => [a.id, todayIn(tz, new Date(a.started_at))]));
  const num = (v: number | string | null) => (v == null ? null : Number(v));

  const efforts: RecordEffort[] = rows
    .filter((a) => SPORTS.has(a.type))
    .map((a) => ({
      activityId: a.id, sport: a.type as LegSport, day: dayOf.get(a.id)!, seconds: a.duration_s,
      metres: num(a.distance_m), indoor: a.environment === "indoor", brickLeg: false,
    }));

  const bricks = rows.filter((a) => a.type === "brick").map((a) => a.id);
  for (let i = 0; i < bricks.length; i += 200) {
    const { data: segs } = await supabase.from("activity_segments")
      .select("activity_id, type, duration_s, distance_m").in("activity_id", bricks.slice(i, i + 200));
    for (const s of segs ?? []) {
      if (!SPORTS.has(s.type)) continue;
      efforts.push({
        activityId: s.activity_id, sport: s.type as LegSport, day: dayOf.get(s.activity_id)!, seconds: s.duration_s,
        metres: num(s.distance_m), indoor: false, brickLeg: true,
      });
    }
  }

  return {
    records: personalRecords(efforts, today),
    week: biggestWeek(rows.map((a) => ({ day: dayOf.get(a.id)!, seconds: a.duration_s })), today),
  };
}
