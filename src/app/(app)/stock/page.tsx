import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { loadMaterials, loadLookups } from "@/lib/server/ogdc";
import { PageHeader, ErrorState } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { Kpi } from "@/components/ogdc/kpi";
import { cn, todayWita } from "@/lib/utils";
import { StockView, type RecapRow, type CurRow } from "./stock-view";

export const metadata: Metadata = { title: "Stok & Rekap Shift" };

const addDays = (d: string, n: number) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  await requireSession();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const view = g("view") || "current";
  const vendor = g("vendor");
  const to = g("to") || todayWita();
  let from = g("from") || (view === "current" ? to : addDays(to, -6));
  if (Date.parse(to) - Date.parse(from) > 61 * 86400000) from = addDays(to, -61);
  const [mats, lk] = await Promise.all([loadMaterials({ activeOnly: true }), loadLookups()]);
  const scoped = mats.filter((m) => !vendor || m.vendor === vendor);

  const tabs = [["current", "Stok terkini"], ["daily", "Rekap harian"], ["shift", "Rekap per shift"]] as const;
  const qs = (v: string) => { const n = new URLSearchParams(Object.entries(sp).filter(([, x]) => typeof x === "string") as [string, string][]); n.set("view", v); return `/stock?${n.toString()}`; };
  const header = (
    <>
      <PageHeader title="Stok & Rekap Shift" description="Update otomatis setiap ada Data IN / OUT / Transfer / koreksi. Shift mengikuti shift yang diinput di transaksi (Shift 1 06.00–18.00, Shift 2 18.00–06.00 WITA)." />
      <div className="mb-3 flex gap-1 rounded-lg border border-border bg-surface p-1 text-sm no-print">
        {tabs.map(([k, l]) => <Link key={k} href={qs(k)} className={cn("rounded-md px-3 py-1.5 font-medium", view === k ? "bg-navy text-white dark:bg-accent dark:text-navy" : "text-muted hover:bg-surface-2")}>{l}</Link>)}
      </div>
      <FilterBar dateRange={view !== "current"} defaults={{ from, to, view }} selects={[{ name: "vendor", label: "Vendor", options: lk.vendors.map((v) => ({ value: v.code, label: v.code })) }]} />
    </>
  );

  if (view === "current") {
    const rows: CurRow[] = scoped.map((m) => ({ id: m.id, pat: m.pat, description: m.description, vendor: m.vendor, uom: m.uom, satuan: m.satuan, min: m.min, cur: m.cur, package_qty: m.package_qty }));
    return (
      <div className="mx-auto max-w-7xl">{header}
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Material" value={rows.length} /><Kpi label="Di bawah minimum" value={rows.filter((r) => r.cur < r.min).length} tone="bad" />
          <Kpi label="Stok nol" value={rows.filter((r) => r.cur <= 0).length} tone="warn" /><Kpi label="Aman" value={rows.filter((r) => r.cur >= r.min && r.cur > 0).length} tone="good" />
        </div>
        <StockView mode="current" current={rows} />
      </div>
    );
  }

  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("stock_recap", { p_from: from, p_to: to });
  if (error) return <div className="mx-auto max-w-7xl">{header}<ErrorState message={error.message} /></div>;
  const recs = (data ?? []) as { material_id: string; eff_date: string | null; eff_shift: number | null; qty_in: number; qty_out: number; net: number }[];
  const opening = new Map<string, number>(); const mov = new Map<string, { in: number; out: number; net: number }>();
  const byShift = view === "shift";
  for (const r of recs) {
    if (!r.eff_date) { opening.set(r.material_id, Number(r.net)); continue; }
    const k = `${r.material_id}|${r.eff_date}|${byShift ? (r.eff_shift ?? 1) : 0}`;
    const x = mov.get(k) ?? { in: 0, out: 0, net: 0 }; x.in += Number(r.qty_in); x.out += Number(r.qty_out); x.net += Number(r.net); mov.set(k, x);
  }
  const days: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const slots = days.flatMap((d) => (byShift ? [[d, 1], [d, 2]] : [[d, 0]]) as [string, number][]);
  const rows: RecapRow[] = [];
  for (const m of scoped) {
    let bal = opening.get(m.id) ?? 0;
    for (const [d, s] of slots) {
      const x = mov.get(`${m.id}|${d}|${s}`);
      const awal = bal; bal += x?.net ?? 0;
      rows.push({ key: `${m.id}|${d}|${s}`, date: d, shift: s, pat: m.pat, description: m.description, vendor: m.vendor, satuan: m.satuan, awal, in: x?.in ?? 0, out: x?.out ?? 0, akhir: bal, active: !!x });
    }
  }
  return (
    <div className="mx-auto max-w-7xl">{header}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Periode" value={`${days.length} hari`} hint={`${from} s.d. ${to}`} />
        <Kpi label="Total IN" value={rows.reduce((a, r) => a + r.in, 0).toLocaleString("id-ID")} tone="good" />
        <Kpi label="Total OUT" value={rows.reduce((a, r) => a + r.out, 0).toLocaleString("id-ID")} tone="warn" />
        <Kpi label="Baris ada transaksi" value={rows.filter((r) => r.active).length} />
      </div>
      <StockView mode={byShift ? "shift" : "daily"} recap={rows} />
    </div>
  );
}
