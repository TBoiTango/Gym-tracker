// What I share with one group. Changes apply immediately: the feed and
// leaderboard read these switches live.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { groupErrorMessage, type ShareSettings } from "@/lib/groups";
import ShareToggles from "@/components/groups/ShareToggles";
import { updateSharing } from "../../actions";
import BackLink from "@/components/shell/BackLink";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function GroupSharingPage({ params, searchParams }: {
  params: { id: string }; searchParams: { saved?: string; error?: string };
}) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  if (!UUID.test(params.id)) notFound();
  const [{ data: group }, { data: mine }] = await Promise.all([
    ctx.supabase.from("groups").select("id, name").eq("id", params.id).maybeSingle(),
    ctx.supabase.from("group_members")
      .select("share_workouts, share_distance, share_duration, share_heart, share_plan, share_routine, share_steps, share_health")
      .eq("group_id", params.id).eq("user_id", ctx.user.id).maybeSingle(),
  ]);
  if (!group || !mine) notFound();
  const error = groupErrorMessage(searchParams.error);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={`/groups/${group.id}?tab=members`} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">What You Share</h1>
        <p className="mt-1 text-sm text-gray-400">
          Only with members of {group.name}. Each group has its own settings, and changes take effect straight away.
          Group owners and admins see exactly what everyone else sees.
        </p>
      </div>
      {searchParams.saved && <p className="rounded-xl border border-run-500/40 bg-run-500/10 p-3 text-sm text-run-300">Saved.</p>}
      {error && <p className="rounded-xl border border-danger-500/40 bg-danger-500/10 p-3 text-sm text-danger-300">{error}</p>}
      <form action={updateSharing.bind(null, group.id)} className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-5">
        <ShareToggles value={mine as ShareSettings} />
        <button className="w-full rounded-xl bg-accent-500 px-5 py-3 font-semibold text-on-color hover:bg-accent-400">Save</button>
      </form>
    </main>
  );
}
