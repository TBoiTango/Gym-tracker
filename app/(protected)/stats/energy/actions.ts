"use server";

// Saves the details the daily calorie estimate needs. Private, never shared with groups.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { lbToKg } from "@/lib/units";

const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
const back = (q: string) => redirect(`/stats/energy?${q}`);

export async function saveEnergyDetails(fd: FormData) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const imperial = ctx.units === "imperial";

  // Height
  let cm: number | null;
  if (imperial) {
    const ft = num(fd.get("height_ft")), inch = num(fd.get("height_in"));
    cm = ft == null && inch == null ? null : ((ft ?? 0) * 12 + (inch ?? 0)) * 2.54;
  } else cm = num(fd.get("height_cm"));
  if (cm == null || Number.isNaN(cm) || cm < 100 || cm > 250) back("error=height");

  const year = num(fd.get("birth_year"));
  const thisYear = Number(ctx.today.slice(0, 4));
  if (year == null || Number.isNaN(year) || !Number.isInteger(year) || year < 1900 || year > Math.min(2020, thisYear - 13)) back("error=age");

  const sex = String(fd.get("sex") ?? "");
  if (sex !== "male" && sex !== "female") back("error=sex");

  const toKg = (v: number | null) => (v == null || Number.isNaN(v) ? v : imperial ? lbToKg(v) : v);
  const weight = toKg(num(fd.get("weight")));
  if (Number.isNaN(weight) || (weight != null && (weight < 25 || weight > 350))) back("error=weight");
  if (weight == null && fd.get("weight_required") === "1") back("error=weight");

  const goal = toKg(num(fd.get("goal")));
  if (Number.isNaN(goal) || (goal != null && (goal < 30 || goal > 300))) back("error=goal");

  const pace = num(fd.get("pace"));
  const paceKg = pace == null || Number.isNaN(pace) ? 0.5 : Math.min(1.5, Math.max(0.1, imperial ? lbToKg(pace) : pace));

  const update: Record<string, unknown> = {
    height_cm: Math.round(cm! * 10) / 10, birth_year: year, sex,
    weight_goal_kg: goal == null ? null : Math.round(goal * 100) / 100, weight_pace_kg: Math.round(paceKg * 1000) / 1000,
  };
  if (weight != null) {
    // Saved to the private weight log, which turns weight tracking on.
    const { error } = await ctx.supabase.from("health_daily").upsert(
      { user_id: ctx.user.id, day: ctx.today, metric: "weight_kg", value: Math.round(weight * 100) / 100, source: "manual", updated_at: new Date().toISOString() },
      { onConflict: "user_id,day,metric" },
    );
    if (error) back("error=weight");
    update.track_weight = true;
  }
  const { error } = await ctx.supabase.from("profiles").update(update).eq("user_id", ctx.user.id);
  if (error) back("error=save");
  revalidatePath("/stats/energy");
  revalidatePath("/health");
  back("saved=1");
}
