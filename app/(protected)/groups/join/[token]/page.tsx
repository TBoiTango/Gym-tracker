// Invite link landing page: what the group is, and an explicit sharing choice
// before joining. Joining is the athlete's consent to share the categories
// they leave switched on with that group's members.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { daysBetween } from "@/lib/plan/dates";
import { DEFAULT_SHARE, groupErrorMessage } from "@/lib/groups";
import ShareToggles from "@/components/groups/ShareToggles";
import { joinGroup } from "../../actions";
import BackLink from "@/components/shell/BackLink";

type Preview = {
  group_id: string; name: string; description: string | null; race_name: string | null; race_date: string | null;
  member_count: number; valid: boolean; already_member: boolean;
};

export default async function JoinGroupPage({ params, searchParams }: { params: { token: string }; searchParams: { error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect(`/login?redirectTo=/groups/join/${params.token}`);
  const token = /^[0-9a-f]{64}$/.test(params.token) ? params.token : "";
  const { data } = token
    ? await ctx.supabase.rpc("group_invite_preview", { p_token: token })
    : { data: null };
  const g = ((data as Preview[] | null) ?? [])[0];

  if (g?.already_member) redirect(`/groups/${g.group_id}`);

  const shell = (children: React.ReactNode) => (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <BackLink fallback={"/groups"} className="text-sm text-gray-400 hover:text-white" />
      {children}
    </main>
  );

  if (!g || !g.valid) {
    return shell(
      <div className="rounded-2xl border border-gray-800 bg-gray-900 p-6 text-center">
        <p className="font-semibold">This Invite Link Doesn't Work</p>
        <p className="mt-2 text-sm text-gray-400">It may have expired, been used up or been turned off. Ask the person who sent it for a new one.</p>
      </div>
    );
  }

  const daysToRace = g.race_date && g.race_date >= ctx.today ? daysBetween(ctx.today, g.race_date) : null;
  const error = groupErrorMessage(searchParams.error);

  return shell(
    <>
      <div className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
        <p className="text-xs uppercase tracking-wide text-gray-500">You're Invited to</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{g.name}</h1>
        {g.description && <p className="mt-1 text-sm text-gray-300">{g.description}</p>}
        <p className="mt-2 text-sm text-gray-400">
          {g.member_count} {g.member_count === 1 ? "member" : "members"}
          {daysToRace != null && <> · {daysToRace} days to {g.race_name || "race day"}</>}
        </p>
      </div>

      {error && <p className="rounded-xl border border-danger-500/40 bg-danger-500/10 p-3 text-sm text-danger-300">{error}</p>}

      <form action={joinGroup.bind(null, token)} className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-5">
        <div>
          <h2 className="font-semibold">Share with This Group</h2>
          <p className="mt-1 text-sm text-gray-400">
            Groups are for accountability, so members see each other's training. Everything is on to start.
            Switch off anything you'd rather keep to yourself. You can change this any time from the group.
          </p>
        </div>
        <ShareToggles value={DEFAULT_SHARE} />
        <button className="w-full rounded-xl bg-accent-500 px-5 py-3 font-semibold text-on-color hover:bg-accent-400">
          Join and Share
        </button>
        <p className="text-center text-xs text-gray-500">Only training from the week you join onwards is shown.</p>
      </form>
    </>
  );
}
