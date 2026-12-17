// Import a training plan from a plan file (JSON). See docs/plan-format.md.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { hasActivePlan } from "@/lib/plan/create";
import { addDays, mondayOf, weekdayIndex } from "@/lib/plan/dates";
import ImportPlanForm from "@/components/plan/ImportPlanForm";
import BackLink from "@/components/shell/BackLink";

export default async function ImportPlanPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const blocked = await hasActivePlan(ctx.supabase, ctx.user.id);
  const nextMonday = weekdayIndex(ctx.today) === 0 ? ctx.today : addDays(mondayOf(ctx.today), 7);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/plan"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Import a Plan</h1>
        <p className="mt-1 text-sm text-gray-400">
          Paste or upload a Workout Buddy plan file from a coach, a friend, or one you exported. You'll see exactly
          what it creates before anything is saved.
        </p>
      </div>

      <ImportPlanForm defaultStart={nextMonday} units={ctx.units} blocked={blocked} />

      <details className="rounded-2xl border border-gray-800 bg-gray-900 text-sm">
        <summary className="cursor-pointer p-4 font-semibold">How a Plan File Is Laid Out</summary>
        <div className="space-y-2 border-t border-gray-800 p-4 text-gray-300">
          <p>It's JSON with <code>"format": "workout-buddy.plan"</code> and <code>"version": 1</code>, a <code>name</code>, and a list of <code>weeks</code>.</p>
          <p>Each week lists <code>workouts</code> with a <code>day</code> (Mon–Sun or 0–6), a <code>discipline</code> (swim, bike, run, strength, brick, recovery, other), a <code>title</code>, and optional <code>duration_min</code>, <code>distance</code> (e.g. <code>{"{ \"value\": 5, \"unit\": \"mi\" }"}</code>), <code>intensity</code>, <code>instructions</code> and <code>required</code> (false = optional).</p>
          <p>Swim sets, strength exercises and brick legs go in <code>steps</code>. Phases use week numbers; milestones use <code>month_offset</code> (0 = the first month).</p>
          <p>Weeks are relative, so the same file works with any start date. Tap "Load an example" to see a full one, or export your current plan from Plan settings.</p>
          <p className="text-gray-500">JSON Schema: <a href="/schemas/workout-buddy-plan-v1.json" className="underline">workout-buddy-plan-v1.json</a></p>
        </div>
      </details>
    </main>
  );
}
