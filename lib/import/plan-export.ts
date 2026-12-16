// Turn a stored plan back into a portable plan file (version 1), relative to
// its own start: weeks and weekdays, phases by week, milestones by month offset.
// Re-importing it with any start date rebuilds the same plan.
import { daysBetween, firstOfMonth, mondayOf, weekdayIndex, type ISODate } from "@/lib/plan/dates";
import type { PlanDiscipline, TemplateWeek, TemplateWorkout, WorkoutSteps } from "@/lib/templates/types";
import { PLAN_FORMAT, PLAN_VERSION } from "./plan-file";

export interface ExportPlanRow {
  name: string; start_date: ISODate; race_name: string | null; race_date: ISODate | null; race_date_provisional: boolean;
}
export interface ExportWorkoutRow {
  plan_week: number | null; scheduled_date: ISODate; discipline: string; title: string; instructions: string | null;
  duration_s: number | null; distance_m: number | null; intensity: string | null; environment: string | null;
  required: boolean; steps: unknown; sort: number;
}
export interface ExportWeekRow { week_number: number; label: string | null; is_recovery: boolean; notes: string | null }
export interface ExportPhaseRow { name: string; start_date: ISODate; end_date: ISODate; hours_min: number | null; hours_max: number | null; notes: string | null; sort: number }
export interface ExportMilestoneRow { target_month: ISODate; discipline: string; target_text: string; target_metres: number | null; target_seconds: number | null }

const weekOf = (weekOne: ISODate, d: ISODate) => Math.floor(daysBetween(weekOne, d) / 7) + 1;
const monthIndex = (d: ISODate) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;

export function buildPlanFile(
  plan: ExportPlanRow,
  workouts: ExportWorkoutRow[],
  weeks: ExportWeekRow[],
  phases: ExportPhaseRow[],
  milestones: ExportMilestoneRow[],
) {
  const weekOne = mondayOf(plan.start_date);
  const byWeek = new Map<number, TemplateWorkout[]>();
  const sorted = [...workouts].sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || a.sort - b.sort);
  for (const w of sorted) {
    // Where the workout sits now (after any moves) decides its week and day.
    const wk = weekOf(weekOne, w.scheduled_date);
    if (wk < 1 || wk > 104) continue;
    const out: TemplateWorkout = {
      day: weekdayIndex(w.scheduled_date),
      discipline: w.discipline as PlanDiscipline,
      title: w.title,
      required: w.required,
    };
    if (w.instructions) out.instructions = w.instructions;
    if (w.duration_s != null) out.duration_min = Math.round(w.duration_s / 60);
    if (w.distance_m != null) out.distance_m = Number(w.distance_m);
    if (w.intensity) out.intensity = w.intensity;
    if (w.environment) out.environment = w.environment as TemplateWorkout["environment"];
    if (w.steps) out.steps = w.steps as WorkoutSteps;
    byWeek.set(wk, [...(byWeek.get(wk) ?? []), out]);
  }
  const meta = new Map(weeks.map((w) => [w.week_number, w]));
  const weekNumbers = Array.from(new Set([...Array.from(byWeek.keys()), ...weeks.map((w) => w.week_number)])).sort((a, b) => a - b);
  const outWeeks: TemplateWeek[] = weekNumbers.map((n) => {
    const m = meta.get(n);
    const w: TemplateWeek = { week: n, workouts: byWeek.get(n) ?? [] };
    if (m?.label) w.label = m.label;
    if (m?.is_recovery) w.is_recovery = true;
    if (m?.notes) w.notes = m.notes;
    return w;
  });

  const startMonth = monthIndex(firstOfMonth(plan.start_date));
  return {
    $schema: "https://theworkout-buddy.vercel.app/schemas/workout-buddy-plan-v1.json",
    format: PLAN_FORMAT,
    version: PLAN_VERSION,
    name: plan.name,
    ...(plan.race_name && plan.race_date && {
      race: { name: plan.race_name, date: plan.race_date, provisional: plan.race_date_provisional },
    }),
    weeks: outWeeks,
    phases: [...phases].sort((a, b) => a.sort - b.sort).map((p) => ({
      name: p.name,
      start_week: Math.max(1, weekOf(weekOne, p.start_date)),
      end_week: Math.max(1, weekOf(weekOne, p.end_date)),
      ...(p.hours_min != null && { hours_min: Number(p.hours_min) }),
      ...(p.hours_max != null && { hours_max: Number(p.hours_max) }),
      ...(p.notes && { notes: p.notes }),
    })),
    milestones: milestones
      .map((m) => ({ m, offset: monthIndex(m.target_month) - startMonth }))
      .filter(({ offset }) => offset >= 0 && offset <= 36)
      .sort((a, b) => a.offset - b.offset)
      .map(({ m, offset }) => ({
        month_offset: offset,
        discipline: m.discipline,
        target_text: m.target_text,
        ...(m.target_metres != null && { target_metres: Number(m.target_metres) }),
        ...(m.target_seconds != null && { target_seconds: m.target_seconds }),
      })),
  };
}
