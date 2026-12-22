// Password reset emails.
//
// The app's normal client uses the PKCE flow, where an email link only works
// in the same browser that asked for it. People ask for a reset inside the
// iPhone app and then tap the link in Mail or Gmail, which opens another
// browser, so those links always failed. This throwaway client asks for the
// reset with the implicit flow instead: the link carries the session itself
// (in the part after #, which never reaches a server log), so it works in any
// browser. The reset page reads it with readRecoveryHash.
import { createClient } from "@supabase/supabase-js";

export async function sendResetEmail(email: string, origin: string) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/reset-password` });
}

export type RecoveryHash =
  | { kind: "tokens"; access_token: string; refresh_token: string }
  | { kind: "error"; message: string }
  | null;

// Reads "#access_token=…&refresh_token=…&type=recovery" or "#error=…".
export function readRecoveryHash(hash: string): RecoveryHash {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  if (p.get("error") || p.get("error_code")) {
    return { kind: "error", message: p.get("error_description") ?? "Link is invalid or has expired" };
  }
  const access_token = p.get("access_token");
  const refresh_token = p.get("refresh_token");
  if (access_token && refresh_token) return { kind: "tokens", access_token, refresh_token };
  return null;
}
