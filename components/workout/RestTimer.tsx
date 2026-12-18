"use client";

// Auto-starts after every logged set. Counts down to a fixed end time (not by
// ticking), so it stays right when the phone locks or the app is closed and
// reopened. In the iPhone app a "Rest Done" alert is scheduled for the end
// time, so it goes off even when the app isn't open, and a live countdown
// shows on the Lock Screen and in the Dynamic Island.
// +15 / -15 buttons adjust the rest on the fly.
import { useCallback, useEffect, useRef, useState } from "react";
import { alertInApp, cancelRestDone, endRestActivity, saveActive, scheduleRestDone, startRestActivity, type ActiveRest } from "@/lib/native/rest-alerts";

interface Props {
  seconds: number;        // Recommended rest duration
  storageKey: string;     // identifies this exercise in this session
  label: string;          // exercise name, for the alert
  resume?: ActiveRest | null; // a rest already running (app reopened)
  onDismiss: () => void;
}

const MIN = 15, MAX = 180;
const left = (endsAt: number) => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));

export default function RestTimer({ seconds, storageKey, label, resume, onDismiss }: Props) {
  const [total, setTotal] = useState(resume?.total ?? seconds);
  const [endsAt, setEndsAt] = useState(() => resume?.endsAt ?? Date.now() + seconds * 1000);
  const [remaining, setRemaining] = useState(() => left(resume?.endsAt ?? Date.now() + seconds * 1000));
  const done = remaining <= 0;
  const notified = useRef(false);
  const alerted = useRef(resume ? resume.endsAt <= Date.now() : false); // finished while away: the notification already went off

  // Save it and (re)schedule the alert whenever the end time changes.
  useEffect(() => {
    saveActive({ key: storageKey, endsAt, total, label });
    let live = true;
    scheduleRestDone(endsAt, label).then((ok) => { if (live) notified.current = ok; });
    startRestActivity(endsAt, total, label);
    return () => { live = false; };
  }, [endsAt, total, storageKey, label]);

  // Recompute from the clock; also the moment the app comes back to the front.
  useEffect(() => {
    const tick = () => setRemaining(left(endsAt));
    tick();
    const id = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); };
  }, [endsAt]);

  // Finished while the app was open: buzz (and beep if no notification will sound).
  useEffect(() => {
    if (!done || alerted.current) return;
    alerted.current = true;
    if (document.visibilityState === "visible") alertInApp(notified.current);
    endRestActivity(30); // shows "Rest Done" on the Lock Screen for a moment, then goes
  }, [done]);

  const finish = useCallback(() => {
    saveActive(null);
    cancelRestDone();
    endRestActivity();
    onDismiss();
  }, [onDismiss]);

  const adjust = (delta: number) => {
    if (done) return;
    const newTotal = Math.max(MIN, Math.min(MAX, total + delta));
    const newLeft = Math.max(1, Math.min(newTotal, remaining + delta));
    setTotal(newTotal);
    setEndsAt(Date.now() + newLeft * 1000);
    setRemaining(newLeft);
  };

  const progress = total > 0 ? remaining / total : 0;
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * progress;

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const timeStr = mins > 0 ? `${mins}:${String(secs).padStart(2, "0")}` : `${secs}s`;

  return (
    <div className={`my-4 flex flex-col items-center gap-3 rounded-2xl border p-5 transition-colors ${
      done ? "border-green-500/50 bg-green-500/10 animate-pulse" : "border-gray-700 bg-gray-900"
    }`}>
      <p className={`text-sm font-semibold ${done ? "text-green-400" : "text-gray-400"}`}>
        {done ? "✅ Rest complete — next set!" : "⏱ Rest Timer"}
      </p>

      <div className="flex items-center gap-5">
        {!done && (
          <button
            onClick={() => adjust(-15)}
            disabled={remaining <= 15}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-700 bg-gray-800 text-sm font-bold text-gray-300 hover:bg-gray-700 disabled:opacity-30 transition-colors"
          >
            −15
          </button>
        )}

        <div className="relative">
          <svg width="96" height="96" className="-rotate-90">
            <circle cx="48" cy="48" r={radius} fill="none" className="stroke-gray-800" strokeWidth="8" />
            <circle
              cx="48" cy="48" r={radius}
              fill="none"
              stroke={done ? "rgb(var(--run-500))" : "rgb(var(--accent-500))"}
              strokeWidth="8"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              style={{ transition: "stroke-dashoffset 0.25s linear" }}
            />
          </svg>
          <span className={`absolute inset-0 flex items-center justify-center text-xl font-bold tabular-nums ${done ? "text-green-400" : "text-white"}`}>
            {done ? "GO!" : timeStr}
          </span>
        </div>

        {!done && (
          <button
            onClick={() => adjust(15)}
            disabled={remaining >= MAX}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-700 bg-gray-800 text-sm font-bold text-gray-300 hover:bg-gray-700 disabled:opacity-30 transition-colors"
          >
            +15
          </button>
        )}
      </div>

      <button onClick={finish} className="text-sm text-gray-500 hover:text-gray-300 transition-colors">
        {done ? "Dismiss" : "Skip Rest"}
      </button>
    </div>
  );
}
