import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader, ErrorState } from "@/components/ui/primitives";
import { OpnameView } from "./opname-view";

export const metadata: Metadata = { title: "Stock Opname" };

export default async function OpnamePage() {
  const s = await requireRole("OPERATOR", "SUPERVISOR");
  const sb = await supabaseServer();
  const [list, stock, locs] = await Promise.all([
    sb.from("stock_opnames").select("id, opname_no, counted_at, status, pic_name, notes, locations(code), stock_opname_items(id, system_qty, physical_qty, variance_qty, reason, materials(material_code, description, base_uom))").order("counted_at", { ascending: false }).limit(200),
    sb.rpc("get_stock_monitoring", { p_location: null, p_from: null, p_to: null }),
    sb.from("locations").select("id, code, name").in("location_type", ["WAREHOUSE", "LUBE_STATION"]).eq("is_active", true).order("code"),
  ]);
  if (list.error) return <ErrorState message={list.error.message} />;
  return (
    <div>
      <PageHeader title="Stock Opname" description="Hitung fisik vs sistem. Selisih baru menjadi adjustment setelah approval supervisor; histori tidak pernah ditimpa." />
      <OpnameView opnames={(list.data ?? []) as never} stock={(stock.data ?? []) as never} locations={locs.data ?? []} canApprove={s.can("SUPERVISOR")} />
    </div>
  );
}
