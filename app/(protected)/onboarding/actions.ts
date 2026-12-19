"use server";
// Saves the onboarding answers to the athlete's profile, then sends them on:
// training for an event → the plan picker for that kind of event (race date
// carried over); not right now → Home.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { NEXT_COOKIE, isInvitePath } from "@/lib/next-path";
import { hasActivePlan } from "@/lib/plan/create";
import { isValidISODate, todayIn } from "@/lib/plan/dates";
import { EVENTS, INTERESTS, sportsFor, type EventKind, type Interest } from "./options";

export interface OnboardingInput {
  name: string;
  units: "imperial" | "metric";
  timezone: string | null;
  goal: "event" | "general";
  event: EventKind | null;
  eventDate: string | null;   // YYYY-MM-DD, optional
  interests: Interest[];      // what they enjoy (general fitness), or extras alongside the event
  poolLength: "25y" | "25m" | "50m" | null;
  strengthGoal: "strength" | "hypertrophy" | "endurance";
  strengthPerWeek: number;
  availableDays: number[];
  sessionMinutes: number;
}

export async function completeOnboarding(input: OnboardingInput) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const name = String(input.name ?? "").trim().slice(0, 60);
  if (!name) return { error: "Please enter your name." };

  const goal = input.goal === "event" ? "event" : "general";
  const event = goal === "event" && EVENTS.some((e) => e.key === input.event) ? input.event : null;
  if (goal === "event" && !event) return { error: "Pick the kind of event you're training for." };
  const interests = INTERESTS.map((i) => i.key).filter((k) => input.interests?.includes(k));
  if (goal === "general" && !interests.length) return { error: "Pick at least one kind of workout you enjoy." };
  const sports = sportsFor(event, interests);

  let tz: string | null = null;
  try { if (input.timezone) { new Intl.DateTimeFormat("en-US", { timeZone: input.timezone }); tz = input.timezone; } } catch { tz = null; }
  const today = todayIn(tz ?? "UTC");
  const eventDate = event && input.eventDate && isValidISODate(input.eventDate) && input.eventDate > today ? input.eventDate : null;

  const days = Array.from(new Set((input.availableDays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort();
  const minutes = [30, 45, 60, 90].includes(input.sessionMinutes) ? input.sessionMinutes : 60;
  const lifts = sports.includes("strength");
  const endurance = sports.some((s) => ["swim", "bike", "run", "row", "hyrox"].includes(s));

  // Required by the strength builder; no longer asked, so keep what's saved.
  const { data: existing } = await supabase.from("profiles").select("experience_level").eq("user_id", user.id).maybeSingle();

  const row = {
    user_id: user.id,
    experience_level: (existing?.experience_level as string | null) ?? "intermediate",
    name,
    unit_system: input.units === "metric" ? "metric" : "imperial",
    timezone: tz,
    sports,
    pool_length: sports.includes("swim") && ["25y", "25m", "50m"].includes(input.poolLength ?? "") ? input.poolLength : null,
    strength_per_week: lifts ? Math.max(0, Math.min(7, Math.round(input.strengthPerWeek || 0))) : 0,
    available_days: days,
    workout_duration: minutes,
    // Fields the strength workout builder reads. No self-rating is asked for.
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
  if (event) {
    // Already on a plan (e.g. redoing onboarding from Settings): show it instead.
    if (await hasActivePlan(supabase, user.id)) redirect("/plan");
    const group = EVENTS.find((e) => e.key === event)!.group;
    if (!group) redirect("/plan");
    redirect(`/plan/choose?group=${group}${eventDate ? `&race_date=${eventDate}` : ""}`);
  }
  // No event, but they picked HYROX or CrossFit: offer Just Hybrid (unless already on a plan).
  const hybrid = interests.includes("hyrox") ? "hyrox" : interests.includes("crossfit") ? "crossfit" : null;
  if (hybrid && !(await hasActivePlan(supabase, user.id))) redirect(`/plan/choose/hybrid?style=${hybrid}`);
  redirect("/dashboard");
}
