"use server";
// Create a plan from the preloaded catalog. Runs as the signed-in user (RLS);
// the plan is generated again here from the form, never trusted from the page.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { isValidISODate, mondayOf } from "@/lib/plan/dates";
import { HYBRID_AHEAD, HYBRID_STYLES, hybridTemplate, type HybridStyle } from "@/lib/templates/catalog/just-hybrid";
import { buildPlanRows } from "@/lib/templates/build";
import { generate, getCatalogPlan, LEVELS, type Level } from "@/lib/templates/catalog";
import { hasActivePlan, insertPlanRows } from "@/lib/plan/create";

const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

export async function createPlanFromCatalog(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const key = s(fd, "key");
  const plan = getCatalogPlan(key);
  if (!plan) redirect("/plan/choose");
  const level = (LEVELS as string[]).includes(s(fd, "level")) ? (s(fd, "level") as Level) : "beginner";
  const back = (error: string) => redirect(`/plan/choose/${key}?level=${level}&error=${encodeURIComponent(error)}${/^\d{4}-\d{2}-\d{2}$/.test(s(fd, "race_date")) ? `&race_date=${s(fd, "race_date")}` : ""}`);

  const mode = s(fd, "mode") === "start" ? "start" : "race";
  const date = s(fd, mode === "race" ? "race_date" : "start_date");
  if (!isValidISODate(date)) return back(mode === "race" ? "Pick your race date." : "Pick a start date.");

  if (await hasActivePlan(ctx.supabase, ctx.user.id)) return back("You already have an active plan. Archive it in Plan settings first.");

  const raceStart = s(fd, "race_start_date");
  if (mode === "race" && raceStart && (!isValidISODate(raceStart) || raceStart >= date)) return back("Pick a start date before the race.");
  const taper = Number(s(fd, "taper")) || undefined;
  const g = generate(plan, {
    level,
    strength: fd.get("strength") === "on",
    units: ctx.units,
    today: ctx.today,
    taper,
    ...(mode === "race"
      ? { raceDate: date, raceName: s(fd, "race_name").slice(0, 80), ...(raceStart ? { startDate: raceStart } : {}) }
      : { startDate: date }),
  });
  if ("error" in g) return back(g.error);

  const rows = buildPlanRows(g.template, g.start);
  if (rows.workouts.length === 0) return back("Every workout falls before today. Pick a later date.");
  const result = await insertPlanRows(ctx.supabase, ctx.user.id, rows);
  if ("error" in result) return back("Couldn't save the plan. Try again.");
  if (fd.get("track_weight") === "on") {
    await ctx.supabase.from("profiles").update({ track_weight: true }).eq("user_id", ctx.user.id);
    await ctx.supabase.from("health_connections").update({ metrics_synced_at: null }).eq("user_id", ctx.user.id).eq("provider", "apple_health");
  }

  revalidatePath("/plan", "layout");
  revalidatePath("/dashboard");
  redirect("/plan");
}

/** Just Hybrid: the HYROX, CrossFit or Run & Circuit week with no event. Starts with 12 weeks; more are added as you go. */
export async function createJustHybrid(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const style = (HYBRID_STYLES as string[]).includes(s(fd, "style")) ? (s(fd, "style") as HybridStyle) : "hyrox";
  const level = (LEVELS as string[]).includes(s(fd, "level")) ? (s(fd, "level") as Level) : "beginner";
  const back = (error: string) => redirect(`/plan/choose/hybrid?style=${style}&level=${level}&error=${encodeURIComponent(error)}`);

  const date = s(fd, "start_date");
  if (!isValidISODate(date)) return back("Pick a start date.");
  if (date < ctx.today) return back("Pick today or a later start date.");
  if (await hasActivePlan(ctx.supabase, ctx.user.id)) return back("You already have an active plan. Archive it in Plan settings first.");

  const weekOne = mondayOf(date);
  const rows = buildPlanRows(hybridTemplate(style, level, ctx.units, weekOne, 1, HYBRID_AHEAD), date);
  if (rows.workouts.length === 0) return back("Pick a later start date.");
  const result = await insertPlanRows(ctx.supabase, ctx.user.id, rows);
  if ("error" in result) return back("Couldn't save the plan. Try again.");
  if (fd.get("track_weight") === "on") {
    await ctx.supabase.from("profiles").update({ track_weight: true }).eq("user_id", ctx.user.id);
    await ctx.supabase.from("health_connections").update({ metrics_synced_at: null }).eq("user_id", ctx.user.id).eq("provider", "apple_health");
  }

  revalidatePath("/plan", "layout");
  revalidatePath("/dashboard");
  redirect("/plan");
}
