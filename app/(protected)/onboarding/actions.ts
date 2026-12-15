"use server";
// Saves the new onboarding answers to the athlete's profile.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { NEXT_COOKIE, isInvitePath } from "@/lib/next-path";

export interface OnboardingInput {
  name: string;
  units: "imperial" | "metric";
  timezone: string | null;
  sports: ("swim" | "bike" | "run" | "strength")[];
  experience: Partial<Record<"swim" | "bike" | "run" | "strength", "new" | "some" | "experienced">>;
  poolLength: "25y" | "25m" | "50m" | null;
  strengthGoal: "strength" | "hypertrophy" | "endurance";
  strengthPerWeek: number;
  availableDays: number[];
  sessionMinutes: number;
  next: "plan" | "home" | "gym";
}

const SPORTS = ["swim", "bike", "run", "strength"] as const;
const LEVELS = ["new", "some", "experienced"] as const;
const LIFT_LEVEL = { new: "beginner", some: "intermediate", experienced: "advanced" } as const;

export async function completeOnboarding(input: OnboardingInput) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const name = String(input.name ?? "").trim().slice(0, 60);
  if (!name) return { error: "Please enter your name." };
  const sports = SPORTS.filter((s) => input.sports?.includes(s));
  if (!sports.length) return { error: "Pick at least one thing you train." };

  const experience: Record<string, string> = {};
  for (const s of sports) {
    const v = input.experience?.[s];
    experience[s] = LEVELS.includes(v as (typeof LEVELS)[number]) ? (v as string) : "some";
  }
  const days = Array.from(new Set((input.availableDays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort();
  const minutes = [30, 45, 60, 90].includes(input.sessionMinutes) ? input.sessionMinutes : 60;
  const lifts = sports.includes("strength");
  const endurance = sports.some((s) => s !== "strength");
  let tz: string | null = null;
  try { if (input.timezone) { new Intl.DateTimeFormat("en-US", { timeZone: input.timezone }); tz = input.timezone; } } catch { tz = null; }

  const row = {
    user_id: user.id,
    name,
    unit_system: input.units === "metric" ? "metric" : "imperial",
    timezone: tz,
    sports,
    experience_by_sport: experience,
    pool_length: sports.includes("swim") && ["25y", "25m", "50m"].includes(input.poolLength ?? "") ? input.poolLength : null,
    strength_per_week: lifts ? Math.max(0, Math.min(7, Math.round(input.strengthPerWeek || 0))) : 0,
    available_days: days,
    workout_duration: minutes,
    // Fields the existing AI strength builder reads.
    experience_level: LIFT_LEVEL[(experience.strength ?? experience[sports[0]]) as keyof typeof LIFT_LEVEL] ?? "intermediate",
    goal: lifts && ["strength", "hypertrophy", "endurance"].includes(input.strengthGoal) ? input.strengthGoal : "endurance",
    include_cardio: endurance,
    workout_style: lifts ? "no_split" : "cardio_only",
    onboarded_at: new Date().toISOString(),
  };

  const { error } = await supabase.from("profiles").upsert(row, { onConflict: "user_id" });
  if (error) return { error: "Couldn't save your profile. Try again." };

  revalidatePath("/", "layout");
  // Signed up from a group invite: go back to it first.
  let invite: string | undefined;
  try { invite = decodeURIComponent(cookies().get(NEXT_COOKIE)?.value ?? ""); } catch { invite = undefined; }
  if (isInvitePath(invite)) {
    cookies().delete(NEXT_COOKIE);
    redirect(invite);
  }
  if (input.next === "plan") redirect("/plan");
  if (input.next === "gym") redirect("/setup/gym?next=/dashboard");
  redirect("/dashboard");
}
