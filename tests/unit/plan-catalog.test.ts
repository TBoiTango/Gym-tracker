import { describe, expect, it } from "vitest";
import { CATALOG, LEVELS, generate, planWeeks, summary, weekMinutes } from "@/lib/templates/catalog";
import { buildPlanRows } from "@/lib/templates/build";
import { swimTotal } from "@/lib/plan/swim";
import { addDays, mondayOf, weekdayIndex } from "@/lib/plan/dates";

const TODAY = "2026-12-16"; // a Wednesday

describe("plan catalog", () => {
  it("has the expected plans", () => {
    expect(CATALOG.map((p) => p.key)).toEqual([
      "tri-sprint", "tri-olympic", "tri-703", "tri-ironman", "run-5k", "run-10k", "run-half", "run-marathon",
      "bike-century", "hyrox", "crossfit-comp",
    ]);
  });

  for (const p of CATALOG) for (const level of LEVELS) for (const strength of [true, false]) {
    it(`${p.key} ${level} strength=${strength}: every week is sane`, () => {
      const weeks = planWeeks(p, { level, strength, units: "imperial" });
      expect(weeks).toHaveLength(p.weeks);
      for (const w of weeks) {
        expect(w.workouts.length).toBeGreaterThan(0);
        for (const wo of w.workouts) {
          expect(wo.day).toBeGreaterThanOrEqual(0);
          expect(wo.day).toBeLessThanOrEqual(6);
          expect(wo.title.length).toBeLessThanOrEqual(120);
          if (wo.steps?.kind === "swim") expect(swimTotal(wo.steps.segments)).toBeGreaterThanOrEqual(300);
          if (wo.duration_min != null) expect(wo.duration_min).toBeGreaterThan(0);
        }
        const hasStrength = w.workouts.some((x) => x.discipline === "strength");
        if (!p.strengthOptional) expect(hasStrength || w.label === "Race week").toBe(true);
        else if (!strength) expect(hasStrength).toBe(false);
      }
      // Peak week is the biggest; race week is the smallest training load.
      const mins = weeks.map((w) => weekMinutes({ ...w, workouts: w.workouts.filter((x) => !x.title.startsWith("Race day:")) }));
      const peak = Math.max(...mins);
      expect(mins[mins.length - 1]).toBeLessThan(peak);
      expect(mins[0]).toBeLessThan(peak);
      // The last workout is the race.
      const last = weeks[weeks.length - 1].workouts.at(-1)!;
      expect(last.title).toMatch(/^Race day:/);
    });
  }

  it("intermediate is more work than beginner", () => {
    for (const p of CATALOG) {
      expect(summary(p, "intermediate").hoursPeak).toBeGreaterThan(summary(p, "beginner").hoursPeak);
    }
  });

  it("advanced is more work than intermediate, with at least as many sessions", () => {
    for (const p of CATALOG) {
      expect(summary(p, "advanced").hoursPeak).toBeGreaterThan(summary(p, "intermediate").hoursPeak);
      expect(summary(p, "advanced").sessions).toBeGreaterThanOrEqual(summary(p, "intermediate").sessions);
    }
  });

  it("counts back from the race date and puts the race on that day", () => {
    const p = CATALOG.find((x) => x.key === "tri-olympic")!;
    const raceDate = "2027-06-12"; // a Saturday
    const g = generate(p, { level: "beginner", strength: true, units: "imperial", raceDate, raceName: "Local Oly", today: TODAY });
    if ("error" in g) throw new Error(g.error);
    expect(g.skipped).toBe(0);
    expect(g.weeks).toBe(16);
    const rows = buildPlanRows(g.template, g.start);
    const race = rows.workouts.find((w) => w.title === "Race Day: Local Oly")!;
    expect(race.scheduled_date).toBe(raceDate);
    expect(rows.workouts.every((w) => w.scheduled_date <= raceDate)).toBe(true);
    expect(rows.plan.race_date).toBe(raceDate);
    expect(weekdayIndex(rows.plan.start_date)).toBe(0);
    expect(rows.phases[0].start_date).toBe(rows.plan.start_date);
    expect(rows.phases.at(-1)!.end_date >= raceDate).toBe(true);
  });

  it("a race sooner than the full plan drops early weeks and starts today", () => {
    const p = CATALOG.find((x) => x.key === "run-marathon")!;
    const raceDate = addDays(TODAY, 7 * 12 + 4); // ~12.5 weeks away, a Sunday
    const g = generate(p, { level: "beginner", strength: false, units: "imperial", raceDate, today: TODAY });
    if ("error" in g) throw new Error(g.error);
    expect(g.skipped).toBeGreaterThan(0);
    const rows = buildPlanRows(g.template, g.start);
    expect(rows.workouts.every((w) => w.scheduled_date >= TODAY)).toBe(true);
    expect(rows.workouts.at(-1)!.scheduled_date).toBe(raceDate);
    expect(rows.weeks[0].week_number).toBe(1);
  });

  it("refuses a race too close for the plan", () => {
    const p = CATALOG.find((x) => x.key === "tri-ironman")!;
    const g = generate(p, { level: "beginner", strength: true, units: "imperial", raceDate: addDays(TODAY, 21), today: TODAY });
    expect("error" in g).toBe(true);
  });

  it("start-date mode ends with a goal event and no race", () => {
    const p = CATALOG.find((x) => x.key === "run-10k")!;
    const g = generate(p, { level: "intermediate", strength: true, units: "metric", startDate: "2027-01-04", today: TODAY });
    if ("error" in g) throw new Error(g.error);
    expect(g.template.race).toBeUndefined();
    const rows = buildPlanRows(g.template, g.start);
    expect(rows.workouts.at(-1)!.title).toMatch(/^Goal Event/);
    expect(rows.workouts.at(-1)!.scheduled_date).toBe(addDays("2027-01-04", 10 * 7 - 1));
  });

  it("metric long runs are whole kilometres", () => {
    const p = CATALOG.find((x) => x.key === "run-half")!;
    const runs = planWeeks(p, { level: "beginner", strength: false, units: "metric" })
      .flatMap((w) => w.workouts).filter((w) => w.title === "Long run");
    expect(runs.every((r) => r.distance_m! % 1000 === 0)).toBe(true);
  });

  it("prints a summary", () => {
    for (const p of CATALOG) for (const l of LEVELS) {
      const s = summary(p, l);
      // eslint-disable-next-line no-console
      console.log(`${p.key.padEnd(13)} ${l.padEnd(12)} ${s.weeks}w ${s.sessions}/wk ${s.hoursStart}→${s.hoursPeak}h bike ${s.longestBikeMin}m run ${s.longestRunMin}m/${s.longestRunMiles}mi`);
    }
  });
});

describe("your own start date and taper", () => {
  const p = CATALOG.find((x) => x.key === "tri-703")!;
  const raceDate = addDays(mondayOf(TODAY), 7 * (p.weeks + 10) + 6); // plan would begin 11 weeks from this Monday

  it("a friend starting later skips the earliest weeks but races on the same day", () => {
    const start = addDays(mondayOf(TODAY), 7 * 14); // 3 weeks after the plan would begin
    const g = generate(p, { level: "beginner", strength: true, units: "imperial", raceDate, startDate: start, today: TODAY });
    if ("error" in g) throw new Error(g.error);
    expect(g.skipped).toBe(3);
    expect(g.start).toBe(start);
    const rows = buildPlanRows(g.template, g.start);
    expect(rows.workouts.every((w) => w.scheduled_date >= start)).toBe(true);
    expect(rows.workouts.at(-1)!.scheduled_date).toBe(raceDate);
  });

  it("starting earlier adds base weeks in front", () => {
    const start = addDays(mondayOf(TODAY), 7);
    const g = generate(p, { level: "beginner", strength: true, units: "imperial", raceDate, startDate: start, today: TODAY });
    if ("error" in g) throw new Error(g.error);
    expect(g.extra).toBe(10);
    expect(g.weeks).toBe(p.weeks + 10);
    const rows = buildPlanRows(g.template, g.start);
    expect(rows.workouts[0].scheduled_date >= start).toBe(true);
    expect(rows.workouts.at(-1)!.scheduled_date).toBe(raceDate);
    expect(rows.weeks.map((w) => w.week_number)).toEqual(Array.from({ length: g.weeks }, (_, i) => i + 1));
  });

  it("taper length changes the last weeks", () => {
    const one = planWeeks(p, { level: "beginner", strength: true, units: "imperial", taper: 1 });
    const three = planWeeks(p, { level: "beginner", strength: true, units: "imperial", taper: 3 });
    expect(one.filter((w) => w.label === "Taper").length).toBe(0);
    expect(three.filter((w) => w.label === "Taper").length).toBe(2);
  });
});
