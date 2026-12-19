// Running plans: 5K, 10K, half marathon and marathon, each in three tiers:
// Foundation (finish strong), Intermediate (race faster) and Advanced (six
// runs a week with more volume, for experienced runners).
import { mins, other, reps, run, runDist, strength, type Level, type WeekCtx } from "./common";
import type { CatalogPlan } from "./types";
import type { TemplateWorkout } from "../types";

type Peaks = {
  easy: number; quality: number;           // minutes
  long: { min?: number; miles?: number };  // long run by time (5K/10K) or distance (half/marathon)
  midLong?: number;                         // intermediate marathon: mid-week medium-long run (min)
  extraEasy?: boolean;                      // beginner half/marathon: a fourth run
};
type Kind = "5k" | "10k" | "half" | "marathon";

function quality(day: number, kind: Kind, ctx: WeekCtx, minutes: number): TemplateWorkout {
  if (ctx.recovery || ctx.phase === "base") {
    return run(day, minutes, null, {
      title: ctx.level === "beginner" ? "Fartlek" : "Hills",
      intensity: "Mostly easy, short efforts RPE 7",
      instructions: ctx.level === "beginner"
        ? `Warm up 10 min. Then ${reps(4, 8, ctx.f)} × 1 min a little faster, 2 min easy. Cool down.`
        : `Warm up 15 min. ${reps(6, 10, ctx.f)} × 45 s up a moderate hill at strong effort, jog down. Cool down.`,
    });
  }
  const peak = ctx.phase === "peak";
  if (kind === "5k" || kind === "10k") {
    const rep = kind === "5k" ? (peak ? "400 m" : "800 m") : (peak ? "1 km" : "1.6 km");
    const n = kind === "5k" ? reps(peak ? 6 : 4, peak ? 10 : 6, ctx.f) : reps(peak ? 4 : 3, peak ? 6 : 5, ctx.f);
    return run(day, minutes, null, {
      title: "Intervals", intensity: `${kind === "5k" ? "5K" : "10K"} race pace or a little faster, RPE 8`,
      instructions: `Warm up 15 min with 4 strides. ${n} × ${rep} at ${kind === "5k" ? "5K" : "10K"} pace, 90 s–2 min easy jog between. Cool down 10 min.`,
    });
  }
  const tempoMin = Math.max(10, Math.round((minutes - 25) / 5) * 5);
  return run(day, minutes, null, {
    title: peak ? (kind === "half" ? "Half-marathon pace run" : "Marathon pace run") : "Tempo run",
    intensity: peak ? "Goal race pace, RPE 6–7" : "Comfortably hard, RPE 7",
    instructions: `Warm up 15 min. ${tempoMin} min ${peak ? "at goal race pace" : "at tempo (comfortably hard)"}${tempoMin >= 25 ? ", split into 2–3 blocks with 2 min easy between if needed" : ""}. Cool down 10 min.`,
  });
}

function longRun(day: number, kind: Kind, p: Peaks, ctx: WeekCtx): TemplateWorkout {
  const mp = ctx.level !== "beginner" && kind === "marathon" && ctx.phase === "peak" && !ctx.recovery;
  const hmp = ctx.level !== "beginner" && kind === "half" && ctx.phase === "peak" && !ctx.recovery;
  const instructions = mp
    ? "Easy for most of it; run the last 4–6 miles (6–10 km) at goal marathon pace. Practise race-day fuel."
    : hmp
      ? "Easy, with the last 3 miles (5 km) at goal half-marathon pace."
      : "Easy and conversational. Walk breaks are fine. For runs over 75 minutes, practise drinking and taking gels.";
  if (p.long.miles) return run(day, null, runDist(p.long.miles, ctx.f, ctx.units, 3), { title: "Long run", instructions });
  return run(day, mins(p.long.min!, ctx.f, 20), null, { title: "Long run", instructions });
}

function runWeek(kind: Kind, p: Peaks, ctx: WeekCtx): TemplateWorkout[] {
  const f = ctx.f;
  if (ctx.level === "beginner") {
    return [
      ...(ctx.strength ? [strength(0, "A", ctx)] : []),
      run(1, mins(p.easy, f, 20), null, { title: "Easy run", instructions: "Conversational. Run-walk is fine. Add 4 × 20 s strides at the end from week 3." }),
      p.extraEasy
        ? run(2, mins(p.easy * 0.8, f, 20), null, { title: "Easy run" })
        : other(2, mins(40, f, 20), "Cross-training (optional)", { required: false, intensity: "Easy", instructions: "Bike, swim or elliptical at an easy effort. Or rest if your legs feel heavy." }),
      quality(3, kind, ctx, mins(p.quality, f, 25)),
      longRun(5, kind, p, ctx),
    ];
  }
  return [
    ...(ctx.strength ? [strength(0, "A", ctx)] : []),
    quality(1, kind, ctx, mins(p.quality, f, 30)),
    p.midLong
      ? run(2, mins(p.midLong, f, 40), null, { title: "Medium-long run", instructions: "Steady and relaxed." })
      : run(2, mins(p.easy, f, 25), null, { title: "Easy run" }),
    ...(ctx.strength ? [strength(2, "B", ctx)] : []),
    quality(3, kind, { ...ctx, phase: ctx.phase === "base" ? "base" : "build" }, mins(p.quality * 0.85, f, 30)),
    ctx.level === "advanced"
      ? run(4, mins(p.easy * 0.8, f, 25), null, { title: "Easy run", instructions: "Easy, with 6 × 20 s strides at the end." })
      : run(4, mins(p.easy * 0.8, f, 20), null, { title: "Easy run (optional)", required: false, instructions: "Short and easy, or rest." }),
    ...(ctx.level === "advanced" ? [run(0, mins(p.easy * 0.6, f, 20), null, { title: "Recovery run", intensity: "Very easy, RPE 2–3", instructions: "Slower than feels necessary. It's there to add easy miles, not fitness." })] : []),
    longRun(6, kind, p, ctx),
  ];
}

function runRaceWeek(raceDay: number, ctx: WeekCtx): TemplateWorkout[] {
  return [
    run(raceDay - 5, ctx.level === "beginner" ? 30 : 40, null, { title: "Easy run" }),
    run(raceDay - 4, 30, null, { title: "Openers", instructions: "Warm up 10 min, then 4 × 1 min at race pace with 2 min easy. Cool down." }),
    run(raceDay - 2, 20, null, { title: "Easy run + strides", instructions: "Easy, with 4 × 20 s strides." }),
    run(raceDay - 1, 15, null, { title: "Shakeout (optional)", required: false, instructions: "Very easy, or rest." }),
  ].filter((w) => w.day >= 0);
}

const RACE_M: Record<Kind, number> = { "5k": 5000, "10k": 10000, half: 21097.5, marathon: 42195 };

function plan(key: string, kind: Kind, name: string, dist: string, weeks: number, taper: number, start: Record<Level, number>,
  peaks: Record<Level, Peaks>, who: Record<Level, string>): CatalogPlan {
  return {
    key, group: "Running", name, raceName: name, distance: dist, weeks, taper, start, strengthOptional: true, who,
    week: (ctx) => runWeek(kind, peaks[ctx.level], ctx),
    raceWeek: runRaceWeek,
    raceDay: (day, _ctx, raceName) => run(day, null, RACE_M[kind], {
      title: `Race day: ${raceName}`, intensity: "Race",
      instructions: "Start a little slower than goal pace for the first mile or two, then settle in. Take fluids and fuel as practised.",
    }),
  };
}

export const RUNNING: CatalogPlan[] = [
  plan("run-5k", "5k", "5K", "5 km", 8, 1, { beginner: 0.5, intermediate: 0.6, advanced: 0.65 }, {
    beginner: { easy: 30, quality: 30, long: { min: 45 } },
    intermediate: { easy: 45, quality: 50, long: { min: 70 } },
    advanced: { easy: 50, quality: 60, long: { min: 80 } },
  }, {
    beginner: "Running or run-walking a 5K. Start if you can move for 20 minutes, walk breaks included.",
    intermediate: "You run 3–4 times a week and want a faster 5K.",
    advanced: "You run 5–6 days a week, have raced plenty of 5Ks and want a personal best.",
  }),
  plan("run-10k", "10k", "10K", "10 km", 10, 1, { beginner: 0.5, intermediate: 0.55, advanced: 0.6 }, {
    beginner: { easy: 35, quality: 35, long: { min: 65 } },
    intermediate: { easy: 50, quality: 55, long: { min: 85 } },
    advanced: { easy: 55, quality: 65, long: { min: 100 } },
  }, {
    beginner: "Your first 10K. Start if you can run 30 minutes or a 5K.",
    intermediate: "You've run a 10K before and want to race it faster.",
    advanced: "You run 5–6 days a week, around 30+ miles (50 km), and want a 10K personal best.",
  }),
  plan("run-half", "half", "Half Marathon", `21.1 km · 13.1 mi`, 12, 2, { beginner: 0.45, intermediate: 0.5, advanced: 0.55 }, {
    beginner: { easy: 40, quality: 40, long: { miles: 11 }, extraEasy: true },
    intermediate: { easy: 50, quality: 60, long: { miles: 13 } },
    advanced: { easy: 55, quality: 70, long: { miles: 15 }, midLong: 75 },
  }, {
    beginner: "Your first half marathon. Start if you can run 3–4 miles (5–6 km) comfortably.",
    intermediate: "You've run a half and run 4–5 times a week.",
    advanced: "You've raced several halves, run 6 days a week and want a personal best.",
  }),
  plan("run-marathon", "marathon", "Marathon", `42.2 km · 26.2 mi`, 18, 3, { beginner: 0.4, intermediate: 0.5, advanced: 0.55 }, {
    beginner: { easy: 45, quality: 45, long: { miles: 20 }, extraEasy: true },
    intermediate: { easy: 60, quality: 70, long: { miles: 20 }, midLong: 90 },
    advanced: { easy: 65, quality: 80, long: { miles: 22 }, midLong: 105 },
  }, {
    beginner: "Your first marathon. Start if you can run 6–8 miles (10–13 km) and run 3–4 times a week.",
    intermediate: "You've run a marathon or several halves and want a faster time.",
    advanced: "You've run several marathons, run 6 days a week at 40+ miles (65 km) and want a personal best.",
  }),
];

