"use server";
// Group actions. Everything runs as the signed-in user: membership, roles and
// sharing are enforced by RLS and the SECURITY DEFINER functions in the
// Phase 1D migration, not only here.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/plan/server";
import { isValidISODate, zonedTimeToUtc } from "@/lib/plan/dates";
import { isReaction, shareFromForm } from "@/lib/groups";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{64}$/;

async function client() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

function str(fd: FormData, k: string, max: number): string {
  return String(fd.get(k) ?? "").trim().slice(0, max);
}

function groupUrl(id: string, tab?: string, extra = "") {
  return `/groups/${id}${tab ? `?tab=${tab}${extra}` : extra ? `?${extra.replace(/^&/, "")}` : ""}`;
}

/** Map a database exception to one of the short error codes the pages understand. */
function code(message: string | undefined): string {
  const m = message ?? "";
  if (m.includes("invite invalid")) return "invite";
  if (m.includes("group full")) return "full";
  if (m.includes("group limit")) return "limit";
  if (m.includes("transfer ownership")) return "owner";
  if (m.includes("not allowed") || m.includes("row-level security")) return "allowed";
  return "save";
}

// ── Groups ──────────────────────────────────────────────────────────────────
export async function createGroup(fd: FormData) {
  const { supabase } = await client();
  const name = str(fd, "name", 60);
  const raceDate = str(fd, "race_date", 10);
  if (!name) redirect("/groups?error=name");
  const s = shareFromForm(fd);
  const { data, error } = await supabase.rpc("create_group", {
    p_name: name,
    p_description: str(fd, "description", 300),
    p_race_name: str(fd, "race_name", 80),
    p_race_date: isValidISODate(raceDate) ? raceDate : null,
    p_share_workouts: s.share_workouts, p_share_distance: s.share_distance, p_share_duration: s.share_duration,
    p_share_heart: s.share_heart, p_share_plan: s.share_plan,
  });
  if (error || !data) redirect(`/groups?error=${code(error?.message)}`);
  revalidatePath("/groups");
  redirect(groupUrl(String(data), "members", "&created=1"));
}

export async function updateGroupDetails(groupId: string, fd: FormData) {
  if (!UUID.test(groupId)) redirect("/groups");
  const { supabase } = await client();
  const name = str(fd, "name", 60);
  const raceDate = str(fd, "race_date", 10);
  if (!name) redirect(groupUrl(groupId, "members", "&error=name"));
  const { error } = await supabase.from("groups").update({
    name,
    description: str(fd, "description", 300) || null,
    race_name: str(fd, "race_name", 80) || null,
    race_date: isValidISODate(raceDate) ? raceDate : null,
    updated_at: new Date().toISOString(),
  }).eq("id", groupId);
  if (error) redirect(groupUrl(groupId, "members", `&error=${code(error.message)}`));
  revalidatePath(`/groups/${groupId}`);
  redirect(groupUrl(groupId, "members"));
}

export async function deleteGroup(groupId: string) {
  if (!UUID.test(groupId)) redirect("/groups");
  const { supabase } = await client();
  const { error } = await supabase.from("groups").delete().eq("id", groupId);
  if (error) redirect(groupUrl(groupId, "members", `&error=${code(error.message)}`));
  revalidatePath("/groups");
  redirect("/groups");
}

// ── Invites & joining ───────────────────────────────────────────────────────
export async function createInvite(groupId: string, fd: FormData) {
  if (!UUID.test(groupId)) redirect("/groups");
  const { supabase } = await client();
  const days = Number(fd.get("days")) || 7;
  const usesRaw = String(fd.get("max_uses") ?? "");
  const maxUses = usesRaw === "" || usesRaw === "unlimited" ? null : Number(usesRaw);
  const { data, error } = await supabase.rpc("create_group_invite", {
    p_group: groupId, p_days: Math.min(Math.max(Math.round(days), 1), 30),
    p_max_uses: maxUses && Number.isFinite(maxUses) ? Math.min(Math.max(Math.round(maxUses), 1), 50) : null,
  });
  if (error || !data) redirect(groupUrl(groupId, "members", `&error=${code(error?.message)}`));
  revalidatePath(`/groups/${groupId}`);
  // The plain token is shown once, on the next page, so the athlete can copy the link.
  redirect(groupUrl(groupId, "members", `&invite=${data}`));
}

export async function revokeInvite(groupId: string, inviteId: string) {
  if (!UUID.test(groupId) || !UUID.test(inviteId)) redirect("/groups");
  const { supabase } = await client();
  await supabase.rpc("revoke_group_invite", { p_invite: inviteId });
  revalidatePath(`/groups/${groupId}`);
  redirect(groupUrl(groupId, "members"));
}

export async function joinGroup(token: string, fd: FormData) {
  if (!TOKEN.test(token)) redirect("/groups?error=invite");
  const { supabase } = await client();
  const s = shareFromForm(fd);
  const { data, error } = await supabase.rpc("join_group", {
    p_token: token,
    p_share_workouts: s.share_workouts, p_share_distance: s.share_distance, p_share_duration: s.share_duration,
    p_share_heart: s.share_heart, p_share_plan: s.share_plan,
  });
  if (error || !data) redirect(`/groups/join/${token}?error=${code(error?.message)}`);
  revalidatePath("/groups");
  redirect(groupUrl(String(data)));
}

// ── Membership ──────────────────────────────────────────────────────────────
export async function updateSharing(groupId: string, fd: FormData) {
  if (!UUID.test(groupId)) redirect("/groups");
  const { supabase } = await client();
  const s = shareFromForm(fd);
  const { error } = await supabase.rpc("update_group_sharing", {
    p_group: groupId,
    p_share_workouts: s.share_workouts, p_share_distance: s.share_distance, p_share_duration: s.share_duration,
    p_share_heart: s.share_heart, p_share_plan: s.share_plan,
  });
  if (error) redirect(`/groups/${groupId}/sharing?error=${code(error.message)}`);
  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}/sharing?saved=1`);
}

export async function leaveGroup(groupId: string) {
  if (!UUID.test(groupId)) redirect("/groups");
  const { supabase } = await client();
  const { error } = await supabase.rpc("leave_group", { p_group: groupId });
  if (error) redirect(groupUrl(groupId, "members", `&error=${code(error.message)}`));
  revalidatePath("/groups");
  redirect("/groups");
}

export async function removeMember(groupId: string, userId: string) {
  if (!UUID.test(groupId) || !UUID.test(userId)) redirect("/groups");
  const { supabase } = await client();
  const { error } = await supabase.rpc("remove_group_member", { p_group: groupId, p_user: userId });
  if (error) redirect(groupUrl(groupId, "members", `&error=${code(error.message)}`));
  revalidatePath(`/groups/${groupId}`);
  redirect(groupUrl(groupId, "members"));
}

export async function setRole(groupId: string, userId: string, role: "owner" | "admin" | "member") {
  if (!UUID.test(groupId) || !UUID.test(userId) || !["owner", "admin", "member"].includes(role)) redirect("/groups");
  const { supabase } = await client();
  const { error } = await supabase.rpc("set_group_role", { p_group: groupId, p_user: userId, p_role: role });
  if (error) redirect(groupUrl(groupId, "members", `&error=${code(error.message)}`));
  revalidatePath(`/groups/${groupId}`);
  redirect(groupUrl(groupId, "members"));
}

// ── Feed: reactions & comments ──────────────────────────────────────────────
export async function toggleReaction(groupId: string, activityId: string, kind: string, on: boolean) {
  if (!UUID.test(groupId) || !UUID.test(activityId) || !isReaction(kind)) redirect("/groups");
  const { supabase, user } = await client();
  if (on) {
    await supabase.from("group_reactions").upsert(
      { group_id: groupId, activity_id: activityId, user_id: user.id, kind },
      { onConflict: "group_id,activity_id,user_id,kind", ignoreDuplicates: true },
    );
  } else {
    await supabase.from("group_reactions").delete()
      .match({ group_id: groupId, activity_id: activityId, user_id: user.id, kind });
  }
  revalidatePath(`/groups/${groupId}`);
}

export async function addComment(groupId: string, activityId: string, fd: FormData) {
  if (!UUID.test(groupId) || !UUID.test(activityId)) redirect("/groups");
  const { supabase, user } = await client();
  const body = str(fd, "body", 500);
  if (!body) redirect(groupUrl(groupId, undefined, `error=comment#a-${activityId}`));
  const { error } = await supabase.from("group_comments").insert({ group_id: groupId, activity_id: activityId, user_id: user.id, body });
  if (error) redirect(groupUrl(groupId, undefined, `error=${code(error.message)}`));
  revalidatePath(`/groups/${groupId}`);
  redirect(`${groupUrl(groupId)}#a-${activityId}`);
}

export async function deleteComment(groupId: string, commentId: string) {
  if (!UUID.test(groupId) || !UUID.test(commentId)) redirect("/groups");
  const { supabase } = await client();
  await supabase.from("group_comments").delete().eq("id", commentId);
  revalidatePath(`/groups/${groupId}`);
}

// ── Calendar ────────────────────────────────────────────────────────────────
const EVENT_SPORTS = ["swim", "bike", "run", "strength", "brick", "other"];

export async function createEvent(groupId: string, fd: FormData) {
  if (!UUID.test(groupId)) redirect("/groups");
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const title = str(fd, "title", 80);
  const date = str(fd, "date", 10);
  const time = str(fd, "time", 5);
  const discipline = str(fd, "discipline", 10);
  if (!title || !isValidISODate(date) || !/^\d{2}:\d{2}$/.test(time)) redirect(groupUrl(groupId, "events", "&error=event"));
  const { error } = await ctx.supabase.from("group_events").insert({
    group_id: groupId,
    created_by: ctx.user.id,
    title,
    discipline: EVENT_SPORTS.includes(discipline) ? discipline : null,
    starts_at: zonedTimeToUtc(date, time, ctx.tz).toISOString(),
    location: str(fd, "location", 120) || null,
    notes: str(fd, "notes", 500) || null,
  });
  if (error) redirect(groupUrl(groupId, "events", `&error=${code(error.message)}`));
  revalidatePath(`/groups/${groupId}`);
  redirect(groupUrl(groupId, "events"));
}

export async function deleteEvent(groupId: string, eventId: string) {
  if (!UUID.test(groupId) || !UUID.test(eventId)) redirect("/groups");
  const { supabase } = await client();
  await supabase.from("group_events").delete().eq("id", eventId);
  revalidatePath(`/groups/${groupId}`);
  redirect(groupUrl(groupId, "events"));
}

export async function rsvp(groupId: string, eventId: string, status: "going" | "maybe" | "no") {
  if (!UUID.test(groupId) || !UUID.test(eventId) || !["going", "maybe", "no"].includes(status)) redirect("/groups");
  const { supabase, user } = await client();
  await supabase.from("group_event_rsvps").upsert(
    { event_id: eventId, user_id: user.id, status, updated_at: new Date().toISOString() },
    { onConflict: "event_id,user_id" },
  );
  revalidatePath(`/groups/${groupId}`);
}
