"use client";

// Pick workout files → read them here in the browser → review → import.
// Only the summaries are uploaded; GPS tracks never leave the device.
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ACCEPT, readWorkoutFile } from "@/lib/files";
import { ACTIVITY_TYPES, DEFAULT_TITLES, type FileImportResult, type FileWorkout } from "@/lib/files/workout";
import type { ActivityType } from "@/lib/activity-types";
import { disciplineStyle } from "@/lib/disciplines";
import { describeMerged } from "@/lib/imports/reconcile";
import { formatDistance, formatDuration, formatSwimDistance } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";

const MAX_FILES = 50;
type Item = { file: string; workout: FileWorkout; include: boolean; result?: FileImportResult };
type Failed = { file: string; error: string };

const STATUS: Record<FileImportResult["status"], string> = {
  imported: "Imported",
  already: "Already Imported",
  merged: "Already in Your Log",
  deleted_before: "Skipped: you deleted it before",
  rejected: "Couldn't be imported",
};

export default function FileImport({ units, tz }: { units: UnitSystem; tz: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [failed, setFailed] = useState<Failed[]>([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const done = items.some((i) => i.result);

  async function pick(list: FileList | null) {
    if (!list?.length) return;
    setError(""); setItems([]); setFailed([]);
    const files = Array.from(list).slice(0, MAX_FILES);
    setReading(true);
    const ok: Item[] = [], bad: Failed[] = [];
    for (const f of files) {
      try {
        const ws = await readWorkoutFile(f.name, await f.arrayBuffer());
        for (const w of ws) ok.push({ file: f.name, workout: w, include: true });
      } catch (e) {
        bad.push({ file: f.name, error: e instanceof Error ? e.message : "Couldn't read this file" });
      }
    }
    ok.sort((a, b) => Date.parse(a.workout.start) - Date.parse(b.workout.start));
    setItems(ok.slice(0, MAX_FILES));
    if (list.length > MAX_FILES || ok.length > MAX_FILES) setError(`Only the first ${MAX_FILES} workouts are shown; import the rest in another go.`);
    setFailed(bad);
    setReading(false);
    if (input.current) input.current.value = "";
  }

  const update = (i: number, patch: Partial<Item>) => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const chosen = items.filter((i) => i.include);
  const needsType = chosen.some((i) => !i.workout.type);

  async function save() {
    setSaving(true); setError("");
    try {
      const res = await fetch("/api/import/files", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workouts: chosen.map((i) => i.workout) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Import failed (${res.status})`);
      const results = json.results as FileImportResult[];
      let k = 0;
      setItems((xs) => xs.map((x) => (x.include ? { ...x, result: results[k++] } : x)));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import Failed");
    } finally {
      setSaving(false);
    }
  }

  const imported = items.filter((i) => i.result?.status === "imported").length;

  return (
    <div className="space-y-4">
      <label className={`block cursor-pointer rounded-2xl border border-dashed border-gray-700 bg-gray-900 p-6 text-center hover:border-gray-500 ${reading || saving ? "pointer-events-none opacity-60" : ""}`}>
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files)} />
        <span className="block font-semibold">{reading ? "Reading files…" : items.length ? "Choose Different Files" : "Choose Workout Files"}</span>
        <span className="mt-1 block text-xs text-gray-500">FIT, GPX or TCX (also .gz) · up to {MAX_FILES} at a time</span>
      </label>

      {failed.length > 0 && (
        <ul className="space-y-1 rounded-2xl border border-danger-500/40 bg-danger-500/10 p-3 text-sm">
          {failed.map((f) => <li key={f.file}><span className="font-medium">{f.file}</span>: <span className="text-gray-300">{f.error}</span></li>)}
        </ul>
      )}

      {items.length > 0 && (
        <ul className="divide-y divide-gray-800 rounded-2xl border border-gray-800 bg-gray-900">
          {items.map((it, i) => {
            const w = it.workout;
            const d = disciplineStyle(w.type ?? "other");
            const when = new Date(w.start).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
            const dist = w.distance_m == null ? null : w.type === "swim" ? formatSwimDistance(w.distance_m, units) : formatDistance(w.distance_m, units);
            const facts = [formatDuration(w.duration_s), dist, w.avg_hr ? `${Math.round(w.avg_hr)} bpm` : null, w.avg_power_w ? `${Math.round(w.avg_power_w)} W` : null].filter(Boolean).join(" · ");
            return (
              <li key={`${it.file}-${i}`} className="flex items-start gap-3 px-4 py-3">
                {!done && (
                  <input type="checkbox" checked={it.include} onChange={(e) => update(i, { include: e.target.checked })}
                    className="mt-1 h-4 w-4" aria-label={`Import ${it.file}`} />
                )}
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${d.bg}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {done || w.type ? (
                      <span className="text-sm font-semibold">{w.title ?? DEFAULT_TITLES[(w.type ?? "other") as ActivityType]}</span>
                    ) : null}
                    {!done && (
                      <select
                        value={w.type ?? ""}
                        onChange={(e) => update(i, { workout: { ...w, type: (e.target.value || null) as ActivityType | null } })}
                        className={`rounded-lg border bg-gray-950 px-2 py-1 text-xs ${w.type ? "border-gray-700 text-gray-300" : "border-danger-500 text-white"}`}
                        aria-label="Workout type"
                      >
                        {!w.type && <option value="">Choose Type…</option>}
                        {ACTIVITY_TYPES.filter((t) => t !== "brick" && t !== "soccer").map((t) => <option key={t} value={t}>{DEFAULT_TITLES[t] === "Workout" ? "Other" : DEFAULT_TITLES[t]}</option>)}
                      </select>
                    )}
                  </div>
                  <p className="tabular text-xs text-gray-400">{when}{facts ? ` · ${facts}` : ""}</p>
                  <p className="truncate text-xs text-gray-600">{it.file}</p>
                  {it.result && (
                    <p className={`mt-1 text-xs ${it.result.status === "imported" ? "text-run-400" : it.result.status === "rejected" ? "text-danger-400" : "text-gray-400"}`}>
                      {STATUS[it.result.status]}
                      {it.result.status === "merged" && (() => { const added = describeMerged(Object.fromEntries((it.result.fields ?? []).map((f) => [f, 1]))); return added ? <>: added {added}</> : null; })()}
                      {it.result.linked && <> · planned workout marked done</>}
                      {it.result.id && <> · <Link href={`/train/activity/${it.result.id}`} className="underline">open</Link></>}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {error && <p className="text-sm text-danger-400">{error}</p>}

      {items.length > 0 && !done && (
        <button
          type="button"
          onClick={save}
          disabled={saving || !chosen.length || needsType}
          className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color disabled:opacity-40"
        >
          {saving ? "Importing…" : needsType ? "Choose a type for each workout" : `Import ${chosen.length} workout${chosen.length === 1 ? "" : "s"}`}
        </button>
      )}
      {done && (
        <p className="text-center text-sm text-gray-400">
          {imported} imported. <Link href="/train" className="text-accent-300 underline">Back to Train</Link>
        </p>
      )}
    </div>
  );
}
