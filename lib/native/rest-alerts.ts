// Rest-timer alerts. Inside the iPhone app, a local notification is scheduled
// for the moment the rest ends, so it sounds (and the phone vibrates, per its
// sound settings) even if the app is in the background, closed or the phone
// is locked. On the web, and as a fallback, the page beeps and vibrates itself.
//
// Plugins load on demand and every call fails quietly: an older iPhone build
// without these plugins just falls back to the in-page alert.
"use client";

import { isNativeIos } from "@/lib/health/native";

const PREFS_KEY = "wb_rest_alerts";
const ACTIVE_KEY = "wb_rest_active";
const NOTIFICATION_ID = 7301;

export type RestAlertPrefs = {
  notify: boolean;   // Lock Screen / banner alert when rest ends (iPhone app)
  sound: boolean;    // play a sound with it (and a beep in the app)
  vibrate: boolean;  // vibrate in the app when rest ends
  lockScreen: boolean; // live countdown on the Lock Screen / Dynamic Island (iPhone app)
};
export const DEFAULT_PREFS: RestAlertPrefs = { notify: true, sound: true, vibrate: true, lockScreen: true };

export function getPrefs(): RestAlertPrefs {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") }; } catch { return DEFAULT_PREFS; }
}
export function setPrefs(p: RestAlertPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch {}
}

// ── The running rest, so it survives the page reloading or the app being closed ──

export type ActiveRest = { key: string; endsAt: number; total: number; label: string };
export function saveActive(r: ActiveRest | null) {
  try { r ? localStorage.setItem(ACTIVE_KEY, JSON.stringify(r)) : localStorage.removeItem(ACTIVE_KEY); } catch {}
}
/** The saved rest for this exercise, if it hasn't long finished. */
export function loadActive(key: string): ActiveRest | null {
  try {
    const r = JSON.parse(localStorage.getItem(ACTIVE_KEY) ?? "null") as ActiveRest | null;
    return r && r.key === key && r.endsAt > Date.now() - 60_000 ? r : null;
  } catch { return null; }
}

/** True if any rest is still running or only just finished (any exercise). */
function anyActive(): boolean {
  try {
    const r = JSON.parse(localStorage.getItem(ACTIVE_KEY) ?? "null") as ActiveRest | null;
    return !!r && r.endsAt > Date.now() - 60_000;
  } catch { return false; }
}

// ── Plugins (wrapped in plain objects: Capacitor plugin proxies must never be awaited directly) ──

async function notifications() {
  const mod = await import("@capacitor/local-notifications");
  return { LN: mod.LocalNotifications };
}
async function haptics() {
  const mod = await import("@capacitor/haptics");
  return { H: mod.Haptics, NotificationType: mod.NotificationType };
}

/** Ask for notification permission (once; iOS remembers). True if allowed. */
export async function ensurePermission(): Promise<boolean> {
  try {
    if (!(await isNativeIos())) return false;
    const { LN } = await notifications();
    let p = await LN.checkPermissions();
    if (p.display === "prompt" || p.display === "prompt-with-rationale") p = await LN.requestPermissions();
    return p.display === "granted";
  } catch { return false; }
}

/** Schedule the "Rest Done" alert for `endsAt` (replacing any earlier one). */
export async function scheduleRestDone(endsAt: number, label: string): Promise<boolean> {
  const prefs = getPrefs();
  await cancelRestDone();
  if (!prefs.notify || endsAt <= Date.now() + 1000) return false;
  try {
    if (!(await ensurePermission())) return false;
    const { LN } = await notifications();
    await LN.schedule({
      notifications: [{
        id: NOTIFICATION_ID,
        title: "Rest Done",
        body: label ? `Time for your next set: ${label}` : "Time for your next set.",
        schedule: { at: new Date(endsAt), allowWhileIdle: true },
        // A short alarm bundled with the app (native-shell/rest-done.wav); none = silent banner.
        ...(prefs.sound ? { sound: "rest-done.wav" } : {}),
      }],
    });
    return true;
  } catch { return false; }
}

export async function cancelRestDone(): Promise<void> {
  try {
    if (!(await isNativeIos())) return;
    const { LN } = await notifications();
    await LN.cancel({ notifications: [{ id: NOTIFICATION_ID }] });
  } catch {}
}

/**
 * In-app alert when the rest ends while the app is open. When the notification
 * was scheduled it already plays its sound in the app, so only vibrate then.
 */
export async function alertInApp(notified = false): Promise<void> {
  const prefs = getPrefs();
  if (prefs.vibrate) {
    let buzzed = false;
    try {
      if (await isNativeIos()) {
        const { H, NotificationType } = await haptics();
        await H.notification({ type: NotificationType.Success });
        setTimeout(() => { H.notification({ type: NotificationType.Success }).catch(() => {}); }, 450);
        buzzed = true;
      }
    } catch {}
    if (!buzzed) try { navigator.vibrate?.([200, 100, 200]); } catch {}
  }
  if (prefs.sound && !notified) beep();
}

/** Three short tones, made in the page (no audio file). */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch {}
}

// ── Lock Screen / Dynamic Island countdown (the app's own "RestActivity" plugin, iOS 16.2+) ──

type RestActivityPlugin = {
  start(o: { endsAt: number; total: number; label: string }): Promise<{ started: boolean }>;
  end(o: { after?: number }): Promise<void>;
};
async function restActivity(): Promise<{ RA: RestActivityPlugin } | null> {
  if (!(await isNativeIos())) return null;
  const { Capacitor, registerPlugin } = await import("@capacitor/core");
  // Builds from before the countdown existed don't have the plugin.
  if (!Capacitor.isPluginAvailable("RestActivity")) return null;
  return { RA: registerPlugin<RestActivityPlugin>("RestActivity") };
}

/** Show (or move) the live countdown for this rest. */
export async function startRestActivity(endsAt: number, total: number, label: string): Promise<boolean> {
  if (!getPrefs().lockScreen || endsAt <= Date.now() + 1000) return false;
  try {
    const p = await restActivity();
    if (!p) return false;
    return (await p.RA.start({ endsAt, total, label })).started;
  } catch { return false; }
}

/** Take the countdown away, now or after `afterSeconds` (it shows "Rest Done" meanwhile). */
export async function endRestActivity(afterSeconds = 0): Promise<void> {
  try {
    const p = await restActivity();
    if (p) await p.RA.end({ after: afterSeconds });
  } catch {}
}

/** On opening a workout: clear a countdown left over from a rest that is long over. */
export async function clearStaleRestActivity(): Promise<void> {
  if (!anyActive()) await endRestActivity();
}

// ── Check Rest Alerts (Settings): what works on this phone, with the real errors ──

export type CheckLine = { label: string; ok: boolean | null; detail: string };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

/** Status of each piece, without changing anything (except asking for notification permission if never asked). */
export async function checkRestAlerts(): Promise<CheckLine[]> {
  const out: CheckLine[] = [];
  const native = await isNativeIos();
  out.push({ label: "iPhone App", ok: native, detail: native ? "Running in the Workout Buddy app" : "Not in the iPhone app (alerts only work there)" });
  if (!native) return out;
  try {
    const { Capacitor } = await import("@capacitor/core");
    const has = (n: string) => Capacitor.isPluginAvailable(n);
    out.push({ label: "Alert Plugin", ok: has("LocalNotifications"), detail: has("LocalNotifications") ? "In this build" : "Missing from this build: update from TestFlight" });
    out.push({ label: "Countdown Plugin", ok: has("RestActivity"), detail: has("RestActivity") ? "In this build" : "Missing from this build: update from TestFlight" });
  } catch (e) { out.push({ label: "Plugins", ok: false, detail: msg(e) }); }
  try {
    const { LN } = await notifications();
    let p = await LN.checkPermissions();
    if (p.display === "prompt" || p.display === "prompt-with-rationale") p = await LN.requestPermissions();
    out.push({
      label: "Notifications", ok: p.display === "granted",
      detail: p.display === "granted" ? "Allowed" : "Not allowed: iPhone Settings → Notifications → Workout Buddy → Allow Notifications",
    });
  } catch (e) { out.push({ label: "Notifications", ok: false, detail: msg(e) }); }
  try {
    const p = await restActivity();
    if (p) {
      const r = await (p.RA as unknown as { isAvailable(): Promise<{ available: boolean }> }).isAvailable();
      out.push({
        label: "Live Activities", ok: r.available,
        detail: r.available ? "Allowed" : "Off: iPhone Settings → Workout Buddy → Live Activities (needs iOS 16.2 or later)",
      });
    }
  } catch (e) { out.push({ label: "Live Activities", ok: false, detail: msg(e) }); }
  const prefs = getPrefs();
  if (!prefs.notify) out.push({ label: "Alert When Rest Is Done", ok: false, detail: "Turned off above" });
  if (!prefs.lockScreen) out.push({ label: "Lock Screen Countdown", ok: false, detail: "Turned off above" });
  return out;
}

/** A real 10-second rest: schedules the alert and starts the countdown, reporting each step's result. */
export async function testRestAlert(seconds = 10): Promise<CheckLine[]> {
  const out: CheckLine[] = [];
  const endsAt = Date.now() + seconds * 1000;
  const prefs = getPrefs();
  try {
    const { LN } = await notifications();
    await LN.cancel({ notifications: [{ id: NOTIFICATION_ID }] }).catch(() => {});
    await LN.schedule({
      notifications: [{
        id: NOTIFICATION_ID, title: "Rest Done", body: "Test alert from Workout Buddy.",
        schedule: { at: new Date(endsAt), allowWhileIdle: true },
        ...(prefs.sound ? { sound: "rest-done.wav" } : {}),
      }],
    });
    const pending = await LN.getPending();
    const queued = pending.notifications.some((n) => n.id === NOTIFICATION_ID);
    out.push({ label: "Alert", ok: queued, detail: queued ? `Set for ${seconds} s from now. Lock the phone now.` : "iOS didn't keep the alert (notifications may be off)" });
  } catch (e) { out.push({ label: "Alert", ok: false, detail: msg(e) }); }
  try {
    const p = await restActivity();
    if (!p) out.push({ label: "Countdown", ok: false, detail: "Countdown plugin not in this build" });
    else {
      const r = await p.RA.start({ endsAt, total: seconds, label: "Test" });
      out.push({ label: "Countdown", ok: r.started, detail: r.started ? "Showing on the Lock Screen" : "iOS refused it (Live Activities off, or iOS older than 16.2)" });
      if (r.started) setTimeout(() => { p.RA.end({ after: 20 }).catch(() => {}); }, seconds * 1000);
    }
  } catch (e) { out.push({ label: "Countdown", ok: false, detail: msg(e) }); }
  return out;
}
