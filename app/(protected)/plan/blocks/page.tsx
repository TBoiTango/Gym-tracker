// Plan → Blocks: periods the athlete adds to their own plan (Ramadan, a
// vacation, work travel, time off) and how the workouts in them change.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getActivePlan, getContext } from "@/lib/plan/server";
import { formatDay } from "@/lib/plan/dates";
import { KIND_LABEL, presets, type BlockKind, type BlockSettings } from "@/lib/plan/blocks";
import { addPlanBlock, removePlanBlock } from "../actions";
import BackLink from "@/components/shell/BackLink";

const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white";
const label = "mb-1 block text-sm font-medium text-gray-300";
const card = "space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4";
const check = "mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--accent-500))]";

type BlockRow = {
  id: string; name: string; kind: BlockKind; start_date: string; end_date: string; volume_pct: number;
  easy_only: boolean; has_pool: boolean; has_bike: boolean; has_gym: boolean; push_days: number;
  removed: unknown[] | null; note: string | null;
};

const short = (d: string) => formatDay(d, { month: "short", day: "numeric" });

export default async function PlanBlocksPage({ searchParams }: { searchParams: { preset?: string; error?: string; saved?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const plan = await getActivePlan(ctx.supabase, ctx.user.id);
  if (!plan) redirect("/plan");

  const [{ data: blockData }, { data: adapted }] = await Promise.all([
    ctx.supabase.from("plan_blocks").select("*").eq("plan_id", plan.id).order("start_date"),
    ctx.supabase.from("planned_workouts").select("block_id").eq("plan_id", plan.id).not("block_id", "is", null),
  ]);
  const blocks = (blockData ?? []) as BlockRow[];
  const counts = new Map<string, number>();
  for (const r of adapted ?? []) counts.set(r.block_id as string, (counts.get(r.block_id as string) ?? 0) + 1);

  const all = presets(ctx.today);
  const preset = all.find((p) => p.key === searchParams.preset) ?? all.find((p) => p.key === "custom")!;
  const v: Partial<BlockSettings> = preset.values;

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/plan"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Blocks</h1>
        <p className="mt-1 text-sm text-gray-400">
          Mark out a stretch of your plan, like Ramadan, a vacation or work travel, and choose how your workouts change
          during it. Removing a block puts every workout back the way it was.
        </p>
      </div>

      {searchParams.saved && (
        <p className="rounded-xl border border-run-500/40 bg-run-500/10 p-3 text-sm text-run-300">
          {searchParams.saved === "removed" ? "Block removed. Your workouts are back to how they were." : "Block added. The workouts in it have been adjusted."}
        </p>
      )}
      {searchParams.error && (
        <p role="alert" className="rounded-xl border border-danger-500/40 bg-danger-500/10 p-3 text-sm text-danger-300">{searchParams.error}</p>
      )}

      {blocks.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Your Blocks</h2>
          {blocks.map((b) => (
            <div key={b.id} className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{b.name}</p>
                  <p className="text-sm text-gray-400">{short(b.start_date)} – {short(b.end_date)} · {KIND_LABEL[b.kind]}</p>
                  <p className="mt-1 text-xs text-gray-500">{describe(b, counts.get(b.id) ?? 0)}</p>
                  {b.note && <p className="mt-1 text-xs text-gray-400">{b.note}</p>}
                </div>
                <form action={removePlanBlock.bind(null, b.id)}>
                  <button className="shrink-0 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-300 hover:border-danger-500 hover:text-danger-300">Remove</button>
                </form>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Add a Block</h2>
        <div className="flex flex-wrap gap-2">
          {all.map((p) => (
            <Link key={p.key} href={`/plan/blocks?preset=${p.key}`} scroll={false}
              aria-current={p.key === preset.key ? "true" : undefined}
              className={`rounded-full border px-3 py-1.5 text-sm ${p.key === preset.key ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-700 text-gray-400 hover:border-gray-500"}`}>
              {p.label}
            </Link>
          ))}
        </div>

        <form key={preset.key} action={addPlanBlock.bind(null, plan.id)} className={card}>
          <label className="block"><span className={label}>Name</span>
            <input name="name" defaultValue={v.name ?? ""} required maxLength={40} placeholder="e.g. Vacation" className={input} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className={label}>From</span>
              <input type="date" name="start_date" defaultValue={v.start_date} required className={input} />
            </label>
            <label className="block"><span className={label}>To</span>
              <input type="date" name="end_date" defaultValue={v.end_date} required className={input} />
            </label>
          </div>
          {preset.hint && <p className="-mt-2 text-xs text-recovery-400">{preset.hint}</p>}

          <fieldset className="space-y-2">
            <legend className={label}>During This Block</legend>
            {(["lighter", "modified", "off"] as BlockKind[]).map((k) => (
              <label key={k} className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-800 bg-gray-950/40 p-3 has-[:checked]:border-accent-500/50">
                <input type="radio" name="kind" value={k} defaultChecked={(v.kind ?? "lighter") === k} className={check} />
                <span>
                  <span className="block text-sm font-medium">{KIND_LABEL[k]}</span>
                  <span className="block text-xs text-gray-400">
                    {k === "lighter" && "Same routine, less of it."}
                    {k === "modified" && "Workouts you can't do are swapped for ones you can, based on what you'll have below."}
                    {k === "off" && "No training. Clear the workouts, or push the rest of the plan back."}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="space-y-3 rounded-xl border border-gray-800 p-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Lighter or Modified</p>
            <label className="block"><span className={label}>Training Volume</span>
              <select name="volume_pct" defaultValue={String(v.volume_pct ?? 80)} className={input}>
                {[100, 90, 80, 70, 60, 50].map((p) => <option key={p} value={p}>{p === 100 ? "Normal (100%)" : `${p}% of normal`}</option>)}
              </select>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="easy_only" defaultChecked={v.easy_only} className={check} />
              <span>Easy only<span className="block text-xs text-gray-500">Swim, bike and run at an easy effort; intervals are skipped.</span></span>
            </label>
            <div>
              <p className="mb-1 text-sm font-medium text-gray-300">What You&apos;ll Have (Modified Routine)</p>
              <div className="grid grid-cols-3 gap-2">
                {([["has_pool", "Pool"], ["has_bike", "Bike"], ["has_gym", "Gym"]] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 rounded-xl border border-gray-800 bg-gray-950/40 px-3 py-2.5 text-sm has-[:checked]:border-accent-500/50">
                    <input type="checkbox" name={k} defaultChecked={v[k] ?? true} className={check} />{l}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-xs text-gray-500">No pool: swims become easy runs. No bike: rides become shorter runs. No gym: strength becomes a bodyweight session for the same muscles.</p>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-gray-800 p-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Time Off</p>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="push_back" defaultChecked={v.push_back} className={check} />
              <span>
                Push the rest of the plan back
                <span className="block text-xs text-gray-500">
                  Every workout from the first day of the block onwards moves later by the block&apos;s length. Your race date doesn&apos;t move, so the plan
                  {plan.race_date ? ` may run past ${short(plan.race_date)}` : " gets longer"}. Leave this off to just clear the workouts in these dates.
                </span>
              </span>
            </label>
          </div>

          <label className="block"><span className={label}>Note (Optional)</span>
            <textarea name="note" defaultValue={v.note ?? ""} maxLength={300} rows={2} placeholder="Added to each workout in the block" className={input} />
          </label>

          <button className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">Add Block</button>
          <p className="text-xs text-gray-500">Only workouts you haven&apos;t done yet change. You can still edit any single day afterwards.</p>
        </form>
      </section>
    </main>
  );
}

function describe(b: BlockRow, n: number): string {
  if (b.kind === "off") {
    if (b.push_days) return `Rest of the plan pushed back ${b.push_days} days.`;
    const removed = Array.isArray(b.removed) ? b.removed.length : 0;
    return removed ? `${removed} workout${removed === 1 ? "" : "s"} cleared.` : "No workouts were in these dates.";
  }
  const parts = [`${n} workout${n === 1 ? "" : "s"} adjusted`];
  if (b.volume_pct < 100) parts.push(`${b.volume_pct}% volume`);
  if (b.easy_only) parts.push("easy only");
  if (b.kind === "modified") {
    const missing = [!b.has_pool && "pool", !b.has_bike && "bike", !b.has_gym && "gym"].filter(Boolean);
    if (missing.length) parts.push(`no ${missing.join(", ")}`);
  }
  return parts.join(" · ") + ".";
}
