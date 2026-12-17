import Link from "next/link";
import { redirect } from "next/navigation";
import { getActivePlan, getContext } from "@/lib/plan/server";
import { isValidISODate } from "@/lib/plan/dates";
import WorkoutFields from "@/components/plan/WorkoutFields";
import { addWorkout } from "../actions";
import BackLink from "@/components/shell/BackLink";

export default async function NewWorkoutPage({ searchParams }: { searchParams: { date?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const plan = await getActivePlan(ctx.supabase, ctx.user.id);
  const date = isValidISODate(searchParams.date) ? searchParams.date : ctx.today;

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={`/plan?d=${date}`} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Add a Workout</h1>
      </div>
      <form action={addWorkout} className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        {plan && <input type="hidden" name="plan_id" value={plan.id} />}
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-300">Date</span>
          <input type="date" name="date" defaultValue={date} required className="w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white" />
        </label>
        <WorkoutFields units={ctx.units} />
        <button className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">Add to Calendar</button>
      </form>
    </main>
  );
}
