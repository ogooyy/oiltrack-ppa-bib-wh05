import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { loadOpnameMaterials } from "@/lib/server/ogdc";
import { PageHeader, ErrorState } from "@/components/ui/primitives";
import { OpnameView, type OpnameRec } from "./opname-view";

export const metadata: Metadata = { title: "Stock Opname" };

export default async function OpnamePage() {
  const s = await requireRole("ADMIN", "OPERATOR", "OILMAN", "SUPERVISOR");
  const sb = await supabaseServer();
  const [mats, list] = await Promise.all([
    loadOpnameMaterials(),
    sb.from("stock_opnames").select("id, opname_no, counted_at, status, pic_name, notes, approved_at, stock_opname_items(system_qty, physical_qty, variance_qty, reason, materials(material_code, description))")
      .order("counted_at", { ascending: false }).limit(100),
  ]);
  if (list.error) return <ErrorState message={list.error.message} />;
  const recs: OpnameRec[] = (list.data ?? []).map((o) => ({
    id: o.id, opname_no: o.opname_no, counted_at: o.counted_at, status: o.status, pic_name: o.pic_name, notes: o.notes,
    items: ((o.stock_opname_items ?? []) as unknown as { system_qty: number; physical_qty: number; variance_qty: number; reason: string | null; materials: { material_code: string; description: string } }[])
      .map((i) => ({ pat: i.materials.material_code, description: i.materials.description, system: Number(i.system_qty), physical: Number(i.physical_qty), variance: Number(i.variance_qty), reason: i.reason })),
  }));
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Stock Opname" eyebrow="Transaksi · Stock taking"
        description="1) Pilih material dan cetak lembar cek. 2) Hitung fisik di gudang. 3) Input hasil; selisih dihitung otomatis. 4) Posting selisih agar stok sistem sama dengan fisik." />
      <OpnameView mats={mats} recs={recs} me={s.fullName} canSubmit={s.can("ADMIN", "OPERATOR", "OILMAN", "SUPERVISOR")} canPost={s.can("ADMIN", "SUPERVISOR")} />
    </div>
  );
}
