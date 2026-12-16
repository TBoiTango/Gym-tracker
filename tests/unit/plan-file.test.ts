import { describe, expect, it } from "vitest";
import { parsePlanFile, planFileToTemplate, summarizePlan } from "@/lib/import/plan-file";
import { buildPlanFile } from "@/lib/import/plan-export";
import { EXAMPLE_PLAN } from "@/lib/import/example";
import { buildPlanRows } from "@/lib/templates/build";
import { LA_QUINTA_2027 } from "@/lib/templates/la-quinta-2027";
import { toCsv } from "@/lib/export/csv";

const base = { format: "workout-buddy.plan", version: 1, name: "Test" };

describe("parsePlanFile", () => {
  it("accepts the bundled example", () => {
    const r = parsePlanFile(JSON.stringify(EXAMPLE_PLAN));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings).toEqual([]);
    const s = summarizePlan(r.plan);
    expect(s).toMatchObject({ weeks: 2, workouts: 8, keyWorkouts: 7 });
    expect(r.plan.weeks[0].workouts[0].distance_m).toBe(400); // swim total from the sets
    expect(r.plan.weeks[0].workouts[1]).toMatchObject({ day: 1, distance_m: 3218.69 });
  });

  it("reports bad JSON and pinpoints field errors", () => {
    const bad = parsePlanFile("{ nope");
    expect(bad.ok).toBe(false);
    const r = parsePlanFile({ ...base, weeks: [{ workouts: [{ day: 9, discipline: "yoga", title: "" }] }] });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.map((e) => e.path)).toContain("$.weeks[0].workouts[0].discipline");
  });

  it("reads day names and distance units, and defaults required to true", () => {
    const r = parsePlanFile({ ...base, weeks: [{ workouts: [{ day: "Thursday", discipline: "bike", title: "Ride", distance: { value: 10, unit: "km" } }] }] });
    expect(r.ok && r.plan.weeks[0].workouts[0]).toMatchObject({ day: 3, distance_m: 10000, required: true });
  });

  it("warns on unknown fields and mismatched steps without failing", () => {
    const r = parsePlanFile({ ...base, colour: "red", weeks: [{ workouts: [{ day: 0, discipline: "run", title: "Run", steps: { kind: "swim", segments: [] } }] }] });
    expect(r.ok).toBe(true);
    expect(r.warnings.map((w) => w.path)).toEqual(expect.arrayContaining(["$.colour", "$.weeks[0].workouts[0].steps"]));
  });

  it("rejects duplicate weeks, wrong version and empty plans", () => {
    expect(parsePlanFile({ ...base, weeks: [{ week: 1, workouts: [{ day: 0, discipline: "run", title: "a" }] }, { week: 1, workouts: [] }] }).ok).toBe(false);
    expect(parsePlanFile({ ...base, version: 2, weeks: [{ workouts: [{ day: 0, discipline: "run", title: "a" }] }] }).ok).toBe(false);
    expect(parsePlanFile({ ...base, weeks: [{ workouts: [] }] }).ok).toBe(false);
  });
});

describe("planFileToTemplate", () => {
  it("turns week-based phases and month offsets into dates", () => {
    const r = parsePlanFile(EXAMPLE_PLAN);
    if (!r.ok) throw new Error("example should parse");
    const t = planFileToTemplate(r.plan, "2027-01-06"); // a Wednesday
    expect(t.phases[0]).toMatchObject({ start_date: "2027-01-04", end_date: "2027-01-17" });
    expect(t.milestones[0].month).toBe("2027-02-01");
    const rows = buildPlanRows(t, "2027-01-06");
    // Monday and Tuesday of week 1 fall before the start date and are skipped.
    expect(rows.workouts[0].scheduled_date).toBe("2027-01-06");
  });
});

describe("export → import round trip", () => {
  it("rebuilds the same workouts from an exported plan", () => {
    const start = "2026-12-21";
    const original = buildPlanRows(LA_QUINTA_2027, start);
    const file = buildPlanFile(
      { name: LA_QUINTA_2027.name, start_date: start, race_name: "IRONMAN 70.3 La Quinta", race_date: "2027-12-05", race_date_provisional: true },
      original.workouts, original.weeks, original.phases, original.milestones,
    );
    const r = parsePlanFile(JSON.stringify(file));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const again = buildPlanRows(planFileToTemplate(r.plan, start), start);
    const key = (w: { scheduled_date: string; discipline: string; title: string; duration_s: number | null; distance_m: number | null; required: boolean }) =>
      `${w.scheduled_date}|${w.discipline}|${w.title}|${w.duration_s}|${w.distance_m}|${w.required}`;
    expect(again.workouts.map(key).sort()).toEqual(original.workouts.map(key).sort());
    expect(again.milestones).toEqual(original.milestones);
    expect(again.plan.race_date).toBe("2027-12-05");
  });
});

describe("toCsv", () => {
  it("quotes, leaves blanks for missing values and defuses formulas", () => {
    expect(toCsv(["a", "b", "c"], [['say "hi", ok', null, "=SUM(A1)"], [1.5, true, "-x"]]))
      .toBe('a,b,c\r\n"say ""hi"", ok",,\'=SUM(A1)\r\n1.5,true,\'-x\r\n');
  });
});
