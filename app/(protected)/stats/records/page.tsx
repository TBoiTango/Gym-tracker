// Personal records: longest and fastest swims, rides and runs, and the
// biggest training week, found from your whole history.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { loadRecords } from "@/lib/stats/records-server";
import { RECORD_SPORTS, type PersonalRecord } from "@/lib/stats/records";
import { formatLegDistance, formatLegPace } from "@/lib/plan/race-estimate";
import { formatDay } from "@/lib/plan/dates";
import { formatMinutes } from "@/lib/plan/format";
import { formatDuration } from "@/lib/units";
import { disciplineStyle } from "@/lib/disciplines";
import BackLink from "@/components/shell/BackLink";
import PageTour from "@/components/shell/PageTour";

const SPORT_LABEL = { swim: "Swim", bike: "Bike", run: "Run" } as const;
const NOUN = { swim: "swims", bike: "rides", run: "runs" } as const;

export default async function RecordsPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, today, tz, units } = ctx;
  const { records, week } = await loadRecords(supabase, user.id, today, tz);
  const fresh = records.filter((r) => r.isNew);
  const day = (d: string) => formatDay(d, { month: "short", day: "numeric", year: "numeric" });

  const Row = ({ r }: { r: PersonalRecord }) => (
    <li>
      <Link href={`/train/activity/${r.activityId}`} className="flex items-center justify-between gap-3 rounded-lg px-1 py-2.5 hover:bg-gray-800/60">
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {r.label}
            {r.isNew && <span className="ml-2 rounded-full bg-accent-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-300">New</span>}
          </p>
          <p className="text-[11px] text-gray-500">
            {r.kind === "fastest" ? formatLegDistance(r.sport, r.metres, units) : formatLegPace(r.sport, r.seconds / r.metres, units)}
            {" "}in {formatDuration(r.seconds)} · {day(r.day)}
          </p>
        </div>
        <p className="tabular shrink-0 text-right text-lg font-bold">
          {r.kind === "fastest" ? formatLegPace(r.sport, r.seconds / r.metres, units) : formatLegDistance(r.sport, r.metres, units)}
        </p>
      </Link>
    </li>
  );

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      <div>
        <BackLink fallback="/stats" className="text-xs font-semibold text-gray-500 hover:text-gray-300" />
        <h1 className="mt-1 text-2xl font-bold">Personal Records</h1>
        <p className="mt-0.5 text-sm text-gray-400">Your bests from every workout you&apos;ve logged. Tap one to open that workout.</p>
      </div>

      {fresh.length > 0 && (
        <p className="rounded-xl border border-accent-500/40 bg-accent-500/10 px-4 py-3 text-sm text-accent-200" data-tour="new">
          {fresh.length === 1 ? "New record this week" : `${fresh.length} new records this week`}: {fresh.map((r) => r.label).join(", ")}. Nice work.
        </p>
      )}

      {RECORD_SPORTS.map((s, i) => {
        const mine = records.filter((r) => r.sport === s);
        const d = disciplineStyle(s);
        return (
          <section key={s} className="rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour={i === 0 ? "sport" : undefined}>
            <h2 className={`text-sm font-semibold ${d.text}`}>{SPORT_LABEL[s]}</h2>
            {mine.length ? (
              <ul className="-mx-1 mt-1 divide-y divide-gray-800">{mine.map((r) => <Row key={r.key} r={r} />)}</ul>
            ) : (
              <p className="mt-1 text-sm text-gray-500">No {NOUN[s]} with a time and distance yet.</p>
            )}
          </section>
        );
      })}

      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="week">
        <h2 className="text-sm font-semibold">Biggest Training Week</h2>
        {week ? (
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <p className="text-sm text-gray-400">
              Week of {day(week.week)} · {week.sessions} {week.sessions === 1 ? "workout" : "workouts"}
              {week.isNew && <span className="ml-2 rounded-full bg-accent-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-300">This Week</span>}
            </p>
            <p className="tabular text-lg font-bold">{formatMinutes(week.seconds)}</p>
          </div>
        ) : (
          <p className="mt-1 text-sm text-gray-500">No timed workouts yet.</p>
        )}
        <p className="mt-2 text-[11px] text-gray-600">Fastest records use whole workouts (and brick legs) of at least that distance. Indoor rides count for distance but not speed, and recordings with an impossible pace are skipped.</p>
      </section>

      <PageTour id="records" steps={[
        { target: "sport", title: "Your Bests", body: "Longest and fastest for each sport. \"Fastest 5K or Longer\" is your best average pace on any run of at least 5 km." },
        { target: "week", title: "Biggest Week", body: "The week with the most training time across every kind of workout." },
      ]} />
    </main>
  );
}
