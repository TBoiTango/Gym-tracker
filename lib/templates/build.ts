// Turns a template into database rows for one athlete, anchored at a start date.
import { addDays, mondayOf, type ISODate } from "@/lib/plan/dates";
import type { PlanTemplate } from "./types";

export function buildPlanRows(t: PlanTemplate, startDate: ISODate) {
  // Week 1 begins on the Monday of the chosen start week.
  const weekOneMonday = mondayOf(startDate);

  const workouts = t.weeks.flatMap((w) =>
    w.workouts
      .map((wo, i) => ({ wo, i, date: addDays(weekOneMonday, (w.week - 1) * 7 + wo.day) }))
      // Workouts that would fall before the chosen start date are dropped, not squeezed in.
      .filter(({ date }) => date >= startDate)
      .map(({ wo, i, date }) => ({
        plan_week: w.week,
        scheduled_date: date,
        original_date: date,
        discipline: wo.discipline,
        title: wo.title,
        instructions: wo.instructions ?? null,
        duration_s: wo.duration_min != null ? wo.duration_min * 60 : null,
        distance_m: wo.distance_m ?? null,
        intensity: wo.intensity ?? null,
        environment: wo.environment ?? null,
        required: wo.required,
        steps: wo.steps ?? null,
        sort: i,
      }))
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
      week_number: w.week, label: w.label ?? null, is_recovery: !!w.is_recovery, notes: w.notes ?? null,
    })),
    phases: t.phases.map((p, i) => ({
      name: p.name, start_date: p.start_date, end_date: p.end_date,
      hours_min: p.hours_min ?? null, hours_max: p.hours_max ?? null, notes: p.notes ?? null, sort: i,
    })),
    milestones: t.milestones.map((m) => ({
      target_month: m.month, discipline: m.discipline, target_text: m.target_text,
      target_metres: m.target_metres ?? null, target_seconds: m.target_seconds ?? null,
    })),
    workouts,
  };
}
