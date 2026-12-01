import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadPlans, loadLookups, loadMaterials } from "@/lib/server/ogdc";
import { PageHeader } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { Kpi } from "@/components/ogdc/kpi";
import { PlansView } from "./plans-view";
import { fmtQty } from "@/lib/utils";

export const metadata: Metadata = { title: "Rencana & Realisasi" };

export default async function PlansPage({ searchParams }: PageProps<"/plans">) {
  const s = await requireRole("ADMIN", "OPERATOR", "OILMAN", "VENDOR");
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const [data, lk, mats] = await Promise.all([loadPlans({ from: g("from") || undefined, to: g("to") || undefined, vendor: g("vendor") || undefined }), loadLookups(), loadMaterials({ activeOnly: true })]);
  const order = data.rows.reduce((a, r) => a + r.qty_order, 0); const inc = data.rows.reduce((a, r) => a + r.incoming, 0);
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Rencana & Realisasi Fill Up" description="Realisasi = qty Data IN dengan No Fill Up, vendor, dan part number yang sama. Filter tanggal membatasi tanggal realisasi masuk." />
      <FilterBar defaults={{}} selects={[{ name: "vendor", label: "Vendor", options: lk.vendors.map((v) => ({ value: v.code, label: v.code })) }]} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-6">
        <Kpi label="Total rencana" value={fmtQty(order)} /><Kpi label="Total masuk" value={fmtQty(inc)} tone="good" />
        <Kpi label="Outstanding" value={fmtQty(Math.max(0, order - inc))} tone={order - inc > 0 ? "warn" : "good"} />
        <Kpi label="Progress" value={`${order ? ((inc / order) * 100).toFixed(1) : "0.0"}%`} />
        <Kpi label="Fill Up" value={data.fillups.length} hint={`${data.fillups.filter((f) => f.result === "Sesuai").length} sesuai`} />
        <Kpi label="Item kurang" value={data.rows.filter((r) => r.result === "Kurang").length} tone="bad" />
      </div>
      <PlansView data={data} canEdit={s.can("ADMIN")} materials={mats.map((m) => ({ pat: m.pat, description: m.description, vendor: m.vendor, satuan: m.satuan }))} vendors={lk.vendors.map((v) => v.code)} />
    </div>
  );
}
