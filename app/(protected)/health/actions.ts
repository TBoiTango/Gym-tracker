"use server";

// Weight tracking — opt-in, private, never shared with groups.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { isValidISODate } from "@/lib/plan/dates";
import { lbToKg } from "@/lib/units";
import { METRIC_INFO, WEIGHT_METRICS } from "@/lib/health/metrics";

const done = (msg: string, to = "/health") => {
  revalidatePath("/health");
  revalidatePath("/dashboard");
  revalidatePath("/settings");
  redirect(`${to}?saved=${msg}#weight`);
};

const toKg = (raw: FormDataEntryValue | null, unit: string): number | null => {
  const n = Number(String(raw ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  const kg = unit === "lb" ? lbToKg(n) : n;
  return kg >= 25 && kg <= 350 ? Math.round(kg * 100) / 100 : null;
};

/** Turn weight tracking on or off, and set an optional goal. Turning it off keeps past entries (delete them separately). */
export async function setWeightTracking(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const on = fd.get("track_weight") === "on";
  const unit = ctx.units === "imperial" ? "lb" : "kg";
  const goalRaw = String(fd.get("goal") ?? "").trim();
  const goal = goalRaw ? toKg(goalRaw, unit) : null;
  if (goalRaw && goal == null) redirect("/health?error=goal#weight");
  await ctx.supabase.from("profiles").update({ track_weight: on, weight_goal_kg: on ? goal : null }).eq("user_id", ctx.user.id);
  // Read weight again from Apple Health on the next sync.
  if (on) await ctx.supabase.from("health_connections").update({ metrics_synced_at: null }).eq("user_id", ctx.user.id).eq("provider", "apple_health");
  done(on ? "weight-on" : "weight-off", String(fd.get("back") ?? "") === "settings" ? "/settings" : "/health");
}

/** Log a weight by hand (replaces anything already recorded that day). */
export async function logWeight(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const day = String(fd.get("day") ?? "");
  const kg = toKg(fd.get("weight"), ctx.units === "imperial" ? "lb" : "kg");
  if (!isValidISODate(day) || day > ctx.today || kg == null) redirect("/health?error=weight#weight");
  const { error } = await ctx.supabase.from("health_daily").upsert(
    { user_id: ctx.user.id, day, metric: "weight_kg", value: kg, source: "manual", updated_at: new Date().toISOString() },
    { onConflict: "user_id,day,metric" },
  );
  if (error) redirect("/health?error=weight#weight");
  done("weight");
}

/** Remove one day's weight entry. */
export async function deleteWeightDay(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const day = String(fd.get("day") ?? "");
  if (!isValidISODate(day)) redirect("/health#weight");
  await ctx.supabase.from("health_daily").delete().eq("user_id", ctx.user.id).eq("day", day).in("metric", WEIGHT_METRICS);
  done("weight-deleted");
}

/** Delete every weight and body-fat entry, and stop tracking. */
export async function deleteAllWeight() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  await ctx.supabase.from("health_daily").delete().eq("user_id", ctx.user.id).in("metric", WEIGHT_METRICS);
  await ctx.supabase.from("profiles").update({ track_weight: false, weight_goal_kg: null }).eq("user_id", ctx.user.id);
  done("weight-cleared");
}

// VO₂ max and HRV typed in from a watch app that doesn't share them with Apple Health (Garmin, Oura).
const MANUAL_METRICS = ["vo2max", "hrv"] as const;
type ManualMetric = (typeof MANUAL_METRICS)[number];
const isManualMetric = (m: string): m is ManualMetric => (MANUAL_METRICS as readonly string[]).includes(m);

/** Log a VO₂ max or HRV value by hand (replaces anything recorded for that day). */
export async function logMetric(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const metric = String(fd.get("metric") ?? "");
  if (!isManualMetric(metric)) redirect("/health");
  const day = String(fd.get("day") ?? "");
  const value = Number(String(fd.get("value") ?? "").replace(",", "."));
  const [min, max] = METRIC_INFO[metric].range;
  if (!isValidISODate(day) || day > ctx.today || !Number.isFinite(value) || value < min || value > max) {
    redirect(`/health?error=${metric}#${metric}`);
  }
  const { error } = await ctx.supabase.from("health_daily").upsert(
    { user_id: ctx.user.id, day, metric, value: Math.round(value * 10) / 10, source: "manual", updated_at: new Date().toISOString() },
    { onConflict: "user_id,day,metric" },
  );
  if (error) redirect(`/health?error=${metric}#${metric}`);
  revalidatePath("/health");
  revalidatePath("/dashboard");
  redirect(`/health?saved=${metric}#${metric}`);
}

/** Remove one value you entered yourself. */
export async function deleteMetricDay(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const metric = String(fd.get("metric") ?? "");
  const day = String(fd.get("day") ?? "");
  if (!isManualMetric(metric) || !isValidISODate(day)) redirect("/health");
  await ctx.supabase.from("health_daily").delete().eq("user_id", ctx.user.id).eq("day", day).eq("metric", metric).eq("source", "manual");
  revalidatePath("/health");
  redirect(`/health?saved=${metric}-deleted#${metric}`);
}
