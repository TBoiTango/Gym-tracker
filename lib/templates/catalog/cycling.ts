// Cycling: a century (100 miles / 160 km) or gran fondo. Foundation: 4 rides a
// week; Intermediate: 5 with intervals; Advanced: 6 with back-to-back long days.
import { bike, mins, reps, strength, type Level, type WeekCtx } from "./common";
import type { CatalogPlan } from "./types";
import type { TemplateWorkout } from "../types";

const LONG: Record<Level, number> = { beginner: 300, intermediate: 330, advanced: 360 };

function intervals(day: number, ctx: WeekCtx, minutes: number): TemplateWorkout {
  if (ctx.recovery || ctx.phase === "base") {
    return bike(day, minutes, { title: "Tempo ride", intensity: "Steady tempo, RPE 5–6", instructions: "Warm up 15 min, then 2–3 × 12 min at a strong, steady effort with 5 min easy between." });
  }
  const peak = ctx.phase === "peak";
  const n = reps(3, ctx.level === "advanced" ? 6 : 5, ctx.f);
  return bike(day, minutes, {
    title: peak ? "Climbing repeats" : "Threshold intervals",
    intensity: peak ? "Hard, RPE 7–8" : "Comfortably hard, RPE 7",
    instructions: peak
      ? `Warm up 15 min. ${n} × 6 min seated climbing effort (hill or high resistance), 4 min easy between.`
      : `Warm up 15 min. ${n} × 8 min at threshold (you could say a few words), 4 min easy between.`,
  });
}

function week(ctx: WeekCtx): TemplateWorkout[] {
  const f = ctx.f, lvl = ctx.level;
  const long = bike(5, mins(LONG[lvl], f, 60), { title: "Long ride", intensity: "Endurance, RPE 3–4", instructions: "Steady and conversational. Eat every 30–45 minutes and drink to thirst: practise your event-day fuelling." });
  const out: TemplateWorkout[] = [
    ...(ctx.strength ? [strength(0, "A", ctx)] : []),
    bike(1, mins(lvl === "beginner" ? 60 : 75, f, 30), { title: "Endurance ride", instructions: "Easy aerobic. Finish with 5 × 30 s high-cadence spins." }),
    intervals(3, ctx, mins(lvl === "beginner" ? 60 : 75, f, 40)),
    long,
    bike(6, mins(lvl === "beginner" ? 60 : 90, f, 30), { title: lvl === "advanced" ? "Second long ride" : "Recovery ride", intensity: lvl === "advanced" ? "Endurance, RPE 3–4" : "Very easy, RPE 2", instructions: lvl === "advanced" ? "Back-to-back day: ride on tired legs at an easy endurance pace." : "Spin easy. Coffee stop encouraged." }),
  ];
  if (lvl !== "beginner") out.push(intervals(2, { ...ctx, phase: ctx.phase === "base" ? "base" : "build" }, mins(60, f, 40)));
  if (lvl === "advanced") out.push(bike(4, mins(60, f, 30), { title: "Easy spin", intensity: "Easy, RPE 2–3" }));
  return out;
}

export const CYCLING: CatalogPlan[] = [{
  key: "bike-century", group: "Cycling", name: "Century / Gran Fondo", raceName: "Century Ride",
  distance: "100 mi · 160 km",
  weeks: 14, taper: 2, start: { beginner: 0.45, intermediate: 0.5, advanced: 0.55 }, strengthOptional: true,
  who: {
    beginner: "Your first century or gran fondo. Start if you can ride 30 miles (50 km) comfortably.",
    intermediate: "You've ridden a century or ride 4–5 days a week and want to finish faster.",
    advanced: "You ride 6 days a week, have done several centuries and want to ride it hard.",
  },
  week,
  raceWeek: (raceDay, ctx) => [
    bike(raceDay - 5, 60, { title: "Endurance ride" }),
    bike(raceDay - 3, 45, { title: "Openers", instructions: "Easy, with 3 × 2 min at event effort." }),
    bike(raceDay - 1, 30, { title: "Shakeout spin", required: false, instructions: "Very easy. Check tyres, brakes and gears." }),
  ].filter((w) => w.day >= 0),
  raceDay: (day, _ctx, raceName) => ({
    day, discipline: "bike", required: true, distance_m: 160934, title: `Race day: ${raceName}`, intensity: "Event",
    instructions: "Start easy, eat early and often, and save something for the last 20 miles.",
  }),
}];
