"use client";

// Home → This Week day strip. Tap a day to see its workouts underneath; tap a
// workout to open it. Starts on today.
import { useState } from "react";
import Link from "next/link";

export type DayItem = {
  id: string;
  href: string;
  title: string;
  sub: string;          // e.g. "Run · 45m"
  text: string;         // discipline text colour class
  dot: string;          // dot classes (filled / outlined / skipped)
  status: string | null; // "Done", "Skipped"… (null = still to do)
};
export type Day = { day: string; letter: string; label: string; past: boolean; items: DayItem[] };

export default function WeekDayPicker({ days, today }: { days: Day[]; today: string }) {
  const [picked, setPicked] = useState(days.some((d) => d.day === today) ? today : days[0]?.day);
  const sel = days.find((d) => d.day === picked);

  return (
    <div className="mt-4">
      <ol className="grid grid-cols-7 gap-1 text-center">
        {days.map((d) => {
          const on = d.day === picked;
          const isToday = d.day === today;
          return (
            <li key={d.day}>
              <button type="button" onClick={() => setPicked(d.day)} aria-pressed={on} aria-label={d.label}
                style={{ minHeight: 0 }}
                className={`flex w-full flex-col items-center gap-1.5 rounded-xl border py-2 transition-colors ${
                  on ? "border-accent-500/60 bg-gray-800" : isToday ? "border-gray-700 bg-gray-800/50" : "border-transparent hover:bg-gray-800/50"
                }`}>
                <span className={`text-[11px] font-semibold ${on || isToday ? "text-white" : d.past ? "text-gray-500" : "text-gray-400"}`}>{d.letter}</span>
                <span className="flex min-h-[8px] flex-wrap justify-center gap-0.5">
                  {d.items.map((it) => <span key={it.id} className={`h-2 w-2 rounded-full ${it.dot}`} />)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {sel && (
        <div className="mt-3 rounded-2xl bg-gray-950/60 p-2">
          <p className="px-2 pt-1 text-xs font-semibold text-gray-400">{sel.day === today ? `Today · ${sel.label}` : sel.label}</p>
          {sel.items.length === 0 ? (
            <p className="px-2 pb-2 pt-1 text-sm text-gray-500">Nothing planned or logged.</p>
          ) : (
            <ul className="mt-1">
              {sel.items.map((it) => (
                <li key={it.id}>
                  <Link href={it.href} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-gray-800/60">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${it.dot}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{it.title}</span>
                      <span className={`block truncate text-xs ${it.text}`}>{it.sub}</span>
                    </span>
                    {it.status && <span className="shrink-0 text-[11px] text-gray-500">{it.status}</span>}
                    <span className="text-gray-600">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/plan?view=week&d=${sel.day}#${sel.day}`} className="block px-2 pb-1 pt-1 text-right text-xs font-semibold text-gray-500 hover:text-gray-300">
            Full Week →
          </Link>
        </div>
      )}
    </div>
  );
}
