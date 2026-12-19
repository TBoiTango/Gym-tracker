"use server";
// Goal create / edit / archive / delete. Each runs as the signed-in user under RLS.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { isValidISODate } from "@/lib/plan/dates";
import { toMetres, type GoalMetric, type GoalPeriod, type GoalSport } from "@/lib/goals";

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

  let target = amount;
  if (metric === "distance") target = toMetres(amount, unit);
  if (metric === "duration") target = Math.round(amount * 3600); // entered in hours
  if (metric === "sessions") target = Math.round(amount);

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
