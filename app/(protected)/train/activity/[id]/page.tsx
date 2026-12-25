import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { disciplineStyle } from "@/lib/disciplines";
import { formatDistance, formatDuration, formatPace, formatSwimDistance, weightedPace, weightedSwimPace } from "@/lib/units";
import { deleteActivity, linkPlanned, saveHrMax, undoMerge, unlinkPlanned } from "../../actions";
import { cleanHr, cleanLaps } from "@/lib/health/details";
import { HeartRateChart, LapsTable, ZonesCard } from "@/components/activity/HeartRateDetail";
import { describeMerged, localDate, type MergeValues } from "@/lib/imports/reconcile";
import { formatDay } from "@/lib/plan/dates";
import WorkoutContext from "@/components/health/WorkoutContext";
import BackLink from "@/components/shell/BackLink";
import ReturnToInput from "@/components/shell/ReturnToInput";
import { loadRecords } from "@/lib/stats/records-server";

const DONE: Record<string, string> = {
  linked: "Marked done on your plan.",
  unlinked: "Removed from your plan; the planned workout is open again.",
  undone: "Removed what the import added. It won't be added again.",
  edited: "Changes saved.",
};
const SOURCE_NAME: Record<string, string> = { "import:apple_health": "Apple Health", "import:file": "a workout file" };

const ENV: Record<string, string> = { indoor: "Indoor", outdoor: "Outdoor", pool: "Pool", open_water: "Open Water" };

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 px-3 py-2.5">
      <p className="text-[11px] uppercase tracking-wider text-gray-500">{label}</p>
      <p className="tabular text-lg font-bold">{value}</p>
    </div>
  );
}

export default async function ActivityPage({ params, searchParams }: { params: { id: string }; searchParams: { saved?: string; done?: string; hrmax?: string; delete?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, units, tz, today } = ctx;

  const { data: a } = await supabase.from("activities").select("*").eq("id", params.id).eq("user_id", user.id).maybeSingle();
  if (!a) notFound();
  const day = localDate(a.started_at, tz);
  const [{ data: segs }, { data: merges }, { data: planned }, { data: open }, { data: detail }, { data: prof }] = await Promise.all([
    supabase.from("activity_segments").select("seq, type, duration_s, distance_m").eq("activity_id", a.id).order("seq"),
    supabase.from("activity_merges").select("source, external_id, fields, note, created_at").eq("activity_id", a.id).eq("user_id", user.id).order("created_at"),
    a.planned_workout_id
      ? supabase.from("planned_workouts").select("id, title, scheduled_date").eq("id", a.planned_workout_id).eq("user_id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    !a.planned_workout_id && a.source !== "strength_session"
      ? supabase.from("planned_workouts").select("id, title, discipline").eq("user_id", user.id).eq("scheduled_date", day)
          .is("completed_activity_id", null).neq("status", "skipped").order("sort")
      : Promise.resolve({ data: [] as { id: string; title: string; discipline: string }[] }),
    supabase.from("activity_details").select("hr, laps").eq("activity_id", a.id).eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("hr_max").eq("user_id", user.id).maybeSingle(),
  ]);
  // Records this workout holds right now.
  const held = ["swim", "bike", "run", "brick"].includes(a.type)
    ? (await loadRecords(supabase, user.id, today, tz)).records.filter((r) => r.activityId === a.id)
    : [];
  const hr = cleanHr(detail?.hr);
  const laps = cleanLaps(detail?.laps);
  const hrMax = (prof?.hr_max as number | null) ?? null;
  const kcalPerHour = a.energy_kcal != null && a.duration_s ? Math.round(a.energy_kcal / (a.duration_s / 3600)) : null;

  const d = disciplineStyle(a.type);
  const one = [{ seconds: a.duration_s, metres: a.distance_m }];
  const pace =
    a.type === "swim" ? (() => { const p = weightedSwimPace(one, units); return p == null ? "—" : `${formatDuration(p)} /100${units === "imperial" ? "yd" : "m"}`; })()
    : a.type === "bike" ? (a.duration_s && a.distance_m ? `${((a.distance_m / (units === "imperial" ? 1609.344 : 1000)) / (a.duration_s / 3600)).toFixed(1)} ${units === "imperial" ? "mph" : "km/h"}` : "—")
    : formatPace(weightedPace(one, units), units);
  const dist = (t: string, m: number | null) => (t === "swim" ? formatSwimDistance(m, units) : formatDistance(m, units, 2));
  const when = new Date(a.started_at).toLocaleString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div className="flex items-center justify-between">
        <BackLink fallback={a.planned_workout_id ? `/plan/workout/${a.planned_workout_id}` : "/train"} className="text-sm text-gray-400 hover:text-white" />
        <Link href={`/train/activity/${a.id}/edit`} className="rounded-xl border border-gray-700 px-4 py-2 text-sm font-semibold text-gray-200 hover:border-gray-500">Edit</Link>
      </div>
      {searchParams.done && DONE[searchParams.done] && <p className="rounded-xl border border-run-500/40 bg-run-500/10 px-4 py-2 text-sm text-run-400">{DONE[searchParams.done]}</p>}
      {searchParams.saved && <p className="rounded-xl border border-run-500/40 bg-run-500/10 px-4 py-2 text-sm text-run-400">Saved{a.planned_workout_id ? " and marked on your plan" : ""}.</p>}

      <header className={`rounded-2xl border ${d.border} ${d.bgSoft} p-4`}>
        <p className={`text-xs font-semibold uppercase tracking-wider ${d.text}`}>{d.label === "Other" ? a.type : d.label}{a.environment && <> · {ENV[a.environment]}</>}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{a.title ?? "Activity"}</h1>
        <p className="mt-1 text-sm text-gray-300">{when}</p>
      </header>

      {held.length > 0 && (
        <Link href="/stats/records" className="block rounded-xl border border-accent-500/40 bg-accent-500/10 px-4 py-2.5 text-sm text-accent-200 hover:border-accent-400">
          <span className="font-semibold">Personal Record{held.length > 1 ? "s" : ""}:</span> {held.map((r) => r.label).join(", ")} →
        </Link>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Time" value={formatDuration(a.duration_s)} />
        {a.type !== "brick" && <Stat label="Distance" value={dist(a.type, a.distance_m)} />}
        {["run", "swim", "bike", "walk", "hike", "row"].includes(a.type) && <Stat label={a.type === "bike" ? "Avg Speed" : "Pace"} value={pace} />}
        <Stat label="RPE" value={a.rpe != null ? String(a.rpe) : "—"} />
        {(a.avg_hr != null || a.max_hr != null) && <Stat label="Avg / Max HR" value={`${a.avg_hr ?? "—"} / ${a.max_hr ?? "—"}`} />}
        {a.energy_kcal != null && <Stat label="Active Calories" value={`${a.energy_kcal} kcal`} />}
        {kcalPerHour != null && <Stat label="Burn Rate" value={`${kcalPerHour} kcal/h`} />}
        {a.avg_power_w != null && <Stat label="Avg Power" value={`${a.avg_power_w} W`} />}
        {a.avg_cadence != null && <Stat label="Cadence" value={String(a.avg_cadence)} />}
        {a.elevation_m != null && <Stat label="Elevation" value={units === "imperial" ? `${Math.round(a.elevation_m / 0.3048)} ft` : `${Math.round(a.elevation_m)} m`} />}
      </div>

      <WorkoutContext supabase={supabase} userId={user.id} day={day} />

      {hr && (
        <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Heart Rate</p>
          <HeartRateChart hr={hr} avg={a.avg_hr} max={a.max_hr} />
        </section>
      )}
      {hr && (
        <section id="zones" className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Time in Zones</p>
          <ZonesCard hr={hr} hrMax={hrMax} form={
            <form action={saveHrMax.bind(null, a.id)} className="flex gap-2">
              <input name="hr_max" type="number" inputMode="numeric" min={120} max={230} defaultValue={hrMax ?? ""} placeholder="Max HR (bpm)"
                className="min-w-0 flex-1 rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm" aria-label="Max heart rate in bpm" />
              <button className="rounded-xl bg-accent-500 px-4 py-2 text-sm font-semibold text-on-color hover:bg-accent-400">Save</button>
            </form>
          } />
          {searchParams.hrmax === "bad" && <p className="mt-2 text-xs text-red-400" role="alert">Enter a number between 120 and 230.</p>}
        </section>
      )}
      {!hr && (a.source === "import:apple_health" || merges?.some((m) => m.source === "import:apple_health")) && (
        <p className="rounded-2xl border border-dashed border-gray-800 p-4 text-xs text-gray-500">
          Heart-rate graph unavailable for this workout. In the iPhone app, Settings → Apple Health → “Re-check permissions and re-read the last 90 days” adds it if Apple Health has the samples.
        </p>
      )}

      {laps && laps.length > 1 && (
        <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Laps</p>
          <LapsTable laps={laps} type={a.type} units={units} />
        </section>
      )}

      {segs && segs.length > 0 && (
        <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Legs</p>
          <ul className="divide-y divide-gray-800 text-sm">
            {segs.map((s) => (
              <li key={s.seq} className="flex justify-between py-2">
                <span className={disciplineStyle(s.type).text}>{s.type === "transition" ? "Transition" : disciplineStyle(s.type).label}</span>
                <span className="tabular text-gray-300">{formatDuration(s.duration_s)}{s.type !== "transition" && <> · {dist(s.type, s.distance_m)}</>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {a.notes && <p className="whitespace-pre-line rounded-2xl bg-gray-900 p-4 text-sm text-gray-300">{a.notes}</p>}

      {/* Plan */}
      {planned && (
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-gray-800 bg-gray-900 p-4 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">On Your Plan</p>
            <Link href={`/plan/workout/${planned.id}`} className="font-semibold hover:underline">{planned.title}</Link>
            <p className="text-xs text-gray-500">{formatDay(planned.scheduled_date)}</p>
          </div>
          {a.source !== "strength_session" && (
            <form action={unlinkPlanned.bind(null, a.id)}>
              <button className="rounded-xl border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-300 hover:border-gray-500">Unlink</button>
            </form>
          )}
        </section>
      )}
      {!planned && open && open.length > 0 && (
        <form action={linkPlanned.bind(null, a.id)} className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Was this a planned workout?</p>
          <div className="flex gap-2">
            <select name="planned_workout_id" className="min-w-0 flex-1 rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm" defaultValue={open.length === 1 ? open[0].id : ""}>
              {open.length > 1 && <option value="">Choose…</option>}
              {open.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <button className="rounded-xl bg-accent-500 px-4 py-2 text-sm font-semibold text-on-color">Mark Done</button>
          </div>
          <p className="text-xs text-gray-500">Attaches this workout to {formatDay(day)}&apos;s plan.</p>
        </form>
      )}

      {/* Imports merged into this workout */}
      {merges && merges.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900 p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Also Recorded</p>
          {merges.map((m) => {
            const added = describeMerged((m.fields ?? {}) as MergeValues);
            return (
              <div key={m.source + m.external_id} className="flex items-start justify-between gap-3">
                <p className="text-gray-300">
                  {m.note ?? `Imported from ${SOURCE_NAME[m.source] ?? "another source"}`}.{" "}
                  <span className="text-gray-500">{added ? `Added ${added}.` : "Nothing new to add."}</span>
                </p>
                <form action={undoMerge.bind(null, a.id)}>
                  <input type="hidden" name="source" value={m.source} />
                  <input type="hidden" name="external_id" value={m.external_id} />
                  <button className="shrink-0 text-xs text-gray-400 underline hover:text-white" title="Not the same workout? Remove what it added.">Undo</button>
                </form>
              </div>
            );
          })}
        </section>
      )}

      {a.strength_session_id && (
        <Link href={`/workout/${a.strength_session_id}/summary`} className="block rounded-xl border border-gray-700 py-3 text-center text-sm font-semibold text-gray-200">View Full Session</Link>
      )}

      {a.source === "import:apple_health" && <p className="text-center text-xs text-gray-500">Imported from Apple Health</p>}
      {a.source === "import:file" && <p className="text-center text-xs text-gray-500">Imported from a workout file</p>}

      <details id="delete" open={searchParams.delete === "1"} className="scroll-mt-20 rounded-2xl border border-gray-800">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-400">{a.source === "strength_session" ? "Delete Workout" : "Delete Activity"}</summary>
          <form action={deleteActivity.bind(null, a.id)} className="border-t border-gray-800 p-4">
            <ReturnToInput />
            <p className="mb-3 text-sm text-gray-400">This permanently deletes the {a.source === "strength_session" ? "workout and all its sets" : "activity"}{a.planned_workout_id ? " and returns the planned workout to “planned”" : ""}.{a.source.startsWith("import:") ? " It will not be imported again." : ""}{merges && merges.length > 0 ? " The recordings merged into it won't be imported again either." : ""}</p>
            <button className="w-full rounded-xl border border-red-500/40 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/10">Yes, Delete It</button>
          </form>
      </details>
    </main>
  );
}
