// IRONMAN 70.3 La Quinta 2027 — foundation block (first 8 weeks), annual roadmap
// and monthly milestones, exactly as specified by the athlete; weeks 9–50 are
// built from that roadmap and those milestones (see below). Every value is a
// provisional starting point and fully editable once the plan is created.
import type { Exercise } from "@/types";
import { buildSwimSets, swimTotal } from "@/lib/plan/swim";
import { addDays } from "@/lib/plan/dates";
import type { PlanTemplate, TemplateWeek, TemplateWorkout } from "./types";

const MI = 1609.344;

const RIR = "Leave 2–3 reps in reserve.";
const ex = (name: string, sets: number, rep_range: string, rest_seconds = 90, coaching_note = RIR): Exercise =>
  ({ name, sets, rep_range, rest_seconds, coaching_note });

const PUSH: Exercise[] = [
  ex("Barbell Bench Press", 3, "6-8", 150),
  ex("Incline Dumbbell Press", 3, "8-10", 120),
  ex("Shoulder Press", 3, "8-10", 120),
  ex("Lateral Raises", 3, "12-15", 60),
  ex("Triceps Pushdowns", 3, "10-12", 60),
];
const PULL: Exercise[] = [
  ex("Pull-Ups or Lat Pulldowns", 3, "8-10", 120),
  ex("Seated Cable Rows", 3, "8-10", 120),
  ex("Single-Arm Dumbbell Rows", 3, "10", 90),
  ex("Face Pulls", 3, "12-15", 60),
  ex("Biceps Curls", 3, "10-12", 60),
];
const LEGS: Exercise[] = [
  ex("Squats", 3, "6-8", 150, "Leave 2–3 reps in reserve — protect Saturday's ride."),
  ex("Romanian Deadlifts", 3, "8-10", 120, "Leave 2–3 reps in reserve — protect Saturday's ride."),
  ex("Bulgarian Split Squats", 2, "8 per leg", 90),
  ex("Standing Calf Raises", 3, "12-15", 60),
  ex("Hanging Leg Raises", 3, "10-12", 60),
  ex("Plank", 3, "45 sec", 60, "Hold for 45 seconds."),
];

/** Recovery weeks keep the movements but drop a set (never below 2). */
const lighter = (list: Exercise[]) => list.map((e) => ({ ...e, sets: Math.max(2, e.sets - 1) }));

const BIKE_TARGETS = "Easy aerobic · 80–95 rpm · HR 120–140 · ~100–125 W · RPE 3–4";
const RUN_TARGETS = "Conversational · HR 125–145 · run/walk intervals OK";

const BIKE_NOTE =
  "Mostly seated, easy conversational effort. Heart-rate and power targets are provisional estimates — adjust them to how you actually feel.";
const RUN_NOTE = "Easy, conversational pace on relatively flat ground. No sprints. Walk breaks are fine.";

function strength(day: number, title: string, focus: string, list: Exercise[], recovery: boolean): TemplateWorkout {
  return {
    day, discipline: "strength", title, duration_min: recovery ? 35 : 45, required: true,
    intensity: recovery ? "Recovery week — reduced volume" : "2–3 reps in reserve",
    instructions: "Target 40–50 minutes. Substitute any exercise freely.",
    steps: { kind: "strength", muscle_focus: focus, exercises: recovery ? lighter(list) : list },
  };
}

function swim(day: number, total: number, kind: "endurance" | "technique", required: boolean): TemplateWorkout {
  const segments = buildSwimSets(total, kind);
  return {
    day, discipline: "swim", environment: "pool", required,
    title: kind === "endurance" ? "Endurance swim" : "Technique swim (optional)",
    distance_m: swimTotal(segments),
    intensity: kind === "endurance" ? "Steady aerobic" : "Relaxed, focus on form",
    instructions: "Rest about 20–30 seconds between repeats; adjust as needed.",
    steps: { kind: "swim", pool_length_m: 50, segments },
  };
}

const bike = (day: number, min: number, long = false): TemplateWorkout => ({
  day, discipline: "bike", environment: long ? undefined : "indoor", required: true,
  title: long ? "Long endurance ride" : "Indoor ride", duration_min: min,
  intensity: BIKE_TARGETS, instructions: BIKE_NOTE,
});

const run = (day: number, min: number, long = false): TemplateWorkout => ({
  day, discipline: "run", environment: "outdoor", required: true,
  title: long ? "Long endurance run" : "Easy run", duration_min: min,
  intensity: RUN_TARGETS, instructions: RUN_NOTE,
});

// [week, monBike, tueSwim, wedRun, thuSwim|null, satBike, sunRun]
const TABLE: [number, number, number, number, number | null, number, number][] = [
  [1, 25, 700, 25, 600, 45, 30],
  [2, 30, 800, 25, 700, 55, 35],
  [3, 35, 900, 30, 800, 65, 35],
  [4, 25, 700, 20, null, 45, 25],
  [5, 35, 1000, 30, 900, 75, 40],
  [6, 40, 1100, 35, 1000, 85, 45],
  [7, 45, 1200, 35, 1000, 90, 50],
  [8, 30, 1000, 20, 1000, 45, 25],
];

const weeks: TemplateWeek[] = TABLE.map(([week, monBike, tueSwim, wedRun, thuSwim, satBike, sunRun]) => {
  const recovery = week === 4;
  const workouts: TemplateWorkout[] = [
    strength(0, "Push strength", "Chest, Shoulders, Triceps", PUSH, recovery),
    bike(0, monBike),
    swim(1, tueSwim, "endurance", true),
    strength(2, "Pull strength", "Back, Biceps", PULL, recovery),
    run(2, wedRun),
    ...(thuSwim ? [swim(3, thuSwim, "technique", false)] : []),
    strength(4, "Legs & core", "Quads, Hamstrings, Glutes, Calves, Core", LEGS, recovery),
    bike(5, satBike, true),
    run(6, sunRun, true),
  ];
  return {
    week,
    workouts,
    is_recovery: recovery,
    label: recovery ? "Recovery week" : week === 8 ? "Lighter week" : undefined,
    notes: recovery
      ? "Planned recovery week: shorter sessions, lighter lifting, Thursday off."
      : week === 8
        ? "A lighter week before the maintenance block. Fasting, travel or time off? Add a block in Plan → Blocks."
        : undefined,
  };
});

// ── Weeks 9–50: built from the roadmap and monthly milestones ────────────────
// Provisional, like everything above. The weekly rhythm stays the same (long
// ride Saturday, long run Sunday, two swims, strength early in the week). Long
// sessions build toward each month's milestone; weekly endurance time stays
// inside each phase's hour range (strength isn't counted in those hours, just
// as in the foundation weeks). A lighter week every fourth week.

type Targets = { swim: number; rideMi: number; runMi: number };
/** Long swim (m), long ride (mi) and long run (mi) to reach by the end of each month. */
const MONTH_TARGET: Record<string, Targets> = {
  "2027-01": { swim: 1000, rideMi: 20, runMi: 4 },
  "2027-02": { swim: 1500, rideMi: 20, runMi: 4 },     // maintenance
  "2027-03": { swim: 1750, rideMi: 22.5, runMi: 5 },
  "2027-04": { swim: 2000, rideMi: 30, runMi: 6 },
  "2027-05": { swim: 2250, rideMi: 37.5, runMi: 8 },
  "2027-06": { swim: 2500, rideMi: 45, runMi: 10 },
  "2027-07": { swim: 2750, rideMi: 50, runMi: 10.5 },
  "2027-08": { swim: 3000, rideMi: 57.5, runMi: 11.5 },
  "2027-09": { swim: 3000, rideMi: 62.5, runMi: 12.5 },
  "2027-10": { swim: 3500, rideMi: 70, runMi: 13.5 },
  "2027-11": { swim: 3000, rideMi: 65, runMi: 13 },
};

type LqPhase = "maintenance" | "base" | "build" | "tri" | "race" | "peak" | "taper" | "raceweek";
/** Weeks are counted from Monday 21 Dec 2026, matching the phase dates. */
export function lqPhase(week: number): LqPhase {
  if (week <= 12) return "maintenance";
  if (week <= 19) return "base";
  if (week <= 27) return "build";
  if (week <= 36) return "tri";
  if (week <= 45) return "race";
  if (week <= 48) return "peak";
  return week === 49 ? "taper" : "raceweek";
}
const PHASE_RANGE: Record<LqPhase, [number, number]> = {
  maintenance: [9, 12], base: [13, 19], build: [20, 27], tri: [28, 36], race: [37, 45], peak: [46, 48], taper: [49, 49], raceweek: [50, 50],
};
const PHASE_NAME: Record<LqPhase, string> = {
  maintenance: "Maintenance", base: "Aerobic base", build: "Endurance build", tri: "Triathlon build",
  race: "Race-specific", peak: "Peak", taper: "Taper", raceweek: "Race week",
};
const MPH: Record<LqPhase, number> = { maintenance: 14.5, base: 14.5, build: 15, tri: 15.5, race: 16, peak: 16, taper: 16, raceweek: 16 };
const RUN_PACE: Record<LqPhase, number> = { maintenance: 11.5, base: 11.5, build: 11, tri: 10.75, race: 10.5, peak: 10.5, taper: 10.5, raceweek: 10.5 }; // min/mile

const WEEK_ONE = "2026-12-21";
const round5 = (m: number) => Math.max(10, Math.round(m / 5) * 5);
const round100 = (m: number) => Math.max(400, Math.round(m / 100) * 100);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const prevMonth = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
};

/** Long-session targets for the week ending on `sunday`: part-way from last month's target to this month's. */
export function weekTargets(sunday: string): Targets {
  const m = sunday.slice(0, 7);
  const cur = MONTH_TARGET[m] ?? MONTH_TARGET["2027-11"];
  const prev = MONTH_TARGET[prevMonth(m)] ?? cur;
  const [y, mo, d] = sunday.split("-").map(Number);
  const t = d / new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { swim: lerp(prev.swim, cur.swim, t), rideMi: lerp(prev.rideMi, cur.rideMi, t), runMi: lerp(prev.runMi, cur.runMi, t) };
}

type Opt = { title: string; intensity?: string; instructions?: string; environment?: TemplateWorkout["environment"]; required?: boolean };
const lbike = (day: number, min: number, o: Opt, miles?: number): TemplateWorkout => ({
  day, discipline: "bike", duration_min: round5(min), required: o.required ?? true, title: o.title,
  intensity: o.intensity ?? "Easy aerobic, RPE 3–4", instructions: o.instructions, environment: o.environment,
  ...(miles ? { distance_m: Math.round(miles * MI) } : {}),
});
const lrun = (day: number, min: number, o: Opt, miles?: number): TemplateWorkout => ({
  day, discipline: "run", duration_min: round5(min), required: o.required ?? true, title: o.title,
  intensity: o.intensity ?? "Conversational, RPE 3–4", instructions: o.instructions, environment: o.environment ?? "outdoor",
  ...(miles ? { distance_m: Math.round(miles * MI) } : {}),
});
function lswim(day: number, total: number, o: Opt & { kind?: "endurance" | "technique" }): TemplateWorkout {
  const segments = buildSwimSets(round100(total), o.kind ?? "endurance");
  return {
    day, discipline: "swim", environment: o.environment ?? "pool", required: o.required ?? true, title: o.title,
    distance_m: swimTotal(segments), intensity: o.intensity ?? "Steady aerobic",
    instructions: o.instructions ?? "Rest about 20–30 seconds between repeats; adjust as needed.",
    steps: { kind: "swim", pool_length_m: 50, segments },
  };
}
const lbrick = (day: number, bikeMin: number, runMin: number, miles: number, o: Opt): TemplateWorkout => ({
  day, discipline: "brick", duration_min: round5(bikeMin) + round5(runMin), required: true, title: o.title,
  intensity: o.intensity ?? "Ride steady; run the first minutes at race effort, then settle",
  instructions: o.instructions ?? `Ride about ${Math.round(miles)} mi (${round5(bikeMin)} min), change quickly, run ${round5(runMin)} min. Practise eating, drinking and your transition.`,
  steps: { kind: "brick", legs: [{ type: "bike", duration_s: round5(bikeMin) * 60, distance_m: Math.round(miles * MI) }, { type: "run", duration_s: round5(runMin) * 60 }] },
});

const UPPER: Exercise[] = [PUSH[0], PUSH[2], PULL[0], PULL[1], PULL[3]];
const FULL: Exercise[] = [
  ex("Squats", 2, "6-8", 120, "Moderate weight. You're keeping strength, not building it."),
  ex("Romanian Deadlifts", 2, "8", 120, RIR),
  ex("Barbell Bench Press", 2, "6-8", 120, RIR),
  ex("Pull-Ups or Lat Pulldowns", 2, "8-10", 90, RIR),
  ex("Plank", 2, "45 sec", 45, "Hold for 45 seconds."),
];
function maintStrength(day: number, light: boolean): TemplateWorkout {
  return {
    day, discipline: "strength", title: "Full-body strength", duration_min: light ? 25 : 30, required: true,
    intensity: "Maintenance, 2–3 reps in reserve",
    instructions: "Short and moderate. Skip it rather than go into a key session tired.",
    steps: { kind: "strength", muscle_focus: "Full body", exercises: light ? FULL.map((e) => ({ ...e, sets: 1 })) : FULL },
  };
}

const PHASE_NOTE: Partial<Record<LqPhase, string>> = {
  maintenance: "Hold your fitness; don't force progression.",
  base: "Build aerobic time. Everything easy and conversational.",
  build: "Longer weekend sessions; one tempo run a week.",
  tri: "Short brick runs off the long ride begin. Strength drops to two lighter sessions.",
  race: "Race-specific: race-effort intervals, longer bricks, open-water practice when you can.",
  peak: "Your biggest weeks. Sleep, eat and recover like it's part of training.",
  taper: "Volume comes down; keep a little intensity so you stay sharp.",
};

function laterWeek(week: number): TemplateWeek {
  const phase = lqPhase(week);
  const [a, b] = PHASE_RANGE[phase];
  const p = b > a ? (week - a) / (b - a) : 1;
  const recovery = week % 4 === 0 && week <= 44;
  const k = recovery ? 0.7 : 1;
  const sunday = addDays(WEEK_ONE, (week - 1) * 7 + 6);
  const tg = phase === "maintenance" ? MONTH_TARGET["2027-02"] : weekTargets(sunday);
  const rideMi = tg.rideMi * k;
  const runMi = Math.round(tg.runMi * k * 2) / 2;
  const rideMin = (rideMi / MPH[phase]) * 60;
  const runMin = runMi * RUN_PACE[phase];
  const swimLong = tg.swim * k;
  const w: TemplateWorkout[] = [];

  const longRide = (o?: Partial<Opt>) =>
    lbike(5, rideMin, { title: "Long endurance ride", instructions: "Steady and conversational. Eat and drink every 20–30 minutes.", ...o }, Math.round(rideMi));
  const longRun = () =>
    lrun(6, runMin, { title: "Long endurance run", instructions: "Easy the whole way. Walk breaks are fine." }, runMi);

  if (phase === "maintenance" || phase === "base") {
    const base = phase === "base";
    w.push(
      strength(0, "Push strength", "Chest, Shoulders, Triceps", PUSH, recovery),
      lbike(0, (base ? lerp(45, 60, p) : 40) * k, { title: "Indoor ride", environment: "indoor", intensity: BIKE_TARGETS, instructions: BIKE_NOTE }),
      lswim(1, swimLong, { title: "Endurance swim" }),
      strength(2, "Pull strength", "Back, Biceps", PULL, recovery),
      lrun(2, (base ? lerp(35, 45, p) : 30) * k, { title: "Easy run", intensity: RUN_TARGETS, instructions: RUN_NOTE }),
      ...(recovery && !base ? [] : [lswim(3, swimLong * 0.7, { title: base ? "Technique swim" : "Technique swim (optional)", kind: "technique", required: base, intensity: "Relaxed, focus on form" })]),
      strength(4, "Legs & core", "Quads, Hamstrings, Glutes, Calves, Core", LEGS, recovery),
      longRide(),
      longRun(),
    );
  } else if (phase === "build" || phase === "tri") {
    const tri = phase === "tri";
    const quality = !recovery;
    w.push(
      strength(0, "Upper-body strength", "Chest, Back, Shoulders", UPPER, recovery || tri),
      lbike(0, (tri ? lerp(60, 75, p) : 60) * k, quality && tri
        ? { title: "Bike intervals", environment: "indoor", intensity: "Comfortably hard, RPE 7", instructions: "Warm up 15 min. 4 × 8 min comfortably hard, 3 min easy between. Cool down." }
        : { title: "Steady ride", environment: "indoor", intensity: "Aerobic, RPE 4", instructions: "Steady. Finish with 4–6 × 30 s high-cadence spins." }),
      lswim(1, swimLong, { title: "Endurance swim" }),
      lrun(2, (tri ? lerp(45, 55, p) : lerp(40, 50, p)) * k, quality
        ? { title: "Tempo run", intensity: "Comfortably hard, RPE 7", instructions: "Warm up 10 min easy. 3 × 6 min at tempo, 2 min easy jog between. Cool down." }
        : { title: "Easy run", intensity: RUN_TARGETS, instructions: RUN_NOTE }),
      lswim(3, swimLong * 0.7, { title: "Technique swim", kind: "technique", intensity: "Relaxed, focus on form" }),
      ...(tri ? [lbike(3, 45 * k, { title: "Easy spin (optional)", environment: "indoor", intensity: "Easy, RPE 2–3", required: false })] : []),
      strength(4, "Legs & core", "Quads, Hamstrings, Glutes, Calves, Core", tri ? lighter(LEGS) : LEGS, recovery),
      tri && !recovery
        ? lbrick(5, rideMin, lerp(15, 25, p), rideMi, { title: "Long ride + brick run" })
        : longRide(),
      longRun(),
    );
  } else if (phase === "race" || phase === "peak" || phase === "taper") {
    const t = phase === "taper" ? 0.6 : k;
    const taperTg = weekTargets(addDays(WEEK_ONE, 47 * 7 + 6)); // the last peak week
    const T = phase === "taper" ? taperTg : tg;
    const rMi = T.rideMi * t, rMin = (rMi / MPH[phase]) * 60;
    const lr = Math.round(T.runMi * t * 2) / 2;
    const openWater = phase !== "taper" && !recovery && week % 2 === 1;
    w.push(
      maintStrength(0, recovery || phase !== "race"),
      lbike(0, 30, { title: "Recovery spin (optional)", environment: "indoor", intensity: "Very easy, RPE 2", required: false }),
      lswim(1, T.swim * t, { title: "Endurance swim", instructions: "Include 4–6 × 100 at goal race pace in the main set." }),
      lrun(1, 30 * (phase === "taper" ? 0.7 : 1), { title: "Easy run", intensity: RUN_TARGETS }),
      lbike(2, lerp(70, 85, phase === "race" ? p : 1) * t, recovery
        ? { title: "Steady ride", environment: "indoor", intensity: "Aerobic, RPE 4" }
        : { title: "Race-pace intervals", environment: "indoor", intensity: "Goal race effort, RPE 6–7", instructions: "Warm up 15 min. 3 × 15 min at goal race effort, 5 min easy between. Cool down." }),
      lswim(3, T.swim * 0.65 * t, openWater
        ? { title: "Open-water swim", environment: "open_water", intensity: "Steady, practise sighting", instructions: "Wetsuit, sighting every 6–8 strokes, and a few race-start efforts. No open water nearby? Swim it in the pool." }
        : { title: "Technique swim", kind: "technique", intensity: "Relaxed, focus on form" }),
      lrun(4, 35 * t, { title: "Easy run", intensity: RUN_TARGETS, instructions: RUN_NOTE }),
      recovery
        ? lbike(5, rMin, { title: "Long endurance ride", instructions: "Steady and conversational." }, Math.round(rMi))
        : lbrick(5, rMin, lerp(25, 35, phase === "race" ? p : 1) * (phase === "taper" ? 0.6 : 1), rMi, {
            title: "Long ride + brick run", intensity: "Ride the middle third at goal race effort",
            instructions: `Ride about ${Math.round(rMi)} mi with the middle third at race effort, then run straight off the bike. Rehearse race-day food and drink.`,
          }),
      lrun(6, lr * RUN_PACE[phase], { title: "Long endurance run", instructions: phase === "taper" ? "Easy. The fitness is done; this keeps you loose." : "Easy, with the last 2 miles at goal race pace if you feel good." }, lr),
    );
  } else {
    // Race week: race on Sunday 5 Dec.
    w.push(
      lswim(0, 1500, { title: "Easy swim with openers", instructions: "Easy, with 4 × 100 at race pace." }),
      lbike(1, 45, { title: "Ride with openers", intensity: "Easy, RPE 3", instructions: "Easy, with 3 × 3 min at race effort." }),
      lrun(2, 25, { title: "Easy run + strides", instructions: "Easy, with 4 × 20 s relaxed strides." }),
      lswim(3, 1000, { title: "Short swim", kind: "technique", intensity: "Easy", instructions: "Practise sighting if you can get to open water." }),
      {
        day: 5, discipline: "other", required: false, duration_min: 30, title: "Pre-race shakeout",
        instructions: "20 min easy spin and 10 min jog with a few short pick-ups. Check your bike, rack it, and lay out your kit.",
      },
      {
        day: 6, discipline: "other", required: true, title: "Race day: IRONMAN 70.3 La Quinta", intensity: "Race",
        instructions: "1.2 mi swim · 56 mi bike · 13.1 mi run. Start conservatively, eat and drink to your plan, and run your own race.",
      },
    );
  }

  return {
    week,
    workouts: w,
    is_recovery: recovery,
    label: phase === "raceweek" ? "Race week" : recovery ? "Recovery week" : PHASE_NAME[phase],
    notes: recovery ? "Lighter week: shorter sessions, lighter lifting. Let the last three weeks sink in." : PHASE_NOTE[phase],
  };
}

const laterWeeks: TemplateWeek[] = Array.from({ length: 42 }, (_, i) => laterWeek(i + 9));

export const LA_QUINTA_2027: PlanTemplate = {
  key: "la-quinta-70.3-2027",
  name: "Road to La Quinta 70.3",
  description:
    "Fifty weeks to IRONMAN 70.3 La Quinta: a foundation block with three strength days, then aerobic base, endurance and triathlon build, race-specific work, peak and taper, with long sessions on the weekend.",
  default_start_date: "2026-12-21",
  race: { name: "IRONMAN 70.3 La Quinta", date: "2027-12-05", provisional: true },
  weeks: [...weeks, ...laterWeeks],
  phases: [
    { name: "Foundation", start_date: "2026-12-21", end_date: "2027-01-31", hours_min: 3, hours_max: 5 },
    { name: "Maintenance", start_date: "2027-02-01", end_date: "2027-03-14", hours_min: 3, hours_max: 5, notes: "Maintain fitness; don't force progression." },
    { name: "Aerobic Base", start_date: "2027-03-15", end_date: "2027-04-30", hours_min: 5, hours_max: 7 },
    { name: "Endurance Build", start_date: "2027-05-01", end_date: "2027-06-30", hours_min: 6, hours_max: 8 },
    { name: "Structured Triathlon Build", start_date: "2027-07-01", end_date: "2027-08-31", hours_min: 8, hours_max: 10, notes: "Short brick runs begin." },
    { name: "Race-Specific Preparation", start_date: "2027-09-01", end_date: "2027-10-31", hours_min: 9, hours_max: 12 },
    { name: "Peak Training", start_date: "2027-11-01", end_date: "2027-11-21", hours_min: 10, hours_max: 13 },
    { name: "Taper & Race", start_date: "2027-11-22", end_date: "2027-12-05", notes: "Reduced volume." },
  ],
  milestones: [
    { month: "2027-01-01", discipline: "swim", target_text: "1,000 m", target_metres: 1000 },
    { month: "2027-01-01", discipline: "bike", target_text: "75–90 min", target_seconds: 75 * 60 },
    { month: "2027-01-01", discipline: "run", target_text: "4 mi", target_metres: 4 * MI },
    { month: "2027-02-01", discipline: "swim", target_text: "1,500 m", target_metres: 1500 },
    { month: "2027-02-01", discipline: "bike", target_text: "Maintenance" },
    { month: "2027-02-01", discipline: "run", target_text: "Maintenance" },
    { month: "2027-03-01", discipline: "swim", target_text: "1,750 m", target_metres: 1750 },
    { month: "2027-03-01", discipline: "bike", target_text: "20–25 mi", target_metres: 20 * MI },
    { month: "2027-03-01", discipline: "run", target_text: "5 mi", target_metres: 5 * MI },
    { month: "2027-04-01", discipline: "swim", target_text: "2,000 m", target_metres: 2000 },
    { month: "2027-04-01", discipline: "bike", target_text: "30 mi", target_metres: 30 * MI },
    { month: "2027-04-01", discipline: "run", target_text: "6 mi", target_metres: 6 * MI },
    { month: "2027-05-01", discipline: "swim", target_text: "2,250 m", target_metres: 2250 },
    { month: "2027-05-01", discipline: "bike", target_text: "35–40 mi", target_metres: 35 * MI },
    { month: "2027-05-01", discipline: "run", target_text: "8 mi", target_metres: 8 * MI },
    { month: "2027-06-01", discipline: "swim", target_text: "2,500 m", target_metres: 2500 },
    { month: "2027-06-01", discipline: "bike", target_text: "45 mi", target_metres: 45 * MI },
    { month: "2027-06-01", discipline: "run", target_text: "10 mi", target_metres: 10 * MI },
    { month: "2027-07-01", discipline: "swim", target_text: "2,750 m", target_metres: 2750 },
    { month: "2027-07-01", discipline: "bike", target_text: "50 mi", target_metres: 50 * MI },
    { month: "2027-07-01", discipline: "run", target_text: "10–11 mi", target_metres: 10 * MI },
    { month: "2027-08-01", discipline: "swim", target_text: "3,000 m", target_metres: 3000 },
    { month: "2027-08-01", discipline: "bike", target_text: "55–60 mi", target_metres: 55 * MI },
    { month: "2027-08-01", discipline: "run", target_text: "11–12 mi", target_metres: 11 * MI },
    { month: "2027-09-01", discipline: "swim", target_text: "3,000 m", target_metres: 3000 },
    { month: "2027-09-01", discipline: "bike", target_text: "60–65 mi", target_metres: 60 * MI },
    { month: "2027-09-01", discipline: "run", target_text: "12–13 mi", target_metres: 12 * MI },
    { month: "2027-10-01", discipline: "swim", target_text: "3,500 m", target_metres: 3500 },
    { month: "2027-10-01", discipline: "bike", target_text: "65–75 mi", target_metres: 65 * MI },
    { month: "2027-10-01", discipline: "run", target_text: "13–14 mi", target_metres: 13 * MI },
    { month: "2027-11-01", discipline: "swim", target_text: "3,000 m", target_metres: 3000 },
    { month: "2027-11-01", discipline: "bike", target_text: "60–70 mi", target_metres: 60 * MI },
    { month: "2027-11-01", discipline: "run", target_text: "12–14 mi", target_metres: 12 * MI },
  ],
};

export const TEMPLATES: PlanTemplate[] = [LA_QUINTA_2027];
export const getTemplate = (key: string) => TEMPLATES.find((t) => t.key === key);
