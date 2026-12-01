import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { loadLookups } from "@/lib/server/ogdc";
import { PageHeader } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { Kpi } from "@/components/ogdc/kpi";
import { IbcView, type IbcRow } from "./ibc-view";
import { IBC_STATUS } from "@/lib/ibc";

export const metadata: Metadata = { title: "Input & Monitoring IBC" };

export default async function IbcPage({ searchParams }: PageProps<"/ibc">) {
  await requireRole("ADMIN", "OPERATOR", "OILMAN");
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const sb = await supabaseServer();
  let q = sb.from("ibc_movements").select("*").order("updated_at", { ascending: false }).limit(1000);
  if (g("from")) q = q.gte("trx_date", g("from"));
  if (g("to")) q = q.lte("trx_date", g("to"));
  if (g("vendor")) q = q.eq("vendor_name", g("vendor"));
  if (g("status")) q = q.eq("status", g("status"));
  if (g("type")) q = q.eq("transaction_type", g("type"));
  const [{ data }, lk, { data: types }] = await Promise.all([q, loadLookups(), sb.from("ibc_movements").select("transaction_type")]);
  const rows = (data ?? []) as IbcRow[];
  const done = rows.filter((r) => ["SELESAI", "DITERIMA VENDOR"].includes(r.status)).reduce((a, r) => a + Number(r.qty_ibc), 0);
  const pending = rows.filter((r) => !["SELESAI", "DITERIMA VENDOR", "DIBATALKAN"].includes(r.status)).reduce((a, r) => a + Number(r.qty_ibc), 0);
  const typeList = [...new Set(["PENGEMBALIAN KE VENDOR", "PENGIRIMAN KE LUBE STATION", "TRANSFER ANTAR SLOC", ...(types ?? []).map((t) => t.transaction_type)])];
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]).toString();
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Input & Monitoring IBC / Grease Tank" description="Pergerakan IBC & GT keluar-masuk dengan Delivery Note." />
      <FilterBar defaults={{}} selects={[
        { name: "type", label: "Pergerakan", options: typeList.map((t) => ({ value: t, label: t })) },
        { name: "vendor", label: "Vendor", options: lk.vendors.map((v) => ({ value: v.code, label: v.code })) },
        { name: "status", label: "Status", options: IBC_STATUS.map((s) => ({ value: s, label: s })) },
      ]} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Total record" value={rows.length} /><Kpi label="Total IBC" value={rows.reduce((a, r) => a + Number(r.qty_ibc), 0)} />
        <Kpi label="Belum selesai" value={pending} tone={pending ? "warn" : "good"} /><Kpi label="Selesai / diterima" value={done} tone="good" />
        <Kpi label="Pengembalian vendor" value={rows.filter((r) => r.transaction_type === "PENGEMBALIAN KE VENDOR").reduce((a, r) => a + Number(r.qty_ibc), 0)} />
      </div>
      <IbcView rows={rows} vendors={lk.vendors.map((v) => v.code)} slocs={lk.slocs.filter((s) => s.is_active).map((s) => s.name)} types={typeList} monitoringHref={`/print/ibc-monitoring?${qs}`} />
    </div>
  );
}
