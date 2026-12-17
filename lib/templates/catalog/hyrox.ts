// Hyrox: 8 × (1 km run + a functional station). Strength is part of the sport,
// so it is always in the plan. Foundation: 5 sessions a week; Intermediate: 6;
// Advanced: 7, with fuller station volume. Station sessions are HYROX workouts.
import type { Exercise } from "@/types";
import { hyrox, mins, reps, run, strength, type WeekCtx } from "./common";
import type { CatalogPlan } from "./types";
import type { TemplateWorkout } from "../types";

const ex = (name: string, sets: number, rep_range: string, rest_seconds: number, coaching_note: string): Exercise =>
  ({ name, sets, rep_range, rest_seconds, coaching_note });

const HYROX_A: Exercise[] = [
  ex("Back Squat", 4, "5-6", 150, "Leave 2 reps in reserve."),
  ex("Romanian Deadlift", 3, "8", 120, "Hinge at the hips, flat back."),
  ex("Walking Lunges", 3, "10 per leg", 90, "Hold dumbbells or a sandbag; this is the sandbag-lunge station."),
  ex("Wall Balls", 3, "15-20", 75, "Full squat, hit the target every rep."),
  ex("Plank", 3, "45 sec", 45, "Brace as if someone might poke your stomach."),
];
const HYROX_B: Exercise[] = [
  ex("Deadlift", 3, "5", 150, "Leave 2 reps in reserve."),
  ex("Push Press", 3, "6", 120, "Drive with the legs."),
  ex("Pull-Ups or Lat Pulldown", 3, "6-10", 90, "Full range."),
  ex("Bent-Over Row", 3, "8-10", 90, "For the sled pull and the row."),
  ex("Farmers Carry", 4, "40 m", 90, "Heavy; walk tall, short quick steps."),
];

const STATIONS = "1,000 m SkiErg · 50 m sled push · 50 m sled pull · 80 m burpee broad jumps · 1,000 m row · 200 m farmers carry · 100 m sandbag lunges · 100 wall balls";

function stationsSession(day: number, ctx: WeekCtx): TemplateWorkout {
  const rounds = reps(2, ctx.level === "beginner" ? 3 : ctx.level === "advanced" ? 5 : 4, ctx.f);
  return hyrox(day, mins(ctx.level === "beginner" ? 50 : ctx.level === "advanced" ? 70 : 60, ctx.f, 30), "Station circuit", {
    intensity: "Strong, sustainable, RPE 7",
    instructions: `${rounds} rounds, 2 min rest between: 500 m SkiErg · 25 m sled push · 25 m sled pull · 10 burpee broad jumps · 500 m row · 100 m farmers carry · 20 sandbag lunges · 20 wall balls. Scale weights to what you can move with good form; no gym kit? Use the closest substitute (heavy dumbbells for carries, a loaded backpack for lunges).`,
  });
}

function simulation(day: number, ctx: WeekCtx): TemplateWorkout {
  const n = reps(2, ctx.level === "beginner" ? 5 : 8, ctx.f);
  const peak = ctx.phase === "peak" && !ctx.recovery;
  return hyrox(day, mins(ctx.level === "beginner" ? 60 : ctx.level === "advanced" ? 85 : 75, ctx.f, 30), peak ? "Race simulation" : "Compromised running", {
    intensity: peak ? "Goal race effort" : "Steady-hard, RPE 7",
    instructions: `${n} × (1 km run + one station, in race order). Stations: ${STATIONS}. Use about ${ctx.level === "advanced" ? "three-quarters of" : "half"} the race volume per station until the peak weeks. The skill is running well on tired legs: settle your breathing in the first 200 m of each run.`,
  });
}

function intervals(day: number, ctx: WeekCtx): TemplateWorkout {
  if (ctx.recovery || ctx.phase === "base") {
    return run(day, mins(ctx.level === "beginner" ? 35 : 45, ctx.f, 25), null, {
      title: "Easy run + strides", instructions: "Conversational, with 6 × 20 s strides at the end.",
    });
  }
  const n = reps(4, ctx.level === "beginner" ? 6 : ctx.level === "advanced" ? 10 : 8, ctx.f);
  return run(day, mins(ctx.level === "beginner" ? 45 : 55, ctx.f, 30), null, {
    title: "1 km repeats", intensity: "Goal Hyrox run pace, RPE 7",
    instructions: `Warm up 10 min. ${n} × 1 km at the pace you want to hold in the race, 90 s easy between. Cool down.`,
  });
}

function week(ctx: WeekCtx): TemplateWorkout[] {
  const A = strength(0, "A", ctx, HYROX_A, "Legs and core: sled, lunges, wall balls");
  if (ctx.level === "beginner") {
    return [
      A,
      intervals(1, ctx),
      stationsSession(3, ctx),
      simulation(5, ctx),
      run(6, mins(40, ctx.f, 20), null, { title: "Easy run (optional)", required: false }),
    ];
  }
  return [
    A,
    intervals(1, ctx),
    run(2, mins(50, ctx.f, 25), null, { title: "Easy run" }),
    strength(3, "B", ctx, HYROX_B, "Pulling, pressing and carries"),
    stationsSession(4, ctx),
    simulation(5, ctx),
    ...(ctx.level === "advanced" ? [run(6, mins(60, ctx.f, 30), null, { title: "Long easy run", instructions: "Easy and conversational. Aerobic base is what keeps your 1 km splits steady late in the race." })] : []),
  ];
}

export const HYROX: CatalogPlan = {
  key: "hyrox", group: "Hybrid", name: "HYROX", raceName: "HYROX", distance: "8 × (1 km run + 1 station)",
  weeks: 12, taper: 1, start: { beginner: 0.5, intermediate: 0.55, advanced: 0.6 }, strengthOptional: false,
  who: {
    beginner: "Your first HYROX. Start if you can run 5 km and train in a gym 2–3 times a week.",
    intermediate: "You've done a HYROX or train hybrid already and want a faster time.",
    advanced: "You've raced HYROX several times (or Pro), train 6–7 days a week and want a personal best.",
  },
  week,
  raceWeek: (raceDay, ctx) => [
    strength(raceDay - 5, "A", { ...ctx, phase: "taper" }, HYROX_A, "Legs and core, light"),
    run(raceDay - 4, 30, null, { title: "Openers", instructions: "Easy, with 3 × 1 km at race pace and 2 min easy between." }),
    hyrox(raceDay - 2, 25, "Station primer", { instructions: "One light round of every station at race technique. Stay fresh." }),
  ].filter((w) => w.day >= 0),
  raceDay: (day, _ctx, raceName) => hyrox(day, null, `Race day: ${raceName}`, {
    intensity: "Race", instructions: `${STATIONS}, each after a 1 km run. Pace the first two runs conservatively; the wall balls come last.`,
  }),
};
