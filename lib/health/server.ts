// Server-side reads of the athlete's own health metrics (RLS: owner only).
import type { createServerClient } from "@/lib/supabase/server";
import { addDays, type ISODate } from "@/lib/plan/dates";
import { isMetric, type MetricKey, type Point } from "./metrics";

type Supabase = ReturnType<typeof createServerClient>;

/** Every metric's daily values over the last `days` days, oldest first. */
export async function loadMetrics(
  supabase: Supabase, userId: string, today: ISODate, days: number, only?: MetricKey[],
): Promise<Partial<Record<MetricKey, Point[]>>> {
  let q = supabase.from("health_daily").select("day, metric, value")
    .eq("user_id", userId).gte("day", addDays(today, -days)).lte("day", today)
    .order("day").limit(20000);
  if (only?.length) q = q.in("metric", only);
  const { data } = await q;
  const out: Partial<Record<MetricKey, Point[]>> = {};
  for (const r of data ?? []) {
    if (!isMetric(r.metric)) continue;
    (out[r.metric] ??= []).push({ day: r.day, value: Number(r.value) });
  }
  return out;
}

/** Whether Apple Health is connected, and weight-tracking settings. */
export async function healthSettings(supabase: Supabase, userId: string) {
  const [{ data: conn }, { data: prof }] = await Promise.all([
    supabase.from("health_connections").select("metrics_synced_at, last_synced_at").eq("user_id", userId).eq("provider", "apple_health").maybeSingle(),
    supabase.from("profiles").select("track_weight, weight_goal_kg").eq("user_id", userId).maybeSingle(),
  ]);
  return {
    connected: !!conn,
    metricsSyncedAt: (conn?.metrics_synced_at as string | null) ?? null,
    trackWeight: !!prof?.track_weight,
    weightGoalKg: prof?.weight_goal_kg != null ? Number(prof.weight_goal_kg) : null,
  };
}
