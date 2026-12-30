// Release notes shown once in the What's New popup when someone opens the app
// after an update. Add an entry (newest first) with every feature release.
import type { ISODate } from "@/lib/plan/dates";

export type ReleaseItem = { title: string; body: string; href?: string };
export type Release = { id: string; date: ISODate; items: ReleaseItem[] };

export const RELEASES: Release[] = [
  {
    id: "2026-12-30-manual-vo2-hrv",
    date: "2026-12-30",
    items: [
      { title: "Enter VO₂ Max and HRV", body: "Watches like Garmin don't share VO₂ max or HRV with Apple Health. You can now enter them yourself on Health, under each card.", href: "/health#vo2max" },
    ],
  },
  {
    id: "2026-12-28-new-goals",
    date: "2026-12-28",
    items: [
      { title: "New Week, New Goals", body: "When a goal's week, month, year or dates finish, you'll see how you did and can repeat it, change the target, add a new one or skip it.", href: "/goals" },
    ],
  },
  {
    id: "2026-12-27-goals",
    date: "2026-12-27",
    items: [
      { title: "Completed Goals", body: "Finished goals now keep showing their target next to your total, so you can see what you aimed for.", href: "/goals" },
    ],
  },
  {
    id: "2026-12-26-calories",
    date: "2026-12-26",
    items: [
      { title: "Daily Calories", body: "Stats now estimates how many calories you burn a day from your movement and workouts. Add a goal weight to get a daily target.", href: "/stats/energy" },
      { title: "Heaviest Set", body: "Lifting now shows your heaviest set from last time, not your final one, so building up and backing off doesn't hide your best." },
    ],
  },
  {
    id: "2026-12-25-records",
    date: "2026-12-25",
    items: [
      { title: "Personal Records", body: "Your longest and fastest swims, rides and runs, and your biggest training week.", href: "/stats/records" },
      { title: "Fitness and Fatigue", body: "Health shows your training load over time and whether you're fresh or worn down.", href: "/health" },
      { title: "Finish Time Trend", body: "The race finish estimate on Plan now shows how it has moved week by week.", href: "/plan" },
    ],
  },
];

/** Releases to show: anything newer than the last one seen, or, never having seen one, the last week's. */
export function unseenReleases(seenId: string | null, today: ISODate, releases: Release[] = RELEASES): Release[] {
  if (seenId) {
    const i = releases.findIndex((r) => r.id === seenId);
    return i === -1 ? releases.slice(0, 1) : releases.slice(0, i);
  }
  const weekAgo = new Date(Date.parse(today + "T00:00:00Z") - 7 * 86400000).toISOString().slice(0, 10);
  return releases.filter((r) => r.date >= weekAgo);
}
