// Short human-readable targets for a planned workout.
import type { UnitSystem } from "@/lib/preferences";
import { formatDistance, formatSwimDistance } from "@/lib/units";

export function formatMinutes(seconds: number | null | undefined): string | null {
  if (seconds == null) return null;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function targetSummary(
  w: { discipline: string; duration_s: number | null; distance_m: number | null },
  units: UnitSystem
): string {
  const parts: string[] = [];
  const dur = formatMinutes(w.duration_s);
  if (dur) parts.push(dur);
  if (w.distance_m != null) {
    // Swim prescriptions are written in pool metres, so they stay in metres for everyone.
    parts.push(w.discipline === "swim" ? formatSwimDistance(w.distance_m, "metric") : formatDistance(w.distance_m, units));
  }
  return parts.join(" · ");
}

export const STATUS_LABEL: Record<string, string> = {
  planned: "Planned", completed: "Done", partial: "Partial", skipped: "Skipped",
};

export const STATUS_CLASS: Record<string, string> = {
  planned: "border-gray-700 text-gray-400",
  completed: "border-run-500/50 bg-run-500/10 text-run-400",
  partial: "border-recovery-500/50 bg-recovery-500/10 text-recovery-400",
  skipped: "border-gray-700 text-gray-500 line-through",
};
