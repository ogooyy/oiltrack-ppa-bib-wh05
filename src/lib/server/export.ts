import "server-only";
import ExcelJS from "exceljs";
import type { ReportColumn } from "./reports";
import { APP_TZ } from "@/lib/utils";

const NAVY = "FF102C46";
const fmtDT = (v: unknown) => (v ? new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, dateStyle: "short", timeStyle: "short" }).format(new Date(String(v))) : "");
const fmtD = (v: unknown) => (v ? String(v).slice(0, 10) : "");

function cellValue(c: ReportColumn, v: unknown) {
  if (v === null || v === undefined) return "";
  switch (c.type) {
    case "qty": case "pct": case "int": return v === "" ? "" : Number(v);
    case "datetime": return fmtDT(v);
    case "date": return fmtD(v);
    case "status": return String(v).replaceAll("_", " ");
    default: return typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}

export function uomTotals(rows: Record<string, unknown>[], sumCols: string[] | undefined) {
  if (!sumCols?.length) return [];
  const map = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const u = String(r.uom ?? "-");
    const t = map.get(u) ?? {};
    for (const k of sumCols) t[k] = (t[k] ?? 0) + Number(r[k] ?? 0);
    map.set(u, t);
  }
  return [...map.entries()].map(([uom, t]) => ({ uom, ...t }) as Record<string, unknown>);
}

export async function toXlsx(title: string, subtitle: string, columns: ReportColumn[], rows: Record<string, unknown>[], sumCols?: string[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "OILTRACK"; wb.created = new Date();
  const ws = wb.addWorksheet(title.slice(0, 31), { views: [{ state: "frozen", ySplit: 4 }] });
  ws.mergeCells(1, 1, 1, columns.length);
  ws.getCell(1, 1).value = `OILTRACK — ${title}`;
  ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.mergeCells(2, 1, 2, columns.length);
  ws.getCell(2, 1).value = subtitle;
  ws.getCell(2, 1).font = { size: 10, color: { argb: "FF64748B" } };
  const header = ws.getRow(4);
  columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.label;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle", horizontal: c.type === "qty" || c.type === "pct" || c.type === "int" ? "right" : "left" };
  });
  header.height = 20;
  rows.forEach((r, ri) => {
    const row = ws.getRow(5 + ri);
    columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.value = cellValue(c, r[c.key]) as ExcelJS.CellValue;
      if (c.type === "qty") cell.numFmt = "#,##0.###";
      if (c.type === "pct") cell.numFmt = '0.0"%"';
      if (c.type === "int") cell.numFmt = "0";
      const s = String(r[c.key] ?? "");
      if (c.type === "status" || c.key === "is_overdue") {
        const bad = ["OUT_OF_STOCK", "CRITICAL", "OVERDUE", "FAILED", "DAMAGED", "MISSING"].includes(s);
        const warn = ["LOW_STOCK", "PARTIAL_RECEIVED", "PENDING_APPROVAL", "IN_TRANSIT"].includes(s);
        if (bad || warn) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bad ? "FFFEE2E2" : "FFFEF3C7" } };
          cell.font = { bold: true, color: { argb: bad ? "FF991B1B" : "FF92400E" } };
        }
      }
    });
  });
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + Math.max(rows.length, 1), column: columns.length } };
  columns.forEach((c, i) => {
    const longest = Math.max(c.label.length, ...rows.slice(0, 500).map((r) => String(cellValue(c, r[c.key]) ?? "").length));
    ws.getColumn(i + 1).width = Math.min(Math.max(c.width ?? 0, longest + 2, 8), 60);
  });
  const totals = uomTotals(rows, sumCols);
  if (totals.length) {
    let r = 6 + rows.length;
    ws.getCell(r, 1).value = "Summary per UOM";
    ws.getCell(r, 1).font = { bold: true, color: { argb: NAVY } };
    for (const t of totals) {
      r++;
      ws.getCell(r, 1).value = String(t.uom);
      ws.getCell(r, 1).font = { bold: true };
      for (const k of sumCols!) {
        const ci = columns.findIndex((c) => c.key === k);
        if (ci >= 0) { const cell = ws.getCell(r, ci + 1); cell.value = (t as unknown as Record<string, number>)[k]; cell.numFmt = "#,##0.###"; cell.font = { bold: true }; }
      }
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toCsv(columns: ReportColumn[], rows: Record<string, unknown>[]) {
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  const lines = [columns.map((c) => esc(c.label)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => esc(cellValue(c, r[c.key]))).join(","));
  return "﻿" + lines.join("\r\n");
}
