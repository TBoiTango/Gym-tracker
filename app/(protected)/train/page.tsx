// Train tab — one place to start or log any session.
// Every option here opens an existing, working flow.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { DISCIPLINES } from "@/lib/disciplines";

export default async function TrainPage() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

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
    { href: "/workout", title: "Strength workout", body: "Today's day from your split", d: DISCIPLINES.strength },
    { href: "/workout/free", title: "Free strength session", body: "Build it as you go", d: DISCIPLINES.strength },
    { href: "/workout/cardio", title: "Cardio", body: "Run, bike, swim, row and more", d: DISCIPLINES.run },
    { href: "/workout/rest", title: "Rest day", body: "Log recovery and get tips", d: DISCIPLINES.recovery },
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
            <p className="text-xs font-semibold uppercase tracking-wider text-run-400">In progress</p>
            <p className="mt-0.5 font-semibold">{resumable.plan_day}</p>
          </div>
          <span className="rounded-lg bg-run-500 px-3 py-2 text-sm font-semibold text-on-color">Resume</span>
        </Link>
      )}

      <ul className="space-y-3">
        {options.map((o) => (
          <li key={o.href}>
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

      <Link
        href="/workout/history"
        className="block rounded-2xl border border-gray-800 py-3 text-center text-sm font-semibold text-gray-300 hover:border-gray-600"
      >
        Workout history
      </Link>
    </main>
  );
}
