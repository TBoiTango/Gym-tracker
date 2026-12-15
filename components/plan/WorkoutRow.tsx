import Link from "next/link";
import { disciplineStyle } from "@/lib/disciplines";
import { targetSummary, STATUS_CLASS, STATUS_LABEL } from "@/lib/plan/format";
import type { PlannedWorkout } from "@/lib/plan/server";
import type { UnitSystem } from "@/lib/preferences";

export default function WorkoutRow({ w, units }: { w: PlannedWorkout; units: UnitSystem }) {
  const d = disciplineStyle(w.discipline);
  const summary = targetSummary(w, units);
  return (
    <Link
      href={`/plan/workout/${w.id}`}
      className={`flex items-center gap-3 rounded-xl border border-gray-800 bg-gray-900 px-3 py-2.5 transition-colors hover:border-gray-600 ${
        w.status === "skipped" ? "opacity-60" : ""
      }`}
    >
      <span className={`h-9 w-1 shrink-0 rounded-full ${d.bg}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {w.title}
          {!w.required && <span className="ml-1.5 text-xs font-normal text-gray-500">optional</span>}
        </p>
        <p className="truncate text-xs text-gray-400">
          <span className={d.text}>{d.label}</span>
          {summary && <> · {summary}</>}
        </p>
      </div>
      {w.status !== "planned" && (
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLASS[w.status]}`}>
          {STATUS_LABEL[w.status]}
        </span>
      )}
    </Link>
  );
}
