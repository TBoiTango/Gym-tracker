// Home card: active goals with progress, plus this month's plan milestones.
import Link from "next/link";
import { firstOfMonth, type ISODate } from "@/lib/plan/dates";
import { loadGoals } from "@/lib/goals-server";
import { disciplineStyle } from "@/lib/disciplines";
import GoalBar from "@/components/goals/GoalBar";
import { setMilestoneDone } from "@/app/(protected)/plan/actions";
import type { UnitSystem } from "@/lib/preferences";
import type { createServerClient } from "@/lib/supabase/server";

type Props = {
  supabase: ReturnType<typeof createServerClient>;
  userId: string;
  planId?: string | null;
  today: ISODate;
  tz: string;
  units: UnitSystem;
};

export default async function GoalsCard({ supabase, userId, planId, today, tz, units }: Props) {
  const [goals, { data: ms }] = await Promise.all([
    loadGoals(supabase, userId, tz, today),
    planId
      ? supabase.from("milestones").select("id, discipline, target_text, status")
          .eq("plan_id", planId).eq("target_month", firstOfMonth(today)).order("discipline")
      : Promise.resolve({ data: [] as { id: string; discipline: string; target_text: string; status: string }[] }),
  ]);
  const milestones = ms ?? [];
  const month = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

  return (
    <section className="rounded-3xl border border-gray-800 bg-gray-900 p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Goals</h2>
        <Link href="/goals" className="text-xs font-semibold text-gray-400 hover:text-white">{goals.length ? "Manage →" : "Set a goal →"}</Link>
      </div>

      {goals.length === 0 ? (
        <p className="mt-2 text-sm text-gray-400">Set a target like 60 miles of running a month or 3 strength sessions a week, and track it here.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {goals.slice(0, 4).map(({ goal, p }) => <GoalBar key={goal.id} goal={goal} p={p} units={units} />)}
          {goals.length > 4 && <Link href="/goals" className="block text-xs text-gray-500 hover:text-gray-300">+{goals.length - 4} more</Link>}
        </div>
      )}

      {milestones.length > 0 && (
        <div className="mt-5 border-t border-gray-800 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{month} milestones</p>
          <ul className="mt-2 space-y-1">
            {milestones.map((m) => {
              const d = disciplineStyle(m.discipline);
              const isDone = m.status === "done";
              return (
                <li key={m.id}>
                  <form action={setMilestoneDone.bind(null, m.id, !isDone, "/dashboard")}>
                    <button className="flex w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left hover:bg-gray-800/50" aria-pressed={isDone}>
                      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] ${isDone ? `${d.bg} border-transparent text-on-color` : "border-gray-600"}`}>{isDone ? "✓" : ""}</span>
                      <span className={`text-xs font-semibold ${d.text} w-12`}>{d.label === "Swimming" ? "Swim" : d.label === "Cycling" ? "Bike" : d.label === "Running" ? "Run" : d.label}</span>
                      <span className={`text-sm ${isDone ? "text-gray-500 line-through" : "text-gray-200"}`}>{m.target_text}</span>
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
