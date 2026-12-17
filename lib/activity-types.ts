// Every kind of workout the app knows, in one place: what it's called, whether
// a distance means anything for it, and which lists offer it. The database
// checks (activities.type, planned_workouts.discipline) allow exactly these.

export const ACTIVITY_TYPES = [
  "swim", "bike", "run", "strength", "brick",
  "hyrox", "crossfit", "row",
  "walk", "hike", "climb", "sports",
  "mobility", "pilates", "recovery",
  "soccer", // legacy: shown as Team Sports, never offered for new entries
  "other",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

type Info = {
  label: string;       // short label: "Run", "HYROX"
  name: string;        // noun for headings and stats: "Running", "Yoga & Mobility"
  distance: boolean;   // a distance is meaningful (and kept on import)
};

export const ACTIVITY: Record<ActivityType, Info> = {
  swim:     { label: "Swim",            name: "Swimming",        distance: true },
  bike:     { label: "Bike",            name: "Cycling",         distance: true },
  run:      { label: "Run",             name: "Running",         distance: true },
  strength: { label: "Strength",        name: "Strength",        distance: false },
  brick:    { label: "Brick",           name: "Brick",           distance: true },
  hyrox:    { label: "HYROX",           name: "HYROX",           distance: true },
  crossfit: { label: "CrossFit & HIIT", name: "CrossFit & HIIT", distance: false },
  row:      { label: "Row",             name: "Rowing",          distance: true },
  walk:     { label: "Walk",            name: "Walking",         distance: true },
  hike:     { label: "Hike",            name: "Hiking",          distance: true },
  climb:    { label: "Climb",           name: "Climbing",        distance: false },
  sports:   { label: "Team Sports",     name: "Team Sports",     distance: true },
  mobility: { label: "Yoga & Mobility", name: "Yoga & Mobility", distance: false },
  pilates:  { label: "Pilates",         name: "Pilates",         distance: false },
  recovery: { label: "Recovery",        name: "Recovery",        distance: false },
  soccer:   { label: "Team Sports",     name: "Team Sports",     distance: true },
  other:    { label: "Other",           name: "Other",           distance: true },
};

export const isActivityType = (t: unknown): t is ActivityType =>
  typeof t === "string" && (ACTIVITY_TYPES as readonly string[]).includes(t);

/** Types offered when logging a session by hand (strength has its own logger). */
export const LOGGABLE: ActivityType[] = [
  "run", "bike", "swim", "brick", "hyrox", "crossfit", "row",
  "walk", "hike", "climb", "sports", "mobility", "pilates", "recovery", "other",
];

/** Types a planned workout can be. */
export const PLANNABLE: ActivityType[] = [
  "swim", "bike", "run", "strength", "brick", "hyrox", "crossfit", "row",
  "walk", "hike", "climb", "sports", "mobility", "pilates", "recovery", "other",
];

/** Heart rate and calories only on import: a distance would be meaningless. */
export const hasDistance = (t: string) => ACTIVITY[t as ActivityType]?.distance ?? true;

/** Display label for any stored type, falling back to "Other". */
export const activityLabel = (t: string | null | undefined) => ACTIVITY[t as ActivityType]?.label ?? "Other";
