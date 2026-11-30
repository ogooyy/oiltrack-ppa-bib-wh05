import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader } from "@/components/ui/primitives";
import { TransferForm } from "./transfer-form";

export const metadata: Metadata = { title: "Buat Transfer" };

export default async function NewTransferPage() {
  const s = await requireRole("OPERATOR", "SUPERVISOR");
  const sb = await supabaseServer();
  const [ls, stock, containers, lsm] = await Promise.all([
    sb.from("lube_stations").select("id, code, name, pic_name").eq("is_active", true).order("code"),
    sb.rpc("get_stock_monitoring", { p_location: null, p_from: null, p_to: null }),
    sb.from("containers").select("id, container_type, serial_no, content_status").eq("is_active", true).eq("status", "AT_WH05").order("serial_no"),
    sb.from("lube_station_materials").select("lube_station_id, material_id"),
  ]);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Buat Stock Transfer" description="Saat disimpan, stok WH05 langsung berkurang dan stok lube station bertambah. Transfer Form dibuat otomatis." />
      <TransferForm stations={ls.data ?? []} stock={(stock.data ?? []) as never} containers={containers.data ?? []} stationMaterials={lsm.data ?? []} sender={s.fullName} />
    </div>
  );
}
