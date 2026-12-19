// Train tab — one place to start or log any session.
// Every option here opens an existing, working flow.
import Link from "next/link";
import { redirect } from "next/navigation";
import { DISCIPLINES, disciplineStyle } from "@/lib/disciplines";
import { getContext, WORKOUT_COLUMNS, type PlannedWorkout } from "@/lib/plan/server";
import { formatDistance, formatDuration, formatSwimDistance } from "@/lib/units";
import WorkoutRow from "@/components/plan/WorkoutRow";
import PageTour from "@/components/shell/PageTour";

export default async function TrainPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, today, units, tz } = ctx;

  const [{ data: todays }, { data: recent }, { data: livePlans }] = await Promise.all([
    supabase.from("planned_workouts").select(WORKOUT_COLUMNS)
      .eq("user_id", user.id).eq("scheduled_date", today).order("sort"),
    supabase.from("activities").select("id, type, title, started_at, duration_s, distance_m")
      .eq("user_id", user.id).order("started_at", { ascending: false }).limit(8),
    supabase.from("training_plans").select("id").eq("user_id", user.id).in("status", ["active", "paused"]),
  ]);
  // Only workouts from a live plan, or custom ones.
  const live = new Set((livePlans ?? []).map((p) => p.id));
  const todayList = ((todays ?? []) as PlannedWorkout[]).filter((w) => !w.plan_id || live.has(w.plan_id));

  // Offer to resume a session started in the last 24 hours and not finished.
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: open } = await supabase
    .from("workout_sessions")
    .select("id, plan_day, session_type")
    .eq("user_id", user.id)
    .is("completed_at", null)
    .is("cancelled_at", null)
    .gte("started_at", since)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const resumable = open && open.session_type !== "rest" && open.session_type !== "cancelled" ? open : null;

  const options = [
    { href: "/workout", tour: "strength", title: "Strength Workout", body: "Today's day from your split", d: DISCIPLINES.strength },
    { href: "/workout/free", tour: "free", title: "Free Strength Session", body: "Build it as you go", d: DISCIPLINES.strength },
    { href: "/train/log", tour: "log", title: "Log Swim, Bike, Run or Brick", body: "Enter a session by hand — no watch needed", d: DISCIPLINES.run },
    { href: "/train/import", tour: "import", title: "Import Workout Files", body: "FIT, GPX or TCX from Garmin, Strava, Zwift and others", d: DISCIPLINES.other },
    { href: "/workout/cardio", tour: "cardio", title: "Guided Cardio (AI)", body: "Get a suggested cardio session", d: DISCIPLINES.bike },
    { href: "/workout/rest", tour: "rest", title: "Rest Day", body: "Log recovery and get tips", d: DISCIPLINES.recovery },
  ];

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Train</h1>
        <p className="mt-0.5 text-sm text-gray-400">Start or log a session</p>
      </div>

      {resumable && (
        <Link
          href={`/workout/${resumable.id}`}
          className="flex items-center justify-between rounded-2xl border border-run-500/40 bg-run-500/10 px-4 py-3"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-run-400">In Progress</p>
            <p className="mt-0.5 font-semibold">{resumable.plan_day}</p>
          </div>
          <span className="rounded-lg bg-run-500 px-3 py-2 text-sm font-semibold text-on-color">Resume</span>
        </Link>
      )}

      {todayList.length > 0 && (
        <section className="space-y-2" data-tour="today">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Today's Plan</p>
          {todayList.map((w) => <WorkoutRow key={w.id} w={w} units={units} />)}
        </section>
      )}

      <ul className="space-y-3">
        {options.map((o) => (
          <li key={o.href} data-tour={o.tour}>
            <Link
              href={o.href}
              className={`flex items-center gap-4 rounded-2xl border border-gray-800 bg-gray-900 p-4 transition-colors hover:border-gray-600`}
            >
              <span className={`h-10 w-1.5 shrink-0 rounded-full ${o.d.bg}`} aria-hidden />
              <div className="flex-1">
                <p className="font-semibold">{o.title}</p>
                <p className="text-sm text-gray-400">{o.body}</p>
              </div>
              <span className={`text-xs font-semibold uppercase tracking-wider ${o.d.text}`}>{o.d.label}</span>
            </Link>
          </li>
        ))}
      </ul>

      {recent && recent.length > 0 && (
        <section className="space-y-2" data-tour="recent">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Recent Activity</p>
          <ul className="divide-y divide-gray-800 rounded-2xl border border-gray-800 bg-gray-900">
            {recent.map((a) => {
              const d = disciplineStyle(a.type);
              const date = new Date(a.started_at).toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric" });
              const dist = a.distance_m == null ? null : a.type === "swim" ? formatSwimDistance(a.distance_m, units) : formatDistance(a.distance_m, units);
              return (
                <li key={a.id}>
                  <Link href={`/train/activity/${a.id}`} className="flex items-center gap-3 px-4 py-3">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${d.bg}`} aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm">{a.title ?? (d.label === "Other" ? a.type : d.label)}</span>
                    <span className="tabular shrink-0 text-xs text-gray-400">{[formatDuration(a.duration_s), dist].filter(Boolean).join(" · ")} · {date}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Link
        href="/workout/history"
        className="block rounded-2xl border border-gray-800 py-3 text-center text-sm font-semibold text-gray-300 hover:border-gray-600"
      >
        Workout History
      </Link>

      <PageTour id="train" steps={[
        { target: "today", title: "Today's Plan", body: "The sessions your plan has for today. Tap one to start it or log it." },
        { target: "strength", title: "Strength Workout", body: "Picks today's lifting day for you. Choose how long you have and what equipment is around, then log each set as you go." },
        { target: "free", title: "Free Strength Session", body: "No plan needed. Add exercises as you go." },
        { target: "log", title: "Log Swim, Bike, Run or Brick", body: "Enter a session by hand with time, distance and effort. Workouts from Apple Health come in on their own, so you only need this without a watch." },
        { target: "import", title: "Import Workout Files", body: "Bring in FIT, GPX or TCX files from Garmin, Strava, Zwift and others." },
        { target: "recent", title: "Recent Activity", body: "Everything you have logged or synced. Tap one to see the details or edit it." },
      ]} />
    </main>
  );
}
