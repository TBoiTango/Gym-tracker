import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { disciplineStyle } from "@/lib/disciplines";
import { formatDistance, formatDuration, formatPace, formatSwimDistance, weightedPace, weightedSwimPace } from "@/lib/units";
import { deleteActivity } from "../../actions";

const ENV: Record<string, string> = { indoor: "Indoor", outdoor: "Outdoor", pool: "Pool", open_water: "Open water" };

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 px-3 py-2.5">
      <p className="text-[11px] uppercase tracking-wider text-gray-500">{label}</p>
      <p className="tabular text-lg font-bold">{value}</p>
    </div>
  );
}

export default async function ActivityPage({ params, searchParams }: { params: { id: string }; searchParams: { saved?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, units, tz } = ctx;

  const { data: a } = await supabase.from("activities").select("*").eq("id", params.id).eq("user_id", user.id).maybeSingle();
  if (!a) notFound();
  const { data: segs } = await supabase.from("activity_segments").select("seq, type, duration_s, distance_m").eq("activity_id", a.id).order("seq");

  const d = disciplineStyle(a.type === "mobility" ? "recovery" : ["walk", "hike", "soccer"].includes(a.type) ? "other" : a.type);
  const one = [{ seconds: a.duration_s, metres: a.distance_m }];
  const pace =
    a.type === "swim" ? (() => { const p = weightedSwimPace(one, units); return p == null ? "—" : `${formatDuration(p)} /100${units === "imperial" ? "yd" : "m"}`; })()
    : a.type === "bike" ? (a.duration_s && a.distance_m ? `${((a.distance_m / (units === "imperial" ? 1609.344 : 1000)) / (a.duration_s / 3600)).toFixed(1)} ${units === "imperial" ? "mph" : "km/h"}` : "—")
    : formatPace(weightedPace(one, units), units);
  const dist = (t: string, m: number | null) => (t === "swim" ? formatSwimDistance(m, units) : formatDistance(m, units, 2));
  const when = new Date(a.started_at).toLocaleString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <Link href={a.planned_workout_id ? `/plan/workout/${a.planned_workout_id}` : "/train"} className="text-sm text-gray-400 hover:text-white">← Back</Link>
      {searchParams.saved && <p className="rounded-xl border border-run-500/40 bg-run-500/10 px-4 py-2 text-sm text-run-400">Saved{a.planned_workout_id ? " and marked on your plan" : ""}.</p>}

      <header className={`rounded-2xl border ${d.border} ${d.bgSoft} p-4`}>
        <p className={`text-xs font-semibold uppercase tracking-wider ${d.text}`}>{d.label === "Other" ? a.type : d.label}{a.environment && <> · {ENV[a.environment]}</>}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{a.title ?? "Activity"}</h1>
        <p className="mt-1 text-sm text-gray-300">{when}</p>
      </header>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Time" value={formatDuration(a.duration_s)} />
        {a.type !== "brick" && <Stat label="Distance" value={dist(a.type, a.distance_m)} />}
        {["run", "swim", "bike", "walk", "hike"].includes(a.type) && <Stat label={a.type === "bike" ? "Avg speed" : "Pace"} value={pace} />}
        <Stat label="RPE" value={a.rpe != null ? String(a.rpe) : "—"} />
        {(a.avg_hr != null || a.max_hr != null) && <Stat label="Avg / max HR" value={`${a.avg_hr ?? "—"} / ${a.max_hr ?? "—"}`} />}
        {a.avg_power_w != null && <Stat label="Avg power" value={`${a.avg_power_w} W`} />}
        {a.avg_cadence != null && <Stat label="Cadence" value={String(a.avg_cadence)} />}
        {a.elevation_m != null && <Stat label="Elevation" value={units === "imperial" ? `${Math.round(a.elevation_m / 0.3048)} ft` : `${Math.round(a.elevation_m)} m`} />}
      </div>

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

      {a.strength_session_id && (
        <Link href={`/workout/${a.strength_session_id}/summary`} className="block rounded-xl border border-gray-700 py-3 text-center text-sm font-semibold text-gray-200">View full session</Link>
      )}

      {a.source === "import:apple_health" && <p className="text-center text-xs text-gray-500">Imported from Apple Health</p>}
      {a.source === "import:file" && <p className="text-center text-xs text-gray-500">Imported from a workout file</p>}

      {a.source !== "strength_session" && (
        <details className="rounded-2xl border border-gray-800">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-400">Delete activity</summary>
          <form action={deleteActivity.bind(null, a.id)} className="border-t border-gray-800 p-4">
            <p className="mb-3 text-sm text-gray-400">This permanently deletes the activity{a.planned_workout_id ? " and returns the planned workout to “planned”" : ""}.{a.source.startsWith("import:") ? " It will not be imported again." : ""}</p>
            <button className="w-full rounded-xl border border-red-500/40 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/10">Yes, delete it</button>
          </form>
        </details>
      )}
    </main>
  );
}
