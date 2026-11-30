import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader } from "@/components/ui/primitives";
import { OpeningForm } from "./opening-form";

export const metadata: Metadata = { title: "Opening Stock" };

export default async function OpeningStockPage() {
  await requireRole("SUPERVISOR");
  const sb = await supabaseServer();
  const [mats, moved, locs] = await Promise.all([
    sb.from("materials").select("id, material_code, description, base_uom").eq("is_active", true).order("material_code"),
    sb.from("inventory_balances").select("material_id, location_id"),
    sb.from("locations").select("id, code, name").in("location_type", ["WAREHOUSE", "LUBE_STATION"]).eq("is_active", true).order("code"),
  ]);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Opening Stock" description="Saldo awal sekali per material per lokasi. Material yang sudah punya histori stok harus dikoreksi lewat Stock Adjustment." />
      <OpeningForm materials={mats.data ?? []} existing={(moved.data ?? []).map((m) => `${m.location_id}|${m.material_id}`)} locations={locs.data ?? []} />
    </div>
  );
}
