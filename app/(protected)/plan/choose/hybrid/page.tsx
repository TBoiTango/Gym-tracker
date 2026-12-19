// Plan → Choose a plan → Just Hybrid: hybrid training with no race or event.
// Pick a style (HYROX or CrossFit), a level and a start date.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { hasActivePlan } from "@/lib/plan/create";
import { addDays, mondayOf } from "@/lib/plan/dates";
import { LEVEL_LABEL, LEVELS, type Level } from "@/lib/templates/catalog";
import {
  HYBRID_STYLE, HYBRID_STYLES, HYBRID_WHO, hybridSummary, hybridWeek, type HybridStyle,
} from "@/lib/templates/catalog/just-hybrid";
import { createJustHybrid } from "../actions";
import BackLink from "@/components/shell/BackLink";
import WeekPreview from "@/components/plan/WeekPreview";

const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white";
const tab = (on: boolean) =>
  `rounded-xl border px-3 py-2 text-center text-sm font-semibold ${on ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-700 text-gray-400 hover:border-gray-500"}`;

export default async function JustHybridPage({ searchParams }: { searchParams: { style?: string; level?: string; error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const style: HybridStyle = (HYBRID_STYLES as string[]).includes(searchParams.style ?? "") ? (searchParams.style as HybridStyle) : "hyrox";
  const level: Level = (LEVELS as string[]).includes(searchParams.level ?? "") ? (searchParams.level as Level) : "beginner";
  const blocked = await hasActivePlan(ctx.supabase, ctx.user.id);
  const { data: prof } = await ctx.supabase.from("profiles").select("track_weight").eq("user_id", ctx.user.id).maybeSingle();
  const st = HYBRID_STYLE[style];
  const s = hybridSummary(style, level);
  const href = (x: HybridStyle, l: Level) => `/plan/choose/hybrid?style=${x}&level=${l}`;

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/plan/choose?group=Hybrid"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Just Hybrid</h1>
        <p className="mt-0.5 text-sm text-gray-400">Hybrid training with no race or event. It keeps going for as long as you want.</p>
      </div>

      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Style">
        {HYBRID_STYLES.map((x) => (
          <Link key={x} href={href(x, level)} role="tab" aria-selected={x === style} className={tab(x === style)}>
            {HYBRID_STYLE[x].label}
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Level">
        {LEVELS.map((l) => (
          <Link key={l} href={href(style, l)} role="tab" aria-selected={l === level} className={tab(l === level)}>
            {LEVEL_LABEL[l]}
          </Link>
        ))}
      </div>

      <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <p className="text-sm text-gray-300">{st.blurb}</p>
        <p className="text-sm text-gray-400">{HYBRID_WHO[level]} Training {st.days[level]} a week.</p>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Sessions / Week" value={`${s.sessions}`} />
          <Stat label="Week 1" value={`${s.hoursStart} h`} />
          <Stat label="Full Week Later" value={`${s.hoursLater} h`} />
        </dl>
        <ul className="list-disc space-y-1 pl-5 text-xs text-gray-500">
          <li>Runs in 4-week cycles: three weeks that build, then a lighter week.</li>
          <li>Each cycle starts a little harder than the last, up to a level you can keep up for months.</li>
          <li>Every other cycle has a benchmark week, a test you repeat to see your progress.</li>
          <li>No taper and no race day. New weeks are added as you go; stop or switch plans any time.</li>
        </ul>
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
        <form action={createJustHybrid} className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <input type="hidden" name="style" value={style} />
          <input type="hidden" name="level" value={level} />
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-300">Start Date</span>
            <input type="date" name="start_date" defaultValue={addDays(mondayOf(ctx.today), 7)} min={ctx.today} required className={input} />
            <span className="mt-1 block text-xs text-gray-500">Weeks run Monday to Sunday. Starting mid-week skips the days before.</span>
          </label>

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

          <button className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">
            Start Just Hybrid
          </button>
        </form>
      )}

      <WeekPreview title="Week 1" week={hybridWeek(style, level, ctx.units, 1)} units={ctx.units} open />
      <WeekPreview title="A full week (week 6)" week={hybridWeek(style, level, ctx.units, 6)} units={ctx.units} />
      <WeekPreview title="Benchmark week (week 7)" week={hybridWeek(style, level, ctx.units, 7)} units={ctx.units} />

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
