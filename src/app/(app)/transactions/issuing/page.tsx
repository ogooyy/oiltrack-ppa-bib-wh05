import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader } from "@/components/ui/primitives";
import { IssuingForm } from "./issuing-form";

export const metadata: Metadata = { title: "Issuing" };

export default async function IssuingPage() {
  const s = await requireRole("OPERATOR", "SUPERVISOR");
  const supabase = await supabaseServer();
  const [departments, stock, locations] = await Promise.all([
    supabase.from("departments").select("id, code, name, cost_center").eq("is_active", true).order("code"),
    supabase.rpc("get_stock_monitoring", { p_location: null, p_from: null, p_to: null }),
    supabase.from("locations").select("id, code, name, location_type").eq("is_active", true).in("location_type", ["LUBE_STATION", "OTHER"]).order("code"),
  ]);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Issuing Material" description="Pengeluaran dari WH05. Setiap issuing yang terposting otomatis membuat satu Material Request (MR)." />
      <IssuingForm departments={departments.data ?? []} stock={(stock.data ?? []) as never} locations={locations.data ?? []} defaultPic={s.fullName} />
    </div>
  );
}
