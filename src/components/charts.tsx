"use client";

import * as React from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, LineChart, Line, PieChart, Pie, Cell, AreaChart, Area,
} from "recharts";
import { fmtQty } from "@/lib/utils";
import { EmptyState } from "@/components/ui/primitives";

export const C = { navy: "#102C46", blue: "#1E4D72", orange: "#F59E0B", green: "#16A34A", red: "#DC2626", amber: "#D97706", slate: "#94A3B8", teal: "#0E7490" };
const PALETTE = [C.blue, C.orange, C.green, C.teal, C.amber, C.navy, C.red, C.slate];

const axis = { fontSize: 11, fill: "var(--muted)" };
const grid = <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />;
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }, labelStyle: { color: "var(--foreground)", fontWeight: 600 } };

function useUomSelector<T extends { uom: string }>(rows: T[]) {
  const uoms = React.useMemo(() => [...new Set(rows.map((r) => r.uom))].sort((a, b) => (a === "L" ? -1 : b === "L" ? 1 : a.localeCompare(b))), [rows]);
  const [uom, setUom] = React.useState<string>(uoms[0] ?? "L");
  React.useEffect(() => { if (!uoms.includes(uom) && uoms[0]) setUom(uoms[0]); }, [uoms, uom]);
  const picker = uoms.length > 1 ? (
    <div className="flex gap-1">{uoms.map((u) => (
      <button key={u} onClick={() => setUom(u)} className={`rounded px-2 py-0.5 text-[11px] font-semibold ${u === uom ? "bg-navy text-white dark:bg-accent dark:text-navy" : "bg-surface-2 text-muted"}`}>{u}</button>
    ))}</div>
  ) : uoms[0] ? <span className="text-[11px] font-semibold text-muted">{uoms[0]}</span> : null;
  return { uom, picker };
}

export function ChartFrame({ title, subtitle, right, children, height = 260 }: { title: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode; height?: number }) {
  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="flex items-start justify-between gap-2 px-4 pt-3">
        <div><h3 className="text-sm font-semibold">{title}</h3>{subtitle && <p className="text-xs text-muted">{subtitle}</p>}</div>
        {right}
      </div>
      <div className="px-2 pb-3 pt-2" style={{ height }}>{children}</div>
    </div>
  );
}

const noData = <div className="flex h-full items-center justify-center"><EmptyState title="Belum ada data" description="Data akan muncul setelah transaksi diposting." /></div>;

export function DailyMovementChart({ rows }: { rows: { operational_date: string; uom: string; receiving: number; issuing: number }[] }) {
  const { uom, picker } = useUomSelector(rows);
  const data = rows.filter((r) => r.uom === uom).map((r) => ({ d: r.operational_date.slice(5), Receiving: Number(r.receiving), Issuing: Number(r.issuing) }));
  const empty = data.every((d) => !d.Receiving && !d.Issuing);
  return (
    <ChartFrame title="Daily Stock Movement" subtitle="Receiving vs Issuing per operational date" right={picker}>
      {empty ? noData : (
        <ResponsiveContainer><BarChart data={data}>{grid}<XAxis dataKey="d" tick={axis} /><YAxis tick={axis} width={56} /><Tooltip {...tip} formatter={(v) => fmtQty(Number(v), uom)} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Receiving" fill={C.blue} radius={[3, 3, 0, 0]} /><Bar dataKey="Issuing" fill={C.orange} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

export function ConsumptionTrendChart({ rows }: { rows: { operational_date: string; uom: string; issuing: number }[] }) {
  const { uom, picker } = useUomSelector(rows);
  const data = rows.filter((r) => r.uom === uom).map((r) => ({ d: r.operational_date.slice(5), Consumption: Number(r.issuing) }));
  return (
    <ChartFrame title="Oil Consumption Trend" subtitle="Issuing (konsumsi akhir) per hari" right={picker}>
      {data.every((d) => !d.Consumption) ? noData : (
        <ResponsiveContainer><AreaChart data={data}>{grid}<XAxis dataKey="d" tick={axis} /><YAxis tick={axis} width={56} /><Tooltip {...tip} formatter={(v) => fmtQty(Number(v), uom)} />
          <Area type="monotone" dataKey="Consumption" stroke={C.orange} fill={C.orange} fillOpacity={0.18} strokeWidth={2} /></AreaChart></ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

export function HorizontalBarChart({ title, subtitle, rows, limit = 10 }: { title: string; subtitle?: string; rows: { name: string; uom: string; qty: number }[]; limit?: number }) {
  const { uom, picker } = useUomSelector(rows);
  const data = rows.filter((r) => r.uom === uom).sort((a, b) => Number(b.qty) - Number(a.qty)).slice(0, limit).map((r) => ({ name: r.name, qty: Number(r.qty) }));
  return (
    <ChartFrame title={title} subtitle={subtitle} right={picker} height={Math.max(220, data.length * 30 + 40)}>
      {data.length === 0 ? noData : (
        <ResponsiveContainer><BarChart data={data} layout="vertical" margin={{ left: 8 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
          <XAxis type="number" tick={axis} /><YAxis type="category" dataKey="name" tick={axis} width={140} /><Tooltip {...tip} formatter={(v) => fmtQty(Number(v), uom)} />
          <Bar dataKey="qty" name="Qty" fill={C.blue} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

export function MonthlyChart({ rows }: { rows: { month: string; uom: string; receiving: number; issuing: number }[] }) {
  const { uom, picker } = useUomSelector(rows);
  const data = rows.filter((r) => r.uom === uom).map((r) => ({ m: r.month, Receiving: Number(r.receiving), Issuing: Number(r.issuing) }));
  return (
    <ChartFrame title="Monthly Receiving vs Issuing" right={picker}>
      {data.length === 0 ? noData : (
        <ResponsiveContainer><LineChart data={data}>{grid}<XAxis dataKey="m" tick={axis} /><YAxis tick={axis} width={56} /><Tooltip {...tip} formatter={(v) => fmtQty(Number(v), uom)} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Line dataKey="Receiving" stroke={C.blue} strokeWidth={2} dot={false} /><Line dataKey="Issuing" stroke={C.orange} strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

export function DonutChart({ title, subtitle, data }: { title: string; subtitle?: string; data: { name: string; value: number; color?: string }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <ChartFrame title={title} subtitle={subtitle}>
      {total === 0 ? noData : (
        <ResponsiveContainer><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2}>
          {data.map((d, i) => <Cell key={d.name} fill={d.color ?? PALETTE[i % PALETTE.length]} />)}</Pie>
          <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} /></PieChart></ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

export function VendorAchievementChart({ rows }: { rows: { vendor_code: string; uom: string | null; fulfillment_rate: number | null; ontime_rate: number | null }[] }) {
  const data = rows.filter((r) => r.uom).map((r) => ({ name: `${r.vendor_code} (${r.uom})`, Fulfillment: r.fulfillment_rate === null ? 0 : Number(r.fulfillment_rate), "On-time": r.ontime_rate === null ? 0 : Number(r.ontime_rate) }));
  return (
    <ChartFrame title="Vendor Supply Achievement" subtitle="% fulfillment & on-time per vendor (UOM terpisah)">
      {data.length === 0 ? noData : (
        <ResponsiveContainer><BarChart data={data}>{grid}<XAxis dataKey="name" tick={axis} /><YAxis tick={axis} domain={[0, 100]} unit="%" width={44} /><Tooltip {...tip} formatter={(v) => `${v}%`} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Fulfillment" fill={C.green} radius={[3, 3, 0, 0]} /><Bar dataKey="On-time" fill={C.blue} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

export function StockTrendChart({ data, uom }: { data: { day: string; closing_qty: number }[]; uom: string }) {
  return (
    <ResponsiveContainer><LineChart data={data.map((d) => ({ d: d.day.slice(5), Stock: Number(d.closing_qty) }))}>{grid}<XAxis dataKey="d" tick={axis} /><YAxis tick={axis} width={56} />
      <Tooltip {...tip} formatter={(v) => fmtQty(Number(v), uom)} /><Line dataKey="Stock" stroke={C.navy} strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
  );
}
