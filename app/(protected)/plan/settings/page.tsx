import Link from "next/link";
import { redirect } from "next/navigation";
import { getActivePlan, getContext, templateWeeksStatus } from "@/lib/plan/server";
import { currentTrainingWeek, formatDay, isValidISODate, mondayOf } from "@/lib/plan/dates";
import { addTemplateWeeks, archivePlan, repeatWeek, setCurrentWeek, setPlanPaused, shiftPlan, updatePlanSettings } from "../actions";
import { parseLeveled } from "@/lib/plan/level";
import { LEVEL_LABEL } from "@/lib/templates/catalog";
import BackLink from "@/components/shell/BackLink";

const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white";
const label = "mb-1 block text-sm font-medium text-gray-300";
const card = "space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4";
const primary = "w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600";
const secondary = "w-full rounded-xl border border-gray-700 py-3 font-semibold text-gray-200 hover:border-gray-500";

export default async function PlanSettingsPage({ searchParams }: { searchParams: { week?: string; saved?: string; n?: string; error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const plan = await getActivePlan(ctx.supabase, ctx.user.id);
  if (!plan) redirect("/plan");

  const week = currentTrainingWeek(plan, ctx.today);
  const grow = await templateWeeksStatus(ctx.supabase, plan);
  const leveled = parseLeveled(plan.template_key);
  const weekStart = mondayOf(isValidISODate(searchParams.week) ? searchParams.week : ctx.today);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/plan"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Plan Settings</h1>
        {searchParams.saved && (
          <p className="mt-1 text-sm text-run-400">
            {searchParams.saved === "weeks" ? `Added ${searchParams.n ?? "the"} weeks to your plan.` : "Saved."}
          </p>
        )}
        {searchParams.error && <p role="alert" className="mt-1 text-sm text-danger-300">Couldn&apos;t do that: {searchParams.error}</p>}
      </div>

      {grow && (
        <section id="more-weeks" className="space-y-3 rounded-2xl border border-accent-500/40 bg-gray-900 p-4">
          <div>
            <p className="font-semibold">Add weeks {grow.have + 1}–{grow.total}</p>
            <p className="text-sm text-gray-400">
              Your plan has weeks 1–{grow.have}. The rest of the plan, through race week, is now ready: maintenance, aerobic base,
              endurance and triathlon build, race-specific, peak and taper, following your phases and monthly targets.
              They continue straight on from week {grow.have}. Blocks you&apos;ve added apply to them too, and everything stays editable.
            </p>
          </div>
          <form action={addTemplateWeeks.bind(null, plan.id)}>
            <button className={primary}>Add weeks {grow.have + 1}–{grow.total}</button>
          </form>
        </section>
      )}

      <form action={updatePlanSettings.bind(null, plan.id)} className={card}>
        <label className="block"><span className={label}>Plan Name</span>
          <input name="name" defaultValue={plan.name} className={input} maxLength={120} />
        </label>
        <label className="block"><span className={label}>Start Date</span>
          <input type="date" name="start_date" defaultValue={plan.start_date} required className={input} />
          <span className="mt-1 block text-xs text-gray-500">Changing it moves every unfinished workout by the same number of days. Completed workouts stay where they are.</span>
        </label>
        <label className="block"><span className={label}>Race</span>
          <input name="race_name" defaultValue={plan.race_name ?? ""} placeholder="Race name" className={input} maxLength={120} />
        </label>
        <label className="block"><span className={label}>Race Date</span>
          <input type="date" name="race_date" defaultValue={plan.race_date ?? ""} className={input} />
        </label>
        <label className="flex items-center gap-3 text-sm text-gray-300">
          <input type="checkbox" name="race_date_provisional" defaultChecked={plan.race_date_provisional} className="h-5 w-5 accent-violet-500" />
          Race date is provisional (not yet officially confirmed)
        </label>
        <button className={primary}>Save Plan Details</button>
      </form>

      {leveled && (
        <section className={card}>
          <div>
            <p className="font-semibold">Level: {LEVEL_LABEL[leveled.level]}</p>
            <p className="text-sm text-gray-400">Too easy or too much? Switch the rest of the plan to another level. You&apos;ll see what changes before anything is saved.</p>
          </div>
          <Link href="/plan/level" className={secondary + " block text-center"}>Change Level</Link>
        </section>
      )}

      <form action={setCurrentWeek.bind(null, plan.id)} className={card}>
        <div>
          <p className="font-semibold">Current Training Week</p>
          <p className="text-sm text-gray-400">
            {week === 0 ? "Not started yet." : `You're in week ${week}${plan.week_override ? " (set manually)" : ""}.`} If you started late or took time off, set the week you're actually on.
          </p>
        </div>
        <input type="hidden" name="tz" value={ctx.tz} />
        <input type="number" name="week" min={1} max={60} defaultValue={week || ""} placeholder="Week number" className={input} />
        <button className={secondary}>Set Current Week</button>
        <p className="text-xs text-gray-500">Leave it empty and save to go back to counting from the start date.</p>
      </form>

      <section className={card}>
        <div>
          <p className="font-semibold">Repeat a Week</p>
          <p className="text-sm text-gray-400">
            Copies the week of {formatDay(weekStart, { month: "short", day: "numeric" })} into the following week and pushes everything after it back 7 days. Use it when a week didn't go to plan.
          </p>
        </div>
        <form action={repeatWeek.bind(null, plan.id, weekStart)}>
          <button className={secondary}>Repeat week of {formatDay(weekStart, { month: "short", day: "numeric" })}</button>
        </form>
        <p className="text-xs text-gray-500">To repeat a different week, open it in the calendar and follow the Plan settings link there.</p>
      </section>

      <section className={card}>
        <div>
          <p className="font-semibold">Ramadan, Vacation or Travel</p>
          <p className="text-sm text-gray-400">Add a block for those dates and choose a lighter week, a modified routine (no pool, bike or gym) or time off. Removing the block puts everything back.</p>
        </div>
        <Link href="/plan/blocks" className={secondary + " block text-center"}>Manage Blocks</Link>
      </section>

      <form action={shiftPlan.bind(null, plan.id)} className={card}>
        <div>
          <p className="font-semibold">Shift the Plan</p>
          <p className="text-sm text-gray-400">Travel, illness or a busy stretch? Move every unfinished workout from a date onward. Use a negative number to bring them forward.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={label}>From</span>
            <input type="date" name="from" defaultValue={ctx.today} required className={input} />
          </label>
          <label className="block"><span className={label}>Days</span>
            <input type="number" name="days" min={-120} max={120} defaultValue={7} required className={input} />
          </label>
        </div>
        <button className={secondary}>Shift Workouts</button>
      </form>

      <section className={card}>
        <p className="font-semibold">{plan.status === "paused" ? "Plan Is Paused" : "Pause the Plan"}</p>
        <p className="text-sm text-gray-400">
          Pausing marks the plan as on hold. Nothing is deleted. When you come back, use “Shift the plan” to move the remaining workouts to your return date.
        </p>
        <form action={setPlanPaused.bind(null, plan.id, plan.status !== "paused")}>
          <button className={secondary}>{plan.status === "paused" ? "Resume Plan" : "Pause Plan"}</button>
        </form>
      </section>

      <section className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h2 className="font-semibold">Export</h2>
        <p className="text-sm text-gray-400">
          Download this plan as a plan file. Weeks are relative, so you or a friend can import it with any start date.
        </p>
        <a href="/api/export?file=plan.json" className={secondary + " block text-center"}>Download plan file</a>
      </section>

      <details className="rounded-2xl border border-gray-800 bg-gray-900">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-400">Archive Plan</summary>
        <div className="space-y-3 border-t border-gray-800 p-4">
          <p className="text-sm text-gray-400">
            Archiving removes the plan from your calendar so you can start a new one. Your logged workouts are kept.
          </p>
          <form action={archivePlan.bind(null, plan.id)}>
            <button className="w-full rounded-xl border border-red-500/40 py-3 font-semibold text-red-400 hover:bg-red-500/10">Archive This Plan</button>
          </form>
        </div>
      </details>
    </main>
  );
}
