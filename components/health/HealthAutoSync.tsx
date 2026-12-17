"use client";

// Inside the iPhone app, once Apple Health is connected, quietly pull new
// workouts when the dashboard opens (at most every 30 minutes). Renders a
// one-line note only when something was imported or added to a workout. Does nothing on the web.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { appleHealthAvailable, syncAppleHealth } from "@/lib/health/native";

const MIN_GAP_MS = 30 * 60_000;

export default function HealthAutoSync() {
  const router = useRouter();
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!(await appleHealthAvailable())) return;
      const { data } = await createClient().from("health_connections")
        .select("last_synced_at").eq("provider", "apple_health").maybeSingle();
      if (!data?.last_synced_at || Date.now() - Date.parse(data.last_synced_at) < MIN_GAP_MS) return;
      try {
        const r = await syncAppleHealth(data.last_synced_at);
        if (!cancelled && (r.imported > 0 || r.merged > 0)) {
          const parts = [];
          if (r.imported) parts.push(`${r.imported} new workout${r.imported === 1 ? "" : "s"} from Apple Health`);
          if (r.merged) parts.push(`${r.merged} added to workout${r.merged === 1 ? "" : "s"} you logged`);
          if (r.linked) parts.push(`${r.linked} planned workout${r.linked === 1 ? "" : "s"} marked done`);
          setNote(parts.join(" · "));
          router.refresh();
        }
      } catch {
        // Quiet: Settings → Apple Health shows errors when syncing by hand.
      }
    })();
    return () => { cancelled = true; };
  }, [router]);

  return note ? <p className="rounded-xl border border-run-500/40 bg-run-500/10 px-4 py-2 text-sm text-run-400">{note}</p> : null;
}
