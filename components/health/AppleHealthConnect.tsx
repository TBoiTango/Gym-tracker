"use client";

// Settings → Apple Health. In the iPhone app: connect, sync now, last sync.
// On the website: explains that Apple Health works from the iPhone app.
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { appleHealthStatus, getStepPreference, requestAppleHealth, setStepPreference, syncAppleHealth, type HealthStatus, type SyncResult } from "@/lib/health/native";
import type { StepPreference } from "@/lib/health/steps";
import { timeAgo } from "@/lib/groups";

type Conn = { last_synced_at: string | null; last_imported: number | null } | null;

function summary(r: SyncResult): string {
  const parts = [`${r.imported} new workout${r.imported === 1 ? "" : "s"} imported`];
  if (r.merged) parts.push(`${r.merged} added to workout${r.merged === 1 ? "" : "s"} already in your log`);
  if (r.linked) parts.push(`${r.linked} marked planned workout${r.linked === 1 ? "" : "s"} done`);
  if (r.deleted_before) parts.push(`${r.deleted_before} you deleted earlier stayed deleted`);
  if (r.rejected) parts.push(`${r.rejected} could not be read`);
  if (r.metricRows) parts.push("sleep, heart rate and fitness updated");
  return parts.join(" · ");
}

export default function AppleHealthConnect() {
  const [status, setStatus] = useState<HealthStatus | null>(null);
  const [conn, setConn] = useState<Conn>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [stepPref, setStepPref] = useState<StepPreference>("wearable");
  useEffect(() => { setStepPref(getStepPreference()); }, []);
  const chooseSteps = (p: StepPreference) => {
    setStepPref(p);
    setStepPreference(p);
    setMsg("Saved. The next sync updates the last 30 days of steps.");
  };

  useEffect(() => {
    appleHealthStatus().then(setStatus);
    createClient().from("health_connections").select("last_synced_at, last_imported").eq("provider", "apple_health").maybeSingle()
      .then(({ data }) => setConn(data ?? null));
  }, []);

  const run = async (first: boolean) => {
    setBusy(true); setErr(""); setMsg(first ? "Waiting for Apple Health permission…" : "Syncing…");
    try {
      if (first) await requestAppleHealth();
      const r = await syncAppleHealth(first ? null : conn?.last_synced_at ?? null, setMsg);
      setMsg(summary(r));
      setConn({ last_synced_at: new Date().toISOString(), last_imported: r.imported });
    } catch (e) {
      setMsg("");
      setErr(e instanceof Error ? e.message : "Sync Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
      <div>
        <h2 className="font-semibold">Apple Health</h2>
        <p className="mt-0.5 text-xs text-gray-500">
          Imports workouts, steps, sleep, resting heart rate, HRV and VO₂ max from Apple Health, automatically whenever you open the app. Health measures are private; workouts are shared only with groups you choose.{" "}
          <Link href="/privacy" className="underline">Privacy</Link>
        </p>
      </div>

      {status === null ? (
        <p className="text-sm text-gray-500">Checking…</p>
      ) : status.state === "unavailable" ? (
        <div className="space-y-2">
          <p className="text-sm text-red-400" role="alert">Apple Health couldn&apos;t be reached: {status.reason}</p>
          <button type="button" onClick={() => { setStatus(null); appleHealthStatus().then(setStatus); }}
            className="w-full rounded-xl border border-gray-700 py-2.5 text-sm font-semibold hover:bg-gray-800">Try again</button>
        </div>
      ) : status.state === "web" ? (
        <p className="text-sm text-gray-400">
          {conn?.last_synced_at
            ? <>Last synced from your iPhone {timeAgo(conn.last_synced_at)}. Open the iPhone app to sync again.</>
            : "Apple Health connects from the Workout Buddy iPhone app."}
        </p>
      ) : (
        <>
          <p className="text-sm text-gray-400">
            {conn?.last_synced_at ? <>Last synced {timeAgo(conn.last_synced_at)}.</> : "Not connected yet. The first sync imports the last 90 days."}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(!conn?.last_synced_at)}
            className="w-full rounded-xl bg-accent-500 py-2.5 text-sm font-semibold text-on-color hover:bg-accent-400 disabled:opacity-50"
          >
            {busy ? "Working…" : conn?.last_synced_at ? "Sync Now" : "Connect Apple Health"}
          </button>
          {conn?.last_synced_at && !busy && (
            <button type="button" onClick={() => run(true)} className="w-full text-xs text-gray-500 underline">
              Re-check permissions and re-read the last 90 days
            </button>
          )}
          <div className="border-t border-gray-800 pt-3">
            <p className="text-sm font-medium text-gray-300">Steps From</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {([["wearable", "Your Wearable"], ["health", "Apple Health Total"]] as [StepPreference, string][]).map(([k, label]) => (
                <button key={k} type="button" onClick={() => chooseSteps(k)} aria-pressed={stepPref === k}
                  className={`rounded-xl border py-2.5 text-sm font-semibold transition-colors ${stepPref === k ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-700 text-gray-300 hover:border-gray-500"}`}>
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-gray-500">
              {stepPref === "wearable"
                ? "Uses your ring or watch (Oura, Apple Watch, Garmin…) on days it counted steps, so a phone left on the treadmill doesn’t miss your run. Days without it use Apple Health’s total."
                : "Uses Apple Health’s combined count from all your devices."}
            </p>
          </div>
        </>
      )}
      {msg && <p className="text-sm text-gray-300" role="status">{msg}</p>}
      {err && <p className="text-sm text-red-400" role="alert">{err}</p>}
    </section>
  );
}
