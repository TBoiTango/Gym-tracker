// Manual entry for any endurance or other activity. Works with no watch.
//   ?type=<any loggable type>   ?planned=<planned workout id>
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext, WORKOUT_COLUMNS, type PlannedWorkout } from "@/lib/plan/server";
import { disciplineStyle } from "@/lib/disciplines";
import { formatDay } from "@/lib/plan/dates";
import { targetSummary } from "@/lib/plan/format";
import { logActivity } from "../actions";
import { Distance, Duration, input, label } from "@/components/activity/ActivityFields";
import BackLink from "@/components/shell/BackLink";
import PageTour from "@/components/shell/PageTour";

import { ACTIVITY, LOGGABLE, hasDistance, isActivityType } from "@/lib/activity-types";

const TYPES = LOGGABLE.map((t) => [t, ACTIVITY[t].label] as const);

export default async function LogActivityPage({ searchParams }: { searchParams: { type?: string; planned?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, units, today, tz } = ctx;

  let planned: PlannedWorkout | null = null;
  if (searchParams.planned) {
    const { data } = await supabase.from("planned_workouts").select(WORKOUT_COLUMNS).eq("id", searchParams.planned).eq("user_id", user.id).maybeSingle();
    planned = (data as PlannedWorkout | null) ?? null;
  }
  const fromPlan = planned && planned.discipline !== "strength" && isActivityType(planned.discipline) && LOGGABLE.includes(planned.discipline) ? planned.discipline : null;
  const requested = TYPES.find(([t]) => t === searchParams.type)?.[0];
  const type: string = fromPlan ?? requested ?? "";

  // Step 1: choose a type.
  if (!type) {
    return (
      <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
        <div>
          <BackLink fallback={"/train"} className="text-sm text-gray-400 hover:text-white" />
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Log an Activity</h1>
        </div>
        <Link href="/train/log/strength" className="flex items-center justify-between rounded-2xl border border-strength-500/40 bg-strength-500/10 px-4 py-4">
          <span>
            <span className="block font-semibold">Strength</span>
            <span className="block text-xs text-gray-400">Push, pull, legs and more. The AI builds the workout.</span>
          </span>
          <span className="text-gray-500">›</span>
        </Link>
        <div className="grid grid-cols-2 gap-3">
          {TYPES.map(([t, l]) => {
            const d = disciplineStyle(t);
            return (
              <Link key={t} href={`/train/log?type=${t}`} className={`rounded-2xl border ${d.border} ${d.bgSoft} px-4 py-4 font-semibold`}>
                {l}
              </Link>
            );
          })}
        </div>
      </main>
    );
  }

  const d = disciplineStyle(type);
  const date = planned?.scheduled_date && planned.scheduled_date <= today ? planned.scheduled_date : today;
  const swim = type === "swim";
  const envOptions = swim ? [["pool", "Pool"], ["open_water", "Open Water"]] : [["outdoor", "Outdoor"], ["indoor", "Indoor"]];
  const defaultEnv = planned?.environment ?? envOptions[0][0];

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={planned ? `/plan/workout/${planned.id}` : "/train/log"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Log {TYPES.find(([t]) => t === type)?.[1] ?? "Activity"}</h1>
      </div>

      {planned && (
        <div className={`rounded-2xl border ${d.border} ${d.bgSoft} px-4 py-3 text-sm`}>
          <p className={`text-xs font-semibold uppercase tracking-wider ${d.text}`}>Planned · {formatDay(planned.scheduled_date)}</p>
          <p className="font-semibold">{planned.title}</p>
          {targetSummary(planned, units) && <p className="text-gray-300">{targetSummary(planned, units)}</p>}
        </div>
      )}

      <form action={logActivity} className="space-y-5">
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="tz" value={tz} />
        {planned && <input type="hidden" name="planned_workout_id" value={planned.id} />}

        <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="when">
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className={label}>Date</span>
              <input type="date" name="date" defaultValue={date} max={today} required className={input} />
            </label>
            <label className="block"><span className={label}>Start Time</span>
              <input type="time" name="time" defaultValue="07:00" className={input} />
            </label>
          </div>
          {type !== "brick" && ["swim", "bike", "run", "row"].includes(type) && (
            <fieldset>
              <legend className={label}>Where</legend>
              <div className="grid grid-cols-2 gap-2">
                {envOptions.map(([v, l]) => (
                  <label key={v} className="flex items-center gap-2 rounded-xl border border-gray-700 px-3 py-2.5 text-sm has-[:checked]:border-gray-400">
                    <input type="radio" name="environment" value={v} defaultChecked={v === defaultEnv} className="accent-violet-500" /> {l}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <label className="block"><span className={label}>Title (Optional)</span>
            <input name="title" defaultValue={planned?.title ?? ""} className={input} maxLength={120} />
          </label>
        </section>

        {type === "brick" ? (
          <>
            <section className="space-y-4 rounded-2xl border border-bike-500/30 bg-gray-900 p-4" data-tour="amount">
              <p className="text-sm font-semibold text-bike-400">Bike Leg</p>
              <Duration prefix="bike_dur" title="Duration" />
              <Distance prefix="bike_dist" title="Distance" units={units} />
            </section>
            <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
              <p className="text-sm font-semibold text-gray-300">Transition (Optional)</p>
              <Duration prefix="t2_dur" title="Duration" />
            </section>
            <section className="space-y-4 rounded-2xl border border-run-500/30 bg-gray-900 p-4">
              <p className="text-sm font-semibold text-run-400">Run Leg</p>
              <Duration prefix="run_dur" title="Duration" />
              <Distance prefix="run_dist" title="Distance" units={units} />
            </section>
          </>
        ) : (
          <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="amount">
            <Duration prefix="dur" title="Duration (moving time)" />
            {hasDistance(type) && <Distance prefix="dist" title={swim ? "Distance Swum" : "Distance"} units={units} swim={swim} />}
          </section>
        )}

        <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="effort">
          <p className="text-sm font-semibold text-gray-300">Effort</p>
          <label className="block"><span className={label}>RPE (1 = very easy, 10 = maximal)</span>
            <input type="number" name="rpe" min={1} max={10} inputMode="numeric" className={input} />
          </label>
          <details>
            <summary className="cursor-pointer text-sm text-gray-400">Heart Rate, Power, Cadence, Elevation (Optional)</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block"><span className={label}>Avg HR</span><input type="number" name="avg_hr" min={30} max={250} inputMode="numeric" className={input} /></label>
              <label className="block"><span className={label}>Max HR</span><input type="number" name="max_hr" min={30} max={250} inputMode="numeric" className={input} /></label>
              {(type === "bike" || type === "brick") && (
                <label className="block"><span className={label}>Avg Power (W)</span><input type="number" name="avg_power" min={0} max={2500} inputMode="numeric" className={input} /></label>
              )}
              <label className="block"><span className={label}>Avg Cadence</span><input type="number" name="avg_cadence" min={0} max={250} inputMode="numeric" className={input} /></label>
              {!swim && (
                <label className="block col-span-2"><span className={label}>Elevation Gain</span>
                  <div className="flex gap-2">
                    <input type="number" name="elev" min={0} inputMode="numeric" className={input} />
                    <select name="elev_unit" defaultValue={units === "imperial" ? "ft" : "m"} className="rounded-xl border border-gray-700 bg-gray-950 px-2 text-white"><option value="ft">ft</option><option value="m">m</option></select>
                  </div>
                </label>
              )}
            </div>
          </details>
          <label className="block"><span className={label}>Notes</span>
            <textarea name="notes" rows={3} className={input} maxLength={4000} placeholder="How did it feel?" />
          </label>
          {planned && (
            <label className="flex items-center gap-3 text-sm text-gray-300">
              <input type="checkbox" name="partial" className="h-5 w-5 accent-violet-500" /> Only Partly Completed
            </label>
          )}
        </section>

        <button data-tour="save" className={`w-full rounded-xl ${d.bg} py-3.5 font-semibold text-on-color`}>Save Activity</button>
        <p className="text-center text-xs text-gray-500">Leave anything you didn't measure blank — it will show as unavailable, not zero.</p>
      </form>

      <PageTour id="log-activity" steps={[
        { target: "when", title: "1. When and Where", body: "The date and start time, and whether it was indoors or outside (pool or open water for swims). A title is optional." },
        { target: "amount", title: "2. How Long and How Far", body: "Moving time and distance. A brick has a bike leg, an optional transition and a run leg." },
        { target: "effort", title: "3. How It Felt", body: "RPE is effort from 1 (very easy) to 10 (all out). Heart rate, power and cadence are optional; leave blank anything you did not measure." },
        { target: "save", title: "4. Save", body: "Adds it to your stats. When you log from a planned workout, that workout is marked done." },
      ]} />
    </main>
  );
}
