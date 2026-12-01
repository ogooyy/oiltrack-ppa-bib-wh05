import type { Metadata } from "next";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { str } from "@/lib/server/params";
import { PageHeader, Card, CardHeader, ErrorState, Badge } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { ExportMenu } from "@/components/export-menu";
import { VendorAchievementChart } from "@/components/charts";
import { fmtQty } from "@/lib/utils";

export const metadata: Metadata = { title: "Vendor Performance" };

interface VP { vendor_id: string; vendor_code: string; vendor_name: string; total_fillup: number; uom: string | null; requested_qty: number; received_qty: number; outstanding_qty: number; rejected_qty: number; fulfillment_rate: number | null; due_lines: number; ontime_lines: number; ontime_rate: number | null; avg_lead_time_days: number | null; overdue_lines: number; partial_deliveries: number; container_outstanding: number }

export default async function VendorPerfPage({ searchParams }: PageProps<"/supply/vendor-performance">) {
  await requireSession();
  const sp = await searchParams;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(str(sp, "from")) ? str(sp, "from") : null;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(str(sp, "to")) ? str(sp, "to") : null;
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("get_vendor_performance", { p_from: from, p_to: to });
  if (error) return <ErrorState message={error.message} />;
  const rows = (data ?? []) as VP[];
  const vendors = [...new Map(rows.map((r) => [r.vendor_id, r])).values()];
  return (
    <div className="space-y-4">
      <PageHeader title="Vendor Performance" description="Hanya data aktual. Fill Up line yang dibatalkan penuh tidak masuk denominator. Kuantitas dipisah per UOM." actions={<Suspense><ExportMenu report="vendor-performance" /></Suspense>} />
      <Suspense><FilterBar defaults={{ from: from ?? "", to: to ?? "" }} /></Suspense>
      <Card className="p-4 text-xs text-muted">
        <b className="text-foreground">Metode:</b> Supply Fulfillment Rate = Accepted Received ÷ Approved Net Requested × 100%. On-Time Delivery Rate = jumlah Fill Up line terpenuhi penuh ≤ due date ÷ jumlah line yang sudah jatuh tempo × 100%. Lead time = rata-rata hari dari approval sampai line terpenuhi penuh. Ranking tidak digabung antar UOM.
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {vendors.map((v) => {
          const lines = rows.filter((r) => r.vendor_id === v.vendor_id && r.uom);
          return (
            <Card key={v.vendor_id} className="p-4">
              <div className="flex items-center justify-between"><div className="font-semibold">{v.vendor_code}</div><Badge tone={v.container_outstanding ? "warning" : "neutral"}>{v.container_outstanding} container</Badge></div>
              <div className="text-xs text-muted">{v.vendor_name}</div>
              {lines.length === 0 ? <p className="mt-3 text-xs text-muted">Belum ada Fill Up approved.</p> : lines.map((l) => (
                <div key={l.uom} className="mt-3 grid grid-cols-2 gap-1 text-xs">
                  <span className="text-muted">Fulfillment ({l.uom})</span><span className="text-right font-semibold">{l.fulfillment_rate ?? "—"}%</span>
                  <span className="text-muted">On-time</span><span className="text-right font-semibold">{l.ontime_rate === null ? "N/A" : `${l.ontime_rate}%`}</span>
                  <span className="text-muted">Outstanding</span><span className="text-right">{fmtQty(l.outstanding_qty, l.uom)}</span>
                  <span className="text-muted">Overdue lines</span><span className={`text-right ${l.overdue_lines ? "font-semibold text-danger" : ""}`}>{l.overdue_lines}</span>
                </div>
              ))}
            </Card>
          );
        })}
      </div>
      <VendorAchievementChart rows={rows as never} />
      <Card>
        <CardHeader title="Scorecard detail" />
        <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm">
          <thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr>{["Vendor", "UOM", "Total FU", "Requested", "Received", "Outstanding", "Rejected", "Fulfill %", "On-time %", "Lead time (d)", "Overdue", "Partial"].map((h, i) => <th key={h} className={`whitespace-nowrap px-3 py-2 font-semibold ${i > 1 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.filter((r) => r.uom).map((r) => (
            <tr key={r.vendor_id + r.uom} className="border-b border-border"><td className="px-3 py-2 font-medium">{r.vendor_code}</td><td className="px-3 py-2">{r.uom}</td>
              {[r.total_fillup, fmtQty(r.requested_qty), fmtQty(r.received_qty), fmtQty(r.outstanding_qty), fmtQty(r.rejected_qty), r.fulfillment_rate ?? "—", r.ontime_rate ?? "N/A", r.avg_lead_time_days ?? "—", r.overdue_lines, r.partial_deliveries].map((v, i) => <td key={i} className="px-3 py-2 text-right num">{String(v)}</td>)}</tr>
          ))}</tbody></table></div>
      </Card>
    </div>
  );
}
