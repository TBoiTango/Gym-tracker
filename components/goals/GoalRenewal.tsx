// New week, month or year (or a dated goal ended): asks what the next goals are.
// Each finished goal can be repeated, given a new target or dropped; "Ask Me Later"
// waits until tomorrow. Once answered, goals.updated_at moves on, so no device asks again.
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getFinishedGoals, renewGoals, type FinishedGoals, type GoalChoice } from "@/app/(protected)/goals/actions";
import { SPORT_LABEL, formatGoalValue, goalAmount, goalTitle, goalUnit, type GoalPeriod } from "@/lib/goals";
import { TOUR_KEY } from "@/components/shell/WelcomeTour";
import { todayIn } from "@/lib/plan/dates";

const LATER_KEY = "wb-goals-ask-later"; // the date "Ask Me Later" was tapped
export const GOAL_RENEWAL_DONE_EVENT = "wb-goal-renewal-done"; // PageTour waits for this

const HEADING: Record<GoalPeriod, string> = { week: "New Week, New Goals", month: "New Month, New Goals", year: "New Year, New Goals", custom: "What's Your Next Goal?" };
const LAST: Record<GoalPeriod, string> = { week: "Last week", month: "Last month", year: "Last year", custom: "Result" };
const KIND: Record<GoalPeriod, string> = { week: "Weekly", month: "Monthly", year: "Yearly", custom: "Dates" };

const chip = (on: boolean) =>
  `rounded-lg border px-3 py-2 text-xs font-semibold ${on ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-800 text-gray-400 hover:border-gray-600"}`;

type Row = { repeat: boolean; amount: string };

export default function GoalRenewal() {
  const router = useRouter();
  const [data, setData] = useState<FinishedGoals | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const checkedOn = useRef("");

  // Check when the app opens, and when it comes back on screen on a new day.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Never open on top of a tour or What's New.
    const openWhenClear = (found: FinishedGoals) => {
      if (cancelled) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        timer = setTimeout(() => openWhenClear(found), 600);
        return;
      }
      document.documentElement.dataset.goalRenewal = "open";
      setRows(Object.fromEntries(found.goals.map(({ goal }) => [goal.id, { repeat: true, amount: goalAmount(goal, found.units) }])));
      setError("");
      setData(found);
    };

    async function check() {
      const day = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
      if (document.visibilityState !== "visible" || checkedOn.current === day) return;
      checkedOn.current = day;
      try {
        if (localStorage.getItem(TOUR_KEY) !== "done") { checkedOn.current = ""; return; }
        const found = await getFinishedGoals();
        if (cancelled || !found || localStorage.getItem(LATER_KEY) === found.today) return;
        clearTimeout(timer);
        openWhenClear(found);
      } catch {
        checkedOn.current = ""; // offline: try again next time the app is opened
      }
    }

    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      checkedOn.current = "";
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      delete document.documentElement.dataset.goalRenewal;
    };
  }, []);

  if (!data) return null;
  const { goals, units, today } = data;

  const close = () => {
    delete document.documentElement.dataset.goalRenewal;
    window.dispatchEvent(new Event(GOAL_RENEWAL_DONE_EVENT));
    setData(null);
  };
  const later = () => {
    try { localStorage.setItem(LATER_KEY, today); } catch {}
    close();
  };
  const set = (id: string, change: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...change } }));

  async function save(then: "stay" | "add", dropAll = false) {
    const choices: GoalChoice[] = goals.map(({ goal }) => {
      const { repeat, amount } = rows[goal.id];
      const same = amount === goalAmount(goal, units);
      return { id: goal.id, repeat: repeat && !dropAll, amount: same ? null : Number(amount) };
    });
    if (choices.some((c) => c.repeat && c.amount !== null && !(c.amount > 0))) { setError("Enter a target above zero."); return; }
    setSaving(true);
    setError("");
    try {
      const res = await renewGoals(choices);
      if (res.error) { setError(res.error); return; }
      close();
      if (then === "add") router.push("/goals#add");
      else router.refresh();
    } catch {
      setError("Couldn't save your goals. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const periods = new Set(goals.map(({ goal }) => goal.period));
  const heading = periods.size === 1 ? HEADING[goals[0].goal.period] : "Time for New Goals";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="goal-renewal-title">
      <div className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-gray-700 bg-gray-900 p-5 shadow-xl">
        <h2 id="goal-renewal-title" className="text-lg font-bold">{heading}</h2>
        <p className="mt-0.5 text-xs text-gray-400">Repeat your last goals, change the target, or drop any you don&apos;t want.</p>

        <ul className="mt-4 space-y-2.5">
          {goals.map(({ goal, p }) => {
            const row = rows[goal.id];
            const name = goal.title?.trim() || SPORT_LABEL[goal.sport];
            return (
              <li key={goal.id} className="rounded-xl border border-gray-800 bg-gray-950/60 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">{KIND[goal.period]}</p>
                <p className="truncate text-sm font-semibold">{name}</p>
                <p className={`mt-0.5 text-xs ${p.done ? "text-run-400" : "text-gray-400"}`}>
                  {LAST[goal.period]}: {formatGoalValue(goal, p.value, units)} of {formatGoalValue(goal, goal.target, units)}{p.done && " ✓"}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2" role="group" aria-label={goalTitle(goal, units)}>
                  <button type="button" aria-pressed={row.repeat} onClick={() => set(goal.id, { repeat: true })} className={chip(row.repeat)}>Repeat</button>
                  <button type="button" aria-pressed={!row.repeat} onClick={() => set(goal.id, { repeat: false })} className={chip(!row.repeat)}>Drop</button>
                  {row.repeat && (
                    <label className="ml-auto flex items-center gap-2 text-xs text-gray-400">
                      <span className="sr-only">New target</span>
                      <input
                        type="number" min={0} step="any" inputMode="decimal" value={row.amount}
                        onChange={(e) => set(goal.id, { amount: e.target.value })}
                        className="w-20 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 text-right text-white"
                      />
                      {goalUnit(goal, units)}
                    </label>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}

        <button disabled={saving} onClick={() => save("stay")} className="mt-5 w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-400 disabled:opacity-60">
          {saving ? "Saving…" : "Save Goals"}
        </button>
        <button disabled={saving} onClick={() => save("add")} className="mt-2 w-full rounded-xl border border-gray-700 py-3 text-sm font-semibold text-gray-300 hover:text-white disabled:opacity-60">
          Save and Add a New Goal
        </button>
        <div className="mt-1 flex justify-between">
          <button disabled={saving} onClick={() => save("stay", true)} className="px-1 py-3 text-xs text-gray-400 hover:text-white">No Goals This Time</button>
          <button disabled={saving} onClick={later} className="px-1 py-3 text-xs text-gray-400 hover:text-white">Ask Me Later</button>
        </div>
      </div>
    </div>
  );
}
