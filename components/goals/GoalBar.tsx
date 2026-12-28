// One goal with its progress bar and an "on track" marker for the time elapsed.
import { disciplineStyle } from "@/lib/disciplines";
import { formatGoalValue, goalTitle, periodLabel, type Goal, type GoalProgress } from "@/lib/goals";
import type { UnitSystem } from "@/lib/preferences";

export default function GoalBar({ goal, p, units }: { goal: Goal; p: GoalProgress; units: UnitSystem }) {
  const label = periodLabel(goal, p.from);
  const d = disciplineStyle(goal.sport === "any" ? "other" : goal.sport);
  const pct = Math.min(100, p.fraction * 100);
  const behind = !p.done && p.expected > 0 && p.fraction < p.expected - 0.1;
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">{label}</p>
          <p className="truncate text-sm font-medium">{goalTitle(goal, units)}</p>
        </div>
        <p className={`tabular shrink-0 text-xs ${p.done ? "text-run-400" : "text-gray-400"}`}>
          {`${formatGoalValue(goal, p.value, units)} / ${formatGoalValue(goal, goal.target, units)}`}{p.done && " ✓"}
        </p>
      </div>
      <div className="relative mt-1.5 h-2 rounded-full bg-gray-800">
        <div className={`h-2 rounded-full ${goal.sport === "any" ? "bg-accent-500" : d.bg}`} style={{ width: `${pct}%` }} />
        {!p.done && p.expected > 0 && p.expected < 1 && (
          <span className="absolute -top-0.5 h-3 w-px bg-gray-500" style={{ left: `${p.expected * 100}%` }} title="Where you'd be at an even pace" />
        )}
      </div>
      <p className="mt-1 text-[11px] text-gray-500">
        {p.done ? `Goal of ${formatGoalValue(goal, goal.target, units)} reached` : p.daysLeft === 0 ? "Last Day" : `${p.daysLeft} ${p.daysLeft === 1 ? "day" : "days"} left`}
        {behind && " · a little behind pace"}
      </p>
    </div>
  );
}
