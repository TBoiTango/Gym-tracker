"use server";
// Create a plan from a pasted / uploaded plan file. The file is parsed again
// here: the preview in the browser is only a convenience.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { isValidISODate } from "@/lib/plan/dates";
import { buildPlanRows } from "@/lib/templates/build";
import { hasActivePlan, insertPlanRows } from "@/lib/plan/create";
import { MAX_PLAN_BYTES, parsePlanFile, planFileToTemplate } from "@/lib/import/plan-file";

export async function importPlan(_prev: { error?: string } | undefined, fd: FormData): Promise<{ error?: string }> {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const text = String(fd.get("plan") ?? "");
  const start = String(fd.get("start_date") ?? "");
  if (text.length > MAX_PLAN_BYTES) return { error: "The plan file is too large." };
  if (!isValidISODate(start)) return { error: "Choose a start date." };
  const parsed = parsePlanFile(text);
  if (!parsed.ok) return { error: `The plan has problems: ${parsed.errors[0].path} — ${parsed.errors[0].message}` };
  if (await hasActivePlan(supabase, user.id)) return { error: "You already have an active plan. Archive it in Plan settings first." };

  const rows = buildPlanRows(planFileToTemplate(parsed.plan, start), start, { titleCase: false });
  if (rows.workouts.length === 0) return { error: "Every workout falls before the start date. Pick an earlier date." };
  const result = await insertPlanRows(supabase, user.id, rows);
  if ("error" in result) return { error: "Couldn't save the plan. Try again." };

  revalidatePath("/plan", "layout");
  revalidatePath("/dashboard");
  redirect("/plan");
}
