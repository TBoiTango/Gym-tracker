// One week of a plan before it's created: day, session, intensity and size.
import { disciplineStyle } from "@/lib/disciplines";
import { formatDistance, formatSwimDistance } from "@/lib/units";
import { swimTotal } from "@/lib/plan/swim";
import { weekMinutes } from "@/lib/templates/catalog";
import type { TemplateWeek } from "@/lib/templates/types";
import type { UnitSystem } from "@/lib/preferences";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hours = (m: number) => `${Math.round(m / 30) / 2} h`;

export default function WeekPreview({ title, week, units, open }: { title: string; week: TemplateWeek; units: UnitSystem; open?: boolean }) {
  const total = weekMinutes({ ...week, workouts: week.workouts.filter((w) => !w.title.startsWith("Race day:")) });
  return (
    <details open={open} className="rounded-2xl border border-gray-800 bg-gray-900">
      <summary className="flex cursor-pointer items-baseline justify-between px-4 py-3 text-sm font-semibold">
        <span>{title}</span>
        <span className="text-xs font-normal text-gray-500">{week.label} · about {hours(total)}</span>
      </summary>
      <ul className="divide-y divide-gray-800 border-t border-gray-800">
        {week.workouts.map((w, i) => {
          const st = disciplineStyle(w.discipline);
          const detail = w.steps?.kind === "swim"
            ? formatSwimDistance(swimTotal(w.steps.segments), units)
            : w.distance_m ? formatDistance(w.distance_m, units, w.distance_m >= 10000 ? 0 : 1)
            : w.duration_min ? `${w.duration_min} min` : null;
          return (
            <li key={i} className="flex items-start gap-3 px-4 py-2.5">
              <span className="w-8 shrink-0 text-xs text-gray-500">{DAYS[w.day]}</span>
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${st.bg}`} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{w.title}{!w.required && <span className="text-gray-500"> · optional</span>}</span>
                {w.intensity && <span className="block text-xs text-gray-500">{w.intensity}</span>}
              </span>
              {detail && <span className="shrink-0 text-xs text-gray-400">{detail}</span>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
