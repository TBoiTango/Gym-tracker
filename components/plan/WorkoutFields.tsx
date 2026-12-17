// Shared inputs for adding or editing a planned workout. Plain form fields so
// they work with server actions and without client JavaScript.
import type { UnitSystem } from "@/lib/preferences";
import { metresToMiles } from "@/lib/units";

const OPTIONS = [
  ["swim", "Swim"], ["bike", "Bike"], ["run", "Run"], ["strength", "Strength"],
  ["brick", "Brick (bike → run)"], ["recovery", "Recovery / mobility"], ["other", "Other"],
] as const;

const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white";

export default function WorkoutFields({
  units, initial,
}: {
  units: UnitSystem;
  initial?: {
    title?: string; discipline?: string; duration_s?: number | null; distance_m?: number | null;
    intensity?: string | null; instructions?: string | null; required?: boolean;
  };
}) {
  const disc = initial?.discipline ?? "run";
  const land = units === "imperial" ? "mi" : "km";
  const distDefault =
    initial?.distance_m == null ? "" :
    disc === "swim" ? String(Math.round(initial.distance_m)) :
    units === "imperial" ? metresToMiles(initial.distance_m).toFixed(2) : (initial.distance_m / 1000).toFixed(2);

  return (
    <div className="space-y-4">
      <input type="hidden" name="units" value={units} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-300">Title</span>
        <input name="title" defaultValue={initial?.title ?? ""} placeholder="e.g. Easy run" className={input} maxLength={120} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-300">Discipline</span>
        <select name="discipline" defaultValue={disc} className={input}>
          {OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-300">Duration (min)</span>
          <input name="duration_min" type="number" min={0} max={1440} step={1} inputMode="numeric"
            defaultValue={initial?.duration_s != null ? Math.round(initial.duration_s / 60) : ""} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-300">Distance</span>
          <input name="distance" type="number" min={0} step="any" inputMode="decimal" defaultValue={distDefault} className={input} />
          <span className="mt-1 block text-[11px] text-gray-500">Swim in metres; bike/run in {land}</span>
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-300">Intensity / Targets</span>
        <input name="intensity" defaultValue={initial?.intensity ?? ""} placeholder="e.g. Easy, HR 125–145" className={input} maxLength={200} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-300">Instructions</span>
        <textarea name="instructions" rows={3} defaultValue={initial?.instructions ?? ""} className={input} maxLength={2000} />
      </label>
      <label className="flex items-center gap-3 text-sm text-gray-300">
        <input type="checkbox" name="required" defaultChecked={initial?.required ?? true} className="h-5 w-5 accent-violet-500" />
        Required Workout (Unticked = Optional)
      </label>
    </div>
  );
}
