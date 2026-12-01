import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { REPORTS, getReport, parseFilters, type ReportColumn } from "@/lib/server/reports";
import { uomTotals } from "@/lib/server/export";
import { PageHeader, Card, CardHeader, ErrorState, EmptyState, StatusBadge } from "@/components/ui/primitives";
import { FilterBar, type FilterSelect } from "@/components/filter-bar";
import { ExportMenu } from "@/components/export-menu";
import { cn, fmtDate, fmtDateTime, fmtQty } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

const cell = (c: ReportColumn, v: unknown) => {
  if (v === null || v === undefined || v === "") return <span className="text-muted">—</span>;
  if (c.type === "qty") return fmtQty(v as number);
  if (c.type === "pct") return `${v}%`;
  if (c.type === "date") return fmtDate(String(v));
  if (c.type === "datetime") return fmtDateTime(String(v));
  if (c.type === "status") return <StatusBadge status={String(v)} />;
  return String(v);
};

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  await requireSession();
  const sp = await searchParams;
  const key = typeof sp.r === "string" ? sp.r : "stock";
  const def = getReport(key) ?? REPORTS[0];
  const f = parseFilters(sp);
  const sb = await supabaseServer();
  const [vendors, mats, depts, locs] = await Promise.all([
    sb.from("vendors").select("id, code").order("code"), sb.from("materials").select("id, material_code").order("material_code"),
    sb.from("departments").select("id, code").order("code"), sb.from("locations").select("id, code").in("location_type", ["WAREHOUSE", "LUBE_STATION", "IN_TRANSIT"]).order("code"),
  ]);
  const selects: FilterSelect[] = [];
  if (def.filters.includes("material")) selects.push({ name: "material", label: "Material", options: (mats.data ?? []).map((x) => ({ value: x.id, label: x.material_code })) });
  if (def.filters.includes("vendor")) selects.push({ name: "vendor", label: "Vendor", options: (vendors.data ?? []).map((x) => ({ value: x.id, label: x.code })) });
  if (def.filters.includes("department")) selects.push({ name: "department", label: "Departemen", options: (depts.data ?? []).map((x) => ({ value: x.id, label: x.code })) });
  if (def.filters.includes("location")) selects.push({ name: "location", label: "Lokasi", options: (locs.data ?? []).map((x) => ({ value: x.id, label: x.code })) });
  let rows: Record<string, unknown>[] = []; let err: string | null = null;
  try { rows = await def.fetch(sb, f); } catch (e) { err = (e as Error).message; }
  const totals = uomTotals(rows, def.sumColumns);
  return (
    <div className="grid gap-4 xl:grid-cols-[240px_1fr]">
      <Card className="h-fit p-2 no-print">
        {REPORTS.map((r) => <Link key={r.key} href={`/reports?r=${r.key}`} className={cn("block rounded px-3 py-2 text-sm hover:bg-surface-2", r.key === def.key && "bg-navy font-medium text-white hover:bg-navy dark:bg-accent dark:text-navy")}>{r.title}</Link>)}
      </Card>
      <div className="min-w-0">
        <PageHeader title={def.title} description={def.description} actions={<Suspense><ExportMenu report={def.key} extra={{ r: def.key }} /></Suspense>} />
        {(def.filters.length > 0) && <Suspense><FilterBar dateRange={def.filters.includes("date")} defaults={{ from: f.from, to: f.to }} selects={selects} /></Suspense>}
        {err ? <ErrorState message={err} /> : (
          <Card>
            <CardHeader title={`${rows.length.toLocaleString("id-ID")} baris`} description={rows.length > 300 ? "Preview 300 baris pertama. Export memuat seluruh data sesuai filter." : "Export memuat seluruh data sesuai filter."} />
            {totals.length > 0 && <div className="flex flex-wrap gap-4 border-b border-border px-4 py-2 text-xs">{totals.map((t) => <span key={String(t.uom)}><b>{String(t.uom)}</b>: {def.sumColumns!.map((k) => `${def.columns.find((c) => c.key === k)?.label} ${fmtQty(t[k] as number)}`).join(" · ")}</span>)}</div>}
            {rows.length === 0 ? <EmptyState title="Tidak ada data" description="Ubah filter atau periode." /> : (
              <div className="max-h-[65vh] overflow-auto scroll-thin"><table className="w-full text-sm">
                <thead className="eyebrow sticky top-0 z-10 border-b border-rule bg-surface text-muted [&_th]:font-medium"><tr>{def.columns.map((c) => <th key={c.key} className={cn("whitespace-nowrap px-3 py-2 font-semibold", ["qty", "pct", "int"].includes(c.type ?? "") ? "text-right" : "text-left")}>{c.label}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 300).map((r, i) => <tr key={i} className="border-b border-border">{def.columns.map((c) => <td key={c.key} className={cn("whitespace-nowrap px-3 py-1.5", ["qty", "pct", "int"].includes(c.type ?? "") && "text-right num")}>{cell(c, r[c.key])}</td>)}</tr>)}</tbody>
              </table></div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
