// Plan → Choose a plan → one plan: pick a level, race date (or start date)
// and whether to include strength, with a look at the first and biggest weeks.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { hasActivePlan } from "@/lib/plan/create";
import { addDays, mondayOf } from "@/lib/plan/dates";
import {
  getCatalogPlan, LEVEL_BLURB, LEVEL_LABEL, LEVELS, planWeeks, summary, TAPER_CHOICES, weekMinutes, type Level,
} from "@/lib/templates/catalog";
import { createPlanFromCatalog } from "../actions";
import BackLink from "@/components/shell/BackLink";
import WeekPreview from "@/components/plan/WeekPreview";
import PageTour from "@/components/shell/PageTour";

const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white";

export default async function ChoosePlanDetail({ params, searchParams }: {
  params: { key: string }; searchParams: { level?: string; error?: string; race_date?: string };
}) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const plan = getCatalogPlan(params.key);
  if (!plan) notFound();
  const level: Level = (LEVELS as string[]).includes(searchParams.level ?? "") ? (searchParams.level as Level) : "beginner";
  const blocked = await hasActivePlan(ctx.supabase, ctx.user.id);
  const { data: prof } = await ctx.supabase.from("profiles").select("track_weight").eq("user_id", ctx.user.id).maybeSingle();

  const s = summary(plan, level);
  const weeks = planWeeks(plan, { level, strength: true, units: ctx.units });
  const train = weeks.filter((w) => w.label !== "Race week");
  const peakIdx = train.map(weekMinutes).reduce((best, m, i, all) => (m > all[best] ? i : best), 0);
  // Default: a full plan starting next Monday, racing on the Sunday of its last week.
  const earliest = addDays(ctx.today, 7);
  // A race date chosen in onboarding comes through; otherwise a full plan from next Monday.
  const asked = searchParams.race_date && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.race_date) && searchParams.race_date >= earliest ? searchParams.race_date : null;
  const defaultRace = asked ?? addDays(mondayOf(ctx.today), plan.weeks * 7 + 6);
  const keep = asked ? `&race_date=${asked}` : "";

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/plan/choose"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">{plan.name}</h1>
        <p className="mt-0.5 text-sm text-gray-400">{plan.distance} · {plan.weeks} weeks</p>
      </div>

      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Level" data-tour="level">
        {LEVELS.map((l) => (
          <Link key={l} href={`/plan/choose/${plan.key}?level=${l}${keep}`} role="tab" aria-selected={l === level}
            className={`rounded-xl border px-3 py-2 text-center text-sm font-semibold ${l === level ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-700 text-gray-400 hover:border-gray-500"}`}>
            {LEVEL_LABEL[l]}
          </Link>
        ))}
      </div>

      <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="summary">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{LEVEL_BLURB[level]}</p>
        <p className="text-sm text-gray-300">{plan.who[level]}</p>
        {plan.group === "Hybrid" && (
          <p className="text-sm text-gray-400">
            No event to train for?{" "}
            <Link href={`/plan/choose/hybrid?style=${plan.key === "hyrox" ? "hyrox" : "crossfit"}&level=${level}`} className="font-semibold text-accent-400 hover:text-accent-300">
              Try Just Hybrid →
            </Link>
          </p>
        )}
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Sessions / Week" value={`${s.sessions}`} />
          <Stat label="Week 1" value={`${s.hoursStart} h`} />
          <Stat label="Biggest Week" value={`${s.hoursPeak} h`} />
        </dl>
        <p className="text-xs text-gray-500">
          Builds gradually with a lighter week every fourth week, then tapers into race day. Hours include strength
          sessions; swim and long-run times are estimates.
        </p>
      </section>

      {searchParams.error && (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">{searchParams.error}</p>
      )}

      {blocked ? (
        <div className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900 p-4 text-sm text-gray-300">
          <p>You already have an active plan. Archive it first, then come back to start this one.</p>
          <Link href="/plan/settings" className="inline-block font-semibold text-accent-400 hover:text-accent-300">Plan Settings →</Link>
        </div>
      ) : (
        <form action={createPlanFromCatalog} className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <input type="hidden" name="key" value={plan.key} />
          <input type="hidden" name="level" value={level} />

          <fieldset className="space-y-3" data-tour="when">
            <legend className="mb-1 text-sm font-medium text-gray-300">When</legend>
            <label className="block space-y-2 rounded-xl border border-gray-800 p-3">
              <span className="flex items-center gap-2 text-sm">
                <input type="radio" name="mode" value="race" defaultChecked className="accent-accent-500" />
                I Have a Race
              </span>
              <span className="block text-xs font-medium text-gray-300">Race Name (Optional)</span>
              <input name="race_name" placeholder={`e.g. ${plan.raceName}`} maxLength={80} className={input} aria-label="Race name" />
              <span className="block pt-1 text-xs font-medium text-gray-300">Race Date</span>
              <input type="date" name="race_date" defaultValue={defaultRace} min={earliest} className={input} aria-label="Race date" />
              <span className="block text-xs text-gray-500">
                The plan starts {plan.weeks} weeks before. If the race is sooner, the earliest weeks are left out and you start today.
              </span>
              <span className="block pt-1 text-xs font-medium text-gray-300">Start on a Different Date (Optional)</span>
              <input type="date" name="race_start_date" min={ctx.today} className={input} aria-label="Start date for race plan" />
              <span className="block text-xs text-gray-500">
                Starting later leaves out the earliest weeks; starting earlier adds extra easy base weeks in front. You still peak for race day.
              </span>
            </label>
            <label className="block space-y-2 rounded-xl border border-gray-800 p-3">
              <span className="flex items-center gap-2 text-sm">
                <input type="radio" name="mode" value="start" className="accent-accent-500" />
                No Race Yet
              </span>
              <span className="block text-xs font-medium text-gray-300">Start Date</span>
              <input type="date" name="start_date" defaultValue={addDays(mondayOf(ctx.today), 7)} min={ctx.today} className={input} aria-label="Start date" />
              <span className="block text-xs text-gray-500">The last day becomes a goal event: a time trial or any race you find.</span>
            </label>
          </fieldset>

          <label className="block" data-tour="taper">
            <span className="mb-1 block text-sm font-medium text-gray-300">Taper</span>
            <select name="taper" defaultValue={String(plan.taper)} className={input}>
              {TAPER_CHOICES.filter((t) => t <= plan.weeks - 3).map((t) => (
                <option key={t} value={t}>{t === 1 ? "Race Week Only" : `${t} Weeks`}{t === plan.taper ? " (Recommended)" : ""}</option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-gray-500">How long training eases off before the race, race week included.</span>
          </label>

          {plan.strengthOptional ? (
            <label className="flex items-start gap-3 text-sm" data-tour="strength">
              <input type="checkbox" name="strength" defaultChecked className="mt-0.5 accent-accent-500" />
              <span>
                Include Strength Training
                <span className="block text-xs text-gray-500">
                  {level === "beginner" ? "One" : "One or two"} short sessions a week that open in the workout tracker. Lighter in recovery and taper weeks.
                </span>
              </span>
            </label>
          ) : (
            <input type="hidden" name="strength" value="on" />
          )}

          {!prof?.track_weight && (
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="track_weight" className="mt-0.5 accent-accent-500" />
              <span>
                Track My Weight During This Plan (Optional)
                <span className="block text-xs text-gray-500">
                  Reads weight from Apple Health and lets you log it yourself, shown as a 7-day average on the Health page. Private, never shared. Turn it off any time.
                </span>
              </span>
            </label>
          )}

          <button data-tour="create" className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">
            Create {LEVEL_LABEL[level]} Plan
          </button>
        </form>
      )}

      <div data-tour="preview"><WeekPreview title="Week 1" week={weeks[0]} units={ctx.units} open /></div>
      <WeekPreview title={`Biggest Week (Week ${train[peakIdx].week})`} week={train[peakIdx]} units={ctx.units} />
      <WeekPreview title="Race Week" week={weeks[weeks.length - 1]} units={ctx.units} />

      <PageTour id="plan-setup" steps={[
        { target: "level", title: "1. Pick Your Level", body: "Foundation if this is your first one, Intermediate if you have done it before, Advanced if you train a lot and want to race hard. Everything below updates when you switch." },
        { target: "summary", title: "What It Takes", body: "Who the level suits, sessions per week, hours in week 1 and in your biggest week. Check the time fits your life." },
        { target: "when", title: "2. Set Your Race Date", body: "Enter the race date, and a name if you like. The plan counts back from it so you peak on the day. No race yet? Choose the start-date option below it instead." },
        { target: "taper", title: "3. Taper", body: "How long training eases off before race day. The recommended option is already picked; most people leave it." },
        { target: "strength", title: "4. Strength Training", body: "Short strength sessions that make you more durable. Leave it on unless you already lift on your own." },
        { target: "create", title: "5. Create the Plan", body: "Puts every workout on your calendar. You can still move, edit or skip any session afterwards." },
        { target: "preview", title: "Look Before You Commit", body: "See week 1, your biggest week and race week, workout by workout." },
      ]} />

      <p className="text-xs text-gray-500">
        A general plan, not medical advice or a substitute for a coach. Check with a doctor before starting a new
        training programme, and move, shorten or skip sessions when your body needs it.
      </p>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-gray-950 px-2 py-2">
      <dd className="text-lg font-semibold">{value}</dd>
      <dt className="text-[11px] text-gray-500">{label}</dt>
    </div>
  );
}
