// Groups tab. Private training groups are built in Phase 1D; until then this
// page says so plainly rather than showing an interface that doesn't work.
export default function GroupsPage() {
  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Groups</h1>
        <p className="mt-0.5 text-sm text-gray-400">Train with friends</p>
      </div>

      <div className="rounded-2xl border border-dashed border-gray-700 p-6 text-center">
        <p className="font-semibold">Not available yet</p>
        <p className="mx-auto mt-2 max-w-xs text-sm text-gray-400">
          Private groups with invites, a shared race countdown, activity feed and
          consistency leaderboard are coming in a later update. Nothing you log is
          shared with anyone in the meantime.
        </p>
      </div>
    </main>
  );
}
