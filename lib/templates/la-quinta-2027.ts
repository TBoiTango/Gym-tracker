// IRONMAN 70.3 La Quinta 2027 — foundation block (first 8 weeks), annual roadmap
// and monthly milestones, exactly as specified by the athlete. Every value is a
// provisional starting point and fully editable once the plan is created.
import type { Exercise } from "@/types";
import { buildSwimSets, swimTotal } from "@/lib/plan/swim";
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
    label: recovery ? "Recovery week" : week === 8 ? "Ramadan adjustment (provisional)" : undefined,
    notes: recovery
      ? "Planned recovery week: shorter sessions, lighter lifting, Thursday off."
      : week === 8
        ? "Provisional Ramadan adjustment. Shift rides and lifting after iftar if fasting."
        : undefined,
  };
});

export const LA_QUINTA_2027: PlanTemplate = {
  key: "la-quinta-70.3-2027",
  name: "Road to La Quinta 70.3",
  description:
    "Foundation block toward IRONMAN 70.3 La Quinta: three strength days plus easy aerobic swim, bike and run, with long sessions on the weekend.",
  default_start_date: "2026-12-21",
  race: { name: "IRONMAN 70.3 La Quinta", date: "2027-12-05", provisional: true },
  weeks,
  phases: [
    { name: "Foundation", start_date: "2026-12-21", end_date: "2027-01-31", hours_min: 3, hours_max: 5 },
    { name: "Ramadan / Maintenance", start_date: "2027-02-01", end_date: "2027-03-14", hours_min: 3, hours_max: 5, notes: "Maintain fitness; don't force progression." },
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
