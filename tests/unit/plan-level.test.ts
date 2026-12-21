import { describe, expect, it } from "vitest";
import { keyAtLevel, nameAtLevel, parseLeveled, planLevelChange, type ExistingWorkout, type LevelInput } from "@/lib/plan/level";
import { buildPlanRows } from "@/lib/templates/build";
import { CATALOG, generate, getCatalogPlan, type Level } from "@/lib/templates/catalog";
import { hybridTemplate } from "@/lib/templates/catalog/just-hybrid";
import { addDays, mondayOf } from "@/lib/plan/dates";

const CREATED = "2027-01-04"; // a Monday

function saved(key: string, level: Level, o: { raceDate?: string; startDate?: string; strength?: boolean; taper?: number } = {}) {
  const g = generate(getCatalogPlan(key)!, { level, strength: o.strength ?? true, units: "imperial", today: CREATED, ...o, raceName: "My Race" });
  if ("error" in g) throw new Error(g.error);
  const rows = buildPlanRows(g.template, g.start);
  const input: LevelInput = {
    parsed: parseLeveled(g.template.key)!, to: "intermediate", startDate: g.start,
    raceName: rows.plan.race_name, raceDate: rows.plan.race_date, weekLabels: rows.weeks,
    workouts: rows.workouts.map((w, i) => ({ ...w, id: `w${i}`, status: "planned" }) as ExistingWorkout),
    setAside: [], today: CREATED, units: "imperial",
  };
  return { input, rows };
}
const ok = (i: LevelInput) => { const r = planLevelChange(i); if ("error" in r) throw new Error(r.error); return r; };
const slim = (l: { scheduled_date: string; title: string; duration_s: number | null; distance_m: number | null }[]) =>
  l.map((w) => `${w.scheduled_date} ${w.title} ${w.duration_s} ${w.distance_m}`).sort();

describe("changing a plan's level", () => {
  it("knows which plans have levels", () => {
    for (const p of CATALOG) expect(parseLeveled(`catalog:${p.key}:advanced`)?.level).toBe("advanced");
    expect(parseLeveled("hybrid:circuit:beginner")).toMatchObject({ kind: "hybrid", style: "circuit" });
    expect(parseLeveled("la-quinta-2027")).toBeNull();
    expect(parseLeveled(null)).toBeNull();
    expect(keyAtLevel(parseLeveled("catalog:hyrox:beginner")!, "advanced")).toBe("catalog:hyrox:advanced");
    expect(nameAtLevel("Marathon · Foundation", "advanced")).toBe("Marathon · Advanced");
    expect(nameAtLevel("My Big Year", "advanced")).toBe("My Big Year");
  });

  // The strongest check: the rest of the plan is exactly what you'd have had
  // by creating it at the new level in the first place.
  it.each(CATALOG.flatMap((p) => [
    { name: `${p.key}, full length`, key: p.key, o: { raceDate: addDays(CREATED, p.weeks * 7 - 1) } },
    { name: `${p.key}, sooner race`, key: p.key, o: { raceDate: addDays(CREATED, (p.weeks - 3) * 7 - 2) } },
    { name: `${p.key}, extra base weeks`, key: p.key, o: { raceDate: addDays(CREATED, (p.weeks + 5) * 7 - 1), startDate: CREATED } },
    { name: `${p.key}, no race`, key: p.key, o: { startDate: CREATED } },
    { name: `${p.key}, longer taper, no strength`, key: p.key, o: { raceDate: addDays(CREATED, p.weeks * 7 - 1), taper: 3, strength: false } },
  ]))("matches a plan created at that level: $name", ({ key, o }) => {
    const { input } = saved(key, "beginner", o);
    const today = addDays(CREATED, 9); // Wednesday of week 2
    const r = ok({ ...input, today });
    expect(r.from).toBe(addDays(CREATED, 14));
    expect(r.firstWeek).toBe(3);
    const want = saved(key, "intermediate", o).rows.workouts.filter((w) => w.scheduled_date >= r.from);
    expect(slim(r.rows)).toEqual(slim(want));
    // Everything from then on is replaced; nothing earlier is touched.
    expect(r.removeIds.sort()).toEqual(input.workouts.filter((w) => w.scheduled_date >= r.from).map((w) => w.id).sort());
  });

  it("includes this week on its Monday, and the whole plan before it starts", () => {
    const { input } = saved("run-marathon", "beginner", { startDate: addDays(CREATED, 14) });
    expect(ok({ ...input, today: CREATED }).firstWeek).toBe(1);
    expect(ok({ ...input, today: addDays(CREATED, 21) }).firstWeek).toBe(2);
  });

  it("follows a plan that was shifted or had a week repeated", () => {
    const { input } = saved("run-marathon", "beginner", { startDate: CREATED });
    const shifted = input.workouts.map((w) => (w.scheduled_date >= addDays(CREATED, 14) ? { ...w, scheduled_date: addDays(w.scheduled_date, 10) } : w));
    const r = ok({ ...input, workouts: shifted, today: addDays(CREATED, 9) });
    expect(r.from).toBe(addDays(CREATED, 24));

    const wk3 = addDays(CREATED, 14);
    const repeated = [
      ...input.workouts.map((w) => (w.scheduled_date >= addDays(wk3, 7) ? { ...w, scheduled_date: addDays(w.scheduled_date, 7) } : w)),
      ...input.workouts.filter((w) => w.plan_week === 3).map((w) => ({ ...w, id: `${w.id}-again`, scheduled_date: addDays(w.scheduled_date, 7) })),
    ];
    const r2 = ok({ ...input, workouts: repeated, today: addDays(CREATED, 9) });
    expect(new Set(r2.rows.filter((w) => w.plan_week === 3).map((w) => mondayOf(w.scheduled_date)))).toEqual(new Set([wk3, addDays(wk3, 7)]));
    expect(r2.rows.filter((w) => w.plan_week === 4).every((w) => mondayOf(w.scheduled_date) === addDays(wk3, 14))).toBe(true);
    expect(r2.removeIds).toHaveLength(repeated.filter((w) => w.scheduled_date >= wk3).length);
  });

  it("finds a week whose workouts were nearly all dragged to other days", () => {
    const { input } = saved("tri-703", "beginner", { startDate: CREATED });
    const wk3 = addDays(CREATED, 14);
    const to = [0, 3, 4, 2, 1, 6, 5]; // only Monday's workout stays put
    const seen = [0];
    const workouts = input.workouts.map((w) => (w.plan_week === 3 ? { ...w, scheduled_date: addDays(wk3, to[seen[0]++]) } : w));
    const r = ok({ ...input, workouts, today: addDays(CREATED, 9) });
    expect(r.from).toBe(wk3);
    expect(slim(r.rows)).toEqual(slim(ok({ ...input, today: addDays(CREATED, 9) }).rows));
    expect(r.removeIds).toHaveLength(workouts.filter((w) => w.scheduled_date >= wk3).length);
  });

  it("keeps finished and self-added workouts, and doesn't repeat one done early", () => {
    const { input } = saved("run-marathon", "beginner", { startDate: CREATED });
    const early = input.workouts.find((w) => w.plan_week === 3 && w.discipline === "run")!;
    const workouts = [
      ...input.workouts.map((w) => (w.id === early.id ? { ...w, status: "completed" } : w)),
      { id: "mine", plan_week: null, scheduled_date: addDays(CREATED, 16), discipline: "run", status: "planned", sort: 50 },
    ];
    const plain = ok({ ...input, today: addDays(CREATED, 9) });
    const r = ok({ ...input, workouts, today: addDays(CREATED, 9) });
    expect(r.removeIds).not.toContain(early.id);
    expect(r.removeIds).not.toContain("mine");
    const runs = (x: typeof r) => x.rows.filter((w) => w.plan_week === 3 && w.discipline === "run").length;
    expect(runs(r)).toBe(runs(plain) - 1);
  });

  it("replaces workouts set aside by time off, and finds weeks that are only set aside", () => {
    const { input } = saved("run-marathon", "beginner", { startDate: CREATED });
    const setAside = input.workouts.filter((w) => w.plan_week === 4);
    const r = ok({ ...input, workouts: input.workouts.filter((w) => w.plan_week !== 4), setAside, today: addDays(CREATED, 9) });
    expect(r.dropSetAside.sort()).toEqual(setAside.map((w) => w.id).sort());
    expect(r.rows.some((w) => w.plan_week === 4)).toBe(true);
  });

  it("refuses once the taper is next, or with nothing left", () => {
    const { input } = saved("run-marathon", "beginner", { startDate: CREATED });
    const last = Math.max(...input.weekLabels.map((w) => w.week_number));
    expect(planLevelChange({ ...input, today: addDays(CREATED, (last - 1) * 7 - 3) })).toHaveProperty("error");
    expect(planLevelChange({ ...input, today: addDays(CREATED, last * 7) })).toHaveProperty("error");
  });

  it("works for Just Hybrid and reports a bigger week when moving up", () => {
    const t = hybridTemplate("circuit", "beginner", "imperial", CREATED, 1, 12);
    const rows = buildPlanRows(t, CREATED);
    const input: LevelInput = {
      parsed: parseLeveled(t.key)!, to: "advanced", startDate: CREATED, raceName: null, raceDate: null, weekLabels: rows.weeks,
      workouts: rows.workouts.map((w, i) => ({ ...w, id: `w${i}`, status: "planned" }) as ExistingWorkout),
      setAside: [], today: addDays(CREATED, 9), units: "imperial",
    };
    const r = ok(input);
    const want = buildPlanRows(hybridTemplate("circuit", "advanced", "imperial", CREATED, 1, 12), CREATED).workouts.filter((w) => w.scheduled_date >= r.from);
    expect(slim(r.rows)).toEqual(slim(want));
    expect(r.jump).toBeGreaterThan(0.25);
    expect(r.compare[0].after.hours).toBeGreaterThan(r.compare[0].before.hours);
  });
});
