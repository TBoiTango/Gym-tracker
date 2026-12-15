// Server-side loader for activities (and brick legs) between two local dates.
import type { createServerClient } from "@/lib/supabase/server";
import type { ISODate } from "@/lib/plan/dates";

type Supa = ReturnType<typeof createServerClient>;

export async function loadActivities(supabase: Supa, userId: string, from: ISODate, to: ISODate) {
  // A day's margin either side in UTC covers every time zone; callers bucket by local date.
  const start = new Date(`${from}T00:00:00Z`); start.setUTCDate(start.getUTCDate() - 1);
  const end = new Date(`${to}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 2);
  const { data } = await supabase
    .from("activities").select("id, type, title, started_at, duration_s, distance_m, planned_workout_id")
    .eq("user_id", userId).gte("started_at", start.toISOString()).lt("started_at", end.toISOString());
  const activities = data ?? [];
  const brickStart = new Map(activities.filter((a) => a.type === "brick").map((a) => [a.id, a.started_at as string]));
  const { data: segs } = brickStart.size
    ? await supabase.from("activity_segments").select("activity_id, type, duration_s, distance_m").in("activity_id", Array.from(brickStart.keys()))
    : { data: [] };
  const segments = (segs ?? []).map((s) => ({ ...s, started_at: brickStart.get(s.activity_id)! }));
  return { activities, segments };
}
