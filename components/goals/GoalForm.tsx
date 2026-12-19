// Add or edit a goal. Picks sensible units and choices as the athlete fills it in.
"use client";

import { useState } from "react";
import Link from "next/link";
import { createGoal, updateGoal } from "@/app/(protected)/goals/actions";
import { distanceUnit, fromMetres, type Goal, type GoalMetric, type GoalPeriod, type GoalSport } from "@/lib/goals";
import type { UnitSystem } from "@/lib/preferences";

const SPORTS: [GoalSport, string][] = [["run", "Run"], ["bike", "Bike"], ["swim", "Swim"], ["strength", "Strength"], ["any", "Any"]];
const PERIODS: [GoalPeriod, string][] = [["week", "Each week"], ["month", "Each month"], ["year", "This year"], ["custom", "Dates"]];

const field = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white";
const chip = (on: boolean) =>
  `rounded-xl border px-3 py-2 text-sm font-semibold ${on ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-800 text-gray-400 hover:border-gray-600"}`;

// The stored target in the unit the form asks for.
function amountFor(g: Goal, units: UnitSystem): string {
  if (g.metric === "distance") {
    const u = distanceUnit(g.sport, units);
    const v = fromMetres(g.target, u);
    return String(u === "yd" || u === "m" ? Math.round(v) : Math.round(v * 10) / 10);
  }
  if (g.metric === "duration") return String(Math.round((g.target / 3600) * 100) / 100);
  return String(g.target);
}

export default function GoalForm({ units, today, goal }: { units: UnitSystem; today: string; goal?: Goal }) {
  const [sport, setSport] = useState<GoalSport>(goal?.sport ?? "run");
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? "distance");
  const [period, setPeriod] = useState<GoalPeriod>(goal?.period ?? "month");
  const distanceOk = sport === "swim" || sport === "bike" || sport === "run";
  const m: GoalMetric = !distanceOk && metric === "distance" ? "sessions" : metric;
  const unit = m === "distance" ? distanceUnit(sport, units) : m === "duration" ? "hours" : "sessions";

  return (
    <form action={goal ? updateGoal.bind(null, goal.id) : createGoal} className="space-y-4">
      <input type="hidden" name="sport" value={sport} />
      <input type="hidden" name="metric" value={m} />
      <input type="hidden" name="period" value={period} />
      <input type="hidden" name="unit" value={unit} />

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">Sport</p>
        <div className="flex flex-wrap gap-2">
          {SPORTS.map(([k, l]) => <button key={k} type="button" onClick={() => setSport(k)} className={chip(sport === k)}>{l}</button>)}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">Measure</p>
        <div className="flex flex-wrap gap-2">
          {distanceOk && <button type="button" onClick={() => setMetric("distance")} className={chip(m === "distance")}>Distance</button>}
          <button type="button" onClick={() => setMetric("sessions")} className={chip(m === "sessions")}>Sessions</button>
          <button type="button" onClick={() => setMetric("duration")} className={chip(m === "duration")}>Time</button>
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500">When</p>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map(([k, l]) => <button key={k} type="button" onClick={() => setPeriod(k)} className={chip(period === k)}>{l}</button>)}
        </div>
        {period === "custom" && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs text-gray-400">From<input name="starts_on" type="date" defaultValue={goal?.starts_on ?? today} required className={`${field} mt-1`} /></label>
            <label className="text-xs text-gray-400">To<input name="ends_on" type="date" defaultValue={goal?.ends_on ?? undefined} required className={`${field} mt-1`} /></label>
          </div>
        )}
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-500">Target</span>
        <span className="flex items-center gap-2">
          <input name="amount" type="number" defaultValue={goal ? amountFor(goal, units) : undefined} min={0} step="any" required inputMode="decimal" className={field} placeholder={m === "distance" ? (unit === "yd" || unit === "m" ? "8000" : "60") : m === "duration" ? "6" : "3"} />
          <span className="w-16 shrink-0 text-sm text-gray-400">{unit}</span>
        </span>
      </label>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-500">Name (optional)</span>
        <input name="title" maxLength={80} defaultValue={goal?.title ?? ""} className={field} placeholder="e.g. Base miles" />
      </label>

      {goal ? (
        <div className="flex gap-2">
          <Link href="/goals" className="flex-1 rounded-xl border border-gray-700 py-3 text-center font-semibold text-gray-300 hover:text-white">Cancel</Link>
          <button className="flex-1 rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">Save Goal</button>
        </div>
      ) : (
        <button className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">Add Goal</button>
      )}
    </form>
  );
}
