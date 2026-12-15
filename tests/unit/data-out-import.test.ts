import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("@/lib/server/session", () => ({ getSession: async () => ({ isActive: true, can: () => true }) }));
vi.mock("@/lib/server/ogdc-form", () => ({
  loadFormProps: async () => ({
    materials: [
      { id: "m1", pat: "1400000291", description: "OLI TURALIK", vendor: "PPN", satuan: "LITER", cur: 3000 },
      { id: "m2", pat: "1400000088", description: "OLI MEDITRAN", vendor: "PPN", satuan: "LITER", cur: 1000 },
    ],
    vendors: ["PPN"], slocs: ["LS01", "WS TYRE"], fillups: [],
  }),
}));

import { GET } from "@/app/api/import-template/data-out/route";
import { parseDataOutRows, DATA_OUT_COLUMNS } from "@/lib/data-out-import";
import type { ImportMaterial } from "@/lib/data-in-import";

const mats: ImportMaterial[] = [
  { id: "m1", pat: "1400000291", vendor: "PPN", satuan: "LITER", cur: 3000 },
  { id: "m2", pat: "1400000088", vendor: "PPN", satuan: "LITER", cur: 1000 },
];
const r = (row: number, extra: Record<string, unknown>) => ({ row, data: { tanggal: "2026-12-02", shift: "Shift 1", penerima: "Gusti", tujuan: "LS01", ...extra } });

describe("data-out import parser", () => {
  it("columns are unique and only tanggal, pat_number, qty are required", () => {
    const names = DATA_OUT_COLUMNS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    expect(DATA_OUT_COLUMNS.filter((c) => c.required).map((c) => c.name)).toEqual(["tanggal", "pat_number", "qty"]);
  });

  it("groups rows with same tanggal/shift/penerima/tujuan/MR into one transaction and defaults sumber to WH05", async () => {
    const g = await parseDataOutRows([r(2, { pat_number: "1400000291", qty: 1000 }), r(3, { pat_number: "1400000088", qty: 500 }), r(4, { tujuan: "WS TYRE", pat_number: "1400000291", qty: 200 })], mats);
    expect(g).toHaveLength(2);
    expect(g[0].issues).toEqual([]);
    expect(g[0].totalQty).toBe(1500);
    expect(g[0].payload).toMatchObject({ type: "OUT", docKind: "STD", date: "2026-12-02", shift: "Shift 1", sumber: "WH05", tujuan: "LS01", doNumber: "" });
    expect((g[0].payload.lines as unknown[]).length).toBe(2);
    expect(g[1].payload).toMatchObject({ tujuan: "WS TYRE" });
  });

  it("warns (does not block) when estimated running stock is insufficient, in posting order", async () => {
    const g = await parseDataOutRows([r(2, { pat_number: "1400000088", qty: 800 }), r(3, { tujuan: "LS02", pat_number: "1400000088", qty: 800 })], mats);
    expect(g[0].warnings).toEqual([]);
    expect(g[1].issues).toEqual([]);
    expect(g[1].warnings[0]).toContain("1400000088");
    expect(g[1].warnings[0]).toContain("tersedia 200");
    expect(g[1].payload.idempotencyKey).toBeTruthy();
  });

  it("flags missing tanggal, unknown material, bad qty and bad shift as blocking issues", async () => {
    const g = await parseDataOutRows([
      { row: 2, data: { pat_number: "1400000291", qty: 1 } },
      r(3, { tujuan: "A", pat_number: "NOPE", qty: 1 }),
      r(4, { tujuan: "B", pat_number: "1400000291", qty: 0 }),
      r(5, { tujuan: "C", shift: "Shift 9", pat_number: "1400000291", qty: 1 }),
    ], mats);
    expect(g[0].issues.join()).toContain("tanggal wajib");
    expect(g[1].issues.join()).toContain("tidak ditemukan");
    expect(g[2].issues.join()).toContain("qty");
    expect(g[3].issues.join()).toContain("shift");
    expect(g.every((x) => x.payload.idempotencyKey === undefined)).toBe(true);
  });

  it("same content gives the same idempotency key", async () => {
    const a = await parseDataOutRows([r(2, { pat_number: "1400000291", qty: 10 })], mats);
    const b = await parseDataOutRows([r(8, { pat_number: "1400000291", qty: 10 })], mats);
    const c = await parseDataOutRows([r(2, { pat_number: "1400000291", qty: 11 })], mats);
    expect(a[0].payload.idempotencyKey).toBe(b[0].payload.idempotencyKey);
    expect(a[0].payload.idempotencyKey).not.toBe(c[0].payload.idempotencyKey);
  });
});

describe("data-out template", () => {
  it("first sheet matches importer columns and round-trips through the parser", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["template", "master", "petunjuk", "contoh"]);
    const ws = wb.getWorksheet("template")!;
    expect((ws.getRow(1).values as string[]).slice(1)).toEqual(DATA_OUT_COLUMNS.map((c) => c.name));
    expect(wb.getWorksheet("master")!.getRow(2).getCell(8).value).toBe(3000); // stok saat ini
    const put = (row: number, name: string, v: ExcelJS.CellValue) => { ws.getCell(row, DATA_OUT_COLUMNS.findIndex((c) => c.name === name) + 1).value = v; };
    put(2, "tanggal", new Date(Date.UTC(2026, 11, 2))); put(2, "tujuan", "LS01"); put(2, "pat_number", "1400000291"); put(2, "qty", 1000);
    const saved = new ExcelJS.Workbook();
    await saved.xlsx.load(await wb.xlsx.writeBuffer());
    const sws = saved.getWorksheet("template")!;
    const head: string[] = []; sws.getRow(1).eachCell((c, i) => { head[i] = String(c.value ?? ""); });
    const rows: { row: number; data: Record<string, unknown> }[] = [];
    sws.eachRow((row, n) => { if (n === 1) return; const data: Record<string, unknown> = {}; row.eachCell({ includeEmpty: false }, (c, i) => { data[head[i]] = c.value; }); rows.push({ row: n, data }); });
    const g = await parseDataOutRows(rows, mats);
    expect(g).toHaveLength(1);
    expect(g[0].issues).toEqual([]);
    expect(g[0].payload).toMatchObject({ date: "2026-12-02", tujuan: "LS01", sumber: "WH05" });
  });
});
