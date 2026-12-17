import { describe, expect, it } from "vitest";
import { dailyLatest, dailyMean, dailySum, display, parseMetrics, sleepNights, summarize, trailingAverage, weeklyTraining, sleepWindows, lowestFiveMinuteHr } from "@/lib/health/metrics";

// Local-time ISO strings, so day grouping works in any test time zone.
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString();
const seg = (start: string, end: string, state: string, src = "Oura") => ({ startDate: start, endDate: end, value: 0, sleepState: state, sourceName: src });

describe("daily aggregation", () => {
  it("means, latest and sums per day", () => {
    const s = [
      { startDate: at(2026, 12, 16, 7), endDate: at(2026, 12, 16, 7), value: 50 },
      { startDate: at(2026, 12, 16, 23), endDate: at(2026, 12, 16, 23), value: 70 },
      { startDate: at(2026, 12, 17, 7), endDate: at(2026, 12, 17, 7), value: 40 },
    ];
    expect(dailyMean(s, "hrv")).toEqual([{ day: "2026-12-16", metric: "hrv", value: 60 }, { day: "2026-12-17", metric: "hrv", value: 40 }]);
    expect(dailyLatest(s, "weight_kg")[0].value).toBe(70);
    expect(dailySum(s, "exercise_min")[0].value).toBe(120);
  });
  it("ignores bad values", () => {
    expect(dailyMean([{ startDate: at(2026, 12, 16, 7), endDate: at(2026, 12, 16, 7), value: NaN }], "hrv")).toEqual([]);
  });
});

describe("sleep", () => {
  it("totals stages for the night you woke up", () => {
    const rows = sleepNights([
      seg(at(2026, 12, 16, 23), at(2026, 12, 17, 1), "light"),
      seg(at(2026, 12, 17, 1), at(2026, 12, 17, 2), "deep"),
      seg(at(2026, 12, 17, 2), at(2026, 12, 17, 3, 30), "rem"),
      seg(at(2026, 12, 17, 3, 30), at(2026, 12, 17, 3, 45), "awake"),
    ]);
    const v = (m: string) => rows.find((r) => r.metric === m)?.value;
    expect(rows.every((r) => r.day === "2026-12-17")).toBe(true);
    expect(v("sleep_min")).toBe(270);
    expect(v("sleep_deep_min")).toBe(60);
    expect(v("sleep_rem_min")).toBe(90);
    expect(v("sleep_core_min")).toBe(120);
    expect(v("sleep_awake_min")).toBe(15);
  });
  it("uses one source per night instead of adding a watch and a ring together", () => {
    const rows = sleepNights([
      seg(at(2026, 12, 16, 23), at(2026, 12, 17, 6), "asleep", "Oura"),       // 7 h
      seg(at(2026, 12, 16, 23, 30), at(2026, 12, 17, 5), "asleep", "iPhone"), // 5.5 h
    ]);
    expect(rows.find((r) => r.metric === "sleep_min")!.value).toBe(420);
    expect(rows.some((r) => r.metric === "sleep_deep_min")).toBe(false); // no stage data → no stage rows
  });
  it("a nap in the evening counts toward the next day", () => {
    const rows = sleepNights([seg(at(2026, 12, 16, 18, 30), at(2026, 12, 16, 19), "asleep")]);
    expect(rows[0].day).toBe("2026-12-17");
  });
});

describe("parseMetrics", () => {
  it("keeps valid rows and drops out-of-range ones", () => {
    const r = parseMetrics({ rows: [
      { day: "2026-12-16", metric: "resting_hr", value: 52 },
      { day: "2026-12-16", metric: "resting_hr", value: 400 },
      { day: "2026-12-16", metric: "calories_eaten", value: 2000 },
      { day: "2027-01-01", metric: "hrv", value: 40 },
    ] }, "2026-12-17");
    expect(r.rows).toEqual([{ day: "2026-12-16", metric: "resting_hr", value: 52 }]);
    expect(r.dropped).toBe(3);
  });
  it("refuses a malformed body", () => {
    expect(() => parseMetrics({}, "2026-12-17")).toThrow();
  });
});

describe("summaries", () => {
  const pts = (from: number, n: number, v: (i: number) => number) =>
    Array.from({ length: n }, (_, i) => ({ day: `2026-11-${String(from + i).padStart(2, "0")}`, value: v(i) }));
  it("compares the last 7 days with the 30 before", () => {
    const s = summarize([...pts(1, 23, () => 50), ...pts(24, 7, () => 46)], "2026-11-30");
    expect(s.avg7).toBe(46);
    expect(s.avg30).toBe(50);
    expect(s.delta).toBe(-4);
    expect(s.latest!.day).toBe("2026-11-30");
  });
  it("no comparison without enough history", () => {
    expect(summarize(pts(28, 3, () => 50), "2026-11-30").delta).toBeNull();
    expect(summarize([], "2026-11-30").latest).toBeNull();
  });
  it("trailing average smooths weight", () => {
    const t = trailingAverage([{ day: "2026-11-01", value: 80 }, { day: "2026-11-02", value: 82 }, { day: "2026-11-10", value: 79 }]);
    expect(t[1].value).toBe(81);
    expect(t[2].value).toBe(79); // the first two are outside the 7-day window
  });
  it("displays sleep in hours and weight in pounds", () => {
    expect(display("sleep_min", 425).value).toBe("7h 5m");
    expect(display("weight_kg", 80, "imperial")).toEqual({ value: "176.4", unit: "lb" });
  });
});

describe("weeklyTraining", () => {
  it("puts training time and recovery averages in the same week", () => {
    const rows = weeklyTraining(
      [{ started_at: "2026-12-08T15:00:00Z", duration_s: 3600 }, { started_at: "2026-12-10T15:00:00Z", duration_s: 5400 }, { started_at: "2026-12-15T15:00:00Z", duration_s: null }],
      { resting_hr: [{ day: "2026-12-08", value: 50 }, { day: "2026-12-09", value: 54 }], sleep_min: [{ day: "2026-12-16", value: 420 }] },
      ["2026-12-07", "2026-12-14"],
      (iso) => iso.slice(0, 10),
    );
    expect(rows[0]).toMatchObject({ week: "2026-12-07", hours: 2.5, sessions: 2, restingHr: 52, hrv: null, sleepMin: null });
    expect(rows[1]).toMatchObject({ hours: 0, sessions: 1, restingHr: null, sleepMin: 420 });
  });
});

describe("resting heart rate from overnight heart rate", () => {
  it("finds the sleep window from the source with the most sleep", () => {
    const w = sleepWindows([
      seg(at(2026, 12, 16, 23), at(2026, 12, 17, 2), "light", "Oura"),
      seg(at(2026, 12, 17, 2), at(2026, 12, 17, 2, 20), "awake", "Oura"),
      seg(at(2026, 12, 17, 2, 20), at(2026, 12, 17, 6, 30), "deep", "Oura"),
      seg(at(2026, 12, 17, 1), at(2026, 12, 17, 3), "asleep", "iPhone"),
    ]);
    expect(w).toEqual([{ day: "2026-12-17", start: at(2026, 12, 16, 23), end: at(2026, 12, 17, 6, 30) }]);
  });
  it("takes the lowest 5-minute average while asleep", () => {
    const start = Date.parse(at(2026, 12, 17, 0));
    const hr = Array.from({ length: 300 }, (_, i) => {
      const v = i >= 200 && i < 205 ? 48 : i === 100 ? 40 : 60; // one stray low reading doesn't count on its own
      return { startDate: new Date(start + i * 60_000).toISOString(), endDate: new Date(start + i * 60_000).toISOString(), value: v };
    });
    hr.push({ startDate: at(2026, 12, 17, 12), endDate: at(2026, 12, 17, 12), value: 30 }); // outside the window
    expect(lowestFiveMinuteHr(hr, { start: at(2026, 12, 17, 0), end: at(2026, 12, 17, 5) })).toBe(48);
  });
  it("needs at least an hour of readings", () => {
    const hr = [0, 10, 20].map((m) => ({ startDate: at(2026, 12, 17, 1, m), endDate: at(2026, 12, 17, 1, m), value: 50 }));
    expect(lowestFiveMinuteHr(hr, { start: at(2026, 12, 17, 0), end: at(2026, 12, 17, 6) })).toBeNull();
  });
});
