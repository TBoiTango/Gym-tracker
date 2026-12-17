// Choices offered in onboarding, shared by the page and the save action.
import type { ActivityType } from "@/lib/activity-types";

export type EventKind = "triathlon" | "running" | "cycling" | "hyrox" | "crossfit" | "other";

/** Event kinds, the plan-picker group each opens, and the sports it implies. */
export const EVENTS: { key: EventKind; label: string; hint: string; group: string | null; sports: ActivityType[] }[] = [
  { key: "triathlon", label: "Triathlon", hint: "Sprint to Ironman", group: "Triathlon", sports: ["swim", "bike", "run"] },
  { key: "running", label: "Running Race", hint: "5K to marathon", group: "Running", sports: ["run"] },
  { key: "cycling", label: "Cycling Event", hint: "Century or gran fondo", group: "Cycling", sports: ["bike"] },
  { key: "hyrox", label: "HYROX", hint: "Run + 8 stations", group: "Hybrid", sports: ["hyrox", "run", "strength"] },
  { key: "crossfit", label: "CrossFit Competition", hint: "Local comp or the Open", group: "Hybrid", sports: ["crossfit", "strength"] },
  { key: "other", label: "Something Else", hint: "Import a plan or build your own", group: null, sports: [] },
];

export type Interest = "run" | "bike" | "swim" | "strength" | "hyrox" | "crossfit" | "row" | "mobility" | "pilates" | "walk" | "climb" | "sports";

export const INTERESTS: { key: Interest; label: string }[] = [
  { key: "run", label: "Running" },
  { key: "bike", label: "Cycling" },
  { key: "swim", label: "Swimming" },
  { key: "strength", label: "Strength" },
  { key: "hyrox", label: "HYROX" },
  { key: "crossfit", label: "CrossFit & HIIT" },
  { key: "row", label: "Rowing" },
  { key: "mobility", label: "Yoga & Mobility" },
  { key: "pilates", label: "Pilates" },
  { key: "walk", label: "Walking & Hiking" },
  { key: "climb", label: "Climbing" },
  { key: "sports", label: "Team Sports" },
];

/** Everything the athlete trains: the event's sports plus anything else they picked. */
export function sportsFor(event: EventKind | null, interests: Interest[]): ActivityType[] {
  const fromEvent = EVENTS.find((e) => e.key === event)?.sports ?? [];
  const all = new Set<ActivityType>([...fromEvent, ...interests]);
  if (all.has("walk")) all.add("hike");
  return Array.from(all);
}
