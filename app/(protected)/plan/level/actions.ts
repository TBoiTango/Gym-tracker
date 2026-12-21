"use server";
// Change the level of the active plan. Everything is worked out again here
// from the saved plan, then swapped in one database transaction.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getActivePlan, getContext } from "@/lib/plan/server";
import { addDays } from "@/lib/plan/dates";
import { applyBlocks } from "@/lib/plan/extend";
import { keyAtLevel, nameAtLevel, parseLeveled } from "@/lib/plan/level";
import { loadLevelChange } from "@/lib/plan/level-server";
import { LEVELS, type Level } from "@/lib/templates/catalog";

export async function changePlanLevel(planId: string, to: Level) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const plan = await getActivePlan(ctx.supabase, ctx.user.id);
  const parsed = parseLeveled(plan?.template_key);
  if (!plan || plan.id !== planId || !parsed || !(LEVELS as string[]).includes(to)) redirect("/plan/settings");
  if (parsed.level === to) redirect("/plan");
  const back = (error: string) => redirect(`/plan/level?to=${to}&error=${encodeURIComponent(error)}`);

  const res = await loadLevelChange(ctx.supabase, plan, parsed, to, ctx.today, ctx.units);
  if ("error" in res) return back(res.error);
  const { change, blocks } = res;

  const { workouts, removedBy } = applyBlocks(change.rows, blocks, plan.id, ctx.user.id);
  const drop = new Set(change.dropSetAside);
  const setAside = blocks
    .filter((b) => b.kind === "off" && !b.push_days)
    .map((b) => ({ id: b.id, removed: [...(b.removed ?? []).filter((w) => !drop.has((w as { id: string }).id)), ...(removedBy.get(b.id) ?? [])] }));

  const { data: phaseRows } = await ctx.supabase.from("plan_phases").select("id, start_date, end_date").eq("plan_id", plan.id);
  const phases = (phaseRows ?? []).flatMap((f) => {
    const h = change.hours.filter((w) => w.monday <= f.end_date && addDays(w.monday, 6) >= f.start_date).map((w) => w.hours);
    return h.length ? [{ id: f.id, hours_min: Math.min(...h), hours_max: Math.max(...h) }] : [];
  });

  const { error } = await ctx.supabase.rpc("plan_replace_workouts", {
    p_plan: plan.id, p_from_key: plan.template_key, p_to_key: keyAtLevel(parsed, to), p_name: nameAtLevel(plan.name, to),
    p_remove: change.removeIds, p_rows: workouts, p_set_aside: setAside, p_phases: phases,
  });
  if (error) return back("Couldn't change the level, so nothing was changed. Try again.");

  revalidatePath("/plan", "layout");
  revalidatePath("/dashboard");
  redirect(`/plan?d=${change.from}`);
}
