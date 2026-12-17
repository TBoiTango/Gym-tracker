// Preloaded plans: the catalog, and turning a choice (plan, level, race date
// or start date, strength on/off) into an ordinary plan template.
import { addDays, daysBetween, mondayOf, weekdayIndex, type ISODate } from "@/lib/plan/dates";
import type { PlanTemplate, TemplatePhase, TemplateWeek, TemplateWorkout } from "../types";
import { swimTotal } from "@/lib/plan/swim";
import { loadCurve, type Level, type Units, type WeekCtx } from "./common";
import { TRIATHLON } from "./triathlon";
import { RUNNING } from "./running";
import { HYROX } from "./hyrox";
import type { CatalogPlan } from "./types";

export type { CatalogPlan } from "./types";
export type { Level } from "./common";

export const CATALOG: CatalogPlan[] = [...TRIATHLON, ...RUNNING, HYROX];
export const getCatalogPlan = (key: string) => CATALOG.find((p) => p.key === key);
export const LEVELS: Level[] = ["beginner", "intermediate"];
export const LEVEL_LABEL: Record<Level, string> = { beginner: "Beginner", intermediate: "Intermediate" };

export type Choice = {
  level: Level;
  strength: boolean;
  units: Units;
  /** Race mode: the race date (the plan counts back from it). */
  raceDate?: ISODate;
  raceName?: string;
  /** No race: week 1 starts on the Monday of this date; the goal event is the last Sunday. */
  startDate?: ISODate;
  today: ISODate;
};

export type Generated = {
  template: PlanTemplate;
  start: ISODate;        // first day with workouts
  weeks: number;         // weeks actually in the plan
  skipped: number;       // early weeks left out because the race is sooner than the full plan
};

/** The weeks of a plan, before dates. Race week only has sessions before race day. */
export function planWeeks(p: CatalogPlan, c: Pick<Choice, "level" | "strength" | "units">, raceDay = 6, raceName = p.raceName): TemplateWeek[] {
  const curve = loadCurve(p.weeks, p.taper, p.start[c.level]);
  return curve.map((pt, i) => {
    const ctx: WeekCtx = {
      week: i + 1, weeks: p.weeks, level: c.level, phase: pt.phase, f: pt.f, recovery: pt.recovery,
      strength: p.strengthOptional ? c.strength : true, units: c.units,
    };
    const workouts = pt.phase === "race"
      ? [...p.raceWeek(raceDay, ctx), p.raceDay(raceDay, ctx, raceName)]
      : p.week(ctx);
    return {
      week: i + 1,
      label: pt.phase === "race" ? "Race week" : pt.recovery ? "Lighter week" : PHASE_LABEL[pt.phase],
      is_recovery: pt.recovery,
      workouts: workouts.sort((a, b) => a.day - b.day),
    };
  });
}

const PHASE_LABEL = { base: "Base", build: "Build", peak: "Peak", taper: "Taper", race: "Race week" } as const;

/** Weekly training minutes: planned durations; estimates where there are none (swims 2¼ min/100 m, runs 10 min/mile). */
export function weekMinutes(w: TemplateWeek): number {
  return w.workouts.reduce((t, wo) => t + workoutMinutes(wo), 0);
}
export function workoutMinutes(wo: TemplateWorkout): number {
  if (wo.duration_min != null) return wo.duration_min;
  if (wo.steps?.kind === "swim") return Math.round(swimTotal(wo.steps.segments) / 100 * 2.25);
  if (wo.distance_m) return Math.round(wo.distance_m / 1609.344 * 10);
  return 0;
}

export function generate(p: CatalogPlan, c: Choice): Generated | { error: string } {
  let weekOne: ISODate;
  let raceDay = 6;
  let race: PlanTemplate["race"];
  if (c.raceDate) {
    if (daysBetween(c.today, c.raceDate) < 7) return { error: "Pick a race date at least a week away." };
    raceDay = weekdayIndex(c.raceDate);
    weekOne = addDays(mondayOf(c.raceDate), -(p.weeks - 1) * 7);
    race = { name: (c.raceName || p.raceName).slice(0, 80), date: c.raceDate, provisional: false };
  } else if (c.startDate) {
    weekOne = mondayOf(c.startDate);
  } else {
    return { error: "Pick a race date or a start date." };
  }

  let weeks = planWeeks(p, c, raceDay, race?.name ?? "Goal event");
  if (!race) {
    // No race: the last workout is a goal event / time trial.
    const last = weeks[weeks.length - 1];
    last.workouts = last.workouts.map((w) => (w.title.startsWith("Race day:") ? { ...w, title: `Goal event: ${p.name} time trial or race` } : w));
  }

  // Race sooner than the full plan: leave out the earliest weeks and start now.
  let start: ISODate = c.startDate ?? weekOne;
  let skipped = 0;
  const thisMonday = mondayOf(c.today);
  if (weekOne < thisMonday) {
    skipped = daysBetween(weekOne, thisMonday) / 7;
    if (p.weeks - skipped < p.taper + 3) {
      return { error: `That race is only ${p.weeks - skipped} weeks away. This plan needs at least ${p.taper + 3}; pick a later race or a shorter plan.` };
    }
    weeks = weeks.slice(skipped).map((w, i) => ({ ...w, week: i + 1 }));
    weekOne = thisMonday;
    start = c.today;
  } else if (start < c.today) {
    start = c.today;
  }

  const template: PlanTemplate = {
    key: `catalog:${p.key}:${c.level}`,
    name: `${p.name} · ${LEVEL_LABEL[c.level]}`.slice(0, 80),
    description: p.who[c.level],
    default_start_date: weekOne,
    race,
    weeks,
    phases: phases(weeks, weekOne),
    milestones: [],
  };
  return { template, start, weeks: weeks.length, skipped };
}

/** Consecutive weeks with the same label family become a phase, with their hour range. */
function phases(weeks: TemplateWeek[], weekOne: ISODate): TemplatePhase[] {
  const out: TemplatePhase[] = [];
  for (const w of weeks) {
    const name = w.label === "Lighter week" ? out[out.length - 1]?.name ?? "Base" : w.label === "Race week" ? "Taper" : w.label ?? "Training";
    const startD = addDays(weekOne, (w.week - 1) * 7);
    const endD = addDays(startD, 6);
    const hours = weekMinutes(w) / 60;
    const last = out[out.length - 1];
    if (last && last.name === name) {
      last.end_date = endD;
      last.hours_min = Math.min(last.hours_min!, round1(hours));
      last.hours_max = Math.max(last.hours_max!, round1(hours));
    } else {
      out.push({ name, start_date: startD, end_date: endD, hours_min: round1(hours), hours_max: round1(hours) });
    }
  }
  return out;
}
const round1 = (n: number) => Math.round(n * 2) / 2;

/** For the picker: sessions per week, weekly hours at start and peak, longest sessions at peak. */
export function summary(p: CatalogPlan, level: Level, strength = true) {
  const weeks = planWeeks(p, { level, strength, units: "imperial" });
  const train = weeks.filter((w) => w.label !== "Race week");
  const mins = train.map(weekMinutes);
  const peakIdx = mins.indexOf(Math.max(...mins));
  const peak = train[peakIdx];
  const longest = (d: string) => Math.max(0, ...peak.workouts.filter((w) => w.discipline === d || (d === "bike" && w.discipline === "brick")).map((w) => w.duration_min ?? 0));
  const longRunMiles = Math.max(0, ...peak.workouts.filter((w) => w.discipline === "run").map((w) => (w.distance_m ?? 0) / 1609.344));
  return {
    weeks: p.weeks,
    sessions: Math.round(train.reduce((t, w) => t + w.workouts.filter((x) => x.required).length, 0) / train.length),
    hoursStart: round1(mins[0] / 60),
    hoursPeak: round1(Math.max(...mins) / 60),
    longestBikeMin: longest("bike"),
    longestRunMin: longest("run"),
    longestRunMiles: Math.round(longRunMiles),
  };
}
