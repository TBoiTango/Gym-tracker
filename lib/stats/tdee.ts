// Daily calorie estimate (TDEE): what you burn in a day, from your body
// details plus the movement and workouts you have logged. Pure functions.
import { addDays, type ISODate } from "@/lib/plan/dates";

export type Sex = "male" | "female";
export const KCAL_PER_KG = 7700;
export const TDEE_WINDOW_DAYS = 28;

/** Resting burn (Mifflin-St Jeor). */
export function bmr(p: { kg: number; cm: number; age: number; sex: Sex }): number {
  return 10 * p.kg + 6.25 * p.cm - 5 * p.age + (p.sex === "male" ? 5 : -161);
}

export type EnergyWorkout = { day: ISODate; type: string; seconds: number; kcal: number | null };

// Rough effort of each workout type (METs), used only when a workout has no calories recorded.
const MET: Record<string, number> = {
  run: 9.8, bike: 7.5, swim: 7, brick: 8.5, strength: 5, soccer: 7,
  walk: 3.5, hike: 6, mobility: 2.5, recovery: 2.5,
};
// Steps a workout already accounts for, per minute, so step calories don't count them twice.
const STEPS_PER_MIN: Record<string, number> = { run: 165, walk: 110, hike: 100, soccer: 90 };
const KCAL_PER_STEP_PER_KG = 0.00057; // about 0.04 kcal a step at 70 kg

export function workoutKcal(w: EnergyWorkout, kg: number): number {
  if (w.kcal != null && w.kcal > 0) return w.kcal;
  const met = MET[w.type] ?? 5;
  return Math.max(0, (met - 1) * kg * (w.seconds / 3600));
}

export type TdeeEstimate = {
  tdee: number;
  base: number;       // resting burn
  movement: number;   // daily movement outside workouts (or all active energy)
  workouts: number;   // workouts, averaged per day (0 when included in movement)
  digestion: number;  // about 10% of the total
  method: "active_energy" | "estimated";
  days: number;       // days of data used
  stepsMissing: boolean;
};

/**
 * Average daily burn over the last 28 full days (today is left out, it isn't over).
 * Prefers the active energy your phone or watch measured; otherwise estimates
 * it from steps and workouts.
 */
export function estimateTdee(input: {
  kg: number; base: number; today: ISODate;
  activeKcal: Map<ISODate, number>;
  steps: Map<ISODate, number>;
  workouts: EnergyWorkout[];
}): TdeeEstimate {
  const { kg, base, today } = input;
  const days: ISODate[] = [];
  for (let i = 1; i <= TDEE_WINDOW_DAYS; i++) days.push(addDays(today, -i));
  const inWindow = new Set(days);
  const total = (b: number, extra: number) => (b + extra) / 0.9;

  const active = days.map((d) => input.activeKcal.get(d)).filter((v): v is number => v != null);
  if (active.length >= 7) {
    const movement = active.reduce((a, b) => a + b, 0) / active.length;
    const tdee = total(base, movement);
    return { tdee, base, movement, workouts: 0, digestion: tdee - base - movement, method: "active_energy", days: active.length, stepsMissing: false };
  }

  const ws = input.workouts.filter((w) => inWindow.has(w.day));
  const workouts = ws.reduce((a, w) => a + workoutKcal(w, kg), 0) / days.length;
  const workoutSteps = new Map<ISODate, number>();
  for (const w of ws) workoutSteps.set(w.day, (workoutSteps.get(w.day) ?? 0) + (STEPS_PER_MIN[w.type] ?? 0) * (w.seconds / 60));
  const stepDays = days.filter((d) => input.steps.has(d));
  let movement: number;
  let stepsMissing = false;
  if (stepDays.length >= 7) {
    movement = stepDays.reduce((a, d) => a + Math.max(0, input.steps.get(d)! - (workoutSteps.get(d) ?? 0)) * KCAL_PER_STEP_PER_KG * kg, 0) / stepDays.length;
  } else {
    movement = base * 0.15; // light daily activity, assumed when no step counts are available
    stepsMissing = true;
  }
  const tdee = total(base, movement + workouts);
  return { tdee, base, movement, workouts, digestion: tdee - base - movement - workouts, method: "estimated", days: Math.max(stepDays.length, ws.length ? days.length : 0), stepsMissing };
}

export type CalorieTarget = {
  direction: "lose" | "gain" | "maintain";
  target: number;
  dailyChange: number;   // kcal a day below (negative) or above maintenance
  floored: boolean;      // raised to the safe minimum
  weeks: number | null;  // to reach the goal at this pace
  paceKg: number;        // pace actually used, after the safety cap
  capped: boolean;
};

/** Daily calories to move from your weight to your goal at a weekly pace. */
export function calorieTarget(p: { tdee: number; base: number; sex: Sex; kg: number; goalKg: number | null; paceKg: number }): CalorieTarget {
  const diff = p.goalKg == null ? 0 : p.goalKg - p.kg;
  if (Math.abs(diff) < 0.5) return { direction: "maintain", target: p.tdee, dailyChange: 0, floored: false, weeks: null, paceKg: 0, capped: false };
  const direction = diff < 0 ? "lose" : "gain";
  const maxPace = direction === "lose" ? p.kg * 0.01 : 0.5; // at most 1% of body weight a week down, 0.5 kg up
  const paceKg = Math.min(p.paceKg, maxPace);
  const dailyChange = ((direction === "lose" ? -1 : 1) * paceKg * KCAL_PER_KG) / 7;
  const floor = Math.max(p.base, p.sex === "female" ? 1200 : 1500);
  let target = p.tdee + dailyChange;
  const floored = direction === "lose" && target < floor;
  if (floored) target = floor;
  const realChange = target - p.tdee;
  const weeks = realChange === 0 ? null : Math.abs(diff) / ((Math.abs(realChange) * 7) / KCAL_PER_KG);
  return { direction, target, dailyChange: realChange, floored, weeks, paceKg, capped: paceKg < p.paceKg };
}

export const round10 = (n: number) => Math.round(n / 10) * 10;
