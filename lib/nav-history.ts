// In-app history for "← Back" links. Each time a link inside the app is
// followed, the page being left is remembered (this tab only). Back returns to
// the last remembered page that isn't the current page or a form (edit pages,
// so saving and then going back doesn't reopen the form). With nothing
// remembered (a page opened directly), Back uses the page's fixed fallback.
export const NAV_KEY = "wb-nav";
const MAX = 40;
const FORM_PAGE = /\/(edit|sets|new)$|^\/train\/log(\/|$)|^\/plan\/import$/;

const pathOf = (url: string) => url.split(/[?#]/)[0];

export function loadStack(store: Pick<Storage, "getItem">): string[] {
  try {
    const v = JSON.parse(store.getItem(NAV_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Remember the page being left. Following a link back to an earlier page trims the stack there. */
export function pushLeaving(stack: string[], leaving: string, going: string): string[] {
  const goingPath = pathOf(going);
  const earlier = stack.map(pathOf).lastIndexOf(goingPath);
  const base = earlier >= 0 ? stack.slice(0, earlier) : stack;
  if (pathOf(leaving) === goingPath) return base;
  const next = base.at(-1) === leaving ? base : [...base, leaving];
  return next.slice(-MAX);
}

/** Where Back should go from `current`, and the stack to keep after going there. */
export function backTarget(stack: string[], current: string): { target: string | null; rest: string[] } {
  const cur = pathOf(current);
  for (let i = stack.length - 1; i >= 0; i--) {
    const p = pathOf(stack[i]);
    if (p !== cur && !FORM_PAGE.test(p)) return { target: stack[i], rest: stack.slice(0, i) };
  }
  return { target: null, rest: [] };
}

/**
 * A return address sent with a form: only a path inside this app, and not
 * the page that was just removed. Anything else gives `fallback`.
 */
export function safeReturnTo(raw: unknown, fallback: string, removed?: string): string {
  if (typeof raw !== "string" || raw.length > 500) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  if (removed && (pathOf(raw) === removed || pathOf(raw).startsWith(removed + "/"))) return fallback;
  return raw;
}
