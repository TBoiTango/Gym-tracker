import { describe, it, expect } from "vitest";
import { unseenReleases, RELEASES, type Release } from "@/lib/whats-new";

const rs: Release[] = [
  { id: "c", date: "2026-12-26", items: [] },
  { id: "b", date: "2026-12-20", items: [] },
  { id: "a", date: "2026-12-01", items: [] },
];

describe("unseenReleases", () => {
  it("shows releases newer than the last seen", () => {
    expect(unseenReleases("a", "2026-12-26", rs).map((r) => r.id)).toEqual(["c", "b"]);
    expect(unseenReleases("c", "2026-12-26", rs)).toEqual([]);
  });
  it("shows the last week when nothing was seen", () => {
    expect(unseenReleases(null, "2026-12-26", rs).map((r) => r.id)).toEqual(["c", "b"]);
  });
  it("shows the newest for an unknown id", () => {
    expect(unseenReleases("gone", "2026-12-26", rs).map((r) => r.id)).toEqual(["c"]);
  });
  it("keeps release ids unique and newest first", () => {
    expect(new Set(RELEASES.map((r) => r.id)).size).toBe(RELEASES.length);
    expect([...RELEASES].sort((x, y) => y.date.localeCompare(x.date))).toEqual(RELEASES);
  });
});
