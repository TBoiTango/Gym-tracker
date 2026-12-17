// Triathlon plans: sprint, Olympic, 70.3 and full distance, each in three
// tiers: Foundation (finish strong), Intermediate (race faster) and Advanced
// (more volume and a third swim, for experienced age-groupers).
import { bike, brick, mins, other, run, strength, swim, swimM, type Level, type WeekCtx } from "./common";
import type { CatalogPlan } from "./types";
import type { TemplateWorkout } from "../types";

type Peaks = {
  swimShort: number; swimLong: number;        // metres
  bikeMid: number; bikeLong: number;          // minutes
  runMid: number; runLong: number; brickRun: number; easyRun?: number;
  swimExtra?: number;                         // advanced: a third swim (metres)
};

function bikeQuality(ctx: WeekCtx, minutes: number): TemplateWorkout {
  if (ctx.recovery || ctx.phase === "base") {
    return bike(1, minutes, {
      title: "Steady ride", intensity: "Aerobic, RPE 4",
      instructions: "Steady effort you could hold for hours. Finish with 4–6 × 30 s high-cadence spins (easy gear, fast legs).",
    });
  }
  const peak = ctx.phase === "peak";
  const n = Math.max(3, Math.min(6, Math.round(minutes / 15)));
  const len = peak ? 10 : 8;
  return bike(1, minutes, {
    title: peak ? "Race-effort intervals" : "Threshold intervals",
    intensity: peak ? "Goal race effort, RPE 6–7" : "Comfortably hard, RPE 7",
    instructions: `Warm up 15 min. ${n} × ${len} min ${peak ? "at goal race effort" : "comfortably hard (you could speak only a few words)"}, 3 min easy between. Cool down to finish.`,
  });
}

function runQuality(day: number, ctx: WeekCtx, minutes: number): TemplateWorkout {
  if (ctx.recovery || ctx.phase === "base") {
    return run(day, minutes, null, {
      title: "Easy run + strides", instructions: "Easy, conversational. Finish with 4–6 × 20 s relaxed strides, walking back between.",
    });
  }
  const peak = ctx.phase === "peak";
  const n = Math.max(2, Math.min(5, Math.round(minutes / 12)));
  return run(day, minutes, null, {
    title: peak ? "Race-pace run" : "Tempo run",
    intensity: peak ? "Goal race pace, RPE 6–7" : "Comfortably hard, RPE 7",
    instructions: `Warm up 10 min easy. ${n} × ${peak ? 6 : 5} min ${peak ? "at goal race pace" : "at tempo (comfortably hard)"}, 2 min easy jog between. Cool down.`,
  });
}

function triWeek(p: Peaks, ctx: WeekCtx): TemplateWorkout[] {
  const f = ctx.f;
  const brickOn = !ctx.recovery && (ctx.phase === "build" || ctx.phase === "peak");
  const longBike = mins(p.bikeLong, f, 30);
  const longBikeDay = brickOn
    ? brick(5, longBike, mins(p.brickRun, f, 10), { title: "Long ride + brick run" })
    : bike(5, longBike, { title: "Long ride", intensity: "Aerobic, RPE 3–4", instructions: "Steady and conversational. Practise eating and drinking on the bike." });
  const longRun = run(6, mins(p.runLong, f, 20), null, { title: "Long run", instructions: "Easy and conversational the whole way. Walk breaks are fine." });

  if (ctx.level === "beginner") {
    return [
      ...(ctx.strength ? [strength(0, "A", ctx)] : []),
      swim(1, swimM(p.swimShort, f), "technique", { instructions: "Relaxed. Focus on breathing to both sides and a long, smooth stroke." }),
      ctx.recovery || ctx.phase === "base"
        ? bike(2, mins(p.bikeMid, f, 30), { title: "Steady ride" })
        : bike(2, mins(p.bikeMid, f, 30), { title: "Ride with tempo", intensity: "Mostly easy, tempo blocks RPE 6", instructions: "Warm up 10 min, then 3 × 6 min at a strong but steady effort with 3 min easy between." }),
      run(3, mins(p.runMid, f, 20), null, { title: "Easy run", instructions: "Conversational. In build weeks add 4 × 20 s strides at the end." }),
      swim(4, swimM(p.swimLong, f), "endurance", { instructions: "Steady, continuous swimming. Rest at the wall as needed." }),
      longBikeDay,
      longRun,
    ];
  }
  const advanced = ctx.level === "advanced";
  return [
    swim(0, swimM(p.swimShort, f), "technique", { instructions: "Drills and form: catch, body position, bilateral breathing." }),
    ...(ctx.strength ? [strength(0, "A", ctx)] : []),
    bikeQuality(ctx, mins(p.bikeMid, f, 40)),
    runQuality(2, ctx, mins(p.runMid, f, 30)),
    swim(3, swimM(p.swimLong, f), "endurance", {
      title: ctx.phase === "base" || ctx.recovery ? "Endurance swim" : "Swim with race-pace 100s",
      instructions: ctx.phase === "base" || ctx.recovery ? "Steady aerobic swimming." : "Main set at goal race pace with 15–20 s rest between 100s.",
    }),
    ...(ctx.strength ? [strength(3, "B", ctx)] : []),
    ...(p.easyRun ? [advanced
      ? run(4, mins(p.easyRun, f, 20), null, { title: "Easy run", instructions: "Easy and relaxed: aerobic volume, not a workout." })
      : run(4, mins(p.easyRun, f, 20), null, { required: false, title: "Easy run (optional)", instructions: "Skip it if you feel tired; the long sessions matter more." })] : []),
    ...(advanced && p.swimExtra ? [swim(4, swimM(p.swimExtra, f), "endurance", {
      title: ctx.phase === "peak" ? "Open-water or race-pace swim" : "Aerobic swim",
      instructions: ctx.phase === "peak" ? "Open water if you can: sighting every 6–8 strokes and a few race-start surges." : "Steady, continuous aerobic swimming with a pull-buoy set in the middle.",
    })] : []),
    longBikeDay,
    longRun,
  ];
}

/** Race week: short, sharp sessions before race day; nothing after. */
function triRaceWeek(raceDay: number, ctx: WeekCtx): TemplateWorkout[] {
  const list: TemplateWorkout[] = [
    run(raceDay - 5, 30, null, { title: "Easy run + strides", instructions: "Easy, with 4 × 20 s strides." }),
    bike(raceDay - 4, 45, { title: "Ride with openers", instructions: "Easy, with 3 × 3 min at race effort." }),
    swim(raceDay - 3, ctx.level === "beginner" ? 800 : ctx.level === "advanced" ? 1500 : 1200, "technique", { title: "Short swim", instructions: "Easy, a few short pick-ups at race pace. Practise sighting if you can." }),
    other(raceDay - 1, 20, "Pre-race shakeout", { instructions: "10 min easy spin and 5–10 min jog with a few short pick-ups. Check your bike and lay out your kit." }),
  ];
  return list.filter((w) => w.day >= 0);
}

function triRaceDay(day: number, raceName: string, dist: string): TemplateWorkout {
  return other(day, null, `Race day: ${raceName}`, {
    intensity: "Race", instructions: `${dist}. Start conservatively, eat and drink to your plan, and run your own race.`,
  });
}

function plan(key: string, name: string, dist: string, weeks: number, taper: number, start: Record<Level, number>,
  peaks: Record<Level, Peaks>, who: Record<Level, string>): CatalogPlan {
  return {
    key, group: "Triathlon", name, raceName: name, distance: dist, weeks, taper, start, strengthOptional: true, who,
    week: (ctx) => triWeek(peaks[ctx.level], ctx),
    raceWeek: triRaceWeek,
    raceDay: (day, _ctx, raceName) => triRaceDay(day, raceName, dist),
  };
}

export const TRIATHLON: CatalogPlan[] = [
  plan("tri-sprint", "Sprint triathlon", "750 m swim · 20 km bike · 5 km run", 12, 1, { beginner: 0.5, intermediate: 0.55, advanced: 0.6 }, {
    beginner: { swimShort: 800, swimLong: 1200, bikeMid: 45, bikeLong: 75, runMid: 30, runLong: 45, brickRun: 15 },
    intermediate: { swimShort: 1200, swimLong: 1800, bikeMid: 60, bikeLong: 90, runMid: 40, runLong: 60, brickRun: 20, easyRun: 30 },
    advanced: { swimShort: 1600, swimLong: 2200, bikeMid: 75, bikeLong: 120, runMid: 50, runLong: 75, brickRun: 25, easyRun: 40, swimExtra: 1500 },
  }, {
    beginner: "Your first triathlon. Start if you can swim 200 m without stopping, ride 30 min and run or run-walk 20 min.",
    intermediate: "You've finished a sprint or swim, bike and run regularly, and want to race it faster.",
    advanced: "You race sprints often, train 7–9 hours a week and want to be near the front of your age group.",
  }),
  plan("tri-olympic", "Olympic triathlon", "1.5 km swim · 40 km bike · 10 km run", 16, 2, { beginner: 0.45, intermediate: 0.5, advanced: 0.55 }, {
    beginner: { swimShort: 1200, swimLong: 2000, bikeMid: 60, bikeLong: 120, runMid: 40, runLong: 70, brickRun: 20 },
    intermediate: { swimShort: 1600, swimLong: 2600, bikeMid: 75, bikeLong: 150, runMid: 50, runLong: 80, brickRun: 25, easyRun: 40 },
    advanced: { swimShort: 2000, swimLong: 3000, bikeMid: 90, bikeLong: 180, runMid: 60, runLong: 95, brickRun: 30, easyRun: 45, swimExtra: 2000 },
  }, {
    beginner: "Your first Olympic distance. Start if you can swim 500 m, ride an hour and run 30 min.",
    intermediate: "You've raced sprint or Olympic before and train most days.",
    advanced: "You've raced several Olympics, train 9–12 hours a week and want a personal best.",
  }),
  plan("tri-703", "70.3 / half-distance triathlon", "1.9 km swim · 90 km bike · 21.1 km run", 20, 2, { beginner: 0.45, intermediate: 0.5, advanced: 0.55 }, {
    beginner: { swimShort: 1800, swimLong: 2800, bikeMid: 75, bikeLong: 180, runMid: 50, runLong: 110, brickRun: 30 },
    intermediate: { swimShort: 2200, swimLong: 3200, bikeMid: 90, bikeLong: 210, runMid: 60, runLong: 125, brickRun: 40, easyRun: 45 },
    advanced: { swimShort: 2600, swimLong: 3800, bikeMid: 105, bikeLong: 240, runMid: 70, runLong: 140, brickRun: 45, easyRun: 50, swimExtra: 2500 },
  }, {
    beginner: "Your first 70.3. Start if you can swim 1 km, ride 90 min and run an hour comfortably.",
    intermediate: "You've done a 70.3 or several Olympics and can train 8–12 hours a week.",
    advanced: "You've raced several 70.3s, can train 12–15 hours a week and want a personal best.",
  }),
  plan("tri-ironman", "Ironman / full-distance triathlon", "3.8 km swim · 180 km bike · 42.2 km run", 24, 3, { beginner: 0.45, intermediate: 0.5, advanced: 0.55 }, {
    beginner: { swimShort: 2200, swimLong: 3600, bikeMid: 90, bikeLong: 330, runMid: 60, runLong: 150, brickRun: 30 },
    intermediate: { swimShort: 2600, swimLong: 4000, bikeMid: 105, bikeLong: 360, runMid: 70, runLong: 165, brickRun: 45, easyRun: 50 },
    advanced: { swimShort: 3000, swimLong: 4500, bikeMid: 120, bikeLong: 390, runMid: 80, runLong: 180, brickRun: 50, easyRun: 60, swimExtra: 3000 },
  }, {
    beginner: "Your first full distance. Start with a 70.3 (or a solid year of training) behind you: 2 km swim, 3-hour ride and 90-minute run.",
    intermediate: "You've done a full distance or several 70.3s and can train 12–16 hours a week.",
    advanced: "You've done more than one full distance, can train 15–20 hours a week and are chasing a time.",
  }),
];
