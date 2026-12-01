import type { Metadata } from "next";
import { requireSession } from "@/lib/server/session";
import { loadMaterials, loadTrxLines, loadLookups, readinessCategory, isAvailable, SHIFT_OPTIONS } from "@/lib/server/ogdc";
import { PageHeader, Card, CardHeader, Badge } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { Kpi, SimpleTable } from "@/components/ogdc/kpi";
import { ReadinessTable } from "./readiness-table";
import { fmtQty } from "@/lib/utils";

export const metadata: Metadata = { title: "Readiness" };

export default async function ReadinessPage({ searchParams }: PageProps<"/readiness">) {
  await requireSession();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const vendor = g("vendor"); const status = g("status"); const shift = g("shift");
  const [mats, lines, lk] = await Promise.all([loadMaterials({ activeOnly: true }), loadTrxLines(), loadLookups()]);
  const lastIn = new Map<string, string>(); const lastOut = new Map<string, string>();
  for (const l of lines) {
    if (shift && l.shift !== shift) continue;
    const m = l.trx_type === "IN" ? lastIn : lastOut;
    if (!m.get(l.material_id) || l.trx_date > m.get(l.material_id)!) m.set(l.material_id, l.trx_date);
  }
  const rows = mats.filter((m) => !vendor || m.vendor === vendor).map((m) => ({
    vendor: m.vendor || "UNKNOWN", pat: m.pat, description: m.description, category: readinessCategory(m.description, m.oil_type), keterangan: m.oil_type,
    readiness: isAvailable(m) ? "AV" : "NA", min: m.min, sto: m.cur, satuan: m.satuan, lastIn: lastIn.get(m.id) ?? "-", lastOut: lastOut.get(m.id) ?? "-",
    deficit: Math.max(0, m.min - m.cur),
  })).filter((r) => !status || r.readiness === status);
  const av = rows.filter((r) => r.readiness === "AV").length; const na = rows.length - av;
  const pct = rows.length ? (av / rows.length) * 100 : 0;
  const group = (key: "vendor" | "category") => {
    const m = new Map<string, { name: string; total: number; av: number }>();
    for (const r of rows) { const x = m.get(r[key]) ?? { name: r[key], total: 0, av: 0 }; x.total++; if (r.readiness === "AV") x.av++; m.set(r[key], x); }
    return [...m.values()].sort((a, b) => b.total - a.total);
  };
  const urgent = rows.filter((r) => r.readiness === "NA").sort((a, b) => (a.sto <= 0 ? -1 : 0) - (b.sto <= 0 ? -1 : 0) || b.deficit - a.deficit).slice(0, 10);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Readiness Material" description="AV = stok ≥ minimum (atau > 0 bila minimum kosong). Target 95%." />
      <FilterBar dateRange={false} defaults={{}} selects={[
        { name: "vendor", label: "Vendor", options: lk.vendors.map((v) => ({ value: v.code, label: v.code })) },
        { name: "status", label: "Status", options: [{ value: "AV", label: "AV" }, { value: "NA", label: "NA" }] },
        { name: "shift", label: "Shift (last in/out)", options: SHIFT_OPTIONS.map((s) => ({ value: s, label: s })) },
      ]} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Kpi label="Readiness" value={`${pct.toFixed(1)}%`} tone={pct >= 95 ? "good" : "bad"} hint={`Gap ${Math.max(0, 95 - pct).toFixed(1)}%`} />
        <Kpi label="Material dievaluasi" value={rows.length} />
        <Kpi label="Available (AV)" value={av} tone="good" />
        <Kpi label="Not available (NA)" value={na} tone={na ? "bad" : "good"} />
        <Kpi label="Stok nol" value={rows.filter((r) => r.sto <= 0).length} tone="bad" />
        <Kpi label="Di bawah minimum" value={rows.filter((r) => r.sto > 0 && r.readiness === "NA").length} tone="warn" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card><CardHeader title="Per vendor" /><SimpleTable head={["Vendor", "AV", "NA", "%"]} align={["l", "r", "r", "r"]}
          rows={group("vendor").map((v) => [v.name, v.av, v.total - v.av, `${((v.av / v.total) * 100).toFixed(0)}%`])} /></Card>
        <Card><CardHeader title="Per kategori" /><SimpleTable head={["Kategori", "AV", "NA", "%"]} align={["l", "r", "r", "r"]}
          rows={group("category").map((v) => [v.name, v.av, v.total - v.av, `${((v.av / v.total) * 100).toFixed(0)}%`])} /></Card>
        <Card><CardHeader title="Prioritas (NA terbesar)" /><SimpleTable head={["Material", "Stok", "Kurang"]} align={["l", "r", "r"]}
          rows={urgent.map((r) => [<span key="m" className="text-xs">{r.pat} · {r.description}</span>, r.sto <= 0 ? <Badge key="b" tone="danger">0</Badge> : fmtQty(r.sto), fmtQty(r.deficit)])} empty="Tidak ada material NA" /></Card>
      </div>
      <Card className="mt-4"><ReadinessTable rows={rows} /></Card>
    </div>
  );
}
