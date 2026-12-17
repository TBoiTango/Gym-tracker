import { describe, expect, it } from "vitest";
import { titleCase } from "@/lib/text";

describe("titleCase", () => {
  it.each([
    ["Easy run", "Easy Run"],
    ["Technique swim (optional)", "Technique Swim (Optional)"],
    ["Long ride + brick run", "Long Ride + Brick Run"],
    ["Race day: IRONMAN 70.3 La Quinta", "Race Day: IRONMAN 70.3 La Quinta"],
    ["Brick: ride then run", "Brick: Ride Then Run"],
    ["Goal event: a time trial", "Goal Event: A Time Trial"],
    ["Legs & core", "Legs & Core"],
    ["Upper-body strength", "Upper-Body Strength"],
    ["Open-water swim", "Open-Water Swim"],
    ["Swim with race-pace 100s", "Swim with Race-Pace 100s"],
    ["1 km repeats", "1 km Repeats"],
    ["Easy swim with openers", "Easy Swim with Openers"],
    ["Strength A", "Strength A"],
    ["Recovery week", "Recovery Week"],
    ["Pre-race shakeout", "Pre-Race Shakeout"],
  ])("%s → %s", (a, b) => expect(titleCase(a)).toBe(b));
});
