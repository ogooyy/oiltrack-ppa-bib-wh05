import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Droplets, Boxes, AlertTriangle, PackageX, PackagePlus, PackageMinus, Hourglass, Clock4, Container, Cylinder, FileStack, Layers } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { dateRange, uuid } from "@/lib/server/params";
import { PageHeader, ErrorState } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { DailyMovementChart, ConsumptionTrendChart, HorizontalBarChart, MonthlyChart, DonutChart, VendorAchievementChart, C } from "@/components/charts";
import { fmtQty, cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Executive Dashboard" };

interface UomQty { uom: string; qty: number; docs?: number; stock_class?: string }

function Kpi({ label, value, sub, icon: Icon, tone = "navy", href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: React.ComponentType<{ className?: string }>; tone?: "navy" | "danger" | "warning" | "success" | "accent"; href?: string }) {
  const toneCls = { navy: "bg-navy/10 text-navy dark:bg-navy-2/40 dark:text-sky-200", danger: "bg-red-50 text-danger dark:bg-red-950/50", warning: "bg-amber-50 text-warning dark:bg-amber-950/50", success: "bg-green-50 text-success dark:bg-green-950/50", accent: "bg-amber-50 text-amber-600 dark:bg-amber-950/50" }[tone];
  const body = (
    <div className="flex h-full items-start gap-3 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-navy-2/40">
      <div className={cn("rounded-md p-2", toneCls)}><Icon className="size-5" /></div>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div>
        <div className="mt-1 text-xl font-semibold num">{value}</div>
        {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

const byUom = (rows: UomQty[] | undefined) => (rows?.length ? rows.map((r) => fmtQty(r.qty, r.uom)).join(" · ") : "0");

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  await requireSession();
  const sp = await searchParams;
  const { from, to } = dateRange(sp, 13);
  const material = uuid(sp, "material");
  const supabase = await supabaseServer();
  await supabase.rpc("refresh_time_alerts"); // idempotent: overdue / due-soon / container return / open shift alerts

  const [kpis, daily, dept, top, lube, monthly, outstanding, vendor, containers, materials] = await Promise.all([
    supabase.rpc("get_dashboard_kpis", { p_from: to, p_to: to }),
    supabase.rpc("get_daily_movement", { p_from: from, p_to: to, p_material: material }),
    supabase.rpc("get_consumption_breakdown", { p_from: from, p_to: to, p_group: "DEPARTMENT" }),
    supabase.rpc("get_consumption_breakdown", { p_from: from, p_to: to, p_group: "MATERIAL" }),
    supabase.rpc("get_lube_station_supply", { p_from: from, p_to: to }),
    supabase.rpc("get_monthly_movement", { p_months: 12 }),
    supabase.from("v_fillup_outstanding").select("age_days, is_overdue"),
    supabase.rpc("get_vendor_performance", { p_from: null, p_to: null }),
    supabase.from("containers").select("container_type, status").eq("is_active", true),
    supabase.from("materials").select("id, material_code, description").eq("is_active", true).order("material_code"),
  ]);
  if (kpis.error) return <ErrorState message={`Gagal memuat dashboard: ${kpis.error.message}`} />;
  const k = kpis.data as Record<string, unknown>;
  const stock = (k.stock_by_class_uom as UomQty[]) ?? [];
  const oil = stock.filter((s) => s.stock_class === "OIL");
  const grease = stock.filter((s) => s.stock_class === "GREASE");

  const aging = [
    { name: "0–7 hari", value: 0, color: C.green }, { name: "8–14 hari", value: 0, color: C.blue },
    { name: "15–30 hari", value: 0, color: C.amber }, { name: "> 30 hari", value: 0, color: C.red },
  ];
  for (const r of (outstanding.data ?? []) as { age_days: number }[]) {
    const a = r.age_days; aging[a <= 7 ? 0 : a <= 14 ? 1 : a <= 30 ? 2 : 3].value++;
  }
  const cStatus = new Map<string, number>();
  for (const c of (containers.data ?? []) as { container_type: string; status: string }[]) {
    const key = `${c.container_type === "IBC" ? "IBC" : "GT"} · ${c.status.replaceAll("_", " ")}`;
    cStatus.set(key, (cStatus.get(key) ?? 0) + 1);
  }

  return (
    <div>
      <PageHeader title="Executive Dashboard" description={`Gudang WH05 · stok saat ini real time · grafik periode ${from} s/d ${to} (WITA)`} />
      <Suspense>
        <FilterBar defaults={{ from, to }} selects={[{ name: "material", label: "Material (grafik harian)", options: (materials.data ?? []).map((m) => ({ value: m.id, label: m.material_code })) }]} />
      </Suspense>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Current Stock Oil" value={byUom(oil)} icon={Droplets} href="/stock" />
        <Kpi label="Current Stock Grease" value={byUom(grease)} icon={Layers} tone="accent" href="/stock" />
        <Kpi label="Active Materials" value={String(k.active_materials)} icon={Boxes} href="/master/materials" />
        <Kpi label="Below Min / Safety" value={String(k.below_min)} sub="Low stock + critical" icon={AlertTriangle} tone="warning" href="/stock?status=LOW" />
        <Kpi label="Out of Stock" value={String(k.out_of_stock)} icon={PackageX} tone="danger" href="/stock?status=OUT_OF_STOCK" />
        <Kpi label={`Receiving · ${to}`} value={byUom(k.receiving_period as UomQty[])} sub={`${(k.receiving_period as UomQty[]).reduce((s, r) => s + Number(r.docs ?? 0), 0)} dokumen`} icon={PackagePlus} tone="success" href="/transactions/history?type=RECEIVING" />
        <Kpi label={`Issuing · ${to}`} value={byUom(k.issuing_period as UomQty[])} sub={`${(k.issuing_period as UomQty[]).reduce((s, r) => s + Number(r.docs ?? 0), 0)} dokumen`} icon={PackageMinus} tone="accent" href="/transactions/history?type=ISSUING" />
        <Kpi label="Outstanding Fill Up" value={String(k.outstanding_fillup)} icon={Hourglass} href="/supply/outstanding" />
        <Kpi label="Overdue Fill Up" value={String(k.overdue_fillup)} icon={Clock4} tone="danger" href="/supply/outstanding?overdue=1" />
        <Kpi label="IBC Outstanding" value={String(k.ibc_outstanding)} icon={Container} href="/containers?type=IBC" />
        <Kpi label="Grease Tank Outstanding" value={String(k.gt_outstanding)} icon={Cylinder} href="/containers?type=GREASE_TANK" />
        <Kpi label="Pending Documents" value={String(k.pending_documents)} sub="MR, Fill Up, transfer, DN, adjustment" icon={FileStack} tone="warning" href="/documents/mr" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <DailyMovementChart rows={(daily.data ?? []) as never} />
        <ConsumptionTrendChart rows={(daily.data ?? []) as never} />
        <HorizontalBarChart title="Consumption by Department" subtitle="Issuing posted, per UOM" rows={((dept.data ?? []) as { group_name: string; uom: string; qty: number }[]).map((r) => ({ name: r.group_name, uom: r.uom, qty: r.qty }))} />
        <HorizontalBarChart title="Top 10 Highest Consumption Materials" subtitle="Dibandingkan dalam UOM yang sama" rows={((top.data ?? []) as { group_key: string; uom: string; qty: number }[]).map((r) => ({ name: r.group_key, uom: r.uom, qty: r.qty }))} />
        <HorizontalBarChart title="Supply to Lube Station" subtitle="Transfer internal diterima (bukan konsumsi akhir)" rows={((lube.data ?? []) as { lube_station: string; uom: string; qty: number }[]).map((r) => ({ name: r.lube_station, uom: r.uom, qty: r.qty }))} />
        <MonthlyChart rows={(monthly.data ?? []) as never} />
        <VendorAchievementChart rows={(vendor.data ?? []) as never} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <DonutChart title="Outstanding Fill Up Aging" subtitle="Per baris material" data={aging} />
          <DonutChart title="IBC & Grease Tank Status" data={[...cStatus.entries()].map(([name, value]) => ({ name, value }))} />
        </div>
      </div>
    </div>
  );
}
