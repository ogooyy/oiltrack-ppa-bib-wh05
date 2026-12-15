import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { buildOpnameSheetHtml, buildOpnameResultHtml } from "@/lib/print/templates";
import { filterOpname, scopeText, parseScope, scopeQuery, type OpnameMat } from "@/lib/opname";

const mats: OpnameMat[] = [
  { id: "1", pat: "1400000088", description: "OLI MEDITRAN SX PLUS 15W-40 CI4 (IBC)", vendor: "PPN", oil_type: "CONSIGNMENT", category: "Oli Mesin", kemasan: "IBC @1000", satuan: "LITER", cur: 6000 },
  { id: "2", pat: "1400000014", description: "GREASE EP2 GADUS S2 V220_2 (DRUM)", vendor: "SEFAS", oil_type: "STOCK PPA", category: "Grease", kemasan: "DRUM @180", satuan: "KG", cur: 3060 },
  { id: "3", pat: "1400000274", description: "OLI RORED HDA MIN 85W-140 GL-5 (DRUM)", vendor: "PPN", oil_type: "CONSIGNMENT", category: "Oli Gear / Axle", kemasan: "DRUM @209", satuan: "LITER", cur: 0 },
];

describe("stock opname", () => {
  it("filters scope and round-trips the query string", () => {
    const s = { vendor: "PPN", nonzero: true };
    expect(filterOpname(mats, s).map((m) => m.id)).toEqual(["1"]);
    expect(scopeText(s)).toContain("Vendor PPN");
    const back = parseScope(new URLSearchParams(scopeQuery({ ...s, sys: true, date: "2026-12-15" })));
    expect(back).toMatchObject({ vendor: "PPN", nonzero: true, sys: true, date: "2026-12-15" });
  });
  it("per-material scope keeps exactly the picked materials in pick order", () => {
    expect(filterOpname(mats, { ids: ["3", "1"] }).map((m) => m.id)).toEqual(["3", "1"]);
    expect(filterOpname(mats, { ids: ["3", "x"], vendor: "SEFAS" }).map((m) => m.id)).toEqual(["3"]);
    expect(scopeText({ ids: ["3", "1"] })).toBe("2 material dipilih");
    expect(parseScope(new URLSearchParams(scopeQuery({ ids: ["3", "1"] }))).ids).toEqual(["3", "1"]);
  });
  it("renders the count sheet and the result report", () => {
    const rows = mats.map((m) => ({ pat: m.pat, description: m.description, vendor: m.vendor, kemasan: m.kemasan, satuan: m.satuan, system: m.cur }));
    const sheet = buildOpnameSheetHtml({ rows, showSystem: true, scope: "Semua vendor", date: "2026-12-15", shift: "Shift 1" });
    expect(sheet).toContain("LEMBAR STOCK OPNAME");
    expect(sheet).toContain("1400000088");
    expect(buildOpnameSheetHtml({ rows, showSystem: false, scope: "x" })).not.toContain("STOK SISTEM");
    const res = buildOpnameResultHtml({ opnameNo: "SO-WH05-2612-0001", countedAt: "2026-12-15T06:00:00Z", status: "SUBMITTED", pic: "Crew",
      rows: rows.map((r, i) => ({ ...r, physical: (r.system ?? 0) - i * 10, variance: -i * 10, reason: i ? "Bocor" : null })) });
    expect(res).toContain("BERITA ACARA STOCK OPNAME");
    if (process.env.OPNAME_PREVIEW) { fs.writeFileSync("/tmp/opn/sheet.html", sheet); fs.writeFileSync("/tmp/opn/result.html", res); }
  });
});
