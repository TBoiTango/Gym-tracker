# Workout Buddy plan file — version 1

A plan file is JSON that describes a training plan **in weeks**, not dates. It can be imported with any start date (Plan → Import a plan file), and any active plan can be exported as one (Plan settings → Download plan file).

- Machine-readable schema: [`public/schemas/workout-buddy-plan-v1.json`](../public/schemas/workout-buddy-plan-v1.json), served at `/schemas/workout-buddy-plan-v1.json`.
- Parser and validation: `lib/import/plan-file.ts` (the app accepts exactly what this parser accepts).
- Units: distances in metres unless you use `distance: { value, unit }` with `m`, `km`, `mi` or `yd`; durations in minutes (`duration_min`), brick legs and rests in seconds.

## Top level

| Field | Required | Notes |
|---|---|---|
| `format` | yes | Always `"workout-buddy.plan"` |
| `version` | yes | `1` |
| `name` | yes | Up to 80 characters |
| `description` | no | Up to 500 characters |
| `race` | no | `{ "name", "date": "YYYY-MM-DD", "provisional": true/false }` |
| `weeks` | yes | 1–104 weeks |
| `phases` | no | Up to 20 |
| `milestones` | no | Up to 120 |

## Weeks and workouts

```json
{
  "week": 1,
  "label": "Easy start",
  "is_recovery": false,
  "workouts": [
    { "day": "Tue", "discipline": "run", "title": "Easy run", "duration_min": 30,
      "distance": { "value": 3, "unit": "mi" }, "intensity": "Conversational" }
  ]
}
```

- `week` defaults to the position in the list. Week 1 starts on the Monday of the chosen start date; workouts that would fall before the start date are skipped.
- `day`: `0`–`6` (Monday = 0) or a day name (`"Mon"`, `"Tuesday"` …).
- `discipline`: `swim`, `bike`, `run`, `strength`, `brick`, `recovery`, `other`.
- `required`: defaults to `true`; `false` marks an optional workout (not counted as a key workout).
- `environment`: `indoor`, `outdoor`, `pool`, `open_water`.

### Steps (optional detail)

Swim — the workout distance is always the sum of the sets:

```json
"steps": { "kind": "swim", "segments": [
  { "label": "Warm-up", "reps": 1, "distance_m": 100 },
  { "label": "Steady", "reps": 4, "distance_m": 50, "rest_s": 20, "stroke": "freestyle" } ] }
```

Strength — these become the exercises when the workout is started:

```json
"steps": { "kind": "strength", "muscle_focus": "Chest, shoulders", "exercises": [
  { "name": "Bench Press", "sets": 3, "rep_range": "6-8", "rest_seconds": 150, "coaching_note": "2–3 reps in reserve" } ] }
```

Brick:

```json
"steps": { "kind": "brick", "legs": [ { "type": "bike", "duration_s": 3600 }, { "type": "run", "distance": { "value": 1, "unit": "mi" } } ] }
```

Steps whose `kind` doesn't match the discipline are ignored with a warning.

## Phases

Use week numbers (portable) or fixed dates:

```json
{ "name": "Base", "start_week": 1, "end_week": 8, "hours_min": 4, "hours_max": 6, "notes": "Easy volume" }
```

## Milestones

Monthly targets, by offset from the starting month (portable) or a fixed month:

```json
{ "month_offset": 2, "discipline": "run", "target_text": "6 mi", "target_metres": 9656 }
{ "month": "2027-04", "discipline": "swim", "target_text": "2,000 m", "target_metres": 2000 }
```

## Validation

The importer shows a preview before saving. Errors (wrong types, out-of-range values, missing names) block the import and point at the exact field, e.g. `$.weeks[2].workouts[0].day`. Unknown fields are ignored with a note. Everything is created as editable plan data; nothing in a plan file can run code or reach other accounts.

## Data export

Settings → Your data offers:

- `activities.csv` — one row per workout (date in your time zone, UTC start, type, duration, distance in metres and your units, heart rate, power, RPE, source, notes). Empty cells mean "not recorded".
- `strength.csv` — one row per lifted set (date, session, exercise, set, reps, weight in pounds as entered).
- `all.json` — everything stored for your account (profile, activities, plans, goals, strength sessions and sets, gyms, group memberships and your comments).
