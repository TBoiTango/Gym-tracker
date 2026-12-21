// Load a running plan and work out its level change (used by the preview and,
// again from scratch, when the athlete confirms it). Runs under RLS.
import type { createServerClient } from "@/lib/supabase/server";
import type { Level } from "@/lib/templates/catalog";
import type { Units } from "@/lib/templates/catalog/common";
import { addDays, type ISODate } from "./dates";
import type { PlanBlockRow } from "./extend";
import { planLevelChange, type ExistingWorkout, type LevelChange, type LeveledPlan } from "./level";
import type { PlanRow } from "./server";

type Supa = ReturnType<typeof createServerClient>;

export async function loadLevelChange(supabase: Supa, plan: PlanRow, parsed: LeveledPlan, to: Level, today: ISODate, units: Units): Promise<{ error: string } | { change: LevelChange; blocks: PlanBlockRow[] }> {
  const [weeks, workouts, blockRes] = await Promise.all([
    supabase.from("plan_weeks").select("week_number, label").eq("plan_id", plan.id),
    // Far enough back to see all of the current week, wherever it was moved.
    supabase.from("planned_workouts").select("id, plan_week, scheduled_date, discipline, status, sort")
      .eq("plan_id", plan.id).not("plan_week", "is", null).gte("scheduled_date", addDays(today, -14)),
    supabase.from("plan_blocks").select("*").eq("plan_id", plan.id),
  ]);
  // A failed read must never look like "nothing there": the change deletes and replaces.
  if (weeks.error || workouts.error || blockRes.error) return { error: "Couldn't load your plan. Try again." };
  const blocks = (blockRes.data ?? []) as PlanBlockRow[];
  const change = planLevelChange({
    parsed, to, today, units,
    startDate: plan.start_date, raceName: plan.race_name, raceDate: plan.race_date,
    weekLabels: weeks.data ?? [],
    workouts: (workouts.data ?? []) as ExistingWorkout[],
    setAside: blocks.flatMap((b) => (b.removed ?? []) as ExistingWorkout[]),
    pushedOff: blocks.filter((b) => b.kind === "off" && b.push_days > 0),
  });
  return "error" in change ? change : { change, blocks };
}

/** How many of these workouts the athlete edited or moved by hand (those changes are replaced). */
export async function countHandEdited(supabase: Supa, ids: string[]): Promise<number | null> {
  const edited = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("planned_workout_events").select("planned_workout_id, detail")
      .in("planned_workout_id", ids.slice(i, i + 100)).in("kind", ["edited", "moved"]);
    if (error) return null;
    // Edits a block made are redone for the new workouts, so they don't count.
    for (const e of data ?? []) if (!(e.detail as { block?: string } | null)?.block) edited.add(e.planned_workout_id as string);
  }
  return edited.size;
}
