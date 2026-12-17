"use client";
// Paste or upload a plan file, see exactly what will be created, then confirm.
import { useMemo, useRef, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { disciplineStyle } from "@/lib/disciplines";
import { parsePlanFile, summarizePlan, MAX_PLAN_BYTES } from "@/lib/import/plan-file";
import { formatMinutes, targetSummary } from "@/lib/plan/format";
import type { UnitSystem } from "@/lib/preferences";
import { importPlan } from "@/app/(protected)/plan/import/actions";
import { EXAMPLE_PLAN } from "@/lib/import/example";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={disabled || pending}
      className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-400 disabled:opacity-50"
    >
      {pending ? "Creating plan…" : "Create This Plan"}
    </button>
  );
}

export default function ImportPlanForm({ defaultStart, units, blocked }: { defaultStart: string; units: UnitSystem; blocked: boolean }) {
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState("");
  const [state, action] = useFormState(importPlan, undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const result = useMemo(() => (text.trim() ? parsePlanFile(text) : null), [text]);
  const summary = result?.ok ? summarizePlan(result.plan) : null;

  return (
    <form action={action} className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-xl border border-gray-700 px-3 py-2 text-sm font-medium hover:bg-gray-800"
          >
            Choose a File…
          </button>
          <button
            type="button"
            onClick={() => setText(JSON.stringify(EXAMPLE_PLAN, null, 2))}
            className="rounded-xl border border-gray-800 px-3 py-2 text-sm text-gray-400 hover:text-white"
          >
            Load an Example
          </button>
          <input
            ref={fileRef} type="file" accept=".json,application/json" className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              setFileError("");
              if (!f) return;
              if (f.size > MAX_PLAN_BYTES) { setFileError("That file is too large (limit 900 KB)."); return; }
              setText(await f.text());
              e.target.value = "";
            }}
          />
        </div>
        <label className="block">
          <span className="sr-only">Plan file</span>
          <textarea
            name="plan" value={text} onChange={(e) => setText(e.target.value)} rows={8} spellCheck={false}
            placeholder='Paste a plan file here, e.g. { "format": "workout-buddy.plan", "version": 1, … }'
            className="w-full rounded-xl border border-gray-700 bg-gray-950 p-3 font-mono text-xs text-gray-200"
          />
        </label>
        {fileError && <p className="text-sm text-danger-300">{fileError}</p>}
      </section>

      {result && !result.ok && (
        <section className="rounded-2xl border border-danger-500/40 bg-danger-500/5 p-4">
          <p className="font-semibold text-danger-300">This Plan Can't Be Imported Yet</p>
          <ul className="mt-2 space-y-1 text-sm">
            {result.errors.map((e, i) => (
              <li key={i}><code className="text-xs text-gray-400">{e.path}</code> <span className="text-gray-200">{e.message}</span></li>
            ))}
          </ul>
        </section>
      )}

      {result?.ok && summary && (
        <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-gray-500">Preview</p>
            <p className="mt-1 text-lg font-semibold">{result.plan.name}</p>
            {result.plan.description && <p className="text-sm text-gray-400">{result.plan.description}</p>}
            {result.plan.race && (
              <p className="mt-1 text-sm text-gray-300">
                Race: {result.plan.race.name}, {result.plan.race.date}{result.plan.race.provisional && " (provisional)"}
              </p>
            )}
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-gray-950 p-2"><dt className="text-[11px] uppercase text-gray-500">Weeks</dt><dd className="text-lg font-semibold">{summary.weeks}</dd></div>
            <div className="rounded-xl bg-gray-950 p-2"><dt className="text-[11px] uppercase text-gray-500">Workouts</dt><dd className="text-lg font-semibold">{summary.workouts}</dd></div>
            <div className="rounded-xl bg-gray-950 p-2"><dt className="text-[11px] uppercase text-gray-500">Planned time</dt><dd className="text-lg font-semibold">{formatMinutes(summary.minutes * 60) ?? "—"}</dd></div>
          </dl>
          <p className="flex flex-wrap gap-2 text-xs">
            {Object.entries(summary.byDiscipline).map(([d, n]) => (
              <span key={d} className={`rounded-full border px-2 py-0.5 ${disciplineStyle(d).border} ${disciplineStyle(d).text}`}>
                {disciplineStyle(d).label} {n}
              </span>
            ))}
            <span className="rounded-full border border-gray-700 px-2 py-0.5 text-gray-400">{summary.keyWorkouts} key</span>
          </p>
          <div>
            <p className="text-sm font-medium">Week {result.plan.weeks[0].week}{result.plan.weeks[0].label && ` · ${result.plan.weeks[0].label}`}</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {[...result.plan.weeks[0].workouts].sort((a, b) => a.day - b.day).map((w, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-9 shrink-0 text-gray-500">{DAYS[w.day]}</span>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${disciplineStyle(w.discipline).bg}`} aria-hidden />
                  <span className="min-w-0">
                    {w.title}
                    {!w.required && <span className="text-gray-500"> (optional)</span>}
                    <span className="block text-xs text-gray-500">
                      {targetSummary({ discipline: w.discipline, duration_s: w.duration_min != null ? w.duration_min * 60 : null, distance_m: w.distance_m ?? null }, units)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {(result.plan.phases.length > 0 || result.plan.milestones.length > 0) && (
            <p className="text-sm text-gray-400">
              Also includes {result.plan.phases.length} {result.plan.phases.length === 1 ? "phase" : "phases"} and {result.plan.milestones.length} monthly {result.plan.milestones.length === 1 ? "milestone" : "milestones"}.
            </p>
          )}
          {result.warnings.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-recovery-300">{result.warnings.length} {result.warnings.length === 1 ? "note" : "notes"} about this file</summary>
              <ul className="mt-2 space-y-1">
                {result.warnings.map((w, i) => (
                  <li key={i}><code className="text-xs text-gray-400">{w.path}</code> <span className="text-gray-300">{w.message}</span></li>
                ))}
              </ul>
            </details>
          )}

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-300">Start Date (Week 1 Begins That Monday)</span>
            <input type="date" name="start_date" defaultValue={defaultStart} required
              className="w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white" />
          </label>
          {state?.error && <p className="text-sm text-danger-300">{state.error}</p>}
          {blocked ? (
            <p className="rounded-xl border border-gray-700 p-3 text-sm text-gray-300">
              You already have an active plan. Archive it in <a href="/plan/settings" className="text-accent-300 underline">Plan settings</a> first; your logged workouts are kept.
            </p>
          ) : (
            <Submit disabled={false} />
          )}
        </section>
      )}
    </form>
  );
}
