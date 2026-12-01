import { describe, expect, it } from "vitest";
import { buildBaHtml, buildDnHtml, buildMrHtml } from "../../src/lib/print/templates";

describe("template cetak PPA", () => {
  it("Material Request memuat kop, No MR, baris, dan escape HTML", () => {
    const h = buildMrHtml({ trxNo: "OUT-1", date: "2026-12-01", shift: "Shift 1", penerima: "<b>Andik</b>", tujuan: "LS01", doNumber: "", createdAt: "2026-12-01T00:30:00Z",
      lines: [{ pat: "1400000088", description: "OLI MEDITRAN", qty: 1000, satuan: "LITER", noLambung: "KKJ1", vendor: "PPN" }] });
    expect(h).toContain("MATERIAL REQUEST"); expect(h).toContain("PT PUTRA PERKASA ABADI"); expect(h).toContain("MR-20261201-083000");
    expect(h).toContain("01-12-2026"); expect(h).toContain("&lt;b&gt;Andik"); expect(h).not.toContain("<b>Andik");
  });
  it("Berita Acara: hari, form code, ringkasan diterima", () => {
    const h = buildBaHtml({ trxNo: "IN-1", date: "2026-12-01", receivingTime: "08:30", vendor: "SEFAS", driver: "BUDI", fillupNo: "FU/1", doNumber: "DO1", penerima: "Crew",
      security: "SEC", groupLeader: "GL", lines: [{ pat: "P1", description: "Grease", qty: 180, satuan: "KG" }, { pat: "P2", description: "Grease 2", qty: 20, satuan: "KG" }] });
    expect(h).toContain("PPA-BIB-F-FLO-27"); expect(h).toContain("SELASA"); expect(h).toContain("200 KG / 2 JENIS BARANG"); expect(h).toContain("08:30");
  });
  it("Delivery Note: paging 16 baris & total", () => {
    const items = Array.from({ length: 17 }, (_, i) => ({ code: `KKJ${i}`, qty: 1 }));
    const h = buildDnHtml({ ibcNo: "IBC-1", date: "2026-12-01", tujuan: "PPN", items });
    expect(h.match(/class="sheet"/g)?.length).toBe(2); expect(h).toContain("01-Dec-26"); expect(h).toContain("DELIVERY NOTE");
  });
});
