// Where to send someone after they sign in or finish onboarding.
// Only same-site paths are accepted, so a crafted link can't bounce users elsewhere.
export const NEXT_COOKIE = "wb-next";

/** A safe internal path ("/groups/…"), or null. */
export function safeNextPath(p: string | null | undefined): string | null {
  if (!p || typeof p !== "string") return null;
  if (!p.startsWith("/") || p.startsWith("//") || p.includes("\\") || p.length > 200) return null;
  return p;
}

/** Group invite links are the only thing carried through sign-up and onboarding. */
export function isInvitePath(p: string | null | undefined): p is string {
  return typeof p === "string" && /^\/groups\/join\/[0-9a-f]{64}$/.test(p);
}
