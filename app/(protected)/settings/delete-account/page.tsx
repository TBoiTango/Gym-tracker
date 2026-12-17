import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import DeleteAccountForm from "@/components/settings/DeleteAccountForm";
import BackLink from "@/components/shell/BackLink";

export const dynamic = "force-dynamic";

export default async function DeleteAccountPage() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?redirectTo=/settings/delete-account");

  const { data: owned } = await supabase.from("group_members").select("group_id").eq("user_id", user.id).eq("role", "owner");

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <BackLink fallback={"/settings"} className="text-sm text-gray-400 hover:text-white" />
      <h1 className="text-2xl font-bold tracking-tight">Delete Account</h1>

      <section className="space-y-3 rounded-2xl border border-red-500/40 bg-red-500/5 p-4 text-sm text-gray-300">
        <p className="font-semibold text-red-300">This can&apos;t be undone.</p>
        <p>Deleting your account permanently removes:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>your profile, training plans, goals and milestones</li>
          <li>every workout, lifting session and imported Apple Health workout</li>
          <li>your group memberships, comments, reactions and events you created</li>
          <li>your sign-in, so you won&apos;t be able to log in again with it</li>
        </ul>
        {owned && owned.length > 0 && (
          <p>
            You own {owned.length === 1 ? "a group" : `${owned.length} groups`}. Each one passes to its longest-standing
            admin (or member); a group with nobody else in it is deleted.
          </p>
        )}
        <p>
          Apple Health keeps its own copy of your workouts on your iPhone; this doesn&apos;t touch it.
          Want a copy first? <Link href="/settings" className="underline">Download Your Data</Link> from Settings → Your data.
        </p>
      </section>

      <DeleteAccountForm email={user.email ?? ""} />
    </main>
  );
}
