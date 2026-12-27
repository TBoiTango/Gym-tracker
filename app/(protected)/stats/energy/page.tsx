// Daily Calories (TDEE). The page itself is components/stats/EnergyView.
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import EnergyView from "@/components/stats/EnergyView";

export default async function EnergyPage({ searchParams }: { searchParams: { saved?: string; error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  return <EnergyView ctx={ctx} searchParams={searchParams} />;
}
