// Edit a workout: one logged by hand or imported (Apple Health, a file).
// Blank fields mean "not measured" and show as unavailable.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { todayIn } from "@/lib/plan/dates";
import { disciplineStyle } from "@/lib/disciplines";
import { Distance, Duration, input, label } from "@/components/activity/ActivityFields";
import { updateActivity } from "../../../actions";
import BackLink from "@/components/shell/BackLink";

const TYPES = [
  ["run", "Run"], ["bike", "Bike"], ["swim", "Swim"], ["walk", "Walk"], ["hike", "Hike"],
  ["soccer", "Soccer"], ["mobility", "Mobility"], ["recovery", "Recovery"], ["other", "Other"],
] as const;

function localTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

export default async function EditActivityPage({ params, searchParams }: { params: { id: string }; searchParams: { error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, units, tz, today } = ctx;

  const { data: a } = await supabase.from("activities").select("*").eq("id", params.id).eq("user_id", user.id).maybeSingle();
  if (!a) notFound();
  const { data: segs } = a.type === "brick"
    ? await supabase.from("activity_segments").select("type, duration_s, distance_m").eq("activity_id", a.id).order("seq")
    : { data: [] as { type: string; duration_s: number | null; distance_m: number | null }[] };
  const leg = (t: string) => segs?.find((s) => s.type === t);

  const locked = a.source === "strength_session";
  const isBrick = a.type === "brick";
  const swim = a.type === "swim";
  const d = disciplineStyle(a.type === "mobility" ? "recovery" : ["walk", "hike", "soccer"].includes(a.type) ? "other" : a.type);
  const envOptions = swim ? [["pool", "Pool"], ["open_water", "Open water"]] : [["outdoor", "Outdoor"], ["indoor", "Indoor"]];
  const imported = a.source.startsWith("import:");

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={`/train/activity/${a.id}`} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Edit {a.title ?? "activity"}</h1>
        {imported && <p className="mt-1 text-xs text-gray-500">Imported workouts can be edited too. A later sync won&apos;t overwrite your changes.</p>}
      </div>

      {searchParams.error && <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-400" role="alert">{searchParams.error}</p>}

      <form action={updateActivity.bind(null, a.id)} className="space-y-5">
        <input type="hidden" name="tz" value={tz} />

        <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          {locked ? (
            <p className="text-sm text-gray-400">Type, time and duration come from the strength session. Edit the heart rate, calories, effort and notes here.</p>
          ) : (
            <>
              {!isBrick && (
                <label className="block"><span className={label}>Type</span>
                  <select name="type" defaultValue={a.type} className={input}>
                    {TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}
                  </select>
                </label>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block"><span className={label}>Date</span>
                  <input type="date" name="date" defaultValue={todayIn(tz, new Date(a.started_at))} max={today} required className={input} />
                </label>
                <label className="block"><span className={label}>Start Time</span>
                  <input type="time" name="time" defaultValue={localTime(a.started_at, tz)} className={input} />
                </label>
              </div>
              {!isBrick && (
                <fieldset>
                  <legend className={label}>Where</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {[...envOptions, ["", "Not set"]].map(([v, l]) => (
                      <label key={v} className="flex items-center gap-2 rounded-xl border border-gray-700 px-3 py-2.5 text-sm has-[:checked]:border-gray-400">
                        <input type="radio" name="environment" value={v} defaultChecked={(a.environment ?? "") === v} className="accent-violet-500" /> {l}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </>
          )}
          <label className="block"><span className={label}>Title</span>
            <input name="title" defaultValue={a.title ?? ""} className={input} maxLength={120} />
          </label>
        </section>

        {!locked && (isBrick ? (
          <>
            <section className="space-y-4 rounded-2xl border border-bike-500/30 bg-gray-900 p-4">
              <p className="text-sm font-semibold text-bike-400">Bike Leg</p>
              <Duration prefix="bike_dur" title="Duration" seconds={leg("bike")?.duration_s} />
              <Distance prefix="bike_dist" title="Distance" units={units} metres={leg("bike")?.distance_m} />
            </section>
            <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
              <p className="text-sm font-semibold text-gray-300">Transition (optional)</p>
              <Duration prefix="t2_dur" title="Duration" seconds={leg("transition")?.duration_s} />
            </section>
            <section className="space-y-4 rounded-2xl border border-run-500/30 bg-gray-900 p-4">
              <p className="text-sm font-semibold text-run-400">Run Leg</p>
              <Duration prefix="run_dur" title="Duration" seconds={leg("run")?.duration_s} />
              <Distance prefix="run_dist" title="Distance" units={units} metres={leg("run")?.distance_m} />
            </section>
          </>
        ) : (
          <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
            <Duration prefix="dur" title="Duration" seconds={a.duration_s} />
            <Distance prefix="dist" title={swim ? "Distance Swum" : "Distance"} units={units} swim={swim} metres={a.distance_m} />
          </section>
        ))}

        <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className={label}>Avg HR</span><input type="number" name="avg_hr" min={30} max={250} inputMode="numeric" defaultValue={a.avg_hr ?? undefined} className={input} /></label>
            <label className="block"><span className={label}>Max HR</span><input type="number" name="max_hr" min={30} max={250} inputMode="numeric" defaultValue={a.max_hr ?? undefined} className={input} /></label>
            <label className="block"><span className={label}>Active Calories</span><input type="number" name="energy_kcal" min={0} max={20000} inputMode="numeric" defaultValue={a.energy_kcal ?? undefined} className={input} /></label>
            <label className="block"><span className={label}>RPE (1–10)</span><input type="number" name="rpe" min={1} max={10} inputMode="numeric" defaultValue={a.rpe ?? undefined} className={input} /></label>
            {(a.type === "bike" || isBrick) && (
              <label className="block"><span className={label}>Avg Power (W)</span><input type="number" name="avg_power" min={0} max={2500} inputMode="numeric" defaultValue={a.avg_power_w ?? undefined} className={input} /></label>
            )}
            {!locked && (
              <label className="block"><span className={label}>Avg Cadence</span><input type="number" name="avg_cadence" min={0} max={250} inputMode="numeric" defaultValue={a.avg_cadence ?? undefined} className={input} /></label>
            )}
            {!locked && !swim && (
              <label className="col-span-2 block"><span className={label}>Elevation Gain</span>
                <div className="flex gap-2">
                  <input type="number" name="elev" min={0} inputMode="numeric" className={input}
                    defaultValue={a.elevation_m == null ? undefined : units === "imperial" ? Math.round(a.elevation_m / 0.3048) : Math.round(a.elevation_m)} />
                  <select name="elev_unit" defaultValue={units === "imperial" ? "ft" : "m"} className="rounded-xl border border-gray-700 bg-gray-950 px-2 text-white"><option value="ft">ft</option><option value="m">m</option></select>
                </div>
              </label>
            )}
          </div>
          <label className="block"><span className={label}>Notes</span>
            <textarea name="notes" rows={3} className={input} maxLength={4000} defaultValue={a.notes ?? ""} />
          </label>
        </section>

        <button className={`w-full rounded-xl ${d.bg} py-3.5 font-semibold text-on-color`}>Save Changes</button>
        <p className="text-center text-xs text-gray-500">Clear a field to mark it as not measured. It will show as unavailable, not zero.</p>
        <Link href={`/train/activity/${a.id}?delete=1#delete`} className="block text-center text-sm font-semibold text-red-400 hover:text-red-300">Delete This Workout</Link>
      </form>
    </main>
  );
}
