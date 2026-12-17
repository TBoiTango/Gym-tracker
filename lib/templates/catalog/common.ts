// Building blocks shared by the preloaded plans: the week-by-week load curve
// and small factories for each kind of session. Plans are generated from
// these rules rather than typed out day by day, so every plan follows the same
// principles: gradual build, a lighter week every fourth week, a taper into
// race day. Everything ends up as an ordinary, fully editable plan.
import type { Exercise } from "@/types";
import { buildSwimSets } from "@/lib/plan/swim";
import { M_PER_MILE } from "@/lib/units";
import type { TemplateWorkout } from "../types";

// "beginner" is the stored key for the Foundation tier (kept so saved plan keys still resolve).
export type Level = "beginner" | "intermediate" | "advanced";
export type Phase = "base" | "build" | "peak" | "taper" | "race";
export type Units = "imperial" | "metric";

/** Everything a plan needs to lay out one week. */
export type WeekCtx = {
  week: number;          // 1-based, in the full plan
  weeks: number;         // full plan length
  level: Level;
  phase: Phase;
  f: number;             // load as a fraction of peak (0–1)
  recovery: boolean;     // the lighter week of a block
  strength: boolean;     // athlete chose to include strength
  units: Units;
};

/**
 * Load for each week as a fraction of peak. Linear build from `start` to 1.0
 * at the last build week, every fourth week 30% lighter, then the taper.
 */
export function loadCurve(weeks: number, taper: number, start: number): { f: number; recovery: boolean; phase: Phase }[] {
  const build = weeks - taper;
  const taperF = taper === 1 ? [0.5] : taper === 2 ? [0.7, 0.45] : [0.75, 0.6, 0.4];
  const baseEnd = Math.max(1, Math.round(build * 0.45));
  const out: { f: number; recovery: boolean; phase: Phase }[] = [];
  for (let w = 1; w <= weeks; w++) {
    if (w > build) {
      out.push({ f: taperF[w - build - 1], recovery: false, phase: w === weeks ? "race" : "taper" });
      continue;
    }
    const linear = build === 1 ? 1 : start + (1 - start) * ((w - 1) / (build - 1));
    const recovery = w % 4 === 0 && w < build - 1;
    const phase: Phase = w <= baseEnd ? "base" : w <= build - 2 ? "build" : "peak";
    out.push({ f: recovery ? linear * 0.7 : linear, recovery, phase });
  }
  return out;
}

// ── Rounding ────────────────────────────────────────────────────────────────

/** Minutes, rounded to 5 (at least `min`). */
export const mins = (peak: number, f: number, min = 15) => Math.max(min, Math.round((peak * f) / 5) * 5);
/** Pool metres, rounded to 100 (at least 300). */
export const swimM = (peak: number, f: number) => Math.max(300, Math.round((peak * f) / 100) * 100);
/** A run distance from a peak in miles, rounded to whole miles or kilometres. */
export function runDist(peakMiles: number, f: number, units: Units, min = 2): number {
  const metres = peakMiles * M_PER_MILE * f;
  if (units === "imperial") return Math.max(min, Math.round(metres / M_PER_MILE)) * M_PER_MILE;
  return Math.max(Math.round(min * 1.6), Math.round(metres / 1000)) * 1000;
}
/** A count that grows with load, between lo and hi. */
export const reps = (lo: number, hi: number, f: number) => Math.max(lo, Math.min(hi, Math.round(lo + (hi - lo) * f)));

// ── Session factories ──────────────────────────────────────────────────────

type Opt = { title?: string; intensity?: string; instructions?: string; required?: boolean };

export function swim(day: number, metres: number, kind: "endurance" | "technique", o: Opt = {}): TemplateWorkout {
  return {
    day, discipline: "swim", environment: "pool", required: o.required ?? true,
    title: o.title ?? (kind === "technique" ? "Technique swim" : "Endurance swim"),
    intensity: o.intensity ?? (kind === "technique" ? "Easy, focus on form" : "Steady, RPE 4–5"),
    instructions: o.instructions,
    steps: { kind: "swim", segments: buildSwimSets(metres, kind) },
  };
}

export function bike(day: number, minutes: number, o: Opt = {}): TemplateWorkout {
  return {
    day, discipline: "bike", duration_min: minutes, required: o.required ?? true,
    title: o.title ?? "Easy ride", intensity: o.intensity ?? "Easy aerobic, RPE 3–4", instructions: o.instructions,
  };
}

export function run(day: number, minutes: number | null, metres: number | null, o: Opt = {}): TemplateWorkout {
  return {
    day, discipline: "run", required: o.required ?? true,
    ...(minutes != null ? { duration_min: minutes } : {}), ...(metres != null ? { distance_m: Math.round(metres) } : {}),
    title: o.title ?? "Easy run", intensity: o.intensity ?? "Conversational, RPE 3–4", instructions: o.instructions,
  };
}

export function brick(day: number, bikeMin: number, runMin: number, o: Opt = {}): TemplateWorkout {
  return {
    day, discipline: "brick", duration_min: bikeMin + runMin, required: o.required ?? true,
    title: o.title ?? "Brick: ride then run",
    intensity: o.intensity ?? "Ride steady, run off the bike at race effort for the first minutes, then settle",
    instructions: o.instructions ?? `Ride ${bikeMin} min, change quickly, run ${runMin} min. Practise your transition and race nutrition.`,
    steps: { kind: "brick", legs: [{ type: "bike", duration_s: bikeMin * 60 }, { type: "run", duration_s: runMin * 60 }] },
  };
}

/** A HYROX session (stations, compromised running, race day). */
export function hyrox(day: number, minutes: number | null, title: string, o: Opt = {}): TemplateWorkout {
  return { ...other(day, minutes, title, o), discipline: "hyrox" };
}
/** A CrossFit-style session: strength, a metcon, gymnastics skill. */
export function crossfit(day: number, minutes: number | null, title: string, o: Opt = {}): TemplateWorkout {
  return { ...other(day, minutes, title, o), discipline: "crossfit" };
}

export function other(day: number, minutes: number | null, title: string, o: Opt = {}): TemplateWorkout {
  return {
    day, discipline: "other", required: o.required ?? true, title,
    ...(minutes != null ? { duration_min: minutes } : {}), intensity: o.intensity, instructions: o.instructions,
  };
}

// ── Strength ────────────────────────────────────────────────────────────────

const ex = (name: string, sets: number, rep_range: string, rest_seconds: number, coaching_note: string): Exercise =>
  ({ name, sets, rep_range, rest_seconds, coaching_note });
const RIR = "Leave 2–3 reps in reserve; this supports your training, it shouldn't wreck it.";

/** Lower body and core: the strength that protects runners and cyclists. */
export const ENDURANCE_A: Exercise[] = [
  ex("Goblet Squat", 3, "8-10", 90, RIR),
  ex("Romanian Deadlift", 3, "8-10", 90, RIR),
  ex("Bulgarian Split Squat", 2, "8 per leg", 75, RIR),
  ex("Single-Leg Calf Raise", 3, "12-15 per leg", 60, "Slow on the way down."),
  ex("Side Plank", 2, "30-45 sec per side", 45, "Hold a straight line."),
];
/** Upper body, posterior chain and core: posture for long rides and swims. */
export const ENDURANCE_B: Exercise[] = [
  ex("Push-Ups", 3, "8-15", 75, RIR),
  ex("Dumbbell Row", 3, "10 per arm", 75, RIR),
  ex("Glute Bridge", 3, "12-15", 60, "Pause for a second at the top."),
  ex("Band Pull-Apart", 3, "15-20", 45, "Shoulder health for swimming."),
  ex("Dead Bug", 3, "8 per side", 45, "Lower back stays flat on the floor."),
];

export function strength(day: number, which: "A" | "B", ctx: Pick<WeekCtx, "recovery" | "phase">, list?: Exercise[], focus?: string): TemplateWorkout {
  const base = list ?? (which === "A" ? ENDURANCE_A : ENDURANCE_B);
  const light = ctx.recovery || ctx.phase === "taper" || ctx.phase === "race";
  return {
    day, discipline: "strength", required: true,
    title: which === "A" ? "Strength A" : "Strength B",
    duration_min: light ? 25 : 40,
    intensity: light ? "Lighter week: fewer sets, same movements" : "2–3 reps in reserve",
    instructions: "Swap any exercise for one you prefer. Keep the effort moderate so it doesn't hurt your key sessions.",
    steps: {
      kind: "strength",
      muscle_focus: focus ?? (which === "A" ? "Legs, hips and core" : "Upper back, glutes and core"),
      exercises: light ? base.map((e) => ({ ...e, sets: Math.max(1, e.sets - 1) })) : base,
    },
  };
}
