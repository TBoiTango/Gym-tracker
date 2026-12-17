// One member's card on a group's Today tab: their workout today, this week's
// routine, weekly totals, race countdown and steps. Every part says "not
// shared" when the member keeps it private, and missing data is never a zero.
import { addDays, daysBetween, formatDay, mondayOf, type ISODate } from "@/lib/plan/dates";
import { disciplineStyle } from "@/lib/disciplines";
import { formatMinutes } from "@/lib/plan/format";
import { formatDistance, formatSwimDistance } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";

export type TodayWorkout = {
  discipline: string; title: string; status: string; required: boolean;
  duration_s: number | null; distance_m: number | null;
};
export type WeekWorkout = { date: ISODate; discipline: string; status: string; required: boolean };

export type MemberTodayRow = {
  user_id: string; member_name: string; is_me: boolean;
  shares_routine: boolean; shares_steps: boolean; shares_plan: boolean;
  local_today: ISODate; race_name: string | null; race_date: ISODate | null; block_name: string | null;
  today: TodayWorkout[] | null; week: WeekWorkout[] | null;
  steps_today: number | null; steps_week_avg: number | null; steps_days: number | null;
};

export type WeekTotals = {
  shares_workouts: boolean; sessions: number | null;
  swim_m: number | null; bike_m: number | null; run_m: number | null;
};

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const done = (s: string) => s === "completed" || s === "partial";
const n = (v: number) => v.toLocaleString("en-US");

export default function MemberToday({ m, totals, units }: { m: MemberTodayRow; totals: WeekTotals | undefined; units: UnitSystem }) {
  const days = m.race_date && m.race_date >= m.local_today ? daysBetween(m.local_today, m.race_date) : null;
  const monday = mondayOf(m.local_today);

  return (
    <li className={`space-y-3 rounded-2xl border p-4 ${m.is_me ? "border-accent-500/40 bg-gray-900" : "border-gray-800 bg-gray-900"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{m.is_me ? "You" : m.member_name}</p>
          {m.block_name && (
            <span className="mt-1 inline-block rounded-full bg-recovery-500/15 px-2 py-0.5 text-[11px] font-semibold text-recovery-400">{m.block_name}</span>
          )}
        </div>
        {days != null ? (
          <div className="shrink-0 text-right">
            <p className="text-xl font-semibold tabular-nums">{days === 0 ? "Today" : n(days)}</p>
            <p className="max-w-[9rem] truncate text-[11px] uppercase tracking-wide text-gray-500">
              {days === 0 ? m.race_name || "Race Day" : `days to ${m.race_name || "race"}`}
            </p>
          </div>
        ) : !m.shares_plan ? (
          <p className="shrink-0 text-xs text-gray-500">Race not shared</p>
        ) : null}
      </div>

      {/* Today */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Today</p>
        {!m.shares_routine ? (
          <p className="text-sm text-gray-500">Not shared</p>
        ) : !m.today?.length ? (
          <p className="text-sm text-gray-400">{m.block_name ? `Rest day · ${m.block_name}` : "Rest Day"}</p>
        ) : (
          <ul className="space-y-1">
            {m.today.map((w, i) => {
              const st = disciplineStyle(w.discipline);
              const detail = [
                w.distance_m ? (w.discipline === "swim" ? formatSwimDistance(Number(w.distance_m), units) : formatDistance(Number(w.distance_m), units)) : null,
                w.duration_s ? formatMinutes(w.duration_s) : null,
              ].filter(Boolean).join(" · ");
              return (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${st.bg}`} aria-hidden />
                  <span className={`min-w-0 flex-1 truncate ${w.status === "skipped" ? "text-gray-500 line-through" : ""}`}>
                    {w.title}{!w.required && <span className="text-gray-500"> · optional</span>}
                  </span>
                  {detail && <span className="shrink-0 text-xs text-gray-400">{detail}</span>}
                  {done(w.status) && <span className="shrink-0 text-xs font-semibold text-run-400">✓ Done</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Week strip */}
      {m.shares_routine && m.week && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">This Week</p>
          <ol className="mt-1 grid grid-cols-7 gap-1" aria-label="This week's routine">
            {DAY_LETTERS.map((letter, i) => {
              const date = addDays(monday, i);
              const list = m.week!.filter((w) => w.date === date);
              const isToday = date === m.local_today;
              const label = `${formatDay(date)}: ${list.length ? list.map((w) => `${disciplineStyle(w.discipline).label}${done(w.status) ? " (done)" : w.status === "skipped" ? " (skipped)" : ""}`).join(", ") : "rest"}`;
              return (
                <li key={date} title={label} aria-label={label}
                  className={`flex flex-col items-center gap-1 rounded-lg py-1.5 ${isToday ? "bg-gray-800" : ""}`}>
                  <span className={`text-[10px] ${isToday ? "font-semibold text-white" : "text-gray-500"}`}>{letter}</span>
                  <span className="flex h-2.5 items-center gap-0.5">
                    {list.length === 0 && <span className="h-0.5 w-2 rounded bg-gray-700" />}
                    {list.slice(0, 3).map((w, j) => {
                      const st = disciplineStyle(w.discipline);
                      if (done(w.status)) return <span key={j} className={`h-2 w-2 rounded-full ${st.bg}`} />;
                      if (w.status === "skipped") return <span key={j} className="h-2 w-2 rounded-full bg-gray-700" />;
                      return <span key={j} className={`h-2 w-2 rounded-full border ${st.border} ${date < m.local_today ? "opacity-40" : ""}`} />;
                    })}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Week totals */}
      <WeekLine totals={totals} units={units} />

      {/* Steps */}
      <p className="text-sm">
        <span className="text-gray-500">Steps </span>
        {!m.shares_steps ? (
          <span className="text-gray-500">not shared</span>
        ) : m.steps_today == null && m.steps_week_avg == null ? (
          <span className="text-gray-500">none synced yet</span>
        ) : (
          <span className="tabular-nums text-gray-300">
            {m.steps_today != null ? `${n(m.steps_today)} today` : "today not synced yet"}
            {m.steps_week_avg != null && (m.steps_days ?? 0) > 1 && <span className="text-gray-500"> · avg {n(m.steps_week_avg)}/day this week</span>}
          </span>
        )}
      </p>
    </li>
  );
}

function WeekLine({ totals, units }: { totals: WeekTotals | undefined; units: UnitSystem }) {
  if (!totals?.shares_workouts) return <p className="text-sm text-gray-500">Workouts not shared</p>;
  const parts = [
    totals.bike_m ? `${formatDistance(Number(totals.bike_m), units)} biked` : null,
    totals.swim_m ? `${formatSwimDistance(Number(totals.swim_m), units)} swum` : null,
    totals.run_m ? `${formatDistance(Number(totals.run_m), units)} run` : null,
  ].filter(Boolean);
  const sessions = totals.sessions ?? 0;
  return (
    <p className="text-sm tabular-nums text-gray-300">
      <span className="font-semibold">{sessions}</span> {sessions === 1 ? "workout" : "workouts"} this week
      {parts.length > 0 && <span className="text-gray-400"> · {parts.join(" · ")}</span>}
    </p>
  );
}
