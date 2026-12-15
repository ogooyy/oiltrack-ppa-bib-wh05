import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("@/lib/server/session", () => ({ getSession: async () => ({ isActive: true, can: () => true }) }));
vi.mock("@/lib/server/ogdc-form", () => ({
  loadFormProps: async () => ({
    materials: [
      { id: "m1", pat: "1400000088", description: "OLI A", vendor: "PPN", satuan: "LITER", cur: 0 },
      { id: "m2", pat: "1400000014", description: "GREASE B", vendor: "SEFAS", satuan: "KG", cur: 0 },
    ],
    vendors: ["PPN", "SEFAS"], slocs: [], fillups: [],
  }),
}));

import { GET } from "@/app/api/import-template/data-in/route";
import { DATA_IN_COLUMNS, parseDataInRows } from "@/lib/data-in-import";

describe("data-in template", () => {
  it("builds a workbook whose first sheet matches the importer and round-trips real Excel cell types", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["template", "master", "petunjuk", "contoh"]);
    const ws = wb.getWorksheet("template")!;
    expect((ws.getRow(1).values as string[]).slice(1)).toEqual(DATA_IN_COLUMNS.map((c) => c.name));
    // baris data hanya diberi dropdown/format, isinya kosong (parser harus melewatinya)
    let filled = 0; ws.eachRow((row, n) => { if (n > 1) row.eachCell({ includeEmpty: false }, () => { filled++; }); });
    expect(filled).toBe(0);
    expect(ws.getCell(2, DATA_IN_COLUMNS.findIndex((c) => c.name === "shift") + 1).dataValidation?.type).toBe("list");
    expect(wb.getWorksheet("master")!.getRow(2).getCell(1).value).toBe("PPN");

    // isi satu transaksi memakai tipe sel asli Excel (Date untuk tanggal & jam)
    const put = (row: number, name: string, v: ExcelJS.CellValue) => { ws.getCell(row, DATA_IN_COLUMNS.findIndex((c) => c.name === name) + 1).value = v; };
    for (const row of [2, 3]) {
      put(row, "tanggal", new Date(Date.UTC(2026, 11, 15)));
      put(row, "shift", "Shift 2"); put(row, "vendor", "PPN");
      put(row, "jam_penerimaan", new Date(Date.UTC(1899, 11, 30, 14, 5)));
      for (const [k, v] of Object.entries({ penerima: "Budi", transportir: "PT A", driver: "Andi", no_polisi: "DA 1 X", no_po_fillup: "FU-9", no_surat_jalan_do: "DO-9", security: "R", group_leader: "J" })) put(row, k, v);
    }
    put(2, "pat_number", "1400000088"); put(2, "qty", 150.5);
    put(3, "pat_number", "1400000088"); put(3, "qty", 50);

    const saved = new ExcelJS.Workbook();
    await saved.xlsx.load(await wb.xlsx.writeBuffer());
    const sws = saved.getWorksheet("template")!;
    const head: string[] = []; sws.getRow(1).eachCell((c, i) => { head[i] = String(c.value ?? ""); });
    const rows: { row: number; data: Record<string, unknown> }[] = [];
    sws.eachRow((row, n) => { if (n === 1) return; const data: Record<string, unknown> = {}; row.eachCell({ includeEmpty: false }, (c, i) => { data[head[i]] = c.value; }); rows.push({ row: n, data }); });

    const g = await parseDataInRows(rows, [{ id: "m1", pat: "1400000088", vendor: "PPN", satuan: "LITER" }], ["PPN", "SEFAS"]);
    expect(g).toHaveLength(1);
    expect(g[0].issues).toEqual([]);
    expect(g[0].totalQty).toBe(200.5);
    expect(g[0].payload).toMatchObject({ date: "2026-12-15", shift: "Shift 2", receivingTime: "14:05", vendor: "PPN" });
  });
});
