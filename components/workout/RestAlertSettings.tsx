"use client";

// Settings → Rest Timer: how you're told a rest is over. Saved on this device.
import { useEffect, useState } from "react";
import { isNativeIos } from "@/lib/health/native";
import { DEFAULT_PREFS, alertInApp, checkRestAlerts, ensurePermission, getPrefs, setPrefs, testRestAlert, type CheckLine, type RestAlertPrefs } from "@/lib/native/rest-alerts";

export default function RestAlertSettings() {
  const [prefs, setP] = useState<RestAlertPrefs>(DEFAULT_PREFS);
  const [native, setNative] = useState(false);
  const [denied, setDenied] = useState(false);
  const [lines, setLines] = useState<CheckLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<CheckLine[]>) => {
    setBusy(true);
    try { setLines(await f()); } catch (e) { setLines([{ label: "Check", ok: false, detail: String(e) }]); }
    setBusy(false);
  };

  useEffect(() => { setP(getPrefs()); isNativeIos().then(setNative); }, []);

  const update = async (patch: Partial<RestAlertPrefs>) => {
    const next = { ...prefs, ...patch };
    setP(next);
    setPrefs(next);
    if (patch.notify && native) setDenied(!(await ensurePermission()));
  };

  const Row = ({ k, title, body }: { k: keyof RestAlertPrefs; title: string; body: string }) => (
    <label className="flex items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-medium text-gray-200">{title}</span>
        <span className="block text-xs text-gray-500">{body}</span>
      </span>
      <input type="checkbox" checked={prefs[k]} onChange={(e) => update({ [k]: e.target.checked })}
        className="mt-1 h-5 w-5 shrink-0 accent-accent-500" />
    </label>
  );

  return (
    <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
      <div>
        <h2 className="font-semibold">Rest Timer</h2>
        <p className="mt-0.5 text-xs text-gray-500">How you&apos;re told a rest is over. Saved on this device.</p>
      </div>
      {native && (
        <Row k="notify" title="Alert When Rest Is Done"
          body="Shows on your Lock Screen and goes off even if the app is closed or the phone is locked." />
      )}
      {native && (
        <Row k="lockScreen" title="Lock Screen Countdown"
          body="Shows the time left on your Lock Screen and in the Dynamic Island while you rest." />
      )}
      <Row k="sound" title="Sound" body="Plays a short alarm. On iPhone, the ring/silent switch still applies." />
      <Row k="vibrate" title="Vibrate" body="Vibrates when the rest ends while the app is open." />
      {denied && (
        <p className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 px-3 py-2 text-xs text-yellow-200">
          Notifications are off for Workout Buddy. Turn them on in iPhone Settings → Notifications → Workout Buddy.
        </p>
      )}
      <button type="button" onClick={() => alertInApp(false)} className="text-sm text-accent-300 hover:underline">
        Test Sound and Vibration
      </button>
      {native && (
        <div className="space-y-2 border-t border-gray-800 pt-3">
          <p className="text-xs text-gray-500">Not getting the alert or the countdown? Check what&apos;s working on this phone.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <button type="button" disabled={busy} onClick={() => run(checkRestAlerts)} className="text-sm text-accent-300 hover:underline disabled:opacity-50">
              Check Rest Alerts
            </button>
            <button type="button" disabled={busy} onClick={() => run(() => testRestAlert(10))} className="text-sm text-accent-300 hover:underline disabled:opacity-50">
              Send a 10-Second Test
            </button>
          </div>
          {lines && (
            <ul className="space-y-1 rounded-xl bg-gray-950 p-3 text-xs">
              {lines.map((l, i) => (
                <li key={i} className="flex gap-2">
                  <span className={l.ok === false ? "text-danger-300" : l.ok ? "text-run-400" : "text-gray-500"} aria-hidden>{l.ok === false ? "✗" : l.ok ? "✓" : "•"}</span>
                  <span><span className="font-medium text-gray-200">{l.label}:</span> <span className="text-gray-400">{l.detail}</span></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
