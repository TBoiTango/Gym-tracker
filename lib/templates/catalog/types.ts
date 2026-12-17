import type { TemplateWorkout } from "../types";
import type { Level, WeekCtx } from "./common";

/** One preloaded plan. Workouts are generated per week from its rules. */
export type CatalogPlan = {
  key: string;
  group: "Triathlon" | "Running" | "Hybrid" | "Cycling";
  name: string;
  raceName: string;              // default name for the race on the calendar
  distance: string;              // "1.5 km swim · 40 km bike · 10 km run"
  weeks: number;                 // full length
  taper: number;                 // taper weeks, race week included
  start: Record<Level, number>;  // week-1 load as a fraction of peak
  strengthOptional: boolean;     // false: strength is part of the sport (Hyrox)
  who: Record<Level, string>;    // who it's for, and what you should be able to do first
  week: (ctx: WeekCtx) => TemplateWorkout[];
  /** Race week sessions before race day (day indexes < raceDay; negative ones are dropped). */
  raceWeek: (raceDay: number, ctx: WeekCtx) => TemplateWorkout[];
  raceDay: (day: number, ctx: WeekCtx, raceName: string) => TemplateWorkout;
};
