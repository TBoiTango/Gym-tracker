// Groups tab — the groups you're in, plus creating a new one.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { daysBetween } from "@/lib/plan/dates";
import { DEFAULT_SHARE, ROLE_LABEL, groupErrorMessage, type GroupRole } from "@/lib/groups";
import ShareToggles from "@/components/groups/ShareToggles";
import { createGroup } from "./actions";
import PageTour from "@/components/shell/PageTour";

type Row = {
  id: string; name: string; description: string | null; race_name: string | null; race_date: string | null;
  group_members: { count: number }[];
};

export default async function GroupsPage({ searchParams }: { searchParams: { error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, today } = ctx;

  const [{ data: groups }, { data: mine }] = await Promise.all([
    supabase.from("groups")
      .select("id, name, description, race_name, race_date, group_members(count)")
      .order("created_at", { ascending: true }),
    supabase.from("group_members").select("group_id, role").eq("user_id", user.id),
  ]);
  const roles = new Map((mine ?? []).map((m) => [m.group_id as string, m.role as GroupRole]));
  const list = (groups ?? []) as Row[];
  const error = groupErrorMessage(searchParams.error);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Groups</h1>
        <p className="mt-0.5 text-sm text-gray-400">Train with friends and keep each other accountable.</p>
      </div>

      {error && <p className="rounded-xl border border-danger-500/40 bg-danger-500/10 p-3 text-sm text-danger-300">{error}</p>}

      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-700 p-6 text-center" data-tour="list">
          <p className="font-semibold">You're Not in a Group Yet</p>
          <p className="mx-auto mt-2 max-w-xs text-sm text-gray-400">
            Start one below and send your friends the invite link, or open an invite link someone sent you.
          </p>
        </div>
      ) : (
        <ul className="space-y-3" data-tour="list">
          {list.map((g) => {
            const members = g.group_members?.[0]?.count ?? 0;
            const daysToRace = g.race_date && g.race_date >= today ? daysBetween(today, g.race_date) : null;
            return (
              <li key={g.id}>
                <Link
                  href={`/groups/${g.id}`}
                  className="block rounded-2xl border border-gray-800 bg-gray-900 p-4 transition-colors hover:border-gray-700"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{g.name}</p>
                      <p className="mt-0.5 text-sm text-gray-400">
                        {members} {members === 1 ? "member" : "members"} · {ROLE_LABEL[roles.get(g.id) ?? "member"]}
                      </p>
                    </div>
                    {daysToRace != null && (
                      <div className="shrink-0 text-right">
                        <p className="text-xl font-semibold tabular-nums">{daysToRace}</p>
                        <p className="text-[11px] uppercase tracking-wide text-gray-500">days to {g.race_name || "race"}</p>
                      </div>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <details className="group rounded-2xl border border-gray-800 bg-gray-900" open={list.length === 0} data-tour="start">
        <summary className="flex cursor-pointer list-none items-center justify-between p-4 font-semibold">
          Start a Group
          <span className="text-gray-500 transition-transform group-open:rotate-45">+</span>
        </summary>
        <form action={createGroup} className="space-y-4 border-t border-gray-800 p-4">
          <label className="block text-sm">
            <span className="text-gray-300">Name</span>
            <input name="name" required maxLength={60} placeholder="Sunday long run crew"
              className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5" />
          </label>
          <label className="block text-sm">
            <span className="text-gray-300">Description <span className="text-gray-500">(optional)</span></span>
            <input name="description" maxLength={300}
              className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="text-gray-300">Shared Race <span className="text-gray-500">(optional)</span></span>
              <input name="race_name" maxLength={80} placeholder="City Marathon"
                className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5" />
            </label>
            <label className="block text-sm">
              <span className="text-gray-300">Race Date</span>
              <input name="race_date" type="date"
                className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5" />
            </label>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium" data-tour="share">What You Share with This Group</p>
            <ShareToggles value={DEFAULT_SHARE} />
          </div>
          <button className="w-full rounded-xl bg-accent-500 px-5 py-3 font-semibold text-on-color hover:bg-accent-400">
            Create Group
          </button>
        </form>
      </details>

      <PageTour id="groups" steps={[
        { target: "list", title: "Your Groups", body: "Groups you belong to, with member counts and a countdown to any race you share. Tap one to open it." },
        { target: "start", title: "Start a Group", body: "Give it a name, add a shared race if you have one, and choose what members can see. Then make an invite link on the Members tab and send it to friends." },
        { target: "share", title: "You Choose What to Share", body: "Workouts, distance, time, heart rate, steps, sleep and recovery, and your plan. All start on; switch any of them off per group, any time." },
      ]} />
    </main>
  );
}
