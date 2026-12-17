"use client";

// Inside the iPhone app, once Apple Health is connected, keep everything up to
// date without a "Sync now" tap: workouts, steps, sleep, heart rate and the
// rest. Runs on any screen when the app opens, whenever it comes back on
// screen, and every 15 minutes while it's open (never more often than that).
// Shows a short note only when new workouts arrived. Does nothing on the web.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { appleHealthAvailable, syncAppleHealth } from "@/lib/health/native";

const MIN_GAP_MS = 15 * 60_000;
const LAST_TRY_KEY = "wb-health-last-try";

export default function HealthAutoSync() {
  const router = useRouter();
  const [note, setNote] = useState("");
  const running = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let native: boolean | null = null;

    async function run() {
      if (running.current || document.visibilityState !== "visible") return;
      const lastTry = Number(localStorage.getItem(LAST_TRY_KEY) ?? 0);
      if (Date.now() - lastTry < MIN_GAP_MS) return;
      running.current = true;
      try {
        if (native === null) native = await appleHealthAvailable();
        if (!native) return;
        const { data } = await createClient().from("health_connections")
          .select("last_synced_at").eq("provider", "apple_health").maybeSingle();
        if (!data) return; // not connected: Settings → Apple Health
        localStorage.setItem(LAST_TRY_KEY, String(Date.now()));
        const r = await syncAppleHealth(data.last_synced_at);
        if (cancelled) return;
        if (r.imported > 0 || r.merged > 0) {
          const parts = [];
          if (r.imported) parts.push(`${r.imported} new workout${r.imported === 1 ? "" : "s"} from Apple Health`);
          if (r.merged) parts.push(`${r.merged} added to workout${r.merged === 1 ? "" : "s"} you logged`);
          if (r.linked) parts.push(`${r.linked} planned workout${r.linked === 1 ? "" : "s"} marked done`);
          setNote(parts.join(" · "));
          setTimeout(() => !cancelled && setNote(""), 8000);
        }
        if (r.imported || r.merged || r.stepDays || r.metricRows) router.refresh();
      } catch {
        // Quiet: Settings → Apple Health shows errors when syncing by hand.
      } finally {
        running.current = false;
      }
    }

    run();
    const onVisible = () => { if (document.visibilityState === "visible") run(); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(run, MIN_GAP_MS);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [router]);

  if (!note) return null;
  return (
    <p role="status" className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-md rounded-xl border border-run-500/40 bg-gray-900/95 px-4 py-2.5 text-sm text-run-300 shadow-lg backdrop-blur">
      {note}
    </p>
  );
}
