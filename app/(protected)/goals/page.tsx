// Goals — targets the athlete sets; progress comes from logged activities.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { loadGoals } from "@/lib/goals-server";
import { goalTitle } from "@/lib/goals";
import GoalBar from "@/components/goals/GoalBar";
import GoalForm from "@/components/goals/GoalForm";
import { archiveGoal, deleteGoal, restoreGoal } from "./actions";
import BackLink from "@/components/shell/BackLink";

const ERRORS: Record<string, string> = {
  amount: "Enter a target above zero.",
  dates: "Pick a start and end date, with the end on or after the start.",
  distance: "Distance goals work for swim, bike or run.",
  invalid: "Something in that goal wasn't valid. Try again.",
  save: "Couldn't save the goal. Try again.",
};

export default async function GoalsPage({ searchParams }: { searchParams: { error?: string; edit?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, today, tz, units } = ctx;
  const [active, archived] = await Promise.all([
    loadGoals(supabase, user.id, tz, today, "active"),
    loadGoals(supabase, user.id, tz, today, "archived"),
  ]);

  const editing = active.find(({ goal }) => goal.id === searchParams.edit)?.goal ?? null;
  const error = searchParams.error && ERRORS[searchParams.error];

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      <div>
        <BackLink fallback={"/dashboard"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Goals</h1>
        <p className="mt-1 text-sm text-gray-400">Set your own targets. Progress fills in from what you log.</p>
      </div>

      <section className="space-y-5 rounded-3xl border border-gray-800 bg-gray-900 p-5">
        {active.length === 0 ? (
          <p className="text-sm text-gray-400">No goals yet. Add one below, such as 60 miles of running a month or 3 strength sessions a week.</p>
        ) : (
          active.map(({ goal, p }) => editing?.id === goal.id ? (
            <div key={goal.id} id="edit" className="rounded-2xl border border-accent-500/40 p-4">
              <h2 className="mb-4 text-sm font-semibold">Edit Goal</h2>
              {error && <p className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}
              <GoalForm units={units} today={today} goal={goal} />
            </div>
          ) : (
            <div key={goal.id} className="space-y-2">
              <GoalBar goal={goal} p={p} units={units} />
              <div className="flex items-center justify-end gap-4">
                <Link href={`/goals?edit=${goal.id}#edit`} scroll={false} className="flex items-center text-xs font-semibold text-gray-300 hover:text-white" style={{ minHeight: 28 }}>Edit</Link>
                <form action={archiveGoal.bind(null, goal.id)}>
                  <button className="text-xs text-gray-500 hover:text-gray-300" style={{ minHeight: 28 }}>Archive</button>
                </form>
              </div>
            </div>
          ))
        )}
      </section>

      <section id="add" className="scroll-mt-20 rounded-3xl border border-gray-800 bg-gray-900 p-5">
        <h2 className="mb-4 text-sm font-semibold">Add a Goal</h2>
        {error && !editing && (
          <p className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
        )}
        <GoalForm units={units} today={today} />
      </section>

      {archived.length > 0 && (
        <details className="rounded-3xl border border-gray-800 p-5">
          <summary className="cursor-pointer text-sm font-semibold text-gray-300">Archived ({archived.length})</summary>
          <ul className="mt-3 divide-y divide-gray-800">
            {archived.map(({ goal }) => (
              <li key={goal.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate text-gray-400">{goalTitle(goal, units)}</span>
                <span className="flex shrink-0 gap-3">
                  <form action={restoreGoal.bind(null, goal.id)}><button className="text-xs text-gray-300 hover:text-white">Restore</button></form>
                  <form action={deleteGoal.bind(null, goal.id)}><button className="text-xs text-red-400 hover:text-red-300">Delete</button></form>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}
