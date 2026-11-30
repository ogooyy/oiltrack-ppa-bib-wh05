import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { dateRange, str, uuid } from "@/lib/server/params";
import { PageHeader, Card, ErrorState, Button, EmptyState } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { ExportMenu } from "@/components/export-menu";
import { HistoryRows, type MvRow } from "./history-rows";

export const metadata: Metadata = { title: "Transaction History" };
const PAGE = 50;

export default async function HistoryPage({ searchParams }: PageProps<"/transactions/history">) {
  const s = await requireSession();
  const sp = await searchParams;
  const ref = str(sp, "ref").slice(0, 60);
  const { from, to } = dateRange(sp, ref ? 3650 : 6);
  const type = /^[A-Z]+$/.test(str(sp, "type")) ? str(sp, "type") : "";
  const material = uuid(sp, "material");
  const location = uuid(sp, "location");
  const page = Math.max(1, Number(str(sp, "page", "1")) || 1);
  const supabase = await supabaseServer();
  let q = supabase.from("stock_movements")
    .select("id, occurred_at, operational_date, shift_no, movement_type, signed_qty, balance_after, ref_type, ref_id, ref_no, notes, materials(material_code, description, base_uom), locations(code)", { count: "exact" })
    .gte("operational_date", from).lte("operational_date", to).order("occurred_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (type) q = q.eq("ref_type", type);
  if (material) q = q.eq("material_id", material);
  if (location) q = q.eq("location_id", location);
  if (ref) q = q.ilike("ref_no", `%${ref.replace(/[%_]/g, "")}%`);
  const [{ data, error, count }, { data: mats }, { data: locs }] = await Promise.all([
    q,
    supabase.from("materials").select("id, material_code").order("material_code"),
    supabase.from("locations").select("id, code").in("location_type", ["WAREHOUSE", "LUBE_STATION", "IN_TRANSIT"]).order("code"),
  ]);
  if (error) return <ErrorState message={error.message} />;
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => { const n = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))); n.set("page", String(p)); return `?${n.toString()}`; };
  return (
    <div>
      <PageHeader title="Transaction History" description="Ledger pergerakan stok (append-only). Klik baris untuk detail dokumen & reversal." actions={<Suspense><ExportMenu report="movements" extra={{ from, to }} /></Suspense>} />
      <Suspense>
        <FilterBar defaults={{ from, to }} selects={[
          { name: "type", label: "Jenis", options: ["OPENING", "RECEIVING", "ISSUING", "TRANSFER", "ADJUSTMENT"].map((v) => ({ value: v, label: v })) },
          { name: "material", label: "Material", options: (mats ?? []).map((m) => ({ value: m.id, label: m.material_code })) },
          { name: "location", label: "Lokasi", options: (locs ?? []).map((l) => ({ value: l.id, label: l.code })) },
        ]} />
      </Suspense>
      {ref && <p className="mb-3 text-sm">Filter referensi: <b className="font-mono">{ref}</b> · <Link className="text-navy-2 underline dark:text-accent" href="/transactions/history">hapus</Link></p>}
      <Card>
        {(data ?? []).length === 0 ? <EmptyState title="Tidak ada transaksi" description="Ubah periode atau filter." /> : <HistoryRows rows={(data ?? []) as unknown as MvRow[]} canReverse={s.can("SUPERVISOR")} />}
        <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
          <span>{(count ?? 0).toLocaleString("id-ID")} baris · halaman {page} / {pages}</span>
          <div className="flex gap-1">
            <Button size="icon" variant="outline" className="h-8 w-8" asChild disabled={page <= 1}><Link href={link(Math.max(1, page - 1))} aria-label="Sebelumnya"><ChevronLeft /></Link></Button>
            <Button size="icon" variant="outline" className="h-8 w-8" asChild disabled={page >= pages}><Link href={link(Math.min(pages, page + 1))} aria-label="Berikutnya"><ChevronRight /></Link></Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
