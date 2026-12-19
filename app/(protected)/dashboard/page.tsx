// Dashboard — shows weekly ring, active plan, last session, streak, and variation suggestions.
import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import Card from "@/components/ui/Card";
import WeeklyRing from "@/components/dashboard/WeeklyRing";
import StreakCounter from "@/components/dashboard/StreakCounter";
import PlanSuggestionBanner from "@/components/dashboard/PlanSuggestionBanner";
import RestartWeekButton from "@/components/dashboard/RestartWeekButton";
import WeeklyGoalBanner from "@/components/dashboard/WeeklyGoalBanner";
import PlanHome from "@/components/home/PlanHome";
import GoalsCard from "@/components/home/GoalsCard";
import HealthSnapshot from "@/components/health/HealthSnapshot";
import { getActivePlan, getContext } from "@/lib/plan/server";
import { ensureHybridWeeks } from "@/lib/plan/extend";
import PageTour, { type TourStep } from "@/components/shell/PageTour";

const HOME_TOUR: TourStep[] = [
  { target: "today", title: "Today", body: "Your workouts for today. Tap one for the details, then Start Workout for strength or Log It for swim, bike and run. Workouts synced from your watch tick these off on their own." },
  { target: "days", title: "Your Week", body: "Tap a day to see what is planned for it." },
  { target: "week-numbers", title: "Planned vs Done", body: "Distance and time for each sport this week, plus strength sessions, so you can see how the week is going." },
  { target: "ring", title: "Weekly Progress", body: "How many workouts you have done this week against your target." },
  { target: "today-lift", title: "Today", body: "Start today's workout, a free session or cardio, or log a rest day." },
  { target: "health", title: "Health Snapshot", body: "Sleep, heart rate and steps from Apple Health once you connect it in Settings." },
  { target: "goals", title: "Goals", body: "Targets you set, like miles a month or sessions a week. Use the link at the top of the card to add or edit them." },
  { target: "tomorrow", title: "Tomorrow", body: "A look at what is coming next, so you can plan your day." },
];

export default async function DashboardPage() {
  const supabase = createServerClient();
  const { data: { user: authUser } } = await supabase.auth.getUser();
  const session = authUser ? { user: authUser } : null;
  if (!session) redirect("/login");

  const userId = session.user.id;

  // Fetch everything in parallel
  const [profileRes, planRes, sessionsRes, suggestionRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).single(),
    supabase
      .from("workout_plans")
      .select("id, split_type, plan_data, created_at")
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("workout_sessions")
      .select("id, plan_day, started_at, completed_at, session_type")
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(30),
    supabase
      .from("plan_suggestions")
      .select("*")
      .eq("user_id", userId)
      .is("accepted", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const profile = profileRes.data;
  const plan = planRes.data;
  const sessions = sessionsRes.data ?? [];
  const workoutStyle = (profile as { workout_style?: string } | null)?.workout_style ?? "split";

  if (!(profile as { onboarded_at?: string | null } | null)?.onboarded_at) redirect("/onboarding");

  // Athletes with a training plan get the plan-based Home (today / this week / tomorrow).
  const ctx = await getContext();
  const trainingPlan = ctx ? await getActivePlan(ctx.supabase, userId) : null;
  // Just Hybrid has no end: keep it filled a couple of months ahead.
  if (ctx && trainingPlan) await ensureHybridWeeks(ctx.supabase, userId, trainingPlan, ctx.today, ctx.units);

  // Only redirect to setup/plan if user has a split-based style but no plan of either kind
  if (!plan && !trainingPlan && workoutStyle === "split") redirect("/setup/plan");

  // "Restart week" sets profile.week_start_at — when present, the weekly ring and
  // the split rotation only count sessions completed since that timestamp.
  // Falls back to a rolling 7-day window (ring) / all sessions (rotation) when unset.
  const weekStartAt = (profile as { week_start_at?: string | null } | null)?.week_start_at ?? null;
  const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const ringStart = weekStartAt ?? oneWeekAgo;

  const completedThisWeek = sessions.filter(
    (s) => s.completed_at && s.started_at >= ringStart
  ).length;

  const planDays = plan
    ? (plan.plan_data as { days: { day_name: string; muscle_focus: string; exercises: unknown[] }[] }).days
    : [];
  const weeklyTarget = planDays.length > 0 ? Math.min(planDays.length, 7) : 5;

  // Determine today's planned workout day using last-session-based rotation.
  // Find the most recent completed session that matches a plan day, then
  // advance to the next one in the plan. This is independent of week_start_at
  // so restarting the week never resets the split position — only the ring
  // counter resets. Rest days and bonus sessions don't advance the split.
  const lastPlanSession = sessions.find(
    (s) => s.completed_at &&
    (s as { session_type?: string }).session_type !== "rest" &&
    (s as { session_type?: string }).session_type !== "bonus" &&
    planDays.some((d) => d.day_name === s.plan_day)
  );
  const lastIndex = lastPlanSession
    ? planDays.findIndex((d) => d.day_name === lastPlanSession.plan_day)
    : -1;
  const todayIndex = lastIndex >= 0 ? (lastIndex + 1) % planDays.length : 0;
  const todayPlan = planDays[todayIndex] ?? null;

  const lastSession = sessions[0];
  const suggestion = suggestionRes.data;

  // Check if 4 weeks have passed since plan creation — trigger suggestion check
  const planAgeWeeks = plan
    ? (Date.now() - new Date(plan.created_at).getTime()) / (1000 * 60 * 60 * 24 * 7)
    : 0;
  const shouldSuggestVariation = planAgeWeeks >= 4 && !suggestion;

  const isNoSplit = workoutStyle === "no_split";
  const isCardioOnly = workoutStyle === "cardio_only";
  const isFlexible = isNoSplit || isCardioOnly;

  // Find an in-progress (not yet finished) workout so the user can hop back into it.
  // Only show recent ones (started within the last 24h) to avoid stale sessions.
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const inProgressSession = sessions.find(
    (s) => !s.completed_at &&
    s.started_at >= oneDayAgo &&
    (s as { session_type?: string }).session_type !== "rest" &&
    (s as { session_type?: string }).session_type !== "cancelled"
  );

  const header = (
    <div className="flex items-center justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hey, {profile.name}</h1>
        <p className="mt-0.5 text-sm text-gray-400">{trainingPlan ? "Here\u2019s your day." : "Ready to train?"}</p>
      </div>
      <StreakCounter sessions={sessions} />
    </div>
  );
  const resume = inProgressSession && (
    <Link
      href={`/workout/${inProgressSession.id}`}
      className="block rounded-2xl border border-run-500/40 bg-run-500/10 px-4 py-3 transition-colors hover:bg-run-500/15"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-run-400">Workout in Progress</p>
          <p className="mt-0.5 font-semibold">{inProgressSession.plan_day}</p>
        </div>
        <span className="rounded-lg bg-run-500 px-3 py-2 text-sm font-semibold text-on-color">Resume →</span>
      </div>
    </Link>
  );

  if (trainingPlan && ctx) {
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-6 md:max-w-3xl">
        {header}
        {resume}
        <PlanHome supabase={ctx.supabase} userId={userId} plan={trainingPlan} today={ctx.today} tz={ctx.tz} units={ctx.units} />
        <PageTour id="home" steps={HOME_TOUR} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Hey, {profile.name} 👋</h1>
          <p className="text-sm text-gray-400 mt-0.5">Ready to train?</p>
        </div>
        <StreakCounter sessions={sessions} />
      </div>

      {/* Resume in-progress workout */}
      {inProgressSession && (
        <Link
          href={`/workout/${inProgressSession.id}`}
          className="block rounded-xl border border-green-600/40 bg-green-900/15 px-4 py-3 hover:bg-green-900/25 transition-colors"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-green-400">Workout in Progress</p>
              <p className="font-semibold mt-0.5">{inProgressSession.plan_day}</p>
            </div>
            <span className="rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-on-color">Resume →</span>
          </div>
        </Link>
      )}

      {/* Weekly progress ring */}
      <div data-tour="ring"><Card>
        <WeeklyRing completed={completedThisWeek} target={weeklyTarget} />
        <div className="mt-3 flex justify-center">
          <RestartWeekButton />
        </div>
      </Card></div>

      {/* Prompt when weekly goal is hit — ask to start new week or keep going */}
      <WeeklyGoalBanner completed={completedThisWeek} target={weeklyTarget} />

      {/* Today's workout CTA — split vs flexible */}
      <div data-tour="today-lift" className="empty:hidden">
      {isCardioOnly ? (
        <Card className="border-blue-500/30 bg-blue-500/5">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-400 mb-1">Today</p>
          <p className="text-lg font-bold">Cardio Session</p>
          <p className="text-sm text-gray-400 mt-0.5">Log your cardio workout below</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link
              href="/workout/cardio"
              className="col-span-2 block rounded-xl bg-blue-500 py-3 text-center font-semibold text-on-color hover:bg-blue-600 active:bg-blue-700 transition-colors"
            >
              🏃 Log Cardio
            </Link>
            <Link
              href="/workout/rest"
              className="col-span-2 block rounded-xl border border-gray-700 py-2.5 text-center text-sm font-semibold text-gray-400 hover:border-green-700 hover:text-green-400 transition-colors"
            >
              🌿 Rest Day
            </Link>
          </div>
        </Card>
      ) : isNoSplit ? (
        <Card className="border-orange-500/30 bg-orange-500/5">
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-400 mb-1">Today</p>
          <p className="text-lg font-bold">Free Session</p>
          <p className="text-sm text-gray-400 mt-0.5">Build your own workout</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link
              href="/workout/free"
              className="block rounded-xl bg-orange-500 py-3 text-center font-semibold text-on-color hover:bg-orange-600 transition-colors"
            >
              Start Session
            </Link>
            <Link
              href="/workout/cardio"
              className="block rounded-xl border border-gray-600 py-3 text-center text-sm font-semibold text-gray-300 hover:border-orange-500 hover:text-orange-400 transition-colors"
            >
              🏃 Cardio
            </Link>
            <Link
              href="/workout/rest"
              className="col-span-2 block rounded-xl border border-gray-700 py-2.5 text-center text-sm font-semibold text-gray-400 hover:border-green-700 hover:text-green-400 transition-colors"
            >
              🌿 Rest Day
            </Link>
          </div>
        </Card>
      ) : todayPlan ? (
        <Card className="border-orange-500/30 bg-orange-500/5">
          <div className="flex items-start justify-between mb-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-400">Today</p>
            <Link href="/workout" className="text-xs text-gray-500 hover:text-gray-300 transition-colors">
              Change Day →
            </Link>
          </div>
          <p className="text-lg font-bold">{todayPlan.day_name}</p>
          <p className="text-sm text-gray-400 mt-0.5">{todayPlan.muscle_focus}</p>
          <p className="text-sm text-gray-500 mt-0.5">{(todayPlan.exercises as unknown[]).length} exercises</p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Link
              href={`/workout?day=${encodeURIComponent(todayPlan.day_name)}`}
              className="col-span-3 block rounded-xl bg-orange-500 py-3 text-center font-semibold text-on-color hover:bg-orange-600 active:bg-orange-700 transition-colors"
            >
              Start Workout
            </Link>
            <Link
              href="/workout/cardio"
              className="block rounded-xl border border-gray-600 py-2.5 text-center text-sm font-semibold text-gray-300 hover:border-orange-500 hover:text-orange-400 transition-colors"
            >
              🏃 Cardio
            </Link>
            <Link
              href="/workout/free"
              className="block rounded-xl border border-gray-600 py-2.5 text-center text-sm font-semibold text-gray-300 hover:border-gray-400 transition-colors"
            >
              Free Session
            </Link>
            <Link
              href="/workout/rest"
              className="block rounded-xl border border-gray-700 py-2.5 text-center text-sm font-semibold text-gray-400 hover:border-green-700 hover:text-green-400 transition-colors"
            >
              🌿 Rest Day
            </Link>
          </div>
        </Card>
      ) : null}
      </div>

      {ctx && <div data-tour="health" className="empty:hidden"><HealthSnapshot supabase={ctx.supabase} userId={userId} today={ctx.today} /></div>}

      {ctx && <div data-tour="goals" className="empty:hidden"><GoalsCard supabase={ctx.supabase} userId={userId} today={ctx.today} tz={ctx.tz} units={ctx.units} /></div>}

      {/* Last session summary */}
      {lastSession && (
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1">
            Last Session
          </p>
          <p className="font-semibold">{lastSession.plan_day}</p>
          <p className="text-sm text-gray-400">
            {new Date(lastSession.started_at).toLocaleDateString("en-GB", {
              weekday: "long", day: "numeric", month: "short",
            })}
            {(lastSession as { session_type?: string }).session_type === "cancelled"
              ? " · Cancelled"
              : lastSession.completed_at ? " · Completed" : " · Incomplete"}
          </p>
        </Card>
      )}

      {/* Active plan overview (split users only) */}
      {planDays.length > 0 && (
        <Card>
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Your Plan</p>
            <Link href="/setup/plan?regenerate=true" className="text-xs text-orange-400 hover:underline">
              Change Split →
            </Link>
          </div>
          <div className="space-y-2">
            {planDays.map((day, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className="text-xs font-mono text-gray-600 w-5">{i + 1}</span>
                <div>
                  <p className="text-sm font-semibold leading-tight">{day.day_name}</p>
                  <p className="text-xs text-gray-500">{day.muscle_focus}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* AI variation suggestion banner (shown if suggestion exists or 4 weeks up) */}
      {suggestion && <PlanSuggestionBanner suggestion={suggestion} />}

      {shouldSuggestVariation && !suggestion && (
        <SuggestVariationTrigger userId={userId} />
      )}
    </main>
  );
}

// Server component that just renders a link to trigger variation suggestion
function SuggestVariationTrigger({ userId }: { userId: string }) {
  return (
    <Card className="border-purple-500/30 bg-purple-500/5">
      <p className="font-semibold text-purple-300">4 weeks complete 🎉</p>
      <p className="text-sm text-gray-400 mt-1">
        Your plan is 4 weeks old. Time for a fresh variation to keep making progress.
      </p>
      <Link
        href="/workout/suggest"
        className="mt-4 block w-full rounded-xl border border-purple-500 py-3 text-center text-sm font-semibold text-purple-300 hover:bg-purple-500/10"
      >
        Get AI Variation
      </Link>
    </Card>
  );
}
