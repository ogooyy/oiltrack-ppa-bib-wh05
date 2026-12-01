"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { importRowsAction } from "@/app/(app)/ogdc-actions";

type Kind = "material" | "sloc" | "vendor" | "plan";
const norm = (k: string) => k.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Ambil nilai kolom berdasarkan beberapa alias header (seperti import OGDC). */
function pick(row: Record<string, unknown>, aliases: string[]) {
  const m = new Map(Object.entries(row).map(([k, v]) => [norm(k), v]));
  for (const a of aliases) { const v = m.get(norm(a)); if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim(); }
  return "";
}

const MAPPERS: Record<Kind, (r: Record<string, unknown>) => Record<string, unknown> | null> = {
  material: (r) => {
    const pat = pick(r, ["PAT_NUMBER", "PAT NUMBER", "PART NUMBER", "MATERIAL"]); const desc = pick(r, ["MATERIAL_DESCRIPTION", "DESCRIPTION", "DESKRIPSI", "NAMA MATERIAL"]);
    if (!pat && !desc) return null;
    const cur = pick(r, ["CURRENT_STOCK", "CURRENT STOCK", "STOK SAAT INI", "STO"]);
    return { patNumber: pat, description: desc, oilType: pick(r, ["OIL_TYPE", "TIPE OLI"]) || "CONSIGNMENT", vendor: pick(r, ["VENDOR", "VENDOR NAME"]),
      packageQty: pick(r, ["PACKAGE_QTY", "ISI KEMASAN", "QTY/COLI"]), uom: pick(r, ["UOM", "KEMASAN"]), satuan: pick(r, ["SATUAN"]) || "LITER",
      minStock: pick(r, ["MIN_STOCK", "MIN STOCK"]), ...(cur ? { currentStock: cur.replace(/\./g, "").replace(",", ".") } : {}), status: pick(r, ["STATUS"]) || "Active" };
  },
  sloc: (r) => { const n = pick(r, ["NAMA_SLOC", "NAMA SLOC", "SLOC"]); return n ? { name: n, keterangan: pick(r, ["KETERANGAN", "DESKRIPSI"]) } : null; },
  vendor: (r) => { const n = pick(r, ["VENDOR_NAME", "VENDOR NAME", "NAMA VENDOR", "VENDOR"]); return n ? { name: n, email: pick(r, ["EMAIL"]) } : null; },
  plan: (r) => {
    const f = pick(r, ["FILLUP_NO", "NO FILLUP", "FILLUP NO"]); const p = pick(r, ["PAT_NUMBER", "PART NUMBER", "PAT NUMBER"]);
    if (!f || !p) return null;
    return { fillupNo: f, patNumber: p, description: pick(r, ["MATERIAL_DESCRIPTION", "DESKRIPSI MATERIAL", "DESKRIPSI"]), planDate: pick(r, ["PLAN_DATE", "TANGGAL RENCANA", "TANGGAL"]).slice(0, 10),
      qtyOrder: pick(r, ["QTY_ORDER", "QTY ORDER", "QTY"]), satuan: pick(r, ["SATUAN", "UOM"]), vendor: pick(r, ["VENDOR"]), status: pick(r, ["STATUS"]) || "Open" };
  },
};

export function ImportButton({ kind, label = "Import Excel" }: { kind: Kind; label?: string }) {
  const router = useRouter();
  const ref = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const onFile = async (f: File) => {
    setBusy(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await f.arrayBuffer());
      const ws = wb.worksheets[0];
      const head: string[] = [];
      ws.getRow(1).eachCell((c, i) => { head[i] = String(c.value ?? ""); });
      const rows: Record<string, unknown>[] = [];
      ws.eachRow((row, n) => {
        if (n === 1) return;
        const o: Record<string, unknown> = {};
        row.eachCell((c, i) => { const v = c.value as unknown; o[head[i] ?? `C${i}`] = v instanceof Date ? v.toISOString().slice(0, 10) : (typeof v === "object" && v && "result" in v ? (v as { result: unknown }).result : v); });
        rows.push(o);
      });
      const mapped = rows.map(MAPPERS[kind]).filter(Boolean) as Record<string, unknown>[];
      if (!mapped.length) { toast.error("Data kosong atau format Excel tidak valid."); return; }
      const r = await importRowsAction(kind, mapped);
      if (r.failed) toast.warning(`${r.ok} berhasil, ${r.failed} gagal. ${r.errors.slice(0, 3).join(" · ")}`);
      else toast.success(`Berhasil mengimpor ${r.ok} data.`);
      router.refresh();
    } catch (e) { toast.error(`Gagal membaca Excel: ${e instanceof Error ? e.message : e}`); }
    finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  };
  return (<>
    <input ref={ref} type="file" accept=".xlsx" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    <Button variant="outline" size="sm" loading={busy} onClick={() => ref.current?.click()}><Upload /> {label}</Button>
  </>);
}
