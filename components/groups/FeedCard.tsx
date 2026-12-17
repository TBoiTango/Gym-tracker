// One activity in a group feed: who, what, the figures they share, reactions
// and comments. Server component; buttons are small forms bound to actions.
import { disciplineStyle } from "@/lib/disciplines";
import { REACTIONS, feedFigures, timeAgo } from "@/lib/groups";
import { formatDistance, formatDuration, formatSwimDistance } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";
import { addComment, deleteComment, toggleReaction } from "@/app/(protected)/groups/actions";

export type FeedRow = {
  activity_id: string; user_id: string; member_name: string; is_me: boolean;
  type: string; environment: string | null; title: string | null; started_at: string;
  duration_s: number | null; distance_m: number | null; avg_hr: number | null; max_hr: number | null; avg_power_w: number | null;
  from_plan: boolean | null;
  segments: { type: string; duration_s: number | null; distance_m: number | null }[] | null;
  shows_distance: boolean; shows_duration: boolean; shows_heart: boolean;
  reactions: Record<string, number>; my_reactions: string[]; comment_count: number;
};

export type CommentRow = { id: string; activity_id: string; user_id: string; body: string; created_at: string };

export default function FeedCard({
  groupId, a, comments, names, myId, canModerate, units, tz,
}: {
  groupId: string; a: FeedRow; comments: CommentRow[]; names: Map<string, string>; myId: string;
  canModerate: boolean; units: UnitSystem; tz: string;
}) {
  const style = disciplineStyle(a.type);
  const figures = feedFigures(a, units);
  const partlyPrivate = !a.shows_distance || !a.shows_duration || !a.shows_heart;
  const label = a.title?.trim() || style.label;

  return (
    <li id={`a-${a.activity_id}`} className="scroll-mt-20 rounded-2xl border border-gray-800 bg-gray-900 p-4">
      <div className="flex items-start gap-3">
        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${style.bg}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-gray-400">
            <span className="font-medium text-white">{a.is_me ? "You" : a.member_name}</span>
            {" · "}{timeAgo(a.started_at, new Date(), tz)}
          </p>
          <p className="mt-0.5 font-semibold">
            {label}
            {a.from_plan && <span className="ml-2 rounded-full border border-gray-700 px-2 py-0.5 align-middle text-[11px] font-normal text-gray-400">From plan</span>}
          </p>
          {figures.length > 0 && (
            <p className="mt-1 text-sm tabular-nums text-gray-300">{figures.join("  ·  ")}</p>
          )}
          {a.type === "brick" && a.segments && a.segments.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs text-gray-400">
              {a.segments.filter((s) => s.type !== "transition").map((s, i) => (
                <li key={i} className="tabular-nums">
                  <span className={disciplineStyle(s.type).text}>{disciplineStyle(s.type).label}</span>
                  {s.distance_m != null && <> · {s.type === "swim" ? formatSwimDistance(s.distance_m, units) : formatDistance(s.distance_m, units)}</>}
                  {s.duration_s != null && <> · {formatDuration(s.duration_s)}</>}
                </li>
              ))}
            </ul>
          )}
          {partlyPrivate && !a.is_me && <p className="mt-1 text-xs text-gray-500">Some details are private</p>}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {REACTIONS.map((r) => {
          const n = a.reactions?.[r.kind] ?? 0;
          const mine = a.my_reactions?.includes(r.kind);
          return (
            <form key={r.kind} action={toggleReaction.bind(null, groupId, a.activity_id, r.kind, !mine)}>
              <button
                aria-label={`${r.label}${mine ? " (remove)" : ""}`}
                aria-pressed={mine}
                className={`flex h-9 items-center gap-1 rounded-full border px-3 text-sm transition-colors ${
                  mine ? "border-accent-500/60 bg-accent-500/10" : "border-gray-800 hover:border-gray-700"
                }`}
              >
                <span>{r.emoji}</span>
                {n > 0 && <span className="tabular-nums text-gray-300">{n}</span>}
              </button>
            </form>
          );
        })}
      </div>

      {comments.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-gray-800 pt-3">
          {comments.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-2 text-sm">
              <p className="min-w-0">
                <span className="font-medium">{c.user_id === myId ? "You" : names.get(c.user_id) ?? "Former Member"}</span>{" "}
                <span className="break-words text-gray-300">{c.body}</span>
              </p>
              {(c.user_id === myId || canModerate) && (
                <form action={deleteComment.bind(null, groupId, c.id)}>
                  <button aria-label="Delete comment" className="px-1 text-xs text-gray-500 hover:text-danger-400">Delete</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      <form action={addComment.bind(null, groupId, a.activity_id)} className="mt-3 flex gap-2">
        <input
          name="body" maxLength={500} required placeholder="Add a comment"
          aria-label={`Comment on ${label}`}
          className="min-w-0 flex-1 rounded-full border border-gray-800 bg-gray-950 px-3 py-2 text-sm"
        />
        <button className="rounded-full border border-gray-700 px-3 text-sm text-gray-200 hover:bg-gray-800">Post</button>
      </form>
    </li>
  );
}
