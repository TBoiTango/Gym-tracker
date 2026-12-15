// Write a built plan (template or imported file) for one athlete. Runs under
// the caller's RLS; if any part fails the half-built plan is removed again.
import type { createServerClient } from "@/lib/supabase/server";
import type { buildPlanRows } from "@/lib/templates/build";

type Supa = ReturnType<typeof createServerClient>;

export async function hasActivePlan(supabase: Supa, userId: string) {
  const { data } = await supabase
    .from("training_plans").select("id").eq("user_id", userId).in("status", ["active", "paused"]).limit(1);
  return !!data?.length;
}

export async function insertPlanRows(
  supabase: Supa, userId: string, rows: ReturnType<typeof buildPlanRows>,
): Promise<{ id: string } | { error: string }> {
  const { data: plan, error } = await supabase
    .from("training_plans").insert({ ...rows.plan, user_id: userId }).select("id").single();
  if (error || !plan) return { error: error?.message ?? "Could not create plan" };

  const withIds = <T extends object>(list: T[]) => list.map((r) => ({ ...r, plan_id: plan.id, user_id: userId }));
  const results = await Promise.all([
    rows.weeks.length ? supabase.from("plan_weeks").insert(withIds(rows.weeks)) : { error: null },
    rows.phases.length ? supabase.from("plan_phases").insert(withIds(rows.phases)) : { error: null },
    rows.milestones.length ? supabase.from("milestones").insert(withIds(rows.milestones)) : { error: null },
    rows.workouts.length ? supabase.from("planned_workouts").insert(withIds(rows.workouts)) : { error: null },
  ]);
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    await supabase.from("training_plans").delete().eq("id", plan.id);
    return { error: failed.error.message };
  }
  return { id: plan.id };
}
