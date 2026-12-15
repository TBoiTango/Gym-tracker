"use server";
// Goal create / archive / delete. Each runs as the signed-in user under RLS.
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

export async function createGoal(formData: FormData) {
  const { supabase, user } = await auth();
  const sport = String(formData.get("sport")) as GoalSport;
  const metric = String(formData.get("metric")) as GoalMetric;
  const period = String(formData.get("period")) as GoalPeriod;
  const amount = Number(formData.get("amount"));
  const unit = String(formData.get("unit") ?? "");
  const title = String(formData.get("title") ?? "").trim().slice(0, 80) || null;
  if (!SPORTS.includes(sport) || !METRICS.includes(metric) || !PERIODS.includes(period)) redirect("/goals?error=invalid");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e6) redirect("/goals?error=amount");
  if (metric === "distance" && !["swim", "bike", "run"].includes(sport)) redirect("/goals?error=distance");

  let target = amount;
  if (metric === "distance") target = toMetres(amount, unit);
  if (metric === "duration") target = Math.round(amount * 3600); // entered in hours
  if (metric === "sessions") target = Math.round(amount);

  let starts_on: string | null = null, ends_on: string | null = null;
  if (period === "custom") {
    starts_on = String(formData.get("starts_on"));
    ends_on = String(formData.get("ends_on"));
    if (!isValidISODate(starts_on) || !isValidISODate(ends_on) || ends_on < starts_on) redirect("/goals?error=dates");
  }

  const { error } = await supabase.from("goals").insert({ user_id: user.id, title, sport, metric, period, target, starts_on, ends_on });
  if (error) redirect("/goals?error=save");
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
