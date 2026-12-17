// Shape of a training-plan template. Templates are data: the core app never
// hard-codes a personal schedule. A template becomes rows in training_plans /
// planned_workouts for one athlete, who can then edit anything.
import type { Exercise } from "@/types";
import type { SwimSegment } from "@/lib/plan/swim";

import type { ActivityType } from "@/lib/activity-types";

/** Any plannable type (see PLANNABLE in lib/activity-types). */
export type PlanDiscipline = Exclude<ActivityType, "soccer">;

export type WorkoutSteps =
  | { kind: "swim"; pool_length_m?: number; unit?: "m" | "yd"; segments: SwimSegment[] }
  | { kind: "strength"; muscle_focus: string; exercises: Exercise[] }
  | { kind: "brick"; legs: { type: "bike" | "run"; duration_s?: number; distance_m?: number }[] };

export interface TemplateWorkout {
  day: number;                  // 0 = Monday … 6 = Sunday
  discipline: PlanDiscipline;
  title: string;
  instructions?: string;
  duration_min?: number;
  distance_m?: number;
  intensity?: string;
  environment?: "indoor" | "outdoor" | "pool" | "open_water";
  required: boolean;
  steps?: WorkoutSteps;
}

export interface TemplateWeek {
  week: number;
  label?: string;
  is_recovery?: boolean;
  notes?: string;
  workouts: TemplateWorkout[];
}

export interface TemplatePhase {
  name: string;
  start_date: string;
  end_date: string;
  hours_min?: number;
  hours_max?: number;
  notes?: string;
}

export interface TemplateMilestone {
  month: string;                // "2027-01-01"
  discipline: "swim" | "bike" | "run";
  target_text: string;
  target_metres?: number;
  target_seconds?: number;
}

export interface PlanTemplate {
  key: string;
  name: string;
  description: string;
  default_start_date: string;   // a Monday
  race?: { name: string; date: string; provisional: boolean };
  weeks: TemplateWeek[];
  phases: TemplatePhase[];
  milestones: TemplateMilestone[];
}
