// Server-side helpers shared by the Plan and Train pages.
import { cookies } from "next/headers";
import { createServerClient } from "@/lib/supabase/server";
import { todayIn, type ISODate } from "./dates";
import type { UnitSystem } from "@/lib/preferences";
import { getTemplate } from "@/lib/templates/la-quinta-2027";

export const TZ_COOKIE = "wb-tz";

export type PlanRow = {
  id: string; name: string; template_key: string | null; start_date: ISODate;
  race_name: string | null; race_date: ISODate | null; race_date_provisional: boolean;
  status: "active" | "paused" | "archived"; paused_at: string | null;
  week_override: number | null; week_override_from: ISODate | null;
  created_at: string;
};

export type PlannedWorkout = {
  id: string; plan_id: string | null; plan_week: number | null; scheduled_date: ISODate; original_date: ISODate;
  discipline: import("@/lib/templates/types").PlanDiscipline;
  title: string; instructions: string | null; duration_s: number | null; distance_m: number | null;
  intensity: string | null; environment: string | null; required: boolean; steps: unknown;
  status: "planned" | "completed" | "partial" | "skipped"; completed_activity_id: string | null; sort: number;
};

export const PLAN_COLUMNS =
  "id, name, template_key, start_date, race_name, race_date, race_date_provisional, status, paused_at, week_override, week_override_from, created_at";
export const WORKOUT_COLUMNS =
  "id, plan_id, plan_week, scheduled_date, original_date, discipline, title, instructions, duration_s, distance_m, intensity, environment, required, steps, status, completed_activity_id, sort";

/** Signed-in user, their "today" (in their time zone) and display units. */
export async function getContext() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase
    .from("profiles").select("unit_system, timezone").eq("user_id", user.id).maybeSingle();
  const rawTz = cookies().get(TZ_COOKIE)?.value;
  let cookieTz: string | undefined;
  try { cookieTz = rawTz ? decodeURIComponent(rawTz) : undefined; } catch { cookieTz = undefined; }
  const tz = profile?.timezone || cookieTz || "America/Los_Angeles";
  const units: UnitSystem = profile?.unit_system === "metric" ? "metric" : "imperial";
  return { supabase, user, today: todayIn(tz), tz, units };
}

export async function getActivePlan(supabase: ReturnType<typeof createServerClient>, userId: string) {
  const { data } = await supabase
    .from("training_plans")
    .select(PLAN_COLUMNS)
    .eq("user_id", userId)
    .in("status", ["active", "paused"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as PlanRow | null) ?? null;
}

/** How many weeks the plan has, and how many its template now has. */
export async function templateWeeksStatus(supabase: ReturnType<typeof createServerClient>, plan: { id: string; template_key: string | null }) {
  const template = plan.template_key ? getTemplate(plan.template_key) : undefined;
  if (!template) return null;
  const { data } = await supabase.from("planned_workouts").select("plan_week")
    .eq("plan_id", plan.id).not("plan_week", "is", null).order("plan_week", { ascending: false }).limit(1);
  const have = (data?.[0]?.plan_week as number | undefined) ?? 0;
  const total = Math.max(...template.weeks.map((w) => w.week));
  return have > 0 && have < total ? { have, total } : null;
}

