import { describe, expect, it } from "vitest";
import {
  describeMerged, findMatch, localDate, mergeValues, pickLinks, planDiscipline, undoValues,
  type ImportRow, type LoggedActivity,
} from "@/lib/imports/reconcile";

const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  type: "run", environment: "outdoor", title: "Run",
  started_at: "2026-12-15T14:00:00.000Z", ended_at: "2026-12-15T14:45:00.000Z", duration_s: 2700,
  distance_m: 8000, elevation_m: 60, avg_hr: 148, max_hr: 171, energy_kcal: 520, avg_power_w: null, avg_cadence: 172,
  source: "import:apple_health", external_id: "AAAA-1111", notes: "Recorded by Apple Watch (Apple Health)",
  ...over,
});
const logged = (over: Partial<LoggedActivity> = {}): LoggedActivity => ({
  id: "a1", type: "run", source: "manual",
  started_at: "2026-12-15T14:02:00.000Z", ended_at: "2026-12-15T14:44:00.000Z", duration_s: 2520,
  planned_workout_id: null, distance_m: 8050, avg_hr: null, max_hr: null, elevation_m: null,
  avg_power_w: null, avg_cadence: null, environment: null, energy_kcal: null,
  ...over,
});

describe("findMatch", () => {
  it("finds the logged workout an import records", () => {
    expect(findMatch(row(), [logged()])?.id).toBe("a1");
  });
  it("ignores other kinds and other times", () => {
    expect(findMatch(row(), [logged({ type: "swim" })])).toBeNull();
    expect(findMatch(row(), [logged({ started_at: "2026-12-15T17:00:00.000Z", ended_at: "2026-12-15T17:40:00.000Z" })])).toBeNull();
  });
  it("prefers the same type over a brick, then the bigger overlap", () => {
    const brick = logged({ id: "brick", type: "brick", started_at: "2026-12-15T13:00:00.000Z", ended_at: "2026-12-15T15:00:00.000Z" });
    const short = logged({ id: "short", started_at: "2026-12-15T14:20:00.000Z", ended_at: "2026-12-15T14:45:00.000Z" });
    expect(findMatch(row(), [brick, short, logged({ id: "full" })])?.id).toBe("full");
    expect(findMatch(row(), [brick])?.id).toBe("brick");
  });
  it("matches a strength session to a watch strength workout", () => {
    const session = logged({ id: "s", type: "strength", source: "strength_session", distance_m: null });
    expect(findMatch(row({ type: "strength", distance_m: null }), [session])?.id).toBe("s");
  });
});

describe("mergeValues", () => {
  it("fills only what the logged workout is missing", () => {
    expect(mergeValues(logged(), row())).toEqual({ elevation_m: 60, avg_hr: 148, max_hr: 171, energy_kcal: 520, avg_cadence: 172, environment: "outdoor" });
  });
  it("never overwrites what the athlete entered", () => {
    expect(mergeValues(logged({ avg_hr: 140, environment: "indoor" }), row())).not.toHaveProperty("avg_hr");
    expect(mergeValues(logged({ avg_hr: 140, environment: "indoor" }), row())).not.toHaveProperty("environment");
    expect(mergeValues(logged({ distance_m: 8050 }), row())).not.toHaveProperty("distance_m");
  });
  it("adds only heart rate and calories to a strength session", () => {
    const session = logged({ type: "strength", source: "strength_session", distance_m: null });
    expect(mergeValues(session, row({ type: "strength", distance_m: 1200, environment: "indoor" }))).toEqual({ avg_hr: 148, max_hr: 171, energy_kcal: 520 });
  });
  it("adds nothing to a brick", () => {
    expect(mergeValues(logged({ type: "brick" }), row())).toEqual({});
  });
  it("keeps environments that fit the sport", () => {
    expect(mergeValues(logged({ type: "swim" }), row({ type: "swim", environment: "pool" }))).toHaveProperty("environment", "pool");
    expect(mergeValues(logged({ type: "swim" }), row({ type: "swim", environment: "outdoor" }))).not.toHaveProperty("environment");
    expect(mergeValues(logged(), row({ environment: "pool" }))).not.toHaveProperty("environment");
  });
});

describe("planDiscipline", () => {
  it("maps activity types to plan disciplines", () => {
    expect(planDiscipline("run")).toBe("run");
    expect(planDiscipline("brick")).toBe("brick");
    expect(planDiscipline("mobility")).toBe("recovery");
    expect(planDiscipline("walk")).toBe("walk");
    expect(planDiscipline("hyrox")).toBe("hyrox");
    expect(planDiscipline("soccer")).toBe("sports");
    expect(planDiscipline("recovery")).toBe("recovery");
    expect(planDiscipline("other")).toBeNull();
  });
});

describe("localDate", () => {
  it("uses the athlete's time zone", () => {
    // 03:30 UTC on the 16th is still the evening of the 15th in Los Angeles.
    expect(localDate("2026-12-16T03:30:00.000Z", "America/Los_Angeles")).toBe("2026-12-15");
    expect(localDate("2026-12-16T03:30:00.000Z", "Europe/London")).toBe("2026-12-16");
  });
});

describe("pickLinks", () => {
  const tz = "America/Los_Angeles";
  const run = { id: "r1", type: "run", started_at: "2026-12-15T16:00:00.000Z" };
  it("links to the single open planned workout of that discipline that day", () => {
    const planned = [
      { id: "p-run", scheduled_date: "2026-12-15", discipline: "run" },
      { id: "p-swim", scheduled_date: "2026-12-15", discipline: "swim" },
      { id: "p-run-tomorrow", scheduled_date: "2026-12-16", discipline: "run" },
    ];
    expect(Object.fromEntries(pickLinks([run], planned, tz))).toEqual({ r1: "p-run" });
  });
  it("leaves it alone when two runs are planned that day", () => {
    const planned = [
      { id: "p1", scheduled_date: "2026-12-15", discipline: "run" },
      { id: "p2", scheduled_date: "2026-12-15", discipline: "run" },
    ];
    expect(pickLinks([run], planned, tz).size).toBe(0);
  });
  it("leaves it alone when two runs were imported that day", () => {
    const planned = [{ id: "p1", scheduled_date: "2026-12-15", discipline: "run" }];
    const second = { id: "r2", type: "run", started_at: "2026-12-16T01:00:00.000Z" }; // 5 pm local, same day
    expect(pickLinks([run, second], planned, tz).size).toBe(0);
  });
  it("does not link a walk or another day's workout", () => {
    const planned = [{ id: "p1", scheduled_date: "2026-12-14", discipline: "run" }];
    expect(pickLinks([run, { id: "w", type: "walk", started_at: run.started_at }], planned, tz).size).toBe(0);
  });
  it("links mobility to a recovery session", () => {
    const planned = [{ id: "rec", scheduled_date: "2026-12-15", discipline: "recovery" }];
    expect(pickLinks([{ id: "y", type: "mobility", started_at: run.started_at }], planned, tz).get("y")).toBe("rec");
  });
});

describe("describeMerged / undoValues", () => {
  it("names what was added", () => {
    expect(describeMerged({ avg_hr: 150, max_hr: 170 })).toBe("heart rate");
    expect(describeMerged({ avg_hr: 150, energy_kcal: 300 })).toBe("heart rate and calories");
    expect(describeMerged({ avg_hr: 150, distance_m: 5000, avg_power_w: 200 })).toBe("heart rate, distance and power");
    expect(describeMerged({})).toBeNull();
  });
  it("clears only values still as the import left them", () => {
    const now = { avg_hr: 150, max_hr: 175, distance_m: "5000" };
    expect(undoValues(now, { avg_hr: 150, max_hr: 170, distance_m: 5000 })).toEqual({ avg_hr: null, distance_m: null });
  });
});
