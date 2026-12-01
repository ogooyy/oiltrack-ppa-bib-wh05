import { cn } from "@/lib/utils";

export function Kpi({ label, value, hint, tone = "default" }: { label: string; value: React.ReactNode; hint?: string; tone?: "default" | "good" | "warn" | "bad" }) {
  return (
    <div className={cn("rounded-lg border border-border bg-surface p-3 border-t-[3px]",
      tone === "good" && "border-t-success", tone === "warn" && "border-t-warning", tone === "bad" && "border-t-danger", tone === "default" && "border-t-accent")}>
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-xl font-bold num">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function SimpleTable({ head, rows, empty = "Tidak ada data", align }: { head: string[]; rows: React.ReactNode[][]; empty?: string; align?: ("l" | "r" | "c")[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-surface-2 text-[11px] uppercase text-muted"><tr>{head.map((h, i) => <th key={i} className={cn("px-3 py-2 font-semibold", align?.[i] === "r" ? "text-right" : align?.[i] === "c" ? "text-center" : "text-left")}>{h}</th>)}</tr></thead>
        <tbody>{rows.length ? rows.map((r, i) => (
          <tr key={i} className="border-b border-border last:border-0">{r.map((c, j) => <td key={j} className={cn("px-3 py-2", align?.[j] === "r" ? "text-right num" : align?.[j] === "c" ? "text-center" : "")}>{c}</td>)}</tr>
        )) : <tr><td colSpan={head.length} className="px-3 py-6 text-center text-muted">{empty}</td></tr>}</tbody>
      </table>
    </div>
  );
}
