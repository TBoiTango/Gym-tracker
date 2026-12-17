// Form inputs shared by "Log an activity" and "Edit activity". Values are
// shown in the athlete's units; the server action converts back to base units.
import { M_PER_MILE, M_PER_YARD } from "@/lib/units";

export const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white";
export const small = "w-full rounded-xl border border-gray-700 bg-gray-950 px-2 py-2.5 text-center text-white tabular";
export const label = "mb-1 block text-sm font-medium text-gray-300";

export function Duration({ prefix, title, seconds }: { prefix: string; title: string; seconds?: number | null }) {
  const parts = seconds != null
    ? { h: Math.floor(seconds / 3600), m: Math.floor((seconds % 3600) / 60), s: Math.round(seconds % 60) }
    : null;
  return (
    <fieldset>
      <legend className={label}>{title}</legend>
      <div className="grid grid-cols-3 gap-2">
        {(["h", "m", "s"] as const).map((u) => (
          <label key={u} className="relative">
            <input name={`${prefix}_${u}`} type="number" min={0} max={u === "h" ? 48 : 59} inputMode="numeric" className={small}
              aria-label={`${title} ${u}`} defaultValue={parts ? parts[u] : undefined} />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-500">{u}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Metres → the number shown in the first unit of the picker. */
function shown(metres: number, unit: string): string {
  const v = unit === "mi" ? metres / M_PER_MILE : unit === "km" ? metres / 1000 : unit === "yd" ? metres / M_PER_YARD : metres;
  return unit === "mi" || unit === "km" ? String(Math.round(v * 100) / 100) : String(Math.round(v));
}

export function Distance({ prefix, title, units, swim, metres }: {
  prefix: string; title: string; units: "imperial" | "metric"; swim?: boolean; metres?: number | null;
}) {
  const opts = swim ? (units === "imperial" ? ["yd", "m"] : ["m", "yd"]) : units === "imperial" ? ["mi", "km"] : ["km", "mi"];
  return (
    <div>
      <span className={label}>{title}</span>
      <div className="flex gap-2">
        <input name={prefix} type="number" min={0} step="any" inputMode="decimal" className={input} aria-label={title}
          defaultValue={metres != null ? shown(metres, opts[0]) : undefined} />
        <select name={`${prefix}_unit`} defaultValue={opts[0]} className="rounded-xl border border-gray-700 bg-gray-950 px-2 text-white" aria-label={`${title} unit`}>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    </div>
  );
}
