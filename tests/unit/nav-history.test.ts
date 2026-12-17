import { describe, expect, it } from "vitest";
import { backTarget, pushLeaving, safeReturnTo } from "@/lib/nav-history";

const walk = (...steps: string[]) => steps.slice(1).reduce<string[]>((st, to, i) => pushLeaving(st, steps[i], to), []);

describe("in-app back", () => {
  it("returns to the page you came from, not the tile's own section", () => {
    const st = walk("/dashboard", "/train/activity/abc");
    expect(backTarget(st, "/train/activity/abc").target).toBe("/dashboard");
  });
  it("skips edit forms so saving then going back doesn't reopen the form", () => {
    const st = walk("/stats?m=2026-12", "/train/activity/abc", "/train/activity/abc/edit", "/train/activity/abc");
    expect(backTarget(st, "/train/activity/abc").target).toBe("/stats?m=2026-12");
  });
  it("keeps where you were on the calendar", () => {
    const st = walk("/plan?d=2027-02-10#2027-02-10", "/plan/workout/x");
    expect(backTarget(st, "/plan/workout/x").target).toBe("/plan?d=2027-02-10#2027-02-10");
  });
  it("doesn't loop when you follow a link back to an earlier page", () => {
    const st = walk("/dashboard", "/health", "/stats", "/health");
    expect(st).toEqual(["/dashboard", "/stats"]);
    const first = backTarget(st, "/health");
    expect(first.target).toBe("/stats");
    expect(backTarget(first.rest, "/stats").target).toBe("/dashboard");
  });
  it("has nothing to go back to on a page opened directly", () => {
    expect(backTarget([], "/plan/settings").target).toBeNull();
  });
});

describe("safeReturnTo", () => {
  it("keeps in-app paths and refuses anything else", () => {
    expect(safeReturnTo("/stats?m=2026-12", "/train")).toBe("/stats?m=2026-12");
    expect(safeReturnTo("https://evil.example", "/train")).toBe("/train");
    expect(safeReturnTo("//evil.example", "/train")).toBe("/train");
    expect(safeReturnTo("", "/train")).toBe("/train");
    expect(safeReturnTo(null, "/train")).toBe("/train");
  });
  it("never returns to the page that was removed", () => {
    expect(safeReturnTo("/train/activity/abc/edit", "/train", "/train/activity/abc")).toBe("/train");
    expect(safeReturnTo("/plan?d=2027-01-04", "/train", "/train/activity/abc")).toBe("/plan?d=2027-01-04");
  });
});
