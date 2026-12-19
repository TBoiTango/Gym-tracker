// Run & Circuit: a run, then straight into a full-body kettlebell, dumbbell and
// band circuit repeated for several rounds, then core. Used as a Just Hybrid
// style (no race). The signature session is two workouts on the same day, run
// first and then the circuit, so the run logs as a run and the circuit can be
// started and logged set by set.
//   Foundation: 2 run + circuit days, an easy run, an optional run.
//   Intermediate: 3 run + circuit days, an easy run, one interval run.
//   Advanced: 3 run + circuit days, intervals, an easy run, a long run.
import type { Exercise } from "@/types";
import { M_PER_MILE } from "@/lib/units";
import { mins, other, reps, run, type Level, type Units, type WeekCtx } from "./common";
import type { CatalogPlan } from "./types";
import type { TemplateWorkout } from "../types";

const ex = (name: string, sets: number, rep_range: string, rest_seconds: number, coaching_note: string): Exercise =>
  ({ name, sets, rep_range, rest_seconds, coaching_note });

/** Where a week sits between the easiest start (f 0.5) and the full session (f 0.85, where Just Hybrid levels off). */
const g = (f: number) => Math.max(0, Math.min(1, (f - 0.5) / 0.35));

/** Lead-in run distance in miles: whole and half miles, up to the level's top. */
const RUN_MILES: Record<Level, [number, number]> = { beginner: [1.5, 2], intermediate: [2, 2.5], advanced: [2.5, 3] };
const ROUNDS: Record<Level, [number, number]> = { beginner: [2, 3], intermediate: [3, 4], advanced: [4, 4] };

function leadInMetres(level: Level, f: number, units: Units): number {
  const [lo, hi] = RUN_MILES[level];
  const miles = lo + (hi - lo) * g(f);
  if (units === "imperial") return Math.round(miles * 2) / 2 * M_PER_MILE;
  return Math.round((miles * M_PER_MILE) / 500) * 500; // nearest half kilometre
}

/** The circuit: one set of each, top to bottom, then repeat for the rounds. */
function circuit(level: Level, rounds: number): Exercise[] {
  const fnd = level === "beginner";
  const n = (full: string, foundation: string) => (fnd ? foundation : full);
  const NOTE = "Circuit: do one set, move straight to the next exercise. Rest 90 s to 2 min after the last one, then start the next round.";
  return [
    ex("Push-Ups", rounds, n("25", "10-15"), 0, `${NOTE} Break the set up if you need to; knees down is fine.`),
    ex("Kettlebell Swings", rounds, "12", 0, "Hinge, snap the hips, arms just guide the bell."),
    ex("Kettlebell Front Squat", rounds, "10", 0, "Bell in the rack, elbows in, sit between your heels."),
    ex("Banded Shoulder Press", rounds, "12-15", 0, "Stand on the band, press straight up, ribs down."),
    ex("Banded Bicep Curls", rounds, "12-15", 0, "Elbows by your sides, slow on the way down."),
    ex("Pull-Ups", rounds, n("10", "5 or banded"), 0, "Full hang to chin over the bar. Use a band or jumping negatives to get the reps."),
    ex("Dips", rounds, n("10", "6-8 or bench"), 0, "Bars or a bench. Shoulders stay down."),
    ex("Kettlebell Push Press", rounds, "10", 0, "Small dip, drive with the legs, lock out overhead. 5 per arm with one bell."),
    ex("Dumbbell Deadlift", rounds, "10-12", 0, "Flat back, push the floor away."),
    ex("Dumbbell Bench Press", rounds, "10", 90, "Bench or floor. Rest after this one, then start the next round."),
  ];
}

const ABS: Exercise[] = [
  ex("Hanging Knee Raises", 2, "12-15", 30, "Or lying leg raises. Pick your own core work if you prefer."),
  ex("Russian Twists", 2, "20", 30, "Hold a light bell or plate."),
  ex("Plank", 2, "45 sec", 30, "Squeeze glutes, ribs down."),
];

/** Run first, then the circuit: two workouts on one day. */
function runAndCircuit(day: number, ctx: WeekCtx, label: string): TemplateWorkout[] {
  const light = ctx.recovery;
  const benchmark = ctx.phase === "peak" && !light;
  const [rLo, rHi] = ROUNDS[ctx.level];
  const rounds = light ? Math.max(2, rLo - 1) : reps(rLo, rHi, g(ctx.f));
  const metres = leadInMetres(ctx.level, light ? ctx.f * 0.7 : ctx.f, ctx.units);
  const dist = ctx.units === "imperial" ? `${Math.round((metres / M_PER_MILE) * 2) / 2} mi` : `${metres / 1000} km`;
  const runMin = Math.round(((metres / M_PER_MILE) * (ctx.level === "beginner" ? 11 : 10)) / 5) * 5;
  const exercises = [...circuit(ctx.level, rounds), ...(light ? ABS.slice(0, 2) : ABS)];

  return [
    run(day, runMin, metres, {
      title: benchmark ? `Benchmark Run · ${dist}` : `${label} Run · ${dist}`,
      intensity: benchmark ? "Steady-hard; note your time" : "Steady, RPE 5–6",
      instructions: `Run ${dist}, then go straight into the circuit, with only enough rest to set up your kettlebell, dumbbells and band.`,
    }),
    {
      day, discipline: "strength", required: true,
      title: benchmark ? "Benchmark Circuit" : `${label} Circuit`,
      duration_min: rounds * 11 + 10,
      intensity: benchmark ? "Hard; write down your total time from the start of the run" : light ? "Lighter week: one round fewer" : "Strong and steady, RPE 7",
      instructions: `${rounds} rounds of the full circuit after your run, then core. One set of each exercise, then move to the next; rest 90 s to 2 min between rounds. Pick weights you can move well for every round. Swap anything you don't have kit for.${benchmark ? " Same weights as last benchmark, so your time compares." : ""}`,
      steps: { kind: "strength", muscle_focus: "Full body: kettlebell, dumbbell, band and bodyweight", exercises },
    },
  ];
}

function intervals(day: number, ctx: WeekCtx): TemplateWorkout {
  if (ctx.recovery) return run(day, mins(35, ctx.f, 25), null, { title: "Easy Run + Strides", instructions: "Conversational, with 6 × 20 s strides at the end." });
  const n = reps(4, ctx.level === "advanced" ? 8 : 6, g(ctx.f));
  return run(day, mins(ctx.level === "advanced" ? 50 : 45, ctx.f, 30), null, {
    title: "Interval Run", intensity: "Hard but even, RPE 8",
    instructions: `Warm up 10 min. ${n} × 3 min hard with 2 min easy jogging between. Cool down 5–10 min.`,
  });
}

function week(ctx: WeekCtx): TemplateWorkout[] {
  const easy = (day: number, peak: number, o: { title?: string; required?: boolean } = {}) =>
    run(day, mins(peak, ctx.f, 20), null, { title: o.title ?? "Easy Run", required: o.required });
  if (ctx.level === "beginner") {
    return [
      ...runAndCircuit(0, ctx, "Lead-In"),
      easy(2, 35),
      ...runAndCircuit(4, ctx, "Lead-In"),
      easy(6, 40, { title: "Easy Run (Optional)", required: false }),
    ];
  }
  if (ctx.level === "intermediate") {
    return [
      ...runAndCircuit(0, ctx, "Lead-In"),
      easy(1, 40),
      ...runAndCircuit(2, ctx, "Lead-In"),
      intervals(3, ctx),
      ...runAndCircuit(5, ctx, "Lead-In"),
    ];
  }
  return [
    ...runAndCircuit(0, ctx, "Lead-In"),
    intervals(1, ctx),
    ...runAndCircuit(2, ctx, "Lead-In"),
    easy(3, 45),
    ...runAndCircuit(4, ctx, "Lead-In"),
    easy(5, 75, { title: "Long Easy Run" }),
  ];
}

/** Used only as a Just Hybrid style: there is no race version. */
export const RUN_CIRCUIT: CatalogPlan = {
  key: "run-circuit", group: "Hybrid", name: "Run & Circuit", raceName: "Run & Circuit", distance: "Run, then a full-body circuit",
  weeks: 12, taper: 1, start: { beginner: 0.5, intermediate: 0.55, advanced: 0.6 }, strengthOptional: false,
  who: {
    beginner: "Start if you can run 1.5 miles without stopping.",
    intermediate: "You run a few miles comfortably and lift a few times a week.",
    advanced: "You can already run 2.5 miles and finish four rounds.",
  },
  week,
  raceWeek: () => [],
  raceDay: (day) => other(day, null, "Run & Circuit"),
};
