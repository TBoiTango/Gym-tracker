// What's New: after an update, a one-time popup listing what changed.
// Remembered on this device. Brand-new people (still on the welcome tour) skip it.
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RELEASES, unseenReleases, type Release } from "@/lib/whats-new";
import { TOUR_KEY } from "@/components/shell/WelcomeTour";
import { formatDay, todayIn } from "@/lib/plan/dates";

export const WHATS_NEW_KEY = "wb-whats-new-seen";
export const WHATS_NEW_DONE_EVENT = "wb-whats-new-done";

export default function WhatsNew() {
  const [list, setList] = useState<Release[] | null>(null);

  useEffect(() => {
    const latest = RELEASES[0]?.id;
    if (!latest) return;
    try {
      const seen = localStorage.getItem(WHATS_NEW_KEY);
      if (seen === latest) return;
      if (localStorage.getItem(TOUR_KEY) !== "done") { localStorage.setItem(WHATS_NEW_KEY, latest); return; }
      const show = unseenReleases(seen, todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone));
      if (!show.length) { localStorage.setItem(WHATS_NEW_KEY, latest); return; }
      document.documentElement.dataset.whatsNew = "open";
      setList(show);
    } catch {}
  }, []);

  const close = () => {
    try { localStorage.setItem(WHATS_NEW_KEY, RELEASES[0].id); } catch {}
    delete document.documentElement.dataset.whatsNew;
    window.dispatchEvent(new Event(WHATS_NEW_DONE_EVENT));
    setList(null);
  };

  if (!list) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="whats-new-title">
      <div className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-gray-700 bg-gray-900 p-5 shadow-xl">
        <h2 id="whats-new-title" className="text-lg font-bold">What&apos;s New</h2>
        <p className="mt-0.5 text-xs text-gray-400">Here&apos;s what changed since you last opened the app.</p>
        <div className="mt-4 space-y-4">
          {list.map((r) => (
            <section key={r.id}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{formatDay(r.date, { month: "short", day: "numeric" })}</p>
              <ul className="mt-1.5 space-y-2.5">
                {r.items.map((it) => (
                  <li key={it.title} className="rounded-xl border border-gray-800 bg-gray-950/60 p-3">
                    <p className="text-sm font-semibold">{it.title}</p>
                    <p className="mt-0.5 text-xs text-gray-400">{it.body}</p>
                    {it.href && <Link href={it.href} onClick={close} className="-mb-2 inline-flex items-center text-xs font-semibold text-accent-300 hover:text-accent-200">Take a Look →</Link>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <button onClick={close} className="mt-5 w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-400">Got It</button>
      </div>
    </div>
  );
}
