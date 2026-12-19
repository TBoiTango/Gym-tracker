import { describe, expect, it } from "vitest";
import { boardRange, feedFigures, rankBoard, shareFromForm, timeAgo, type BoardRow } from "@/lib/groups";
import { isInvitePath, safeNextPath } from "@/lib/next-path";

const row = (name: string, days: number | null, sessions: number | null, dur: number | null, shares = true): BoardRow => ({
  user_id: name, member_name: name, is_me: false, shares_workouts: shares,
  active_days: days, sessions, duration_s: dur, swim_m: null, bike_m: null, run_m: null, key_done: null, key_required: null,
});

describe("rankBoard", () => {
  it("ranks by active days, then sessions, then time, with shared ranks for ties", () => {
    const out = rankBoard([row("A", 3, 3, 100), row("B", 5, 5, 50), row("C", 3, 4, 10), row("D", 3, 3, 100)]);
    expect(out.map((r) => [r.member_name, r.rank])).toEqual([["B", 1], ["C", 2], ["A", 3], ["D", 3]]);
  });
  it("puts members who don't share last, unranked", () => {
    const out = rankBoard([row("Hidden", null, null, null, false), row("A", 0, 0, 0)]);
    expect(out.map((r) => [r.member_name, r.rank])).toEqual([["A", 1], ["Hidden", null]]);
  });
  it("treats a hidden duration as zero for ordering only", () => {
    const out = rankBoard([row("A", 2, 2, null), row("B", 2, 2, 60)]);
    expect(out[0].member_name).toBe("B");
    expect(out[1].duration_s).toBeNull();
  });
});

describe("boardRange", () => {
  it("week runs Monday → today", () => expect(boardRange("week", "2026-12-17")).toEqual({ from: "2026-12-14", to: "2026-12-17" }));
  it("month runs the 1st → today", () => expect(boardRange("month", "2026-12-17")).toEqual({ from: "2026-12-01", to: "2026-12-17" }));
});

describe("feedFigures", () => {
  it("run: distance, time, weighted pace, heart rate", () => {
    expect(feedFigures({ type: "run", duration_s: 1800, distance_m: 5000, avg_hr: 150, avg_power_w: null }, "metric"))
      .toEqual(["5.0 km", "30:00", "6:00 /km", "♥ 150"]);
  });
  it("swim pace is per 100", () => {
    expect(feedFigures({ type: "swim", duration_s: 1200, distance_m: 1000, avg_hr: null, avg_power_w: null }, "metric"))
      .toEqual(["1,000 m", "20:00", "2:00 /100m"]);
  });
  it("bike shows speed", () => {
    expect(feedFigures({ type: "bike", duration_s: 3600, distance_m: 32186.88, avg_hr: null, avg_power_w: 180 }, "imperial"))
      .toEqual(["20.0 mi", "1:00:00", "20.0 mph", "180 W"]);
  });
  it("hidden or missing values are left out, never shown as zero", () => {
    expect(feedFigures({ type: "run", duration_s: null, distance_m: null, avg_hr: null, avg_power_w: null }, "imperial")).toEqual([]);
    expect(feedFigures({ type: "strength", duration_s: 2700, distance_m: null, avg_hr: null, avg_power_w: null }, "imperial")).toEqual(["45:00"]);
  });
});

describe("shareFromForm", () => {
  it("unchecked boxes are off", () => {
    const fd = new FormData();
    fd.set("share_workouts", "on");
    fd.set("share_plan", "on");
    expect(shareFromForm(fd)).toEqual({
      share_workouts: true, share_distance: false, share_duration: false, share_heart: false, share_plan: true,
      share_routine: false, share_steps: false, share_health: false,
    });
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-17T20:00:00Z");
  it("minutes and hours", () => {
    expect(timeAgo("2026-12-17T19:50:00Z", now, "UTC")).toBe("10 min ago");
    expect(timeAgo("2026-12-17T15:00:00Z", now, "UTC")).toBe("5 h ago");
  });
  it("yesterday in the viewer's time zone", () => expect(timeAgo("2026-12-16T12:00:00Z", now, "UTC")).toBe("Yesterday"));
});

describe("next paths", () => {
  it("accepts internal paths only", () => {
    expect(safeNextPath("/groups/join/abc")).toBe("/groups/join/abc");
    expect(safeNextPath("//evil.com")).toBeNull();
    expect(safeNextPath("https://evil.com")).toBeNull();
    expect(safeNextPath("/\\evil.com")).toBeNull();
  });
  it("only invite links survive sign-up", () => {
    expect(isInvitePath("/groups/join/" + "a".repeat(64))).toBe(true);
    expect(isInvitePath("/settings")).toBe(false);
  });
});

describe("default sharing", () => {
  it("everything starts on, steps and sleep/recovery included", async () => {
    const { DEFAULT_SHARE, shareArgs, SHARE_CATEGORIES } = await import("@/lib/groups");
    expect(SHARE_CATEGORIES.every((c) => DEFAULT_SHARE[c.key])).toBe(true);
    expect(shareArgs(DEFAULT_SHARE)).toMatchObject({ p_share_steps: true, p_share_health: true, p_share_routine: true });
  });
});
