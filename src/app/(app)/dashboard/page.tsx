import type { Metadata } from "next";
import { requireSession } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { loadMaterials, loadTrxLines, loadPlans, loadLookups, SHIFT_OPTIONS, isAvailable } from "@/lib/server/ogdc";
import { PageHeader, Card, CardHeader, Badge } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { DailyMovementChart } from "@/components/charts";
import { Kpi, SimpleTable } from "@/components/ogdc/kpi";
import { fmtQty, fmtDateTime, todayWita } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

const uomCode = (s: string | null | undefined) => (s === "LITER" || !s ? "L" : s);

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  await requireSession();
  const sp = await searchParams;
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const to = g("to") || todayWita();
  const from = g("from") || todayWita(-29);
  const vendor = g("vendor"); const shift = g("shift");

  const sb = await supabaseServer();
  const [matsAll, linesAll, plans, lk, ibc] = await Promise.all([
    loadMaterials({ activeOnly: true }), loadTrxLines(), loadPlans({ from, to, vendor: vendor || undefined }), loadLookups(),
    sb.from("ibc_movements").select("trx_date, qty_ibc, status, vendor_name, tujuan").order("trx_date", { ascending: false }).limit(2000),
  ]);
  const mats = matsAll.filter((m) => !vendor || m.vendor === vendor);
  const matIds = new Set(mats.map((m) => m.id));
  const scoped = linesAll.filter((l) => matIds.has(l.material_id) && (!shift || l.shift === shift) && (!vendor || l.vendor === vendor));
  const inRange = scoped.filter((l) => l.trx_date >= from && l.trx_date <= to);

  const totalIn = inRange.filter((l) => l.trx_type === "IN").reduce((a, l) => a + l.qty, 0);
  const totalOut = inRange.filter((l) => l.trx_type === "OUT").reduce((a, l) => a + l.qty, 0);
  const low = mats.filter((m) => m.cur < m.min).sort((a, b) => (b.min - b.cur) - (a.min - a.cur));
  const stockout = mats.filter((m) => m.cur <= 0).length;
  const avail = mats.filter(isAvailable).length;
  const readiness = mats.length ? (avail / mats.length) * 100 : 0;

  // per vendor
  const vMap = new Map<string, { vendor: string; materials: number; stock: number; kurang: number; stockout: number; in: number; out: number }>();
  for (const m of mats) {
    const v = vMap.get(m.vendor || "UNKNOWN") ?? { vendor: m.vendor || "UNKNOWN", materials: 0, stock: 0, kurang: 0, stockout: 0, in: 0, out: 0 };
    v.materials++; v.stock += m.cur; if (m.cur < m.min) v.kurang++; if (m.cur <= 0) v.stockout++; vMap.set(v.vendor, v);
  }
  for (const l of inRange) { const v = vMap.get(l.vendor || "UNKNOWN"); if (v) { if (l.trx_type === "IN") v.in += l.qty; else v.out += l.qty; } }
  const vendorRows = [...vMap.values()].sort((a, b) => a.vendor.localeCompare(b.vendor));

  // trend harian per satuan
  const matUom = new Map(mats.map((m) => [m.id, uomCode(m.satuan)]));
  const tMap = new Map<string, { operational_date: string; uom: string; receiving: number; issuing: number }>();
  for (const l of inRange) {
    const u = matUom.get(l.material_id) ?? "L"; const k = `${l.trx_date}|${u}`;
    const r = tMap.get(k) ?? { operational_date: l.trx_date, uom: u, receiving: 0, issuing: 0 };
    if (l.trx_type === "IN") r.receiving += l.qty; else r.issuing += l.qty; tMap.set(k, r);
  }
  const trend = [...tMap.values()].sort((a, b) => a.operational_date.localeCompare(b.operational_date));

  // fast moving & coverage
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1);
  const usage = new Map<string, number>();
  for (const l of inRange) if (l.trx_type === "OUT") usage.set(l.material_id, (usage.get(l.material_id) ?? 0) + l.qty);
  const fast = mats.filter((m) => usage.get(m.id)).map((m) => ({ m, out: usage.get(m.id)! })).sort((a, b) => b.out - a.out).slice(0, 5);
  const coverage = mats.map((m) => { const avg = (usage.get(m.id) ?? 0) / days; return { m, avg, days: avg > 0 ? Math.floor(m.cur / avg) : null }; })
    .filter((c) => c.days !== null || c.m.cur <= 0).sort((a, b) => (a.days ?? -1) - (b.days ?? -1)).slice(0, 6);

  // rencana & IBC snapshot
  const planOrder = plans.fillups.reduce((a, f) => a + f.qty_order, 0);
  const planIn = plans.fillups.reduce((a, f) => a + f.incoming, 0);
  const planDone = plans.fillups.filter((f) => f.incoming >= f.qty_order).length;
  const ibcRows = (ibc.data ?? []).filter((r) => r.trx_date >= from && r.trx_date <= to && (!vendor || r.vendor_name === vendor));
  const ibcDone = ibcRows.filter((r) => ["SELESAI", "DITERIMA VENDOR"].includes(r.status)).reduce((a, r) => a + Number(r.qty_ibc), 0);
  const ibcPending = ibcRows.filter((r) => !["SELESAI", "DITERIMA VENDOR", "DIBATALKAN"].includes(r.status)).reduce((a, r) => a + Number(r.qty_ibc), 0);
  const ibcAging = ibcRows.filter((r) => !["SELESAI", "DITERIMA VENDOR", "DIBATALKAN"].includes(r.status) && Date.parse(to) - Date.parse(r.trx_date) > 7 * 86400000).reduce((a, r) => a + Number(r.qty_ibc), 0);

  // aktivitas terakhir
  const act = new Map<string, { trx_no: string; type: string; created_at: string; vendor: string | null; ref: string | null; tujuan: string | null; qty: number; items: Set<string> }>();
  for (const l of inRange) {
    const a = act.get(l.trx_id) ?? { trx_no: l.trx_no, type: l.trx_type, created_at: l.created_at, vendor: l.vendor, ref: l.do_number || l.fillup_no, tujuan: l.tujuan, qty: 0, items: new Set<string>() };
    a.qty += l.qty; a.items.add(l.material_id); act.set(l.trx_id, a);
  }
  const recent = [...act.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Dashboard Control Tower" description={`Periode ${from} s.d. ${to} · WH05`} />
      <FilterBar defaults={{ from, to }} selects={[
        { name: "vendor", label: "Vendor", options: lk.vendors.filter((v) => v.is_active).map((v) => ({ value: v.code, label: v.code })) },
        { name: "shift", label: "Shift", options: SHIFT_OPTIONS.map((s) => ({ value: s, label: s })) },
      ]} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Kpi label="Material aktif" value={mats.length} />
        <Kpi label="Vendor" value={vendorRows.length} />
        <Kpi label="Total IN" value={fmtQty(totalIn)} tone="good" />
        <Kpi label="Total OUT" value={fmtQty(totalOut)} tone="warn" />
        <Kpi label="Current stock" value={fmtQty(mats.reduce((a, m) => a + m.cur, 0))} />
        <Kpi label="Di bawah minimum" value={low.length} tone={low.length ? "bad" : "good"} hint={`${stockout} stockout`} />
        <Kpi label="Readiness" value={`${readiness.toFixed(1)}%`} tone={readiness >= 95 ? "good" : "bad"} hint="Target 95%" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2"><DailyMovementChart rows={trend} /></div>
        <Card>
          <CardHeader title="Rencana & IBC" />
          <div className="space-y-3 p-4 text-sm">
            <div>
              <div className="flex justify-between"><span className="text-muted">Progress Fill Up</span><b className="num">{planOrder ? ((planIn / planOrder) * 100).toFixed(1) : "0.0"}%</b></div>
              <div className="mt-1 h-2 rounded bg-surface-2"><div className="h-2 rounded bg-accent" style={{ width: `${Math.min(100, planOrder ? (planIn / planOrder) * 100 : 0)}%` }} /></div>
              <p className="mt-1 text-xs text-muted">{fmtQty(planIn)} masuk dari rencana {fmtQty(planOrder)} · {planDone}/{plans.fillups.length} Fill Up tercapai</p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded bg-surface-2 p-2"><div className="text-xs text-muted">IBC pending</div><b className="num">{ibcPending}</b></div>
              <div className="rounded bg-surface-2 p-2"><div className="text-xs text-muted">Selesai</div><b className="num">{ibcDone}</b></div>
              <div className="rounded bg-surface-2 p-2"><div className="text-xs text-muted">&gt; 7 hari</div><b className={ibcAging ? "num text-danger" : "num"}>{ibcAging}</b></div>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Stok per Vendor" />
          <SimpleTable head={["Vendor", "Material", "Current stock", "IN", "OUT", "Kurang", "Stockout"]} align={["l", "r", "r", "r", "r", "r", "r"]}
            rows={vendorRows.map((v) => [v.vendor, v.materials, fmtQty(v.stock), fmtQty(v.in), fmtQty(v.out), v.kurang, v.stockout])} />
        </Card>
        <Card><CardHeader title="Material di bawah minimum" description={`${low.length} material`} />
          <SimpleTable head={["Material", "Vendor", "Stok", "Min", "Kurang"]} align={["l", "l", "r", "r", "r"]}
            rows={low.slice(0, 12).map((m) => [<span key="m"><span className="font-mono text-xs">{m.pat}</span> <span className="text-xs text-muted">{m.description}</span></span>, m.vendor, fmtQty(m.cur), fmtQty(m.min), <span key="k" className="text-danger">{fmtQty(m.min - m.cur)}</span>])} empty="Semua material di atas minimum" />
        </Card>
        <Card><CardHeader title="Coverage stok" description="Perkiraan hari tersisa berdasarkan rata-rata OUT periode ini" />
          <SimpleTable head={["Material", "Stok", "Rata2 OUT/hari", "Hari"]} align={["l", "r", "r", "r"]}
            rows={coverage.map((c) => [<span key="m" className="text-xs">{c.m.pat} · {c.m.description}</span>, fmtQty(c.m.cur), fmtQty(c.avg), c.days === null ? <Badge key="b" tone="danger">Stockout</Badge> : c.days])} />
        </Card>
        <Card><CardHeader title="Fast moving" />
          <SimpleTable head={["Material", "Vendor", "Total OUT"]} align={["l", "l", "r"]}
            rows={fast.map((f) => [<span key="m" className="text-xs">{f.m.pat} · {f.m.description}</span>, f.m.vendor, fmtQty(f.out)])} />
        </Card>
      </div>

      <Card className="mt-4"><CardHeader title="Aktivitas terakhir" />
        <SimpleTable head={["Waktu", "Jenis", "No", "Vendor / Tujuan", "Item", "Qty", "Referensi"]} align={["l", "l", "l", "l", "r", "r", "l"]}
          rows={recent.map((a) => [fmtDateTime(a.created_at), <Badge key="t" tone={a.type === "IN" ? "success" : "warning"}>{a.type === "IN" ? "Receiving" : "Material Request"}</Badge>,
            <span key="n" className="font-mono text-xs">{a.trx_no}</span>, a.type === "IN" ? a.vendor : a.tujuan, a.items.size, fmtQty(a.qty), a.ref ?? "-"])} />
      </Card>
    </div>
  );
}
