// Settings → Manage imported workouts: where workouts came from, and control over them.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { clearSkips, deleteImported, disconnectAppleHealth } from "./actions";
import BackLink from "@/components/shell/BackLink";

const NOTES: Record<string, string> = {
  disconnected: "Apple Health disconnected. Your imported workouts are still here.",
  deleted: "Imported workouts deleted.",
  cleared: "Done. Those workouts can be imported again.",
};

export default async function SourcesPage({ searchParams }: { searchParams: { done?: string; error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, tz } = ctx;

  const count = (source: string, table: "activities" | "activity_import_skips" | "activity_merges") =>
    supabase.from(table).select("*", { count: "exact", head: true }).eq("user_id", user.id).eq("source", source);
  const [conn, appleN, appleSkips, fileN, fileSkips, latestFile, appleMerged, fileMerged] = await Promise.all([
    supabase.from("health_connections").select("connected_at, last_synced_at").eq("user_id", user.id).eq("provider", "apple_health").maybeSingle(),
    count("import:apple_health", "activities"),
    count("import:apple_health", "activity_import_skips"),
    count("import:file", "activities"),
    count("import:file", "activity_import_skips"),
    supabase.from("activities").select("created_at").eq("user_id", user.id).eq("source", "import:file").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    count("import:apple_health", "activity_merges"),
    count("import:file", "activity_merges"),
  ]);
  const when = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : null;

  const sources = [
    {
      key: "import:apple_health",
      name: "Apple Health",
      status: conn.data
        ? `Connected · last synced ${when(conn.data.last_synced_at) ?? "never"}`
        : "Not connected. Connect it from Settings in the iPhone app.",
      count: appleN.count ?? 0,
      skips: appleSkips.count ?? 0,
      merged: appleMerged.count ?? 0,
      connected: !!conn.data,
    },
    {
      key: "import:file",
      name: "Workout Files",
      status: latestFile.data ? `Last import ${when(latestFile.data.created_at as string)}` : "Nothing imported yet",
      count: fileN.count ?? 0,
      skips: fileSkips.count ?? 0,
      merged: fileMerged.count ?? 0,
      connected: false,
    },
  ];

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/settings"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Imported Workouts</h1>
        <p className="mt-1 text-sm text-gray-400">Where your imported workouts came from, and control over them. Workouts you logged by hand are never deleted here.</p>
      </div>

      {searchParams.done && NOTES[searchParams.done] && (
        <p className="rounded-xl border border-run-500/40 bg-run-500/10 px-4 py-2 text-sm text-run-400">{NOTES[searchParams.done]}</p>
      )}
      {searchParams.error === "confirm" && (
        <p className="rounded-xl border border-danger-500/40 bg-danger-500/10 px-4 py-2 text-sm text-danger-300">Tick the box to confirm before deleting.</p>
      )}

      {sources.map((s) => (
        <section key={s.key} className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{s.name}</h2>
              <p className="text-xs text-gray-500">{s.status}</p>
            </div>
            <span className="tabular shrink-0 text-sm text-gray-300">{s.count} workout{s.count === 1 ? "" : "s"}</span>
          </div>

          {s.merged > 0 && (
            <p className="text-xs text-gray-500">
              Also recorded {s.merged} workout{s.merged === 1 ? "" : "s"} you&apos;d already logged, and filled in what they were missing
              (heart rate, distance and the like). Each one shows this on its page, with an option to undo it.
            </p>
          )}

          {s.key === "import:file" && (
            <Link href="/train/import" className="block text-sm text-accent-300 hover:underline">Import More Files →</Link>
          )}

          {s.connected && (
            <form action={disconnectAppleHealth} className="space-y-1">
              <button className="rounded-xl border border-gray-700 px-3 py-2 text-sm hover:bg-gray-800">Disconnect Apple Health</button>
              <p className="text-xs text-gray-500">
                Stops syncing; imported workouts stay. To remove the app&apos;s permission on your iPhone too: Settings → Health →
                Data Access &amp; Devices → Workout Buddy.
              </p>
            </form>
          )}

          {s.skips > 0 && (
            <form action={clearSkips} className="space-y-1">
              <input type="hidden" name="source" value={s.key} />
              <p className="text-xs text-gray-500">
                {s.skips} workout{s.skips === 1 ? "" : "s"} you deleted won&apos;t be imported again.
              </p>
              <button className="text-sm text-accent-300 hover:underline">Allow Them to Be Imported Again</button>
            </form>
          )}

          {(s.count > 0 || s.merged > 0) && (
            <details className="rounded-xl border border-danger-500/30">
              <summary className="cursor-pointer px-3 py-2 text-sm text-danger-300">Delete everything imported from {s.name}</summary>
              <form action={deleteImported} className="space-y-3 border-t border-danger-500/30 p-3">
                <input type="hidden" name="source" value={s.key} />
                <p className="text-xs text-gray-400">
                  This permanently removes the {s.count} workout{s.count === 1 ? "" : "s"} imported from it ({s.key === "import:file" ? "your files are not touched" : "they stay in Apple Health"}).
                  Planned workouts they completed go back to &ldquo;planned&rdquo;.{s.merged > 0 && <> What {s.name} filled in on {s.merged} workout{s.merged === 1 ? "" : "s"} you logged is removed; the workouts themselves stay.</>} {s.key === "import:apple_health" && <> Synced daily steps are removed too.</>} You can import them again later.
                </p>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="confirm" className="h-4 w-4" /> {s.count > 0 ? <>Yes, delete {s.count} workout{s.count === 1 ? "" : "s"}</> : <>Yes, remove what it filled in</>}
                </label>
                <button className="w-full rounded-xl bg-danger-500 py-2.5 text-sm font-semibold text-on-color">Delete Imported Workouts</button>
              </form>
            </details>
          )}
        </section>
      ))}
    </main>
  );
}
