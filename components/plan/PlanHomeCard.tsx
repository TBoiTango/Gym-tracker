// Home card for the active training plan: today's workouts, or the next ones
// coming up, with a link into the Plan tab. Renders nothing without a plan.
import Link from "next/link";
import { currentTrainingWeek, formatDay } from "@/lib/plan/dates";
import { getActivePlan, getContext, WORKOUT_COLUMNS, type PlannedWorkout } from "@/lib/plan/server";
import WorkoutRow from "@/components/plan/WorkoutRow";

export default async function PlanHomeCard() {
  const ctx = await getContext();
  if (!ctx) return null;
  const { supabase, user, today, units } = ctx;

  const plan = await getActivePlan(supabase, user.id);
  if (!plan) return null;

  const { data } = await supabase
    .from("planned_workouts").select(WORKOUT_COLUMNS)
    .eq("user_id", user.id).or(`plan_id.eq.${plan.id},plan_id.is.null`)
    .gte("scheduled_date", today).neq("status", "skipped")
    .order("scheduled_date").order("sort").limit(12);
  const upcoming = (data ?? []) as PlannedWorkout[];

  const todays = upcoming.filter((w) => w.scheduled_date === today);
  const nextDate = upcoming.find((w) => w.scheduled_date > today)?.scheduled_date;
  const shown = todays.length ? todays : upcoming.filter((w) => w.scheduled_date === nextDate);
  const week = currentTrainingWeek(plan, today);

  return (
    <section className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{plan.name}</p>
          <p className="text-xs text-gray-400">
            {week === 0
              ? `Starts ${formatDay(plan.start_date, { weekday: "short", month: "short", day: "numeric" })}`
              : `Week ${week}`}
          </p>
        </div>
        <Link href="/plan" className="shrink-0 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 hover:border-gray-500">
          Open plan →
        </Link>
      </div>
      <p className="pt-1 text-xs font-semibold uppercase tracking-wider text-gray-500">
        {todays.length ? "Today" : nextDate ? `Next up · ${formatDay(nextDate, { weekday: "long", month: "short", day: "numeric" })}` : "Nothing scheduled"}
      </p>
      {shown.length > 0 && <div className="space-y-2">{shown.map((w) => <WorkoutRow key={w.id} w={w} units={units} />)}</div>}
    </section>
  );
}
