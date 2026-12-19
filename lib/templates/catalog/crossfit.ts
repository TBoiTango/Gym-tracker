// CrossFit competition prep: strength, conditioning (metcons), gymnastics skill
// and an aerobic engine, built over 12 weeks to a competition or Open-style
// test. Foundation: 4 sessions a week; Intermediate: 5; Advanced: 6.
import type { Exercise } from "@/types";
import { bike, crossfit, mins, reps, strength, type WeekCtx } from "./common";
import type { CatalogPlan } from "./types";
import type { TemplateWorkout } from "../types";

const ex = (name: string, sets: number, rep_range: string, rest_seconds: number, coaching_note: string): Exercise =>
  ({ name, sets, rep_range, rest_seconds, coaching_note });

const SQUAT_DAY: Exercise[] = [
  ex("Back Squat", 5, "3-5", 150, "Build to a heavy set you could do twice more."),
  ex("Front Squat", 3, "5", 120, "Elbows high, upright chest."),
  ex("Strict Press", 4, "5", 90, "Squeeze glutes; no leg drive."),
  ex("Hollow Hold", 3, "30-40 sec", 45, "Lower back pressed down."),
];
const PULL_DAY: Exercise[] = [
  ex("Deadlift", 5, "3", 150, "Heavy but crisp. Stop before your back rounds."),
  ex("Power Clean", 5, "2", 120, "Fast elbows; reset every rep."),
  ex("Weighted Pull-Ups", 4, "4-6", 90, "Full range, chin over the bar."),
  ex("Push Press", 3, "5", 90, "Dip and drive."),
];

const lighter = (ctx: WeekCtx) => ctx.recovery || ctx.phase === "taper" || ctx.phase === "race";

function metcon(day: number, ctx: WeekCtx, focus: "short" | "long"): TemplateWorkout {
  const peak = ctx.phase === "peak" && !ctx.recovery;
  if (focus === "short") {
    return crossfit(day, mins(ctx.level === "beginner" ? 45 : 60, ctx.f, 30), peak ? "Competition-style couplet" : "Metcon: short and intense", {
      intensity: "Hard, RPE 8",
      instructions: peak
        ? "Warm up 15 min. 3 rounds for time of a heavy couplet (e.g. 15 thrusters + 15 bar-facing burpees), 3 min rest between. Practise pacing rounds 2 and 3."
        : `Warm up 15 min. ${reps(2, 4, ctx.f)} × 6-min AMRAP (e.g. 10 wall balls, 10 toes-to-bar, 200 m run), 2 min rest between. Scale load and movements so you keep moving.`,
    });
  }
  return crossfit(day, mins(ctx.level === "beginner" ? 50 : ctx.level === "advanced" ? 75 : 60, ctx.f, 30), peak ? "Mock competition" : "Long chipper", {
    intensity: peak ? "Competition effort" : "Steady-hard, RPE 7",
    instructions: peak
      ? "Two events with 30–45 min rest between, run like a competition day: one longer test (12–20 min) and one heavy or skill-based event. Practise warm-ups and fuelling between events."
      : "20–30 min continuous: alternate a cardio piece (row, bike, run) with gymnastics and moderate barbell work. Unbroken sets you can hold, not sprints.",
  });
}

function gymnastics(day: number, ctx: WeekCtx): TemplateWorkout {
  return crossfit(day, mins(ctx.level === "beginner" ? 40 : 50, ctx.f, 25), "Gymnastics skill + EMOM", {
    intensity: "Quality over quantity",
    instructions: `15 min skill practice (pull-ups, toes-to-bar, handstands, muscle-ups or double-unders: pick your weakest). Then a ${reps(10, 20, ctx.f)}-min EMOM alternating your skill and a short cardio burst. Stop each set before form breaks.`,
  });
}

function engine(day: number, ctx: WeekCtx): TemplateWorkout {
  const n = reps(4, ctx.level === "beginner" ? 6 : 8, ctx.f);
  return {
    day, discipline: "row", required: true, duration_min: mins(ctx.level === "beginner" ? 40 : 50, ctx.f, 25),
    title: lighter(ctx) ? "Easy engine" : "Engine intervals",
    intensity: lighter(ctx) ? "Easy, RPE 4" : "Strong, RPE 7",
    instructions: lighter(ctx)
      ? "Steady row, bike or run, conversational the whole way."
      : `Row, bike erg or run. ${n} × 3 min strong, 1 min easy. Hold the same pace or wattage for every interval.`,
  };
}

function week(ctx: WeekCtx): TemplateWorkout[] {
  const out: TemplateWorkout[] = [
    strength(0, "A", ctx, SQUAT_DAY, "Squat and press"),
    metcon(0, ctx, "short"),
    engine(1, ctx),
    gymnastics(2, ctx),
    metcon(5, ctx, "long"),
  ];
  if (ctx.level !== "beginner") out.push(strength(3, "B", ctx, PULL_DAY, "Pull, clean and press"));
  if (ctx.level === "advanced") {
    out.push(metcon(3, ctx, "short"));
    out.push(bike(6, mins(50, ctx.f, 30), { title: "Easy aerobic flush", required: false, instructions: "Easy bike, row or swim. Optional: skip it if you're beaten up." }));
  }
  return out;
}

export const CROSSFIT: CatalogPlan = {
  key: "crossfit-comp", group: "Hybrid", name: "CrossFit Competition", raceName: "Competition",
  distance: "Strength · metcons · gymnastics · engine",
  weeks: 12, taper: 1, start: { beginner: 0.5, intermediate: 0.55, advanced: 0.6 }, strengthOptional: false,
  who: {
    beginner: "Your first local competition or the Open. Start if you train CrossFit-style 3 times a week and can scale the movements.",
    intermediate: "You've competed before or do Rx workouts most days and want to place higher.",
    advanced: "You compete regularly, train 6 days a week and want to peak for one event.",
  },
  week,
  raceWeek: (raceDay, ctx) => [
    strength(raceDay - 5, "A", { ...ctx, phase: "taper" }, SQUAT_DAY, "Squat and press, light"),
    crossfit(raceDay - 4, 30, "Short primer", { instructions: "A few short, sharp efforts on the movements you expect. Leave feeling fast, not tired." }),
    engine(raceDay - 2, { ...ctx, phase: "taper" }),
  ].filter((w) => w.day >= 0),
  raceDay: (day, _ctx, raceName) => crossfit(day, null, `Race day: ${raceName}`, {
    intensity: "Competition", instructions: "Warm up for each event, eat and drink between them, and don't redline the first one.",
  }),
};
