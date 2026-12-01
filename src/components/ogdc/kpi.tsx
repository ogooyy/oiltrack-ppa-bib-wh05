import { cn } from "@/lib/utils";

const TONE_MARK = { default: "bg-foreground/25", good: "bg-success", warn: "bg-warning", bad: "bg-danger" } as const;

export function Kpi({ label, value, hint, tone = "default" }: { label: string; value: React.ReactNode; hint?: string; tone?: "default" | "good" | "warn" | "bad" }) {
  return (
    <div className="relative rounded-lg border border-border bg-surface px-3.5 pb-3 pt-2.5">
      <div className="flex items-start justify-between gap-2">
        <span className="eyebrow line-clamp-2 leading-snug text-muted">{label}</span>
        <span aria-hidden className={cn("mt-1 size-1.5 shrink-0", TONE_MARK[tone])} />
      </div>
      <div className={cn("mt-2 text-[24px] font-semibold leading-none num", tone === "bad" && "text-danger")}>{value}</div>
      {hint && <div className="mt-1.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function SimpleTable({ head, rows, empty = "Tidak ada data", align }: { head: string[]; rows: React.ReactNode[][]; empty?: string; align?: ("l" | "r" | "c")[] }) {
  return (
    <div className="overflow-x-auto scroll-thin">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-rule">{head.map((h, i) => <th key={i} className={cn("eyebrow whitespace-nowrap px-3 py-2 font-medium text-muted", align?.[i] === "r" ? "text-right" : align?.[i] === "c" ? "text-center" : "text-left")}>{h}</th>)}</tr></thead>
        <tbody>{rows.length ? rows.map((r, i) => (
          <tr key={i} className="border-b border-border transition-colors last:border-0 hover:bg-surface-2">{r.map((c, j) => <td key={j} className={cn("px-3 py-2", align?.[j] === "r" ? "text-right num" : align?.[j] === "c" ? "text-center" : "")}>{c}</td>)}</tr>
        )) : <tr><td colSpan={head.length} className="px-3 py-8 text-center text-muted">{empty}</td></tr>}</tbody>
      </table>
    </div>
  );
}
