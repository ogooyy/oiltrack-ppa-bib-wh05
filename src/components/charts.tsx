"use client";

import * as React from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, LineChart, Line, PieChart, Pie, Cell, AreaChart, Area,
} from "recharts";
import { fmtQty } from "@/lib/utils";
import { EmptyState } from "@/components/ui/primitives";

export const C = { navy: "#8A8478", blue: "#6F6A60", orange: "#E8590C", green: "#2F7A4B", red: "#C2341F", amber: "#B7791F", slate: "#B5B0A5", teal: "#3E7C82" };
const PALETTE = [C.blue, C.orange, C.green, C.teal, C.amber, C.navy, C.red, C.slate];

const axis = { fontSize: 10.5, fill: "var(--muted)", fontFamily: "var(--font-mono)" };
const grid = <CartesianGrid stroke="var(--border)" vertical={false} />;
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--rule)", borderRadius: 3, fontSize: 12, boxShadow: "none" }, labelStyle: { color: "var(--foreground)", fontWeight: 600 } };

function useUomSelector<T extends { uom: string }>(rows: T[]) {
  const uoms = React.useMemo(() => [...new Set(rows.map((r) => r.uom))].sort((a, b) => (a === "L" ? -1 : b === "L" ? 1 : a.localeCompare(b))), [rows]);
  const [uom, setUom] = React.useState<string>(uoms[0] ?? "L");
  React.useEffect(() => { if (!uoms.includes(uom) && uoms[0]) setUom(uoms[0]); }, [uoms, uom]);
  const picker = uoms.length > 1 ? (
    <div className="flex gap-1">{uoms.map((u) => (
      <button key={u} onClick={() => setUom(u)} aria-pressed={u === uom} className={`mono cursor-pointer rounded-sm border px-2 py-0.5 text-[10.5px] font-medium uppercase ${u === uom ? "border-navy bg-navy text-white dark:border-accent dark:bg-accent dark:text-navy" : "border-rule text-muted hover:text-foreground"}`}>{u}</button>
    ))}</div>
  ) : uoms[0] ? <span className="eyebrow whitespace-nowrap rounded-sm border border-rule px-2 py-0.5 text-muted">Satuan {uoms[0]}</span> : null;
  return { uom, picker };
}

export function ChartFrame({ title, subtitle, right, children, height = 260 }: { title: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode; height?: number }) {
  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
        <div><h3 className="flex items-center gap-2 text-[14px] font-semibold"><span aria-hidden className="size-1.5 shrink-0 bg-accent" />{title}</h3>{subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}</div>
        {right}
      </div>
      <div className="px-2 pb-3 pt-3" style={{ height }}>{children}</div>
    </div>
  );
}

const noData = <div className="flex h-full items-center justify-center"><EmptyState title="Belum ada data" description="Data akan muncul setelah transaksi diposting." /></div>;

export function DailyMovementChart({ rows }: { rows: { operational_date: string; uom: string; receiving: number; issuing: number }[] }) {
  const { uom, picker } = useUomSelector(rows);
  const data = rows.filter((r) => r.uom === uom).map((r) => ({ d: r.operational_date.slice(5), Receiving: Number(r.receiving), Issuing: Number(r.issuing) }));
  const empty = data.every((d) => !d.Receiving && !d.Issuing);
  return (
    <ChartFrame title="Pergerakan Stok Harian" subtitle="Masuk (IN) dan keluar (OUT) per tanggal operasional" right={picker}>
      {empty ? noData : (
        <ResponsiveContainer><BarChart data={data}>{grid}<XAxis dataKey="d" tick={axis} /><YAxis tick={axis} width={56} /><Tooltip {...tip} formatter={(v) => fmtQty(Number(v), uom)} /><Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-mono)" }} />
          <Bar dataKey="Receiving" name="IN" fill={C.blue} radius={[1, 1, 0, 0]} /><Bar dataKey="Issuing" name="OUT" fill={C.orange} radius={[1, 1, 0, 0]} /></BarChart></ResponsiveContainer>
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
          <Bar dataKey="qty" name="Qty" fill={C.blue} radius={[0, 1, 1, 0]} /></BarChart></ResponsiveContainer>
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
        <ResponsiveContainer><LineChart data={data}>{grid}<XAxis dataKey="m" tick={axis} /><YAxis tick={axis} width={56} /><Tooltip {...tip} formatter={(v) => fmtQty(Number(v), uom)} /><Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-mono)" }} />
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
          <Tooltip {...tip} /><Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-mono)" }} /></PieChart></ResponsiveContainer>
      )}
    </ChartFrame>
  );
}

export function VendorAchievementChart({ rows }: { rows: { vendor_code: string; uom: string | null; fulfillment_rate: number | null; ontime_rate: number | null }[] }) {
  const data = rows.filter((r) => r.uom).map((r) => ({ name: `${r.vendor_code} (${r.uom})`, Fulfillment: r.fulfillment_rate === null ? 0 : Number(r.fulfillment_rate), "On-time": r.ontime_rate === null ? 0 : Number(r.ontime_rate) }));
  return (
    <ChartFrame title="Vendor Supply Achievement" subtitle="% fulfillment & on-time per vendor (UOM terpisah)">
      {data.length === 0 ? noData : (
        <ResponsiveContainer><BarChart data={data}>{grid}<XAxis dataKey="name" tick={axis} /><YAxis tick={axis} domain={[0, 100]} unit="%" width={44} /><Tooltip {...tip} formatter={(v) => `${v}%`} /><Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-mono)" }} />
          <Bar dataKey="Fulfillment" fill={C.green} radius={[1, 1, 0, 0]} /><Bar dataKey="On-time" fill={C.blue} radius={[1, 1, 0, 0]} /></BarChart></ResponsiveContainer>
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
