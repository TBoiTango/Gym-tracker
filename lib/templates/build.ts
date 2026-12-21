// Turns a template into database rows for one athlete, anchored at a start date.
import { addDays, mondayOf, type ISODate } from "@/lib/plan/dates";
import { titleCase } from "@/lib/text";
import type { PlanTemplate, TemplateWorkout } from "./types";

/** One template workout as a planned_workouts row. `sort` is its place in the template week. */
export function workoutRow(wo: TemplateWorkout, sort: number, week: number, date: ISODate, tc: (s: string) => string = titleCase) {
  return {
    plan_week: week,
    scheduled_date: date,
    original_date: date,
    discipline: wo.discipline,
    title: tc(wo.title),
    instructions: wo.instructions ?? null,
    duration_s: wo.duration_min != null ? wo.duration_min * 60 : null,
    distance_m: wo.distance_m ?? null,
    intensity: wo.intensity ?? null,
    environment: wo.environment ?? null,
    required: wo.required,
    steps: wo.steps ?? null,
    sort,
  };
}
export type WorkoutInsert = ReturnType<typeof workoutRow>;

/**
 * Workout names, week labels and phase names from built-in templates are put
 * in Title Case. A plan file the athlete imports keeps its own wording
 * (pass { titleCase: false }).
 */
export function buildPlanRows(t: PlanTemplate, startDate: ISODate, opts: { titleCase?: boolean } = {}) {
  const tc = opts.titleCase === false ? (s: string) => s : titleCase;
  // Week 1 begins on the Monday of the chosen start week.
  const weekOneMonday = mondayOf(startDate);

  const workouts = t.weeks.flatMap((w) =>
    w.workouts
      .map((wo, i) => ({ wo, i, date: addDays(weekOneMonday, (w.week - 1) * 7 + wo.day) }))
      // Workouts that would fall before the chosen start date are dropped, not squeezed in.
      .filter(({ date }) => date >= startDate)
      .map(({ wo, i, date }) => workoutRow(wo, i, w.week, date, tc))
  );

  return {
    plan: {
      name: t.name,
      template_key: t.key,
      start_date: startDate,
      race_name: t.race?.name ?? null,
      race_date: t.race?.date ?? null,
      race_date_provisional: t.race?.provisional ?? false,
    },
    weeks: t.weeks.map((w) => ({
      week_number: w.week, label: w.label ? tc(w.label) : null, is_recovery: !!w.is_recovery, notes: w.notes ?? null,
    })),
    phases: t.phases.map((p, i) => ({
      name: tc(p.name), start_date: p.start_date, end_date: p.end_date,
      hours_min: p.hours_min ?? null, hours_max: p.hours_max ?? null, notes: p.notes ?? null, sort: i,
    })),
    milestones: t.milestones.map((m) => ({
      target_month: m.month, discipline: m.discipline, target_text: m.target_text,
      target_metres: m.target_metres ?? null, target_seconds: m.target_seconds ?? null,
    })),
    workouts,
  };
}

/**
 * The weeks a template has beyond the ones a plan already has (used when a
 * template grows after the plan was made). New weeks continue on from the
 * Monday of the plan's last week, so a plan that was shifted stays shifted.
 */
export function extendPlanRows(t: PlanTemplate, haveWeeks: number, lastWeekMonday: ISODate) {
  const pseudoStart = addDays(mondayOf(lastWeekMonday), -(haveWeeks - 1) * 7);
  const all = buildPlanRows(t, pseudoStart);
  return {
    weeks: all.weeks.filter((w) => w.week_number > haveWeeks),
    workouts: all.workouts.filter((w) => w.plan_week > haveWeeks),
  };
}
