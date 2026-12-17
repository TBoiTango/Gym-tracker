import { describe, expect, it } from "vitest";
import { addDays, currentTrainingWeek, mondayOf, weekdayIndex, todayIn, isValidISODate, daysBetween } from "@/lib/plan/dates";
import { buildSwimSets, swimTotal } from "@/lib/plan/swim";
import { LA_QUINTA_2027 } from "@/lib/templates/la-quinta-2027";
import { buildPlanRows } from "@/lib/templates/build";

describe("dates", () => {
  it("knows Dec 21 2026 is a Monday", () => {
    expect(weekdayIndex("2026-12-21")).toBe(0);
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
  });
  it("crosses month and year boundaries", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-21", "2027-12-05")).toBe(349);
  });
  it("validates dates", () => {
    expect(isValidISODate("2027-02-29")).toBe(false);
    expect(isValidISODate("2028-02-29")).toBe(true);
    expect(isValidISODate("21/12/2026")).toBe(false);
  });
  it("computes today in a time zone, not UTC", () => {
    // 2026-12-21 06:30 UTC is still Dec 20 in Los Angeles.
    const t = new Date("2026-12-21T06:30:00Z");
    expect(todayIn("America/Los_Angeles", t)).toBe("2026-12-20");
    expect(todayIn("Asia/Dubai", t)).toBe("2026-12-21");
  });
});

describe("training week", () => {
  const plan = { start_date: "2026-12-21" };
  it("is 0 before the start date", () => {
    expect(currentTrainingWeek(plan, "2026-12-15")).toBe(0);
  });
  it("counts Monday–Sunday weeks from the start", () => {
    expect(currentTrainingWeek(plan, "2026-12-21")).toBe(1);
    expect(currentTrainingWeek(plan, "2026-12-27")).toBe(1);
    expect(currentTrainingWeek(plan, "2026-12-28")).toBe(2);
    expect(currentTrainingWeek(plan, "2027-02-14")).toBe(8);
  });
  it("honours a manual override and keeps counting from it", () => {
    const p = { ...plan, week_override: 5, week_override_from: "2027-01-04" };
    expect(currentTrainingWeek(p, "2027-01-06")).toBe(5);
    expect(currentTrainingWeek(p, "2027-01-12")).toBe(6);
  });
});

describe("swim sets", () => {
  it("matches the spec's 700 m and 600 m sessions", () => {
    expect(buildSwimSets(700).map((s) => `${s.reps}x${s.distance_m}`)).toEqual(["1x100", "4x50", "3x100", "1x100"]);
    expect(buildSwimSets(600, "technique").map((s) => `${s.reps}x${s.distance_m}`)).toEqual(["1x100", "4x50", "2x100", "1x100"]);
  });
  it("always sums exactly to the prescribed total", () => {
    for (const total of [300, 450, 700, 800, 1000, 1150, 1200, 2750, 3500]) {
      expect(swimTotal(buildSwimSets(total))).toBe(total);
    }
  });
});

describe("La Quinta template", () => {
  const rows = buildPlanRows(LA_QUINTA_2027, "2026-12-21");
  const wk = (n: number) => rows.workouts.filter((w) => w.plan_week === n);

  it("keeps the foundation weeks on the spec's dates", () => {
    expect(rows.workouts[0].scheduled_date).toBe("2026-12-21");
    expect(wk(8).at(-1)!.scheduled_date).toBe("2027-02-14");
  });
  it("uses the table values", () => {
    const w1 = wk(1);
    const find = (d: string, t: string) => w1.find((w) => w.discipline === d && w.title.startsWith(t))!;
    expect(find("bike", "Indoor").duration_s).toBe(25 * 60);
    expect(find("swim", "Endurance").distance_m).toBe(700);
    expect(find("run", "Easy").duration_s).toBe(25 * 60);
    expect(find("swim", "Technique").distance_m).toBe(600);
    expect(find("bike", "Long").duration_s).toBe(45 * 60);
    expect(find("run", "Long").duration_s).toBe(30 * 60);
    expect(find("swim", "Technique").required).toBe(false);
  });
  it("makes week 4 a recovery week with no Thursday swim and lighter lifting", () => {
    expect(rows.weeks.find((w) => w.week_number === 4)!.is_recovery).toBe(true);
    expect(wk(4).some((w) => w.discipline === "swim" && !w.required)).toBe(false);
    const push4 = wk(4).find((w) => w.title === "Push strength")!;
    const push1 = wk(1).find((w) => w.title === "Push strength")!;
    const sets = (w: typeof push1) => (w.steps as { exercises: { sets: number }[] }).exercises.reduce((t, e) => t + e.sets, 0);
    expect(sets(push4)).toBeLessThan(sets(push1));
  });
  it("keeps every swim's total equal to the sum of its sets", () => {
    for (const w of rows.workouts.filter((x) => x.discipline === "swim")) {
      expect(swimTotal((w.steps as { segments: Parameters<typeof swimTotal>[0] }).segments)).toBe(w.distance_m);
    }
  });
  it("stores the race date as provisional", () => {
    expect(rows.plan.race_date).toBe("2027-12-05");
    expect(rows.plan.race_date_provisional).toBe(true);
  });
  it("drops workouts before a mid-week start instead of cramming them", () => {
    const late = buildPlanRows(LA_QUINTA_2027, "2026-12-23");
    expect(late.workouts.every((w) => w.scheduled_date >= "2026-12-23")).toBe(true);
    expect(late.workouts.some((w) => w.scheduled_date === "2026-12-21")).toBe(false);
  });
});

import { zonedTimeToUtc } from "@/lib/plan/dates";
describe("zonedTimeToUtc", () => {
  it("converts Los Angeles wall-clock time to UTC in winter and summer", () => {
    expect(zonedTimeToUtc("2026-12-21", "06:30", "America/Los_Angeles").toISOString()).toBe("2026-12-21T14:30:00.000Z");
    expect(zonedTimeToUtc("2027-07-04", "06:30", "America/Los_Angeles").toISOString()).toBe("2027-07-04T13:30:00.000Z");
  });
  it("falls back to UTC for an unknown zone", () => {
    expect(zonedTimeToUtc("2027-01-01", "10:00", "Not/AZone").toISOString()).toBe("2027-01-01T10:00:00.000Z");
  });
});

import { workoutMinutes } from "@/lib/templates/catalog";
import { addDays as addD } from "@/lib/plan/dates";
describe("La Quinta weeks 9–50", () => {
  const t = LA_QUINTA_2027;
  const rows = buildPlanRows(t, "2026-12-21");

  it("runs 50 weeks to race day on 5 Dec 2027", () => {
    expect(t.weeks.map((w) => w.week)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    const race = rows.workouts.find((w) => w.title.startsWith("Race day"))!;
    expect(race.scheduled_date).toBe("2027-12-05");
    expect(rows.workouts.every((w) => w.scheduled_date <= "2027-12-05")).toBe(true);
  });

  it("keeps each week's endurance hours inside its phase's range", () => {
    for (const w of t.weeks.filter((x) => x.week >= 9 && x.week <= 49 && !x.is_recovery)) {
      const thursday = addD("2026-12-21", (w.week - 1) * 7 + 3);
      const phase = t.phases.find((p) => p.start_date <= thursday && thursday <= p.end_date)!;
      const hours = w.workouts.filter((x) => x.discipline !== "strength" && x.required).reduce((s, x) => s + workoutMinutes(x), 0) / 60;
      if (phase.hours_min != null) expect(hours, `week ${w.week} (${phase.name})`).toBeGreaterThanOrEqual(phase.hours_min - 0.3);
      if (phase.hours_max != null) expect(hours, `week ${w.week} (${phase.name})`).toBeLessThanOrEqual(phase.hours_max + 0.3);
    }
  });

  it("builds the long run and ride toward the milestones", () => {
    const longest = (d: string) => Math.max(...rows.workouts.filter((w) => w.discipline === d || (d === "bike" && w.discipline === "brick"))
      .map((w) => (w.steps as { legs?: { distance_m?: number }[] } | null)?.legs?.[0]?.distance_m ?? w.distance_m ?? 0)) / 1609.344;
    expect(longest("run")).toBeGreaterThanOrEqual(13);
    expect(longest("bike")).toBeGreaterThanOrEqual(65);
  });

  it("starts bricks in July and puts a lighter week every fourth week", () => {
    const firstBrick = rows.workouts.find((w) => w.discipline === "brick")!;
    expect(firstBrick.scheduled_date >= "2027-07-01").toBe(true);
    for (const n of [12, 16, 20, 24, 28, 32, 36, 40, 44]) expect(t.weeks[n - 1].is_recovery).toBe(true);
    expect(t.weeks[47].is_recovery).toBe(false);
  });

  it("has nothing about Ramadan (that's a block people add themselves)", () => {
    expect(JSON.stringify(t)).not.toMatch(/ramadan/i);
  });
});

import { extendPlanRows } from "@/lib/templates/build";
describe("extendPlanRows", () => {
  it("adds only the missing weeks, continuing from the plan's last week", () => {
    const r = extendPlanRows(LA_QUINTA_2027, 8, "2027-02-08");
    expect(r.weeks[0].week_number).toBe(9);
    expect(r.workouts[0].scheduled_date).toBe("2027-02-15");
    expect(r.workouts.at(-1)!.scheduled_date).toBe("2027-12-05");
  });
  it("keeps a shift: a plan pushed back a week continues a week later", () => {
    const r = extendPlanRows(LA_QUINTA_2027, 8, "2027-02-15");
    expect(r.workouts[0].scheduled_date).toBe("2027-02-22");
  });
});
