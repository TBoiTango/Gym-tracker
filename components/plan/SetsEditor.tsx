"use client";
// Editors for a planned workout's structure: swim sets and strength exercises.
// Rows live in local state and are sent as JSON; the server checks them again
// (lib/plan/steps-edit) before saving.
import { useState } from "react";
import { STROKES } from "@/lib/plan/steps-edit";

const cell = "w-full rounded-lg border border-gray-700 bg-gray-950 px-2 py-2 text-sm text-white";
const lbl = "mb-0.5 block text-[11px] text-gray-500";

function RowTools({ i, n, move, remove, copy }: { i: number; n: number; move: (i: number, d: -1 | 1) => void; remove: (i: number) => void; copy: (i: number) => void }) {
  const b = "grid h-8 w-8 place-items-center rounded-lg border border-gray-700 text-gray-300 hover:border-gray-500 disabled:opacity-30";
  return (
    <div className="flex gap-1.5">
      <button type="button" className={b} onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</button>
      <button type="button" className={b} onClick={() => move(i, 1)} disabled={i === n - 1} aria-label="Move down">↓</button>
      <button type="button" className={b} onClick={() => copy(i)} aria-label="Duplicate">⧉</button>
      <button type="button" className={`${b} text-red-400`} onClick={() => remove(i)} disabled={n === 1} aria-label="Remove">✕</button>
    </div>
  );
}

function useRows<T>(initial: T[], blank: T) {
  const [rows, setRows] = useState<T[]>(initial.length ? initial : [blank]);
  return {
    rows,
    set: (i: number, patch: Partial<T>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x))),
    move: (i: number, d: -1 | 1) => setRows((r) => { const c = [...r]; [c[i], c[i + d]] = [c[i + d], c[i]]; return c; }),
    remove: (i: number) => setRows((r) => r.filter((_, j) => j !== i)),
    copy: (i: number) => setRows((r) => [...r.slice(0, i + 1), { ...r[i] }, ...r.slice(i + 1)]),
    add: () => setRows((r) => [...r, { ...blank }]),
  };
}

export type SwimRow = { label: string; reps: string; distance: string; rest_s: string; stroke: string };

export function SwimSetsEditor({ initial, unit: unit0, pool: pool0 }: { initial: SwimRow[]; unit: "m" | "yd"; pool: string }) {
  const r = useRows<SwimRow>(initial, { label: "", reps: "1", distance: "100", rest_s: "", stroke: "freestyle" });
  const [unit, setUnit] = useState(unit0);
  const total = r.rows.reduce((t, x) => t + (Number(x.reps) || 0) * (Number(x.distance) || 0), 0);
  return (
    <div className="space-y-3">
      <input type="hidden" name="rows" value={JSON.stringify(r.rows)} />
      <input type="hidden" name="unit" value={unit} />
      <div className="grid grid-cols-2 gap-3">
        <fieldset>
          <legend className={lbl}>Pool Measured In</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {(["yd", "m"] as const).map((u) => (
              <button key={u} type="button" onClick={() => setUnit(u)} aria-pressed={unit === u}
                className={`rounded-lg border px-2 py-2 text-sm font-semibold ${unit === u ? "border-accent-500 text-white" : "border-gray-700 text-gray-400"}`}>
                {u === "yd" ? "Yards" : "Metres"}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block"><span className={lbl}>Pool length (optional)</span>
          <input name="pool_length" type="number" min={10} max={100} inputMode="numeric" defaultValue={pool0} className={cell} placeholder={unit === "yd" ? "25" : "25 or 50"} />
        </label>
      </div>

      <ol className="space-y-2">
        {r.rows.map((x, i) => (
          <li key={i} className="space-y-2 rounded-xl border border-gray-800 bg-gray-950/40 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-400">Set {i + 1}</span>
              <RowTools i={i} n={r.rows.length} move={r.move} remove={r.remove} copy={r.copy} />
            </div>
            <div className="grid grid-cols-[4rem_1fr_4.5rem] gap-2">
              <label><span className={lbl}>Repeats</span><input type="number" min={1} max={100} inputMode="numeric" className={cell} value={x.reps} onChange={(e) => r.set(i, { reps: e.target.value })} /></label>
              <label><span className={lbl}>Each ({unit})</span><input type="number" min={10} max={10000} inputMode="numeric" className={cell} value={x.distance} onChange={(e) => r.set(i, { distance: e.target.value })} /></label>
              <label><span className={lbl}>Rest (s)</span><input type="number" min={0} max={600} inputMode="numeric" className={cell} value={x.rest_s} onChange={(e) => r.set(i, { rest_s: e.target.value })} /></label>
            </div>
            <div className="grid grid-cols-[8rem_1fr] gap-2">
              <label><span className={lbl}>Stroke</span>
                <select className={cell} value={x.stroke} onChange={(e) => r.set(i, { stroke: e.target.value })}>
                  <option value="">—</option>
                  {STROKES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label><span className={lbl}>Description</span><input maxLength={60} className={cell} value={x.label} placeholder="e.g. Warm-up, build each 25" onChange={(e) => r.set(i, { label: e.target.value })} /></label>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={r.add} className="w-full rounded-xl border border-dashed border-gray-700 py-2.5 text-sm font-semibold text-gray-300 hover:border-gray-500">+ Add set</button>
      <p className="text-sm font-semibold">Total <span className="tabular">{total.toLocaleString("en-US")} {unit}</span></p>
    </div>
  );
}

export type ExerciseRow = { name: string; sets: string; rep_range: string; rest_seconds: string; coaching_note: string };

export function StrengthEditor({ initial }: { initial: ExerciseRow[] }) {
  const r = useRows<ExerciseRow>(initial, { name: "", sets: "3", rep_range: "8-12", rest_seconds: "90", coaching_note: "" });
  return (
    <div className="space-y-3">
      <input type="hidden" name="rows" value={JSON.stringify(r.rows)} />
      <ol className="space-y-2">
        {r.rows.map((x, i) => (
          <li key={i} className="space-y-2 rounded-xl border border-gray-800 bg-gray-950/40 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-400">Exercise {i + 1}</span>
              <RowTools i={i} n={r.rows.length} move={r.move} remove={r.remove} copy={r.copy} />
            </div>
            <label className="block"><span className={lbl}>Name</span><input maxLength={80} className={cell} value={x.name} placeholder="e.g. Goblet squat" onChange={(e) => r.set(i, { name: e.target.value })} /></label>
            <div className="grid grid-cols-3 gap-2">
              <label><span className={lbl}>Sets</span><input type="number" min={1} max={10} inputMode="numeric" className={cell} value={x.sets} onChange={(e) => r.set(i, { sets: e.target.value })} /></label>
              <label><span className={lbl}>Reps</span><input maxLength={12} className={cell} value={x.rep_range} placeholder="8-12" onChange={(e) => r.set(i, { rep_range: e.target.value })} /></label>
              <label><span className={lbl}>Rest (s)</span><input type="number" min={0} max={600} inputMode="numeric" className={cell} value={x.rest_seconds} onChange={(e) => r.set(i, { rest_seconds: e.target.value })} /></label>
            </div>
            <label className="block"><span className={lbl}>Note (optional)</span><input maxLength={200} className={cell} value={x.coaching_note} onChange={(e) => r.set(i, { coaching_note: e.target.value })} /></label>
          </li>
        ))}
      </ol>
      <button type="button" onClick={r.add} className="w-full rounded-xl border border-dashed border-gray-700 py-2.5 text-sm font-semibold text-gray-300 hover:border-gray-500">+ Add exercise</button>
      <p className="text-xs text-gray-500">Reps can be a number (8), a range (8-12), a time (30s) or AMRAP.</p>
    </div>
  );
}
