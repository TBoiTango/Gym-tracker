"use server";
// Goal create / edit / archive / delete. Each runs as the signed-in user under RLS.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { isValidISODate } from "@/lib/plan/dates";
import { goalUnit, repeatDates, toTarget, type Goal, type GoalMetric, type GoalPeriod, type GoalProgress, type GoalSport } from "@/lib/goals";
import { finishedProgress, loadDueGoals } from "@/lib/goals-server";
import { getContext } from "@/lib/plan/server";
import type { UnitSystem } from "@/lib/preferences";

const SPORTS: GoalSport[] = ["swim", "bike", "run", "strength", "any"];
const METRICS: GoalMetric[] = ["distance", "sessions", "duration"];
const PERIODS: GoalPeriod[] = ["week", "month", "year", "custom"];

async function auth() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

function done() {
  revalidatePath("/goals");
  revalidatePath("/dashboard");
  redirect("/goals");
}

type GoalFields = { title: string | null; sport: GoalSport; metric: GoalMetric; period: GoalPeriod; target: number; starts_on: string | null; ends_on: string | null };

// Reads and checks the goal form. On a bad value it redirects back with an error (to the edit form when back says so).
function parseGoal(formData: FormData, back: string): GoalFields {
  const err = (code: string) => redirect(`${back}${back.includes("?") ? "&" : "?"}error=${code}`);
  const sport = String(formData.get("sport")) as GoalSport;
  const metric = String(formData.get("metric")) as GoalMetric;
  const period = String(formData.get("period")) as GoalPeriod;
  const amount = Number(formData.get("amount"));
  const unit = String(formData.get("unit") ?? "");
  const title = String(formData.get("title") ?? "").trim().slice(0, 80) || null;
  if (!SPORTS.includes(sport) || !METRICS.includes(metric) || !PERIODS.includes(period)) err("invalid");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e6) err("amount");
  if (metric === "distance" && !["swim", "bike", "run"].includes(sport)) err("distance");

  const target = toTarget(metric, amount, unit);

  let starts_on: string | null = null, ends_on: string | null = null;
  if (period === "custom") {
    starts_on = String(formData.get("starts_on"));
    ends_on = String(formData.get("ends_on"));
    if (!isValidISODate(starts_on) || !isValidISODate(ends_on) || ends_on < starts_on) err("dates");
  }
  return { title, sport, metric, period, target, starts_on, ends_on };
}

export async function createGoal(formData: FormData) {
  const { supabase, user } = await auth();
  const fields = parseGoal(formData, "/goals");
  const { error } = await supabase.from("goals").insert({ user_id: user.id, ...fields });
  if (error) redirect("/goals?error=save");
  done();
}

export async function updateGoal(id: string, formData: FormData) {
  const { supabase, user } = await auth();
  const back = `/goals?edit=${encodeURIComponent(id)}`;
  const fields = parseGoal(formData, back);
  const { error } = await supabase.from("goals")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", user.id);
  if (error) redirect(`${back}&error=save`);
  done();
}

export async function archiveGoal(id: string) {
  const { supabase, user } = await auth();
  await supabase.from("goals").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id);
  done();
}

export async function restoreGoal(id: string) {
  const { supabase, user } = await auth();
  await supabase.from("goals").update({ status: "active", updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id);
  done();
}

export async function deleteGoal(id: string) {
  const { supabase, user } = await auth();
  await supabase.from("goals").delete().eq("id", id).eq("user_id", user.id);
  done();
}

// ── New week / month / year: ask again ──────────────────────────────────────
export type FinishedGoals = { today: string; units: UnitSystem; goals: { goal: Goal; p: GoalProgress }[] };

/** Goals whose time frame has finished and haven't been set again, with how they went. */
export async function getFinishedGoals(): Promise<FinishedGoals | null> {
  const ctx = await getContext();
  if (!ctx) return null;
  const { supabase, user, tz, today, units } = ctx;
  const due = await loadDueGoals(supabase, user.id, tz, today);
  if (!due.length) return null;
  return { today, units, goals: await finishedProgress(supabase, user.id, tz, today, due) };
}

/** What to do with one finished goal. `amount` is null when the target stays the same. */
export type GoalChoice = { id: string; repeat: boolean; amount: number | null };

/** Repeats goals for the new time frame (optionally with a new target) and archives the rest. */
export async function renewGoals(choices: GoalChoice[]): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx) return { error: "Sign in again to set your goals." };
  const { supabase, user, tz, today, units } = ctx;
  // Only touch goals still waiting on an answer, in case another device got there first.
  const due = new Map((await loadDueGoals(supabase, user.id, tz, today)).map((g) => [g.id, g]));
  const updated_at = new Date().toISOString();

  const updates: { id: string; fields: Record<string, unknown> }[] = [];
  for (const c of choices) {
    const g = due.get(c.id);
    if (!g) continue;
    if (!c.repeat) { updates.push({ id: g.id, fields: { status: "archived", updated_at } }); continue; }
    const target = c.amount === null ? g.target : toTarget(g.metric, c.amount, goalUnit(g, units));
    if (!Number.isFinite(target) || target <= 0 || (c.amount ?? 0) > 1e6) return { error: "Enter a target above zero." };
    updates.push({ id: g.id, fields: { target, updated_at, ...(g.period === "custom" ? repeatDates(g, today) : {}) } });
  }
  const results = await Promise.all(updates.map(({ id, fields }) =>
    supabase.from("goals").update(fields).eq("id", id).eq("user_id", user.id)));
  revalidatePath("/goals");
  revalidatePath("/dashboard");
  return results.some((r) => r.error) ? { error: "Couldn't save your goals. Try again." } : {};
}
