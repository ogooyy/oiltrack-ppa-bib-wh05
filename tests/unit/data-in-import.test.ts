import { describe, it, expect } from "vitest";
import { parseDataInRows, normDate, normTime, normQty, DATA_IN_COLUMNS, type ImportMaterial } from "@/lib/data-in-import";

const mats: ImportMaterial[] = [
  { id: "m1", pat: "1400000088", vendor: "PPN", satuan: "LITER" },
  { id: "m2", pat: "1400000274", vendor: "PPN", satuan: "LITER" },
  { id: "m3", pat: "1400000014", vendor: "SEFAS", satuan: "KG" },
];
const vendors = ["PPN", "SEFAS"];
const head = {
  tanggal: "2026-12-15", shift: "Shift 1", vendor: "PPN", jam_penerimaan: "08:30", penerima: "Budi", transportir: "PT Angkut", driver: "Andi",
  no_polisi: "DA 1234 XX", no_po_fillup: "FU-001", no_surat_jalan_do: "DO-1", security: "Rahmat", group_leader: "Joko",
};
const r = (row: number, extra: Record<string, unknown>) => ({ row, data: { ...head, ...extra } });

describe("data-in import parser", () => {
  it("template columns are unique", () => {
    const names = DATA_IN_COLUMNS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("groups rows sharing tanggal+vendor+PO+DO into one transaction", async () => {
    const g = await parseDataInRows([r(2, { pat_number: "1400000088", qty: 200 }), r(3, { pat_number: "1400000274", qty: "100" })], mats, vendors);
    expect(g).toHaveLength(1);
    expect(g[0].issues).toEqual([]);
    expect(g[0].rows).toEqual([2, 3]);
    expect(g[0].totalQty).toBe(300);
    expect(g[0].payload).toMatchObject({ type: "IN", date: "2026-12-15", shift: "Shift 1", vendor: "PPN", receivingTime: "08:30", doNumber: "DO-1", fillupNo: "FU-001" });
    expect((g[0].payload.lines as unknown[]).length).toBe(2);
  });

  it("different DO number makes a separate transaction", async () => {
    const g = await parseDataInRows([r(2, { pat_number: "1400000088", qty: 1 }), r(3, { no_surat_jalan_do: "DO-2", pat_number: "1400000088", qty: 1 })], mats, vendors);
    expect(g).toHaveLength(2);
  });

  it("same content gives the same idempotency key (re-upload is safe)", async () => {
    const a = await parseDataInRows([r(2, { pat_number: "1400000088", qty: 200 })], mats, vendors);
    const b = await parseDataInRows([r(9, { pat_number: "1400000088", qty: 200 })], mats, vendors);
    const c = await parseDataInRows([r(2, { pat_number: "1400000088", qty: 201 })], mats, vendors);
    expect(a[0].payload.idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a[0].payload.idempotencyKey).toBe(b[0].payload.idempotencyKey);
    expect(a[0].payload.idempotencyKey).not.toBe(c[0].payload.idempotencyKey);
  });

  it("flags missing required columns, unknown material/vendor/shift, bad qty, vendor mismatch", async () => {
    const g = await parseDataInRows([
      r(2, { pat_number: "NOPE", qty: 5 }),
      r(3, { no_surat_jalan_do: "DO-3", pat_number: "1400000014", qty: 5 }), // material SEFAS, header PPN
      r(4, { no_surat_jalan_do: "DO-4", pat_number: "1400000088", qty: 0 }),
      r(5, { no_surat_jalan_do: "DO-5", vendor: "XXX", shift: "Shift 9", driver: "", pat_number: "1400000088", qty: 1 }),
    ], mats, vendors);
    const msgs = g.map((x) => x.issues.join(" | "));
    expect(msgs[0]).toContain("tidak ditemukan");
    expect(msgs[1]).toContain("milik vendor SEFAS");
    expect(msgs[2]).toContain("qty");
    expect(msgs[3]).toContain("vendor \"XXX\" tidak ada");
    expect(msgs[3]).toContain("shift");
    expect(msgs[3]).toContain("driver wajib diisi");
    expect(g.every((x) => x.payload.idempotencyKey === undefined)).toBe(true);
  });

  it("flags inconsistent header fields inside one transaction", async () => {
    const g = await parseDataInRows([r(2, { pat_number: "1400000088", qty: 1 }), r(3, { driver: "Budi Lain", pat_number: "1400000274", qty: 1 })], mats, vendors);
    expect(g[0].issues.join(" ")).toContain("driver");
  });

  it("allows different remarks per row within one transaction (first non-empty wins)", async () => {
    const g = await parseDataInRows([r(2, { pat_number: "1400000088", qty: 1, remarks: "catatan A" }), r(3, { pat_number: "1400000274", qty: 1, remarks: "catatan B" })], mats, vendors);
    expect(g).toHaveLength(1);
    expect(g[0].issues).toEqual([]);
    expect(g[0].payload.remarks).toBe("catatan A");
  });

  it("skips fully blank rows and accepts header aliases", async () => {
    const g = await parseDataInRows([
      { row: 2, data: {} },
      { row: 3, data: { "Tanggal Penerimaan": "15/12/2026", SHIFT: "non shift", Vendor: "ppn", "Jam": "8.30", Penerima: "B", Transportir: "T", Driver: "D", "No Polisi": "DA1", "No PO": "po-1", "No DO": "d1", Security: "S", "Group Leader": "G", "PAT Number": "1400000088", Qty: "1.250,5" } },
    ], mats, vendors);
    expect(g).toHaveLength(1);
    expect(g[0].issues).toEqual([]);
    expect(g[0].payload).toMatchObject({ date: "2026-12-15", shift: "Non Shift", vendor: "PPN", receivingTime: "08:30", fillupNo: "PO-1" });
    expect((g[0].payload.lines as { qty: number }[])[0].qty).toBe(1250.5);
  });

  it("normalises dates, times and quantities", () => {
    expect(normDate("2026-12-15T00:00:00.000Z")).toBe("2026-12-15");
    expect(normDate("5/1/2026")).toBe("2026-01-05");
    expect(normDate("2026-02-30")).toBeNull();
    expect(normTime("1899-12-30T08:05:00.000Z")).toBe("08:05");
    expect(normTime("0.5")).toBe("12:00");
    expect(normTime("25:00")).toBeNull();
    expect(normQty("1.250,5")).toBe(1250.5);
    expect(normQty("12,5")).toBe(12.5);
    expect(normQty("abc")).toBeNaN();
  });
});
