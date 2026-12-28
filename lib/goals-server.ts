// Loads goals and computes their progress from activities in one pass.
import type { createServerClient } from "@/lib/supabase/server";
import type { ISODate } from "@/lib/plan/dates";
import { GOAL_COLUMNS, finishedRange, goalDue, goalProgress, goalRange, type Goal, type GoalProgress } from "@/lib/goals";
import { loadActivities } from "@/lib/stats/server";

type Supa = ReturnType<typeof createServerClient>;

export async function loadGoals(
  supabase: Supa, userId: string, tz: string, today: ISODate, status: "active" | "archived" = "active",
): Promise<{ goal: Goal; p: GoalProgress }[]> {
  const { data } = await supabase.from("goals").select(GOAL_COLUMNS)
    .eq("user_id", userId).eq("status", status).order("created_at");
  const goals = (data ?? []) as Goal[];
  if (!goals.length) return [];
  const ranges = goals.map((g) => goalRange(g, today));
  const from = ranges.reduce((a, r) => (r.from < a ? r.from : a), ranges[0].from);
  const to = ranges.reduce((a, r) => (r.to > a ? r.to : a), ranges[0].to);
  const { activities, segments } = await loadActivities(supabase, userId, from, to);
  return goals.map((goal) => ({ goal, p: goalProgress(goal, activities, segments, tz, today) }));
}

/** Active goals whose week, month, year or dates have finished since they were last set. */
export async function loadDueGoals(supabase: Supa, userId: string, tz: string, today: ISODate): Promise<Goal[]> {
  const { data } = await supabase.from("goals").select(`${GOAL_COLUMNS}, updated_at`)
    .eq("user_id", userId).eq("status", "active").order("created_at");
  return ((data ?? []) as (Goal & { updated_at: string })[]).filter((g) => goalDue(g, tz, today));
}

/** How each goal turned out over the time frame that just finished. */
export async function finishedProgress(
  supabase: Supa, userId: string, tz: string, today: ISODate, goals: Goal[],
): Promise<{ goal: Goal; p: GoalProgress }[]> {
  if (!goals.length) return [];
  const ranges = goals.map((g) => finishedRange(g, today));
  const from = ranges.reduce((a, r) => (r.from < a ? r.from : a), ranges[0].from);
  const to = ranges.reduce((a, r) => (r.to > a ? r.to : a), ranges[0].to);
  const { activities, segments } = await loadActivities(supabase, userId, from, to);
  return goals.map((goal, i) => ({ goal, p: goalProgress(goal, activities, segments, tz, ranges[i].to) }));
}
