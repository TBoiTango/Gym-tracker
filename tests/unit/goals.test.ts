import { describe, expect, it } from "vitest";
import { goalProgress, goalRange, goalTitle, toMetres, type Goal } from "@/lib/goals";

const TZ = "America/Los_Angeles";
const base: Goal = { id: "g", title: null, sport: "run", metric: "distance", period: "month", target: toMetres(20, "mi"), starts_on: null, ends_on: null, status: "active" };
const acts = [
  { type: "run", title: "Run", started_at: "2026-12-02T15:00:00Z", duration_s: 3000, distance_m: toMetres(6, "mi") },
  { type: "run", title: "Run", started_at: "2026-12-15T15:00:00Z", duration_s: 2400, distance_m: toMetres(4, "mi") },
  { type: "strength", title: "Push Day", started_at: "2026-12-14T20:00:00Z", duration_s: 3600, distance_m: null },
  { type: "strength", title: "Legs Day", started_at: "2026-12-16T20:00:00Z", duration_s: 3000, distance_m: null },
  { type: "run", title: "Run", started_at: "2026-11-28T15:00:00Z", duration_s: 3000, distance_m: toMetres(6, "mi") },
];

describe("goalRange", () => {
  it("covers week, month, year and custom", () => {
    expect(goalRange({ period: "week", starts_on: null, ends_on: null }, "2026-12-16")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(goalRange({ period: "month", starts_on: null, ends_on: null }, "2026-12-16")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(goalRange({ period: "year", starts_on: null, ends_on: null }, "2026-12-16")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(goalRange({ period: "custom", starts_on: "2027-01-01", ends_on: "2027-03-31" }, "2026-12-16")).toEqual({ from: "2027-01-01", to: "2027-03-31" });
  });
});

describe("goalProgress", () => {
  it("monthly run distance counts only this month", () => {
    const p = goalProgress(base, acts, [], TZ, "2026-12-16");
    expect(p.fraction).toBeCloseTo(0.5, 5);
    expect(p.done).toBe(false);
    expect(p.expected).toBeCloseTo(16 / 31, 5);
    expect(p.daysLeft).toBe(15);
  });
  it("weekly strength sessions", () => {
    const p = goalProgress({ ...base, sport: "strength", metric: "sessions", period: "week", target: 2 }, acts, [], TZ, "2026-12-16");
    expect(p.value).toBe(2);
    expect(p.done).toBe(true);
  });
  it("weekly training time for any sport", () => {
    const p = goalProgress({ ...base, sport: "any", metric: "duration", period: "week", target: 5 * 3600 }, acts, [], TZ, "2026-12-16");
    expect(p.value).toBe(2400 + 3600 + 3000);
  });
  it("custom range that hasn't started expects nothing yet", () => {
    const p = goalProgress({ ...base, period: "custom", starts_on: "2027-01-01", ends_on: "2027-01-31" }, acts, [], TZ, "2026-12-16");
    expect(p.value).toBe(0);
    expect(p.expected).toBe(0);
  });
});

describe("goalTitle", () => {
  it("describes the goal in the athlete's units", () => {
    expect(goalTitle(base, "imperial")).toBe("Run 20.0 mi a month");
    expect(goalTitle({ ...base, sport: "swim", target: toMetres(8000, "yd") }, "imperial")).toBe("Swim 8,000 yd a month");
    expect(goalTitle({ ...base, sport: "strength", metric: "sessions", period: "week", target: 3 }, "imperial")).toBe("Strength 3 sessions a week");
    expect(goalTitle({ ...base, title: "Base miles" }, "metric")).toBe("Base miles");
  });
});

describe("periodLabel", () => {
  it("names the time frame", async () => {
    const { periodLabel } = await import("@/lib/goals");
    expect(periodLabel({ period: "month", starts_on: null, ends_on: null }, "2026-12-16")).toBe("Monthly · Dec");
    expect(periodLabel({ period: "week", starts_on: null, ends_on: null }, "2026-12-16")).toBe("Weekly · Dec 14–20");
    expect(periodLabel({ period: "week", starts_on: null, ends_on: null }, "2026-12-30")).toBe("Weekly · Dec 28–Jan 3");
    expect(periodLabel({ period: "year", starts_on: null, ends_on: null }, "2026-12-16")).toBe("Yearly · 2026");
    expect(periodLabel({ period: "custom", starts_on: "2027-01-01", ends_on: "2027-03-31" }, "2026-12-16")).toBe("Jan 1 – Mar 31, 2027");
  });
});
