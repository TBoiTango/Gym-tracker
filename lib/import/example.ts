// A small, generic example plan file shown on the import page. It is sample
// content for the format, not anyone's schedule.
export const EXAMPLE_PLAN = {
  format: "workout-buddy.plan",
  version: 1,
  name: "Sprint triathlon base (example)",
  description: "Two easy weeks of swim, bike, run and one strength day.",
  weeks: [
    {
      week: 1,
      label: "Easy start",
      workouts: [
        {
          day: "Mon", discipline: "swim", title: "Easy swim", environment: "pool", duration_min: 30,
          steps: {
            kind: "swim",
            segments: [
              { label: "Warm-up", reps: 1, distance_m: 100 },
              { label: "Steady freestyle", reps: 4, distance_m: 50, rest_s: 20 },
              { label: "Cool-down", reps: 1, distance_m: 100 },
            ],
          },
        },
        { day: "Tue", discipline: "run", title: "Easy run", duration_min: 25, distance: { value: 2, unit: "mi" }, intensity: "Conversational" },
        {
          day: "Wed", discipline: "strength", title: "Full body", duration_min: 40,
          steps: {
            kind: "strength", muscle_focus: "Full body",
            exercises: [
              { name: "Goblet Squat", sets: 3, rep_range: "8-10", rest_seconds: 90 },
              { name: "Push-Ups", sets: 3, rep_range: "10", rest_seconds: 60 },
              { name: "Dumbbell Rows", sets: 3, rep_range: "10", rest_seconds: 60 },
            ],
          },
        },
        { day: "Sat", discipline: "bike", title: "Long easy ride", duration_min: 60, environment: "outdoor" },
        { day: "Sun", discipline: "run", title: "Optional jog", duration_min: 20, required: false },
      ],
    },
    {
      week: 2,
      workouts: [
        { day: "Mon", discipline: "swim", title: "Easy swim", environment: "pool", distance_m: 500, duration_min: 30 },
        { day: "Tue", discipline: "run", title: "Easy run", duration_min: 30 },
        { day: "Sat", discipline: "brick", title: "Ride then short run", duration_min: 70,
          steps: { kind: "brick", legs: [{ type: "bike", duration_s: 3600 }, { type: "run", duration_s: 600 }] } },
      ],
    },
  ],
  phases: [{ name: "Base", start_week: 1, end_week: 2, hours_min: 2, hours_max: 3 }],
  milestones: [{ month_offset: 1, discipline: "run", target_text: "3 mi", target_metres: 4828 }],
};
