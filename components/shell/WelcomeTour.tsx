// First-run walkthrough: a short spotlight tour of the five tabs and the profile button.
// Opens once on Home or Plan (remembered on this device) and again from Settings → Take the Tour,
// which also resets the per-page tours (PageTour). Each page tour waits for this one to finish.
"use client";

import { useEffect, useState } from "react";
import { PAGE_TOUR_PREFIX, WELCOME_DONE_EVENT } from "@/components/shell/PageTour";

export const TOUR_KEY = "wb-tour-v1";

type Target = { kind: "none" } | { kind: "tab"; index: number } | { kind: "profile" };
type Step = { title: string; body: string; target: Target };

const STEPS: Step[] = [
  {
    title: "Welcome to Workout Buddy",
    body: "Here's a quick look at where everything lives. After this, each screen walks you through its main parts the first time you open it.",
    target: { kind: "none" },
  },
  {
    title: "Home",
    body: "Today's workout and your week at a glance, plus your goals and daily steps. Start here each day.",
    target: { kind: "tab", index: 0 },
  },
  {
    title: "Plan",
    body: "Your training calendar. Pick a plan built back from your race date, or Just Hybrid with no end date. Open any day to see or edit the workout, and add time off for travel or illness.",
    target: { kind: "tab", index: 1 },
  },
  {
    title: "Train",
    body: "Start today's planned session, build your own workout or log cardio. Log sets as you go; in the iPhone app the rest timer counts down on your Lock Screen.",
    target: { kind: "tab", index: 2 },
  },
  {
    title: "Stats",
    body: "Monthly totals and trends for each sport. Tap Health for training load, recovery and weight from Apple Health.",
    target: { kind: "tab", index: 3 },
  },
  {
    title: "Groups",
    body: "Train with friends. Invite people, see each other's workouts, leave comments and check the leaderboard.",
    target: { kind: "tab", index: 4 },
  },
  {
    title: "Profile & Settings",
    body: "Units, Apple Health, rest timer alerts and goals live here. You can take this tour again from Settings any time.",
    target: { kind: "profile" },
  },
];

// A transparent ring whose huge shadow dims everything around it.
const SPOT = "pointer-events-none rounded-2xl ring-2 ring-accent-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.65)] transition-all duration-300";

export default function WelcomeTour({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => {
    const replay = new URLSearchParams(window.location.search).get("tour") === "1";
    let seen = true;
    try { seen = localStorage.getItem(TOUR_KEY) === "done"; } catch {}
    if (replay || (!seen && (pathname === "/dashboard" || pathname === "/plan"))) {
      setI(0);
      setOpen(true);
    }
    if (replay) {
      // Replaying: show every page tour again too.
      try {
        Object.keys(localStorage).filter((k) => k.startsWith(PAGE_TOUR_PREFIX)).forEach((k) => localStorage.removeItem(k));
      } catch {}
      // Drop ?tour=1 so a refresh doesn't start it again.
      const url = new URL(window.location.href);
      url.searchParams.delete("tour");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function finish() {
    try { localStorage.setItem(TOUR_KEY, "done"); } catch {}
    setOpen(false);
    window.dispatchEvent(new Event(WELCOME_DONE_EVENT));
  }

  if (!open) return null;
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const t = step.target;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {t.kind === "none" && <div className="absolute inset-0 bg-black/65" />}

      {t.kind === "tab" && (
        <div className="absolute inset-x-0 bottom-0 pb-safe">
          <div className="mx-auto grid max-w-lg grid-cols-5 md:max-w-3xl">
            <div className={`${SPOT} h-[52px]`} style={{ gridColumnStart: t.index + 1 }} />
          </div>
        </div>
      )}

      {t.kind === "profile" && (
        <div className="absolute inset-x-0 top-0">
          <div className="mx-auto flex h-14 max-w-lg items-center justify-end px-4 md:max-w-3xl">
            <div className={`${SPOT} h-11 w-11 !rounded-full`} />
          </div>
        </div>
      )}

      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-4">
        <div className="mx-auto max-w-sm rounded-3xl border border-gray-700 bg-gray-900 p-5 shadow-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-400">{i + 1} of {STEPS.length}</p>
          <h2 id="tour-title" className="mt-1 text-lg font-semibold">{step.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-300">{step.body}</p>
          {t.kind === "tab" && <p className="mt-2 text-xs text-gray-500">Highlighted below in the tab bar.</p>}
          {t.kind === "profile" && <p className="mt-2 text-xs text-gray-500">The round button, top right.</p>}

          <div className="mt-4 flex justify-center gap-1.5" aria-hidden>
            {STEPS.map((_, n) => (
              <span key={n} className={`h-1.5 rounded-full transition-all ${n === i ? "w-5 bg-accent-500" : "w-1.5 bg-gray-700"}`} />
            ))}
          </div>

          <div className="mt-4 flex items-center gap-2">
            <button onClick={finish} className="px-2 py-3 text-sm text-gray-400 hover:text-white">Skip</button>
            <span className="flex-1" />
            {i > 0 && (
              <button onClick={() => setI(i - 1)} className="rounded-xl border border-gray-700 px-4 py-3 text-sm font-semibold text-gray-300 hover:text-white">Back</button>
            )}
            <button
              onClick={() => (last ? finish() : setI(i + 1))}
              className="rounded-xl bg-accent-500 px-5 py-3 text-sm font-semibold text-on-color hover:bg-accent-600"
            >
              {last ? "Get Started" : i === 0 ? "Show Me" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
