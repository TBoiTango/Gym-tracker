// Fitness, fatigue and form from training load.
//
// Each workout gets a load: hours × intensity² × 100, so an hour flat out at
// threshold is about 100. Intensity comes from, in order:
//   1. average heart rate, against max heart rate (yours, or the highest a
//      device has recorded) and resting heart rate when Apple Health has it;
//   2. the effort rating (RPE) you gave the workout;
//   3. otherwise a typical intensity for that kind of workout. The page says
//      how many workouts were estimated this way.
// Fitness is the 42-day average of daily load, fatigue the 7-day average
// (both exponentially weighted), and form is fitness minus fatigue.
import { addDays, type ISODate } from "@/lib/plan/dates";

export type LoadSource = "hr" | "rpe" | "time";
export type LoadInput = { type: string; seconds: number | null; avgHr: number | null; rpe: number | null };
export type HrRef = { max: number; rest: number | null };

const TYPICAL: Record<string, number> = {
  swim: 0.75, bike: 0.75, run: 0.75, brick: 0.78, strength: 0.65, soccer: 0.8,
  walk: 0.55, hike: 0.6, mobility: 0.45, recovery: 0.45,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Intensity relative to threshold (1.0 ≈ the hardest pace you could hold for an hour). */
export function intensity(a: LoadInput, hr: HrRef | null): { value: number; source: LoadSource } {
  if (a.avgHr != null && hr && a.avgHr > 0) {
    // Heart-rate reserve; without a resting HR, assume rest is about 40% of max.
    const reserve = hr.rest != null && hr.max > hr.rest
      ? (a.avgHr - hr.rest) / (hr.max - hr.rest)
      : (a.avgHr / hr.max - 0.4) / 0.6;
    return { value: clamp(reserve / 0.85, 0.3, 1.2), source: "hr" };
  }
  if (a.rpe != null && a.rpe >= 1 && a.rpe <= 10) return { value: 0.45 + (a.rpe - 1) * (0.6 / 9), source: "rpe" };
  return { value: TYPICAL[a.type] ?? 0.7, source: "time" };
}

export function activityLoad(a: LoadInput, hr: HrRef | null): { load: number; source: LoadSource } | null {
  if (!a.seconds || a.seconds <= 0) return null;
  const i = intensity(a, hr);
  return { load: (a.seconds / 3600) * i.value * i.value * 100, source: i.source };
}

export type LoadPoint = { day: ISODate; fitness: number; fatigue: number; form: number };

/** Daily fitness, fatigue and form from `from` to `to`, starting from zero at `from`. */
export function loadSeries(daily: Map<ISODate, number>, from: ISODate, to: ISODate): LoadPoint[] {
  const out: LoadPoint[] = [];
  let fit = 0, fat = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const l = daily.get(d) ?? 0;
    fit += (l - fit) / 42;
    fat += (l - fat) / 7;
    out.push({ day: d, fitness: fit, fatigue: fat, form: fit - fat });
  }
  return out;
}

export type FormState = { key: "fresh" | "balanced" | "building" | "strained"; label: string; note: string };

/**
 * A plain reading of form. `hrvLowPct` is how far the 7-day HRV average sits
 * below the 30-day normal (positive = lower), and `restHrUp` how many bpm
 * resting HR is above normal; either strengthens the warning when fatigue is high.
 */
export function formState(form: number, recovery: { hrvLowPct: number | null; restHrUp: number | null } = { hrvLowPct: null, restHrUp: null }): FormState {
  const strained = (recovery.hrvLowPct != null && recovery.hrvLowPct >= 10) || (recovery.restHrUp != null && recovery.restHrUp >= 5);
  const signs = [
    recovery.hrvLowPct != null && recovery.hrvLowPct >= 10 ? "HRV is below your normal" : null,
    recovery.restHrUp != null && recovery.restHrUp >= 5 ? "resting heart rate is above your normal" : null,
  ].filter(Boolean).join(" and ");
  if (form < -30 || (form < -10 && strained)) {
    return {
      key: "strained", label: "Strained",
      note: `Fatigue is high compared with your fitness${signs ? `, and your ${signs}` : ""}. Consider an easier day or extra sleep.`,
    };
  }
  if (form < -10) return { key: "building", label: "Building", note: "You're carrying fatigue from recent training. That's normal in a build week; recovery days turn it into fitness." };
  if (form <= 5) return { key: "balanced", label: "Balanced", note: "Training and recovery are in balance." };
  return { key: "fresh", label: "Fresh", note: "Well rested. A good time for a hard session or a race." };
}
