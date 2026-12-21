// Preloaded plans: the catalog, and turning a choice (plan, level, race date
// or start date, strength on/off) into an ordinary plan template.
import { addDays, daysBetween, mondayOf, weekdayIndex, type ISODate } from "@/lib/plan/dates";
import type { PlanTemplate, TemplatePhase, TemplateWeek, TemplateWorkout } from "../types";
import { swimTotal } from "@/lib/plan/swim";
import { loadCurve, type Level, type Units, type WeekCtx } from "./common";
import { TRIATHLON } from "./triathlon";
import { RUNNING } from "./running";
import { HYROX } from "./hyrox";
import { CROSSFIT } from "./crossfit";
import { CYCLING } from "./cycling";
import type { CatalogPlan } from "./types";

export type { CatalogPlan } from "./types";
export type { Level } from "./common";

export const CATALOG: CatalogPlan[] = [...TRIATHLON, ...RUNNING, ...CYCLING, HYROX, CROSSFIT];
export const getCatalogPlan = (key: string) => CATALOG.find((p) => p.key === key);
export const LEVELS: Level[] = ["beginner", "intermediate", "advanced"];
/** Tier names. The "beginner" key shows as Foundation: build the base and finish strong. */
export const LEVEL_LABEL: Record<Level, string> = { beginner: "Foundation", intermediate: "Intermediate", advanced: "Advanced" };
export const LEVEL_BLURB: Record<Level, string> = {
  beginner: "Build a solid base and finish strong",
  intermediate: "More structure and speed work",
  advanced: "Higher volume, more sessions, race to your best",
};

export type Choice = {
  level: Level;
  strength: boolean;
  units: Units;
  /** Race mode: the race date (the plan counts back from it). */
  raceDate?: ISODate;
  raceName?: string;
  /**
   * No race: week 1 starts on the Monday of this date; the goal event is the last Sunday.
   * With a race: start on this date instead of the full plan length before the race
   * (later drops the earliest weeks; earlier adds extra base weeks).
   */
  startDate?: ISODate;
  /** Taper weeks, race week included (1–3). Defaults to the plan's own. */
  taper?: number;
  today: ISODate;
};

export type Generated = {
  template: PlanTemplate;
  start: ISODate;        // first day with workouts
  weeks: number;         // weeks actually in the plan
  skipped: number;       // early weeks left out because the race is sooner than the full plan (or you start later)
  extra: number;         // base weeks added in front because you start earlier than the plan needs
};

/** The weeks of a plan, before dates. Race week only has sessions before race day. */
export const TAPER_CHOICES = [1, 2, 3] as const;
export const taperOf = (p: CatalogPlan, c: Pick<Choice, "taper">) =>
  c.taper && (TAPER_CHOICES as readonly number[]).includes(c.taper) ? Math.min(c.taper, p.weeks - 3) : p.taper;

/** Most extra base weeks added in front when you start earlier than the plan needs. */
export const MAX_EXTRA_WEEKS = 30;

export function planWeeks(p: CatalogPlan, c: Pick<Choice, "level" | "strength" | "units" | "taper">, raceDay = 6, raceName = p.raceName): TemplateWeek[] {
  const curve = loadCurve(p.weeks, taperOf(p, c), p.start[c.level]);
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

/**
 * The plan's weeks fitted to `total` weeks: too few leaves out the earliest,
 * too many repeats the opening base block in front. Numbered from 1.
 * `raceName` null means no race: the last workout is a goal event instead.
 */
export function fittedWeeks(p: CatalogPlan, c: Pick<Choice, "level" | "strength" | "units" | "taper">, total: number, raceDay: number, raceName: string | null): TemplateWeek[] {
  let weeks = planWeeks(p, c, raceDay, raceName ?? "Goal event");
  if (raceName === null) {
    const last = weeks[weeks.length - 1];
    last.workouts = last.workouts.map((w) => (w.title.startsWith("Race day:") ? { ...w, title: `Goal event: ${p.name} time trial or race` } : w));
  }
  const extra = total - weeks.length;
  if (extra > 0) {
    const block = weeks.slice(0, Math.max(1, Math.min(4, weeks.length - taperOf(p, c))));
    const lead = Array.from({ length: extra }, (_, i) => {
      const w = block[i % block.length];
      return { ...w, label: w.is_recovery ? "Lighter week" : "Base" };
    });
    weeks = [...lead, ...weeks];
  } else if (extra < 0) {
    weeks = weeks.slice(-extra);
  }
  return weeks.map((w, i) => ({ ...w, week: i + 1 }));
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

  // Race sooner than the full plan: leave out the earliest weeks and start now.
  const taper = taperOf(p, c);
  let start: ISODate = c.startDate ?? weekOne;
  let skipped = 0;
  let extra = 0;
  const thisMonday = mondayOf(c.today);
  // With a race, the first Monday you can train: your chosen start, never before this week.
  const firstMonday = race && c.startDate && mondayOf(c.startDate) > thisMonday ? mondayOf(c.startDate) : thisMonday;
  if (race && c.startDate && weekOne > firstMonday) {
    // Starting earlier than the plan needs: repeat its opening base block in front.
    extra = daysBetween(firstMonday, weekOne) / 7;
    if (extra > MAX_EXTRA_WEEKS) {
      return { error: `That start date is ${extra} weeks earlier than this plan needs. Pick a start within ${MAX_EXTRA_WEEKS} weeks of ${weekOne}.` };
    }
    weekOne = firstMonday;
  } else if (weekOne < firstMonday) {
    skipped = daysBetween(weekOne, firstMonday) / 7;
    if (p.weeks - skipped < taper + 3) {
      return { error: `That leaves only ${p.weeks - skipped} weeks before the race. This plan needs at least ${taper + 3}; pick an earlier start, a later race or a shorter plan.` };
    }
    weekOne = firstMonday;
  }
  const weeks = fittedWeeks(p, c, p.weeks + extra - skipped, raceDay, race?.name ?? null);
  if (race) start = c.startDate && c.startDate > weekOne ? c.startDate : weekOne;
  if (start < c.today) start = c.today;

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
  return { template, start, weeks: weeks.length, skipped, extra };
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
