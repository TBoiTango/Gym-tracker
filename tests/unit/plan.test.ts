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

  it("has 8 weeks with the spec's dates", () => {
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
