import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader, ErrorState } from "@/components/ui/primitives";
import { AdjustmentView } from "./adjustment-view";

export const metadata: Metadata = { title: "Stock Adjustment" };

export default async function AdjustmentPage() {
  const s = await requireRole("OPERATOR", "SUPERVISOR");
  const sb = await supabaseServer();
  const [list, mats, locs] = await Promise.all([
    sb.from("stock_adjustments").select("id, adjustment_no, adjusted_at, direction, qty, reason, source, status, approved_at, materials(material_code, description, base_uom), locations(code)").order("adjusted_at", { ascending: false }).limit(500),
    sb.from("materials").select("id, material_code, description, base_uom").eq("is_active", true).order("material_code"),
    sb.from("locations").select("id, code, name").in("location_type", ["WAREHOUSE", "LUBE_STATION"]).eq("is_active", true).order("code"),
  ]);
  if (list.error) return <ErrorState message={list.error.message} />;
  return (
    <div>
      <PageHeader title="Stock Adjustment" description="Koreksi stok (tambah / kurang) dengan alasan. Langsung memperbarui stok dan tercatat di histori." />
      <AdjustmentView rows={(list.data ?? []) as never} materials={mats.data ?? []} locations={locs.data ?? []} canApprove={s.can("SUPERVISOR")} />
    </div>
  );
}
