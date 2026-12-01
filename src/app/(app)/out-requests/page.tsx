import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { Kpi } from "@/components/ogdc/kpi";
import { RequestList, type RRow } from "./request-list";

export const metadata: Metadata = { title: "Pengajuan OUT" };

export default async function OutRequestsPage({ searchParams }: PageProps<"/out-requests">) {
  const s = await requireRole("ADMIN", "GENERAL");
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "MENUNGGU";
  const sb = await supabaseServer();
  const [{ data }, { count }] = await Promise.all([
    (status === "SEMUA" ? sb.from("out_requests").select("*, out_request_items(id, line_no, qty_request, qty_approved, satuan, no_lambung, stock_snapshot, materials(material_code, description)), trx_headers!out_requests_trx_id_fkey(trx_no)")
      : sb.from("out_requests").select("*, out_request_items(id, line_no, qty_request, qty_approved, satuan, no_lambung, stock_snapshot, materials(material_code, description)), trx_headers!out_requests_trx_id_fkey(trx_no)").eq("status", status))
      .order("updated_at", { ascending: false }).limit(500),
    sb.from("out_requests").select("id", { count: "exact", head: true }).eq("status", "MENUNGGU"),
  ]);
  const rows = (data ?? []) as unknown as RRow[];
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Pengajuan Data OUT" description={s.can("ADMIN") ? "Setujui untuk memotong stok (transaksi OUT dibuat otomatis) atau tolak dengan alasan." : "Pengajuan Anda. Stok berkurang setelah disetujui Admin."} />
      <FilterBar dateRange={false} defaults={{ status: "MENUNGGU" }} selects={[{ name: "status", label: "Status", options: ["MENUNGGU", "DISETUJUI", "DITOLAK", "DIBATALKAN", "SEMUA"].map((x) => ({ value: x, label: x })) }]} />
      <div className="mb-4 grid grid-cols-3 gap-3"><Kpi label="Menunggu" value={count ?? 0} tone={count ? "warn" : "good"} /><Kpi label="Ditampilkan" value={rows.length} />
        <Kpi label="Total qty" value={rows.reduce((a, r) => a + r.out_request_items.reduce((b, i) => b + Number(i.qty_request), 0), 0).toLocaleString("id-ID")} /></div>
      <RequestList rows={rows} isAdmin={s.can("ADMIN")} userId={s.userId} />
    </div>
  );
}
