import type { Metadata } from "next";
import { requireSession } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { loadLookups, SHIFT_OPTIONS } from "@/lib/server/ogdc";
import { PageHeader } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { HistoryTable, type HRow } from "./history-table";
import { todayWita } from "@/lib/utils";

export const metadata: Metadata = { title: "Riwayat" };

export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  const s = await requireSession();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const from = g("from") || todayWita(-30); const to = g("to") || todayWita();
  const sb = await supabaseServer();
  let q = sb.from("trx_headers").select("*, trx_details(id, line_no, qty, satuan, no_lambung, stock_before, stock_after, materials(material_code, description))")
    .gte("trx_date", from).lte("trx_date", to).order("created_at", { ascending: false }).limit(1000);
  if (g("type")) q = q.eq("trx_type", g("type"));
  if (g("shift")) q = q.eq("shift", g("shift"));
  if (g("vendor")) q = q.eq("vendor_name", g("vendor"));
  if (g("status")) q = q.eq("status", g("status")); else q = q.eq("status", "POSTED");
  const [{ data }, lk] = await Promise.all([q, loadLookups()]);
  const rows: HRow[] = (data ?? []).map((h) => ({
    id: h.id, trx_no: h.trx_no, trx_type: h.trx_type, trx_date: h.trx_date, shift: h.shift, vendor: h.vendor_name, penerima: h.penerima, sumber: h.sumber,
    tujuan: h.tujuan, do_number: h.do_number, fillup_no: h.fillup_no, status: h.status, void_reason: h.void_reason, created_by_name: h.created_by_name,
    created_at: h.created_at, photo_path: h.photo_path, doc_kind: h.doc_kind,
    details: ((h.trx_details ?? []) as unknown as { id: string; line_no: number; qty: number; satuan: string | null; no_lambung: string | null; stock_before: number | null; stock_after: number | null; materials: { material_code: string; description: string } }[])
      .sort((a, b) => a.line_no - b.line_no).map((d) => ({ id: d.id, pat: d.materials.material_code, description: d.materials.description, qty: Number(d.qty), satuan: d.satuan, no_lambung: d.no_lambung,
        before: d.stock_before == null ? null : Number(d.stock_before), after: d.stock_after == null ? null : Number(d.stock_after) })),
  }));
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Riwayat Transaksi" description="Data IN dan OUT. Hapus = transaksi dibatalkan dan stok dikembalikan (data asli tetap tersimpan sebagai VOID)." />
      <FilterBar defaults={{ from, to }} selects={[
        { name: "type", label: "Tipe", options: [{ value: "IN", label: "IN" }, { value: "OUT", label: "OUT" }] },
        { name: "shift", label: "Shift", options: SHIFT_OPTIONS.map((x) => ({ value: x, label: x })) },
        { name: "vendor", label: "Vendor", options: lk.vendors.map((v) => ({ value: v.code, label: v.code })) },
        { name: "status", label: "Status", options: [{ value: "POSTED", label: "Aktif" }, { value: "VOID", label: "Dihapus (VOID)" }] },
      ]} />
      <HistoryTable rows={rows} canEdit={s.can("ADMIN", "OPERATOR", "OILMAN")} />
    </div>
  );
}
