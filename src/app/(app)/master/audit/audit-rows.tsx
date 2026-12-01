"use client";

import * as React from "react";
import { Drawer } from "@/components/ui/overlays";
import { Badge } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/utils";

interface Log { id: number; occurred_at: string; user_id: string | null; action: string; module: string; record_id: string | null; old_value: Record<string, unknown> | null; new_value: Record<string, unknown> | null; reason: string | null }

function diff(o: Record<string, unknown> | null, n: Record<string, unknown> | null) {
  const keys = [...new Set([...Object.keys(o ?? {}), ...Object.keys(n ?? {})])].filter((k) => !["updated_at"].includes(k));
  return keys.filter((k) => JSON.stringify(o?.[k]) !== JSON.stringify(n?.[k])).map((k) => ({ k, o: o?.[k], n: n?.[k] }));
}

export function AuditRows({ rows, names }: { rows: Log[]; names: Record<string, string> }) {
  const [sel, setSel] = React.useState<Log | null>(null);
  return (
    <>
      <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm">
        <thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr>{["Waktu", "User", "Aksi", "Modul", "Record", "Alasan"].map((h) => <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} onClick={() => setSel(r)} className="cursor-pointer border-b border-border hover:bg-surface-2/70">
            <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{fmtDateTime(r.occurred_at)}</td>
            <td className="px-3 py-2">{r.user_id ? names[r.user_id] ?? r.user_id.slice(0, 8) : <span className="text-muted">system</span>}</td>
            <td className="px-3 py-2"><Badge tone={r.action === "DELETE" || r.action === "REVERSE" ? "danger" : r.action === "INSERT" || r.action === "POST" ? "success" : "info"}>{r.action}</Badge></td>
            <td className="px-3 py-2 font-mono text-xs">{r.module}</td><td className="px-3 py-2 font-mono text-xs">{r.record_id?.slice(0, 13)}</td>
            <td className="max-w-64 truncate px-3 py-2 text-xs">{r.reason}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <Drawer open={!!sel} onOpenChange={(o) => !o && setSel(null)} title={`${sel?.action} · ${sel?.module}`} description={sel ? `${fmtDateTime(sel.occurred_at)} · ${sel.record_id}` : undefined}>
        {sel && (
          <div className="space-y-3 text-xs">
            {sel.reason && <p className="text-sm"><b>Alasan:</b> {sel.reason}</p>}
            <table className="w-full"><thead className="text-muted"><tr><th className="py-1 text-left">Field</th><th className="text-left">Sebelum</th><th className="text-left">Sesudah</th></tr></thead>
              <tbody>{diff(sel.old_value, sel.new_value).map((d) => (
                <tr key={d.k} className="border-t border-border align-top"><td className="py-1 pr-2 font-mono">{d.k}</td>
                  <td className="pr-2 text-danger break-all">{d.o === undefined ? "" : JSON.stringify(d.o)}</td><td className="text-success break-all">{d.n === undefined ? "" : JSON.stringify(d.n)}</td></tr>
              ))}</tbody></table>
          </div>
        )}
      </Drawer>
    </>
  );
}
