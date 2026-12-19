// A group: today (each member's day and week), feed, consistency leaderboard,
// calendar and members. Groups aren't tied to a plan: everyone follows their
// own plan and race.
// All shared data comes from the group_* database functions, which return only
// what each member has chosen to share with this group.
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { daysBetween } from "@/lib/plan/dates";
import { disciplineStyle } from "@/lib/disciplines";
import { formatMinutes } from "@/lib/plan/format";
import { formatDistance, formatSwimDistance } from "@/lib/units";
import {
  ROLE_LABEL, SHARE_CATEGORIES, boardRange, groupErrorMessage, rankBoard,
  type BoardPeriod, type BoardRow, type GroupRole,
} from "@/lib/groups";
import FeedCard, { type CommentRow, type FeedRow } from "@/components/groups/FeedCard";
import CopyLink from "@/components/groups/CopyLink";
import MemberToday, { type MemberHealth, type MemberTodayRow, type WeekTotals } from "@/components/groups/MemberToday";
import BackLink from "@/components/shell/BackLink";
import PageTour from "@/components/shell/PageTour";
import {
  createEvent, createInvite, deleteEvent, deleteGroup, leaveGroup, removeMember,
  revokeInvite, rsvp, setRole, updateGroupDetails,
} from "../actions";

type Tab = "today" | "feed" | "board" | "events" | "members";
const TABS: { key: Tab; label: string }[] = [
  { key: "today", label: "Today" }, { key: "feed", label: "Feed" }, { key: "board", label: "Board" },
  { key: "events", label: "Calendar" }, { key: "members", label: "Members" },
];

type Member = {
  user_id: string; name: string; role: GroupRole; joined_at: string; is_me: boolean;
  share_workouts: boolean; share_distance: boolean; share_duration: boolean; share_heart: boolean; share_plan: boolean;
  share_routine: boolean; share_steps: boolean; share_health: boolean;
  plan_name: string | null; race_name: string | null; race_date: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const input = "mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5";

export default async function GroupPage({
  params, searchParams,
}: {
  params: { id: string };
  searchParams: { tab?: string; period?: string; error?: string; invite?: string; created?: string };
}) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  if (!UUID.test(params.id)) notFound();
  const { supabase, user, today, tz, units } = ctx;
  const groupId = params.id;

  const [{ data: group }, { data: memberData }, { data: flagData }] = await Promise.all([
    supabase.from("groups").select("id, name, description, race_name, race_date").eq("id", groupId).maybeSingle(),
    supabase.rpc("group_member_list", { p_group: groupId }),
    supabase.from("group_members").select("user_id, share_routine, share_steps, share_health").eq("group_id", groupId),
  ]);
  if (!group) notFound(); // not a member (RLS) or no such group
  const flags = new Map((flagData ?? []).map((f) => [f.user_id as string, f]));
  const members = ((memberData ?? []) as Member[]).map((m) => ({
    ...m, share_routine: !!flags.get(m.user_id)?.share_routine, share_steps: !!flags.get(m.user_id)?.share_steps,
    share_health: !!flags.get(m.user_id)?.share_health,
  }));
  const me = members.find((m) => m.is_me);
  const myRole: GroupRole = me?.role ?? "member";
  const isAdmin = myRole === "owner" || myRole === "admin";
  const names = new Map(members.map((m) => [m.user_id, m.name]));

  const tab: Tab = TABS.some((t) => t.key === searchParams.tab) ? (searchParams.tab as Tab) : "today";
  const daysToRace = group.race_date && group.race_date >= today ? daysBetween(today, group.race_date) : null;
  const error = groupErrorMessage(searchParams.error);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      <div>
        <BackLink fallback={"/groups"} className="text-sm text-gray-400 hover:text-white" />
        <div className="mt-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{group.name}</h1>
            <p className="mt-0.5 text-sm text-gray-400">
              {members.length} {members.length === 1 ? "member" : "members"}
              {group.description && <> · {group.description}</>}
            </p>
          </div>
          {daysToRace != null && (
            <div className="shrink-0 rounded-2xl border border-gray-800 bg-gray-900 px-3 py-2 text-right">
              <p className="text-2xl font-semibold tabular-nums">{daysToRace}</p>
              <p className="max-w-[9rem] truncate text-[11px] uppercase tracking-wide text-gray-500">days to {group.race_name || "race"}</p>
            </div>
          )}
        </div>
      </div>

      <nav aria-label="Group sections" data-tour="group-tabs" className="grid grid-cols-5 gap-1 rounded-2xl border border-gray-800 bg-gray-900 p-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/groups/${groupId}${t.key === "today" ? "" : `?tab=${t.key}`}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={`rounded-xl py-2 text-center text-xs font-medium sm:text-sm ${
              tab === t.key ? "bg-gray-800 text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {error && <p className="rounded-xl border border-danger-500/40 bg-danger-500/10 p-3 text-sm text-danger-300">{error}</p>}

      {tab === "today" && <TodayTab groupId={groupId} today={today} tz={tz} units={units} me={me} />}
      {tab === "feed" && <FeedTab groupId={groupId} userId={user.id} isAdmin={isAdmin} names={names} units={units} tz={tz} me={me} />}
      {tab === "board" && <BoardTab groupId={groupId} period={searchParams.period === "month" ? "month" : "week"} today={today} tz={tz} units={units} />}
      {tab === "events" && <EventsTab groupId={groupId} userId={user.id} isAdmin={isAdmin} names={names} tz={tz} today={today} />}
      {tab === "members" && (
        <MembersTab
          groupId={groupId} group={group} members={members} myRole={myRole} today={today}
          invite={searchParams.invite} created={searchParams.created === "1"}
        />
      )}

      <PageTour id="group" steps={[
        { target: "group-tabs", title: "Inside a Group", body: "Today: what everyone has planned and done today. Feed: shared workouts you can comment on. Board: who has been active most this week or month. Calendar: group rides, swims and runs with RSVPs. Members: invite links and what you share." },
        { target: "group-today", title: "Everyone's Day", body: "Each member follows their own plan. You see only what they choose to share." },
      ]} />
    </main>
  );
}

// ── Feed ────────────────────────────────────────────────────────────────────
async function FeedTab({ groupId, userId, isAdmin, names, units, tz, me }: {
  groupId: string; userId: string; isAdmin: boolean; names: Map<string, string>;
  units: "imperial" | "metric"; tz: string; me: Member | undefined;
}) {
  const ctx = await getContext();
  if (!ctx) return null;
  const { data } = await ctx.supabase.rpc("group_feed", { p_group: groupId, p_before: null, p_limit: 40 });
  const feed = (data ?? []) as FeedRow[];
  const ids = feed.filter((f) => f.comment_count > 0).map((f) => f.activity_id);
  const { data: commentData } = ids.length
    ? await ctx.supabase.from("group_comments")
        .select("id, activity_id, user_id, body, created_at")
        .eq("group_id", groupId).in("activity_id", ids).order("created_at")
    : { data: [] as CommentRow[] };
  const byActivity = new Map<string, CommentRow[]>();
  for (const c of (commentData ?? []) as CommentRow[]) {
    byActivity.set(c.activity_id, [...(byActivity.get(c.activity_id) ?? []), c]);
  }

  return (
    <section className="space-y-3">
      {me && !me.share_workouts && (
        <p className="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm text-gray-400">
          You're not sharing your workouts with this group. <Link href={`/groups/${groupId}/sharing`} className="text-accent-300 underline">Change</Link>
        </p>
      )}
      {feed.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-700 p-6 text-center text-sm text-gray-400">
          No shared workouts yet. Workouts members log from the week they joined will show up here.
        </div>
      ) : (
        <ul className="space-y-3">
          {feed.map((a) => (
            <FeedCard
              key={a.activity_id} groupId={groupId} a={a} comments={byActivity.get(a.activity_id) ?? []}
              names={names} myId={userId} canModerate={isAdmin} units={units} tz={tz}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Today ───────────────────────────────────────────────────────────────────
async function TodayTab({ groupId, today, tz, units, me }: {
  groupId: string; today: string; tz: string; units: "imperial" | "metric"; me: Member | undefined;
}) {
  const ctx = await getContext();
  if (!ctx) return null;
  const { from, to } = boardRange("week", today);
  const [{ data: rows }, { data: board }, { data: healthRows }] = await Promise.all([
    ctx.supabase.rpc("group_today", { p_group: groupId, p_tz: tz }),
    ctx.supabase.rpc("group_leaderboard", { p_group: groupId, p_from: from, p_to: to, p_tz: tz }),
    ctx.supabase.rpc("group_health", { p_group: groupId, p_tz: tz }),
  ]);
  const totals = new Map(((board ?? []) as (BoardRow & WeekTotals)[]).map((r) => [r.user_id, r]));
  const health = new Map(((healthRows ?? []) as MemberHealth[]).map((r) => [r.user_id, r]));
  const list = (rows ?? []) as MemberTodayRow[];
  return (
    <section className="space-y-3" data-tour="group-today">
      <ul className="space-y-3">
        {list.map((m) => <MemberToday key={m.user_id} m={m} totals={totals.get(m.user_id)} health={health.get(m.user_id)} units={units} />)}
      </ul>
      <p className="text-xs text-gray-500">
        Everyone follows their own plan and race. Each person&apos;s day and week are in their own time zone; totals count
        Monday to today. {me && !me.share_steps && <>Your steps aren&apos;t shared here. </>}{me && !me.share_health && <>Your sleep and recovery aren&apos;t shared here. </>}
        <Link href={`/groups/${groupId}/sharing`} className="underline">Change What You Share</Link>
      </p>
    </section>
  );
}

// ── Leaderboard ─────────────────────────────────────────────────────────────
async function BoardTab({ groupId, period, today, tz, units }: {
  groupId: string; period: BoardPeriod; today: string; tz: string; units: "imperial" | "metric";
}) {
  const ctx = await getContext();
  if (!ctx) return null;
  const { from, to } = boardRange(period, today);
  const { data } = await ctx.supabase.rpc("group_leaderboard", { p_group: groupId, p_from: from, p_to: to, p_tz: tz });
  const rows = rankBoard(((data ?? []) as BoardRow[]).map((r) => ({ ...r, duration_s: r.duration_s == null ? null : Number(r.duration_s) })));
  const chip = (p: BoardPeriod, label: string) => (
    <Link
      href={`/groups/${groupId}?tab=board${p === "month" ? "&period=month" : ""}`}
      aria-current={period === p ? "page" : undefined}
      className={`rounded-full border px-3 py-1.5 text-sm ${period === p ? "border-gray-500 bg-gray-800 text-white" : "border-gray-800 text-gray-400"}`}
    >
      {label}
    </Link>
  );

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex gap-2">{chip("week", "This week")}{chip("month", "This month")}</div>
        <p className="text-xs text-gray-500">Ranked by active days</p>
      </div>
      <ol className="space-y-2">
        {rows.map((r) => {
          const dist = [
            r.swim_m ? `${disciplineStyle("swim").label} ${formatSwimDistance(Number(r.swim_m), units)}` : null,
            r.bike_m ? `Bike ${formatDistance(Number(r.bike_m), units)}` : null,
            r.run_m ? `Run ${formatDistance(Number(r.run_m), units)}` : null,
          ].filter(Boolean);
          return (
            <li key={r.user_id} className={`rounded-2xl border p-4 ${r.is_me ? "border-accent-500/40 bg-gray-900" : "border-gray-800 bg-gray-900"}`}>
              <div className="flex items-center gap-3">
                <span className="w-6 text-center text-lg font-semibold tabular-nums text-gray-400">{r.rank ?? "–"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.is_me ? "You" : r.member_name}</p>
                  {r.shares_workouts ? (
                    <p className="text-sm tabular-nums text-gray-400">
                      {r.sessions ?? 0} {r.sessions === 1 ? "session" : "sessions"}
                      {r.duration_s != null && <> · {formatMinutes(r.duration_s) ?? "0 min"}</>}
                      {r.key_required != null && r.key_required > 0 && <> · key {r.key_done ?? 0}/{r.key_required}</>}
                    </p>
                  ) : (
                    <p className="text-sm text-gray-500">Not sharing workouts</p>
                  )}
                  {dist.length > 0 && <p className="mt-0.5 text-xs tabular-nums text-gray-500">{dist.join(" · ")}</p>}
                </div>
                {r.shares_workouts && (
                  <div className="text-right">
                    <p className="text-xl font-semibold tabular-nums">{r.active_days ?? 0}</p>
                    <p className="text-[11px] uppercase tracking-wide text-gray-500">{r.active_days === 1 ? "day" : "days"}</p>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-gray-500">
        Counts each member's workouts in their own time zone. "Key" is planned key workouts done so far, for members who share plan progress.
      </p>
    </section>
  );
}

// ── Calendar ────────────────────────────────────────────────────────────────
type EventRow = {
  id: string; title: string; discipline: string | null; starts_at: string; location: string | null;
  notes: string | null; created_by: string;
};
type Rsvp = { event_id: string; user_id: string; status: "going" | "maybe" | "no" };

async function EventsTab({ groupId, userId, isAdmin, names, tz, today }: {
  groupId: string; userId: string; isAdmin: boolean; names: Map<string, string>; tz: string; today: string;
}) {
  const ctx = await getContext();
  if (!ctx) return null;
  const since = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
  const { data: eventData } = await ctx.supabase.from("group_events")
    .select("id, title, discipline, starts_at, location, notes, created_by")
    .eq("group_id", groupId).gte("starts_at", since).order("starts_at").limit(30);
  const events = (eventData ?? []) as EventRow[];
  const { data: rsvpData } = events.length
    ? await ctx.supabase.from("group_event_rsvps").select("event_id, user_id, status").in("event_id", events.map((e) => e.id))
    : { data: [] as Rsvp[] };
  const rsvps = (rsvpData ?? []) as Rsvp[];
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <section className="space-y-3">
      {events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-700 p-6 text-center text-sm text-gray-400">
          Nothing planned. Add a group ride, swim or long run below.
        </div>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => {
            const mine = rsvps.find((r) => r.event_id === e.id && r.user_id === userId)?.status;
            const going = rsvps.filter((r) => r.event_id === e.id && r.status === "going");
            const maybe = rsvps.filter((r) => r.event_id === e.id && r.status === "maybe").length;
            const style = disciplineStyle(e.discipline);
            return (
              <li key={e.id} className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-400">{fmt(e.starts_at)}</p>
                    <p className="mt-0.5 font-semibold">
                      {e.discipline && <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${style.bg}`} aria-hidden />}
                      {e.title}
                    </p>
                    {e.location && <p className="text-sm text-gray-400">{e.location}</p>}
                    {e.notes && <p className="mt-1 whitespace-pre-line text-sm text-gray-300">{e.notes}</p>}
                    <p className="mt-2 text-xs text-gray-500">
                      {going.length > 0
                        ? `Going: ${going.map((r) => (r.user_id === userId ? "You" : names.get(r.user_id) ?? "Member")).join(", ")}`
                        : "No one going yet"}
                      {maybe > 0 && ` · ${maybe} maybe`}
                    </p>
                  </div>
                  {(e.created_by === userId || isAdmin) && (
                    <form action={deleteEvent.bind(null, groupId, e.id)}>
                      <button className="text-xs text-gray-500 hover:text-danger-400">Delete</button>
                    </form>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {(["going", "maybe", "no"] as const).map((s) => (
                    <form key={s} action={rsvp.bind(null, groupId, e.id, s)}>
                      <button
                        aria-pressed={mine === s}
                        className={`w-full rounded-xl border py-2 text-sm ${
                          mine === s ? "border-accent-500/60 bg-accent-500/10 text-white" : "border-gray-800 text-gray-400 hover:border-gray-700"
                        }`}
                      >
                        {s === "going" ? "Going" : s === "maybe" ? "Maybe" : "Can't"}
                      </button>
                    </form>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <details className="group rounded-2xl border border-gray-800 bg-gray-900">
        <summary className="flex cursor-pointer list-none items-center justify-between p-4 font-semibold">
          Add to the Calendar
          <span className="text-gray-500 transition-transform group-open:rotate-45">+</span>
        </summary>
        <form action={createEvent.bind(null, groupId)} className="space-y-3 border-t border-gray-800 p-4">
          <label className="block text-sm"><span className="text-gray-300">Title</span>
            <input name="title" required maxLength={80} placeholder="Saturday long ride" className={input} />
          </label>
          <div className="grid grid-cols-3 gap-3">
            <label className="col-span-1 block text-sm"><span className="text-gray-300">Sport</span>
              <select name="discipline" className={input} defaultValue="">
                <option value="">Any</option>
                <option value="swim">Swim</option><option value="bike">Bike</option><option value="run">Run</option>
                <option value="brick">Brick</option><option value="strength">Strength</option><option value="other">Other</option>
              </select>
            </label>
            <label className="block text-sm"><span className="text-gray-300">Date</span>
              <input name="date" type="date" required min={today} className={input} />
            </label>
            <label className="block text-sm"><span className="text-gray-300">Time</span>
              <input name="time" type="time" required defaultValue="07:00" className={input} />
            </label>
          </div>
          <label className="block text-sm"><span className="text-gray-300">Where <span className="text-gray-500">(optional)</span></span>
            <input name="location" maxLength={120} className={input} />
          </label>
          <label className="block text-sm"><span className="text-gray-300">Notes <span className="text-gray-500">(optional)</span></span>
            <textarea name="notes" maxLength={500} rows={2} className={input} />
          </label>
          <button className="w-full rounded-xl bg-accent-500 px-5 py-3 font-semibold text-on-color hover:bg-accent-400">Add Event</button>
        </form>
      </details>
    </section>
  );
}

// ── Members ─────────────────────────────────────────────────────────────────
type InviteRow = { id: string; expires_at: string; max_uses: number | null; uses: number; revoked_at: string | null; created_at: string };

async function MembersTab({ groupId, group, members, myRole, today, invite, created }: {
  groupId: string;
  group: { name: string; description: string | null; race_name: string | null; race_date: string | null };
  members: Member[]; myRole: GroupRole; today: string; invite?: string; created: boolean;
}) {
  const ctx = await getContext();
  if (!ctx) return null;
  const isAdmin = myRole === "owner" || myRole === "admin";
  const { data: inviteData } = isAdmin
    ? await ctx.supabase.from("group_invites").select("id, expires_at, max_uses, uses, revoked_at, created_at")
        .eq("group_id", groupId).order("created_at", { ascending: false }).limit(10)
    : { data: [] as InviteRow[] };
  const nowIso = new Date().toISOString();
  const liveInvites = ((inviteData ?? []) as InviteRow[]).filter(
    (i) => !i.revoked_at && i.expires_at > nowIso && (i.max_uses == null || i.uses < i.max_uses),
  );
  const h = headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const inviteUrl = invite && /^[0-9a-f]{64}$/.test(invite) ? `${proto}://${host}/groups/join/${invite}` : null;

  return (
    <section className="space-y-4">
      {created && !inviteUrl && (
        <p className="rounded-xl border border-accent-500/40 bg-accent-500/5 p-3 text-sm">
          Group created. Make an invite link below and send it to your training partners.
        </p>
      )}

      <div className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Your Sharing</h2>
          <Link href={`/groups/${groupId}/sharing`} className="text-sm text-accent-300 hover:underline">Change</Link>
        </div>
        <ShareChips m={members.find((m) => m.is_me)} />
      </div>

      {isAdmin && (
        <div className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <h2 className="font-semibold">Invite People</h2>
          {inviteUrl && <CopyLink url={inviteUrl} />}
          <form action={createInvite.bind(null, groupId)} className="grid grid-cols-2 gap-3">
            <label className="block text-sm"><span className="text-gray-300">Expires in</span>
              <select name="days" defaultValue="7" className={input}>
                <option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option>
              </select>
            </label>
            <label className="block text-sm"><span className="text-gray-300">Uses</span>
              <select name="max_uses" defaultValue="10" className={input}>
                <option value="1">1 person</option><option value="10">Up to 10</option><option value="unlimited">No Limit</option>
              </select>
            </label>
            <button className="col-span-2 rounded-xl bg-accent-500 px-5 py-3 font-semibold text-on-color hover:bg-accent-400">
              Make Invite Link
            </button>
          </form>
          {liveInvites.length > 0 && (
            <ul className="space-y-1 text-sm">
              {liveInvites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 text-gray-400">
                  <span>
                    Link from {new Date(i.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    {" · "}used {i.uses}{i.max_uses != null ? ` of ${i.max_uses}` : ""}
                    {" · "}expires {new Date(i.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </span>
                  <form action={revokeInvite.bind(null, groupId, i.id)}>
                    <button className="text-xs text-gray-500 hover:text-danger-400">Turn Off</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h2 className="font-semibold">Members</h2>
        <ul className="mt-2 divide-y divide-gray-800">
          {members.map((m) => {
            const raceDays = m.race_date && m.race_date >= today ? daysBetween(today, m.race_date) : null;
            const canRemove = !m.is_me && m.role !== "owner" && (myRole === "owner" || (myRole === "admin" && m.role === "member"));
            return (
              <li key={m.user_id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {m.is_me ? `${m.name} (you)` : m.name}
                      {m.role !== "member" && <span className="ml-2 text-xs font-normal text-gray-500">{ROLE_LABEL[m.role]}</span>}
                    </p>
                    {m.plan_name && (
                      <p className="text-sm text-gray-400">
                        {m.plan_name}{raceDays != null && <> · {raceDays} days to {m.race_name || "race"}</>}
                      </p>
                    )}
                    {!m.is_me && <ShareChips m={m} />}
                  </div>
                  {(canRemove || (myRole === "owner" && !m.is_me)) && (
                    <details className="relative shrink-0">
                      <summary className="cursor-pointer list-none rounded-lg border border-gray-800 px-2 py-1 text-xs text-gray-400">Manage</summary>
                      <div className="absolute right-0 z-10 mt-1 w-48 space-y-1 rounded-xl border border-gray-700 bg-gray-950 p-2 text-sm shadow-xl">
                        {myRole === "owner" && m.role === "member" && (
                          <form action={setRole.bind(null, groupId, m.user_id, "admin")}><button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-gray-800">Make Admin</button></form>
                        )}
                        {myRole === "owner" && m.role === "admin" && (
                          <form action={setRole.bind(null, groupId, m.user_id, "member")}><button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-gray-800">Remove Admin</button></form>
                        )}
                        {myRole === "owner" && (
                          <form action={setRole.bind(null, groupId, m.user_id, "owner")}><button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-gray-800">Make Owner</button></form>
                        )}
                        {canRemove && (
                          <form action={removeMember.bind(null, groupId, m.user_id)}><button className="w-full rounded-lg px-2 py-1.5 text-left text-danger-400 hover:bg-gray-800">Remove from Group</button></form>
                        )}
                      </div>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {isAdmin && (
        <details className="rounded-2xl border border-gray-800 bg-gray-900">
          <summary className="cursor-pointer list-none p-4 font-semibold">Group Details</summary>
          <form action={updateGroupDetails.bind(null, groupId)} className="space-y-3 border-t border-gray-800 p-4">
            <label className="block text-sm"><span className="text-gray-300">Name</span>
              <input name="name" required maxLength={60} defaultValue={group.name} className={input} />
            </label>
            <label className="block text-sm"><span className="text-gray-300">Description</span>
              <input name="description" maxLength={300} defaultValue={group.description ?? ""} className={input} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm"><span className="text-gray-300">Shared race</span>
                <input name="race_name" maxLength={80} defaultValue={group.race_name ?? ""} className={input} />
              </label>
              <label className="block text-sm"><span className="text-gray-300">Race date</span>
                <input name="race_date" type="date" defaultValue={group.race_date ?? ""} className={input} />
              </label>
            </div>
            <button className="w-full rounded-xl border border-gray-700 px-5 py-3 font-semibold hover:bg-gray-800">Save Details</button>
          </form>
        </details>
      )}

      <details className="rounded-2xl border border-gray-800 bg-gray-900">
        <summary className="cursor-pointer list-none p-4 text-sm text-gray-300">
          {myRole === "owner" ? "Delete Group" : "Leave Group"}
        </summary>
        <div className="space-y-3 border-t border-gray-800 p-4 text-sm">
          {myRole === "owner" ? (
            <>
              <p className="text-gray-400">This deletes the group, its feed comments, reactions and calendar for everyone. Your own workouts are not affected. It can't be undone.</p>
              <form action={deleteGroup.bind(null, groupId)}>
                <button className="rounded-xl bg-danger-600 px-4 py-2.5 font-semibold text-on-color hover:bg-danger-700">Yes, Delete the Group</button>
              </form>
            </>
          ) : (
            <>
              <p className="text-gray-400">Members will stop seeing your training straight away, and your comments and reactions here are removed. Your own workouts are not affected.</p>
              <form action={leaveGroup.bind(null, groupId)}>
                <button className="rounded-xl border border-danger-500/40 px-4 py-2.5 font-semibold text-danger-300 hover:bg-danger-500/10">Leave Group</button>
              </form>
            </>
          )}
        </div>
      </details>
      {myRole === "owner" && members.length > 1 && (
        <p className="text-xs text-gray-500">To leave, make someone else the owner first.</p>
      )}
    </section>
  );
}

function ShareChips({ m }: { m: Member | undefined }) {
  if (!m) return null;
  // Routine and steps don't depend on sharing workouts; the other categories do.
  const shared = SHARE_CATEGORIES.filter((c) => m[c.key] && (["share_workouts", "share_routine", "share_steps", "share_health"].includes(c.key) || m.share_workouts));
  return (
    <p className="mt-1 flex flex-wrap gap-1">
      {shared.length === 0 ? (
        <span className="text-xs text-gray-500">Shares nothing</span>
      ) : (
        shared.map((c) => (
          <span key={c.key} className="rounded-full border border-gray-800 px-2 py-0.5 text-[11px] text-gray-400">{c.label}</span>
        ))
      )}
    </p>
  );
}
