// Adding weeks to an existing plan: a template that grew (La Quinta), or the
// next cycles of a Just Hybrid plan. Runs as the signed-in user (RLS).
// Weeks are claimed first with an insert that skips existing week numbers,
// and only the weeks this call actually claimed get workouts, so two page
// loads at the same moment can't add the same week twice.
import type { createServerClient } from "@/lib/supabase/server";
import { addDays, currentTrainingWeek, mondayOf, type ISODate } from "./dates";
import { adaptWorkout, snapshot, type BlockSettings, type Snapshot } from "./blocks";
import { extendPlanRows, type WorkoutInsert } from "@/lib/templates/build";
import type { PlanRow } from "./server";
import {
  HYBRID_AHEAD, HYBRID_CYCLE, hybridTemplate, parseHybridKey,
} from "@/lib/templates/catalog/just-hybrid";
import type { Units } from "@/lib/templates/catalog/common";

type Supa = ReturnType<typeof createServerClient>;
type Rows = ReturnType<typeof extendPlanRows> & { phases?: Record<string, unknown>[] };

export type PlanBlockRow = BlockSettings & { id: string; push_days: number; removed: unknown[] | null };

/**
 * New plan workouts with the athlete's blocks applied, as if the blocks had
 * been added after them: adapted in lighter and modified blocks, set aside
 * (to restore later) in time off.
 */
export function applyBlocks(rows: WorkoutInsert[], blocks: PlanBlockRow[], planId: string, userId: string) {
  const workouts: Record<string, unknown>[] = [];
  const removedBy = new Map<string, unknown[]>();
  for (const w of rows) {
    const row: Record<string, unknown> = { ...w, plan_id: planId, user_id: userId };
    const b = blocks.find((x) => x.start_date <= w.scheduled_date && w.scheduled_date <= x.end_date);
    if (b && b.kind === "off" && !b.push_days) {
      removedBy.set(b.id, [...(removedBy.get(b.id) ?? []), { ...row, id: crypto.randomUUID(), status: "planned" }]);
      continue;
    }
    if (b && b.kind !== "off") {
      const before = snapshot(w as unknown as Snapshot);
      Object.assign(row, adaptWorkout(before, b), { block_id: b.id, before_block: before });
    }
    workouts.push(row);
  }
  return { workouts, removedBy };
}

export async function insertExtraWeeks(
  supabase: Supa, userId: string, planId: string, rows: Rows, opts: { notBefore?: ISODate; claim?: boolean } = {},
): Promise<{ added: number } | { error: string }> {
  const { data: claimed, error: e1 } = await supabase.from("plan_weeks").upsert(
    rows.weeks.map((wk) => ({ ...wk, plan_id: planId, user_id: userId })),
    { onConflict: "plan_id,week_number", ignoreDuplicates: true },
  ).select("week_number");
  if (e1) return { error: e1.message };
  // claim: false (a grown template) fills every new week even if its row already existed.
  const mine = new Set(opts.claim === false ? rows.weeks.map((w) => w.week_number) : (claimed ?? []).map((w) => w.week_number as number));
  if (!mine.size) return { added: 0 };

  const { data: blockData } = await supabase.from("plan_blocks").select("*").eq("plan_id", planId);
  const blocks = (blockData ?? []) as PlanBlockRow[];
  const { workouts, removedBy } = applyBlocks(
    rows.workouts.filter((w) => mine.has(w.plan_week) && !(opts.notBefore && w.scheduled_date < opts.notBefore)),
    blocks, planId, userId,
  );

  const lowest = Math.min(...Array.from(mine));
  for (let i = 0; i < workouts.length; i += 200) {
    const { error } = await supabase.from("planned_workouts").insert(workouts.slice(i, i + 200));
    if (error) {
      await supabase.from("planned_workouts").delete().eq("plan_id", planId).gte("plan_week", lowest).eq("status", "planned");
      if (opts.claim !== false) await supabase.from("plan_weeks").delete().eq("plan_id", planId).in("week_number", Array.from(mine));
      return { error: error.message };
    }
  }
  for (const [id, extra] of Array.from(removedBy)) {
    const b = blocks.find((x) => x.id === id)!;
    await supabase.from("plan_blocks").update({ removed: [...(b.removed ?? []), ...extra] }).eq("id", id);
  }
  if (rows.phases?.length) {
    await supabase.from("plan_phases").insert(rows.phases.map((p) => ({ ...p, plan_id: planId, user_id: userId })));
  }
  return { added: mine.size };
}

/** Weeks to add so a Just Hybrid plan stays filled at least 8 weeks ahead (whole cycles, at most a year). */
export function hybridWeeksToAdd(have: number, current: number): { from: number; to: number } | null {
  const now = Math.max(current, 1);
  if (have - now >= HYBRID_AHEAD - HYBRID_CYCLE) return null;
  const to = Math.min(Math.ceil((now + HYBRID_AHEAD - 1) / HYBRID_CYCLE) * HYBRID_CYCLE, have + 52);
  return to > have ? { from: have + 1, to } : null;
}

/**
 * Just Hybrid plans have no end: when fewer than 8 weeks are left, add the
 * next cycles. Does nothing for any other plan, or a paused one.
 */
export async function ensureHybridWeeks(supabase: Supa, userId: string, plan: PlanRow, today: ISODate, units: Units) {
  const hy = parseHybridKey(plan.template_key);
  if (!hy || plan.status !== "active") return;
  const { data: top } = await supabase.from("plan_weeks").select("week_number")
    .eq("plan_id", plan.id).order("week_number", { ascending: false }).limit(1);
  const have = (top?.[0]?.week_number as number | undefined) ?? 0;
  if (!have) return;
  const add = hybridWeeksToAdd(have, currentTrainingWeek(plan, today));
  if (!add) return;

  // Continue from where the last week actually is (the plan may have been moved).
  const { data: last } = await supabase.from("planned_workouts").select("scheduled_date")
    .eq("plan_id", plan.id).eq("plan_week", have).order("scheduled_date").limit(1);
  const lastMonday = last?.[0] ? mondayOf(last[0].scheduled_date as ISODate) : addDays(mondayOf(plan.start_date), (have - 1) * 7);
  const weekOne = addDays(lastMonday, -(have - 1) * 7);

  const t = hybridTemplate(hy.style, hy.level, units, weekOne, add.from, add.to);
  const rows = extendPlanRows(t, have, lastMonday);
  const phases = t.phases
    // A cycle that started before these weeks already has its phase row.
    .filter((p) => p.start_date >= addDays(weekOne, (add.from - 1) * 7) && (add.from - 1) % HYBRID_CYCLE === 0)
    .map((p, i) => ({
      name: p.name, start_date: p.start_date, end_date: p.end_date,
      hours_min: p.hours_min ?? null, hours_max: p.hours_max ?? null, notes: p.notes ?? null, sort: 100 + add.from + i,
    }));
  await insertExtraWeeks(supabase, userId, plan.id, { ...rows, phases }, { notBefore: today });
}
