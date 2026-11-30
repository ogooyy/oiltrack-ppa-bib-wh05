import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const APP_TZ = "Asia/Makassar";

const numFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
export function fmtQty(v: number | string | null | undefined, uom?: string | null) {
  if (v === null || v === undefined || v === "") return "—";
  const n = typeof v === "string" ? Number(v) : v;
  if (!Number.isFinite(n)) return "—";
  return uom ? `${numFmt.format(n)} ${uom}` : numFmt.format(n);
}

export function fmtDateTime(v: string | Date | null | undefined) {
  if (!v) return "—";
  return new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, dateStyle: "medium", timeStyle: "short" }).format(new Date(v));
}

export function fmtDate(v: string | Date | null | undefined) {
  if (!v) return "—";
  const d = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+08:00`) : new Date(v);
  return new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, dateStyle: "medium" }).format(d);
}

/** YYYY-MM-DD in WITA */
export function todayWita(offsetDays = 0) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ }).format(new Date(Date.now() + offsetDays * 86400000));
}

/** Turn "CODE: message" database errors into readable text. */
export function friendlyError(err: unknown): string {
  const msg = typeof err === "string" ? err : (err as { message?: string })?.message ?? "Terjadi kesalahan";
  const m = msg.match(/^([A-Z_]+):\s*(.*)$/s);
  return m ? m[2] : msg;
}

export function errorCode(err: unknown): string | null {
  const msg = typeof err === "string" ? err : (err as { message?: string })?.message ?? "";
  return msg.match(/^([A-Z_]+):/)?.[1] ?? null;
}

export const STATUS_LABEL: Record<string, string> = {
  OUT_OF_STOCK: "Out of Stock", CRITICAL: "Critical", LOW_STOCK: "Low Stock", NORMAL: "Normal", OVERSTOCK: "Overstock",
};
