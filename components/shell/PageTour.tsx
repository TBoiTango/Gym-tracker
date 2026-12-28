// Page walkthrough: the first time someone opens a screen, a spotlight moves through
// its main parts (elements marked data-tour="…") with a short note on each.
// Steps whose element isn't on the page (e.g. no plan yet) are left out.
// Remembered per device; Settings → Take the Tour resets every page tour.
"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type TourStep = { target?: string; title: string; body: string };

export const PAGE_TOUR_PREFIX = "wb-pt-";
export const WELCOME_DONE_EVENT = "wb-welcome-done";
const WELCOME_KEY = "wb-tour-v1";
// Pages where the app-wide welcome tour opens first; their page tour waits for it.
const WELCOME_PAGES = ["/dashboard", "/plan"];

const HEADER = 64; // top bar plus a little air
const NAV = 84;    // bottom tab bar plus a little air
const PAD = 6;

type Rect = { top: number; left: number; width: number; height: number };

function find(target: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? el : null;
}

function readDone(id: string): boolean {
  try { return localStorage.getItem(PAGE_TOUR_PREFIX + id) === "done"; } catch { return true; }
}

export default function PageTour({ id, steps }: { id: string; steps: TourStep[] }) {
  const [list, setList] = useState<TourStep[] | null>(null);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardH, setCardH] = useState(220);
  const [vh, setVh] = useState(800);
  const cardRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Decide whether to open, waiting for the welcome tour where it comes first.
  useEffect(() => {
    // Settings → Take the Tour lands on Home with ?tour=1: wait for the welcome tour, which resets page tours.
    const replay = new URLSearchParams(window.location.search).get("tour") === "1";
    if (!replay && readDone(id)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      timer = setTimeout(() => {
        if (readDone(id)) return;
        // Wait for the What's New popup to close first.
        if (document.documentElement.dataset.whatsNew === "open") {
          window.addEventListener("wb-whats-new-done", start, { once: true });
          return;
        }
        // Same for the new-goals popup.
        if (document.documentElement.dataset.goalRenewal === "open") {
          window.addEventListener("wb-goal-renewal-done", start, { once: true });
          return;
        }
        const present = steps.filter((s) => !s.target || find(s.target));
        if (present.some((s) => s.target)) { setI(0); setList(present); }
      }, 500); // let the page settle first
    };
    let welcomeDone = true;
    try { welcomeDone = localStorage.getItem(WELCOME_KEY) === "done"; } catch {}
    const waits = replay || (!welcomeDone && WELCOME_PAGES.includes(window.location.pathname));
    if (waits) window.addEventListener(WELCOME_DONE_EVENT, start, { once: true });
    else start();
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(WELCOME_DONE_EVENT, start);
      window.removeEventListener("wb-whats-new-done", start);
      window.removeEventListener("wb-goal-renewal-done", start);
    };
    // steps are static per page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const step = list?.[i];

  // Only updates state when something moved, so it can run every frame.
  const measure = useCallback(() => {
    setVh(window.innerHeight);
    const el = step?.target ? find(step.target) : null;
    if (!el) { setRect(null); return; }
    const r = el.getBoundingClientRect();
    // The overlay is fixed to the screen; if the web view reports it a little
    // offset from the page (iPhone safe areas), place the card in its terms.
    const o = boxRef.current?.getBoundingClientRect();
    const top = r.top - (o?.top ?? 0);
    const left = r.left - (o?.left ?? 0);
    setRect((p) =>
      p && Math.abs(p.top - top) < 0.5 && Math.abs(p.left - left) < 0.5 &&
      Math.abs(p.width - r.width) < 0.5 && Math.abs(p.height - r.height) < 0.5
        ? p
        : { top, left, width: r.width, height: r.height },
    );
  }, [step]);

  // Bring the highlighted part into view, then follow it while the page scrolls.
  useEffect(() => {
    if (!step) return;
    let restore = () => {};
    if (step.target) {
      const el = find(step.target);
      if (el) {
        el.style.scrollMarginTop = `${HEADER + 8}px`;
        el.style.scrollMarginBottom = `${NAV + 8}px`;
        const tall = el.getBoundingClientRect().height > window.innerHeight * 0.4;
        // An instant jump, measured right after.
        el.scrollIntoView({ behavior: "auto", block: tall ? "start" : "center" });
        // The outline and the dimming are drawn on the element itself, so they
        // sit exactly on it whatever the screen does. Restored when the step ends.
        const cs = getComputedStyle(el);
        const before = { position: el.style.position, zIndex: el.style.zIndex, borderRadius: el.style.borderRadius };
        if (cs.position === "static") el.style.position = "relative";
        el.style.zIndex = "49";
        if (parseFloat(cs.borderTopLeftRadius) === 0) el.style.borderRadius = "12px";
        el.setAttribute("data-tour-active", "");
        restore = () => {
          el.removeAttribute("data-tour-active");
          el.style.position = before.position; el.style.zIndex = before.zIndex; el.style.borderRadius = before.borderRadius;
        };
      }
    }
    measure();
    // Follow the element for as long as the step is showing: the page can keep moving after
    // the jump (momentum scrolling, content loading in, the toolbar resizing), so a one-off
    // measurement leaves the outline beside its target.
    const onMove = () => measure();
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove);
    let raf = 0;
    const frame = () => { measure(); raf = requestAnimationFrame(frame); };
    raf = requestAnimationFrame(frame);
    const backup = setInterval(measure, 200); // frames can be held back in a background tab
    return () => {
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
      cancelAnimationFrame(raf);
      clearInterval(backup);
      restore();
    };
  }, [step, measure]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
  }, [step, rect]);

  const finish = useCallback(() => {
    try { localStorage.setItem(PAGE_TOUR_PREFIX + id, "done"); } catch {}
    setList(null);
  }, [id]);

  useEffect(() => {
    if (!list) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [list, finish]);

  if (!list || !step) return null;
  const last = i === list.length - 1;

  // Card goes below the highlight, else above it, else docked above the tab bar.
  let cardTop: number;
  if (!rect) cardTop = Math.max(HEADER, (vh - cardH) / 2);
  else {
    const below = rect.top + rect.height + PAD + 10;
    const above = rect.top - PAD - 10 - cardH;
    if (below + cardH <= vh - NAV) cardTop = below;
    else if (above >= HEADER) cardTop = above;
    else cardTop = vh - NAV - cardH;
  }

  return (
    <div ref={boxRef} className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="page-tour-title">
      {/* Blocks taps on the page while the tour is open. With a target, the
          element itself draws the outline and dims the rest (see globals.css). */}
      <div className={`absolute inset-0 ${rect ? "" : "bg-black/65"}`} />

      <div className="absolute inset-x-0 px-4 transition-[top] duration-200" style={{ top: cardTop }}>
        <div ref={cardRef} className="mx-auto max-w-sm rounded-3xl border border-gray-700 bg-gray-900 p-4 shadow-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-400">{i + 1} of {list.length}</p>
          <h2 id="page-tour-title" className="mt-1 font-semibold">{step.title}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-300">{step.body}</p>
          <div className="mt-3 flex items-center gap-2">
            <button onClick={finish} className="px-2 py-2.5 text-sm text-gray-400 hover:text-white">Skip</button>
            <span className="flex-1" />
            {i > 0 && (
              <button onClick={() => setI(i - 1)} className="rounded-xl border border-gray-700 px-4 py-2.5 text-sm font-semibold text-gray-300 hover:text-white">Back</button>
            )}
            <button
              onClick={() => (last ? finish() : setI(i + 1))}
              className="rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-on-color hover:bg-accent-600"
            >
              {last ? "Got It" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
