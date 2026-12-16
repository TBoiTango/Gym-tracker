"use server";

import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";

export type DeleteState = { error?: string } | undefined;

/**
 * Permanently deletes the signed-in user's account and all their data.
 * The database function only ever acts on the caller (auth.uid()) and
 * re-checks the typed email, so this cannot delete anyone else.
 */
export async function deleteAccount(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const typed = String(formData.get("confirm_email") ?? "").trim().toLowerCase();
  if (!user.email || typed !== user.email.toLowerCase()) {
    return { error: "Type your account email exactly to confirm." };
  }

  const { error } = await supabase.rpc("delete_my_account", { confirm_email: typed });
  if (error) {
    return { error: error.code === "22023" ? "Type your account email exactly to confirm." : "Could not delete the account. Nothing was deleted. Try again." };
  }

  // The account is gone; clear the session cookies on this device.
  await supabase.auth.signOut().catch(() => undefined);
  redirect("/login?deleted=1");
}
