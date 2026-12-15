"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Upload, CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { importTrxAction } from "@/app/(app)/ogdc-actions";
import { parseDataInRows, type ImportMaterial, type ParsedGroup } from "@/lib/data-in-import";
import { parseDataOutRows } from "@/lib/data-out-import";
import { fmtQty } from "@/lib/utils";

interface Result { posted: { label: string; trxNo: string }[]; duplicates: string[]; failed: { label: string; error: string }[] }

/** Import Data IN / OUT dari Excel: download template -> upload -> preview per transaksi -> posting. */
export function TrxImport({ kind, materials, vendors = [] }: { kind: "IN" | "OUT"; materials: ImportMaterial[]; vendors?: string[] }) {
  const router = useRouter();
  const ref = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [fileName, setFileName] = React.useState("");
  const [groups, setGroups] = React.useState<ParsedGroup[] | null>(null);
  const [result, setResult] = React.useState<Result | null>(null);
  const isIn = kind === "IN";

  const valid = groups?.filter((g) => !g.issues.length) ?? [];
  const invalid = groups?.filter((g) => g.issues.length) ?? [];
  const warned = valid.filter((g) => g.warnings.length);

  const onFile = async (f: File) => {
    setBusy(true); setResult(null); setGroups(null); setFileName(f.name);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await f.arrayBuffer());
      const ws = wb.getWorksheet("template") ?? wb.worksheets[0];
      if (!ws) { toast.error("File Excel kosong."); return; }
      const head: string[] = [];
      ws.getRow(1).eachCell((c, i) => { head[i] = String(c.value ?? ""); });
      const rows: { row: number; data: Record<string, unknown> }[] = [];
      ws.eachRow((row, n) => {
        if (n === 1) return;
        const data: Record<string, unknown> = {};
        row.eachCell({ includeEmpty: false }, (c, i) => { data[head[i] ?? `C${i}`] = c.value; });
        rows.push({ row: n, data });
      });
      if (rows.length > 2000) { toast.error("Maksimal 2000 baris per upload."); return; }
      const parsed = isIn ? await parseDataInRows(rows, materials, vendors) : await parseDataOutRows(rows, materials);
      if (!parsed.length) { toast.error("Tidak ada data. Pastikan memakai template dan baris data ada di sheet 'template'."); return; }
      setGroups(parsed);
    } catch (e) { toast.error(`Gagal membaca Excel: ${e instanceof Error ? e.message : e}`); }
    finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  };

  const post = async () => {
    if (!valid.length) return;
    setBusy(true);
    try {
      const r = await importTrxAction(kind, valid.map((g) => ({ label: g.label, payload: g.payload })));
      setResult(r);
      setGroups(null);
      if (r.failed.length) toast.warning(`${r.posted.length} transaksi tersimpan, ${r.failed.length} gagal.`);
      else toast.success(`${r.posted.length} transaksi tersimpan${r.duplicates.length ? `, ${r.duplicates.length} dilewati (sudah pernah diupload)` : ""}.`);
      router.refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const reset = () => { setGroups(null); setResult(null); setFileName(""); };

  return (
    <Card>
      <CardHeader title="Import dari Excel"
        description={isIn ? "Download template, isi, lalu upload. Ada preview dulu; stok baru bertambah setelah kamu klik Posting."
          : "Download template, isi, lalu upload. Ada preview dulu; stok baru berkurang setelah kamu klik Posting. Import Data IN dulu kalau stoknya belum masuk."}
        actions={<div className="flex gap-2">
          <Button size="sm" variant="outline" asChild><a href={`/api/import-template/data-${kind.toLowerCase()}`}><Download /> Template</a></Button>
          <input ref={ref} type="file" accept=".xlsx" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          <Button size="sm" loading={busy && !groups} onClick={() => ref.current?.click()}><Upload /> Upload Excel</Button>
        </div>} />

      {groups && (
        <div className="space-y-3 border-t border-border p-4">
          <div className="text-sm">
            <span className="font-medium">{fileName}</span>: {groups.length} transaksi terbaca, <span className="text-success">{valid.length} siap diposting</span>
            {invalid.length > 0 && <>, <span className="text-danger">{invalid.length} bermasalah</span></>}
            {warned.length > 0 && <>, <span className="text-warning">{warned.length} dengan peringatan stok</span></>}.
          </div>
          <ul className="divide-y divide-border rounded-md border border-border text-sm">
            {groups.map((g) => (
              <li key={g.label + g.rows.join(",")} className="flex gap-3 p-3">
                {g.issues.length ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" /> : g.warnings.length ? <Info className="mt-0.5 size-4 shrink-0 text-warning" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />}
                <div className="min-w-0 flex-1">
                  <div className="font-mono font-medium">{g.label}</div>
                  <div className="text-muted">{(g.payload.lines as unknown[]).length} baris material · total qty {fmtQty(g.totalQty)} · baris Excel {g.rows.join(", ")}</div>
                  {g.issues.length > 0 && <ul className="mt-1 list-disc pl-4 text-danger">{g.issues.slice(0, 8).map((m) => <li key={m}>{m}</li>)}{g.issues.length > 8 && <li>dan {g.issues.length - 8} masalah lain</li>}</ul>}
                  {g.warnings.length > 0 && <ul className="mt-1 list-disc pl-4 text-warning">{g.warnings.slice(0, 8).map((m) => <li key={m}>{m}</li>)}</ul>}
                </div>
              </li>
            ))}
          </ul>
          {invalid.length > 0 && <p className="text-sm text-muted">Transaksi bermasalah tidak ikut diposting. Perbaiki di Excel lalu upload ulang file yang sama: transaksi yang sudah masuk akan dilewati, bukan digandakan.</p>}
          {warned.length > 0 && <p className="text-sm text-muted">Peringatan stok hanya perkiraan dari stok saat halaman dibuka. Kalau stok di database memang kurang, transaksi itu ditolak dan tidak mengubah stok.</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={reset} disabled={busy}>Batal</Button>
            <Button loading={busy} disabled={!valid.length} onClick={post}>Posting {valid.length} transaksi</Button>
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-2 border-t border-border p-4 text-sm">
          <div className="font-medium">Hasil import: {result.posted.length} tersimpan{result.duplicates.length ? `, ${result.duplicates.length} dilewati` : ""}{result.failed.length ? `, ${result.failed.length} gagal` : ""}.</div>
          {result.posted.length > 0 && <ul className="list-disc pl-4">{result.posted.slice(0, 20).map((p) => <li key={p.trxNo}><span className="font-mono">{p.trxNo}</span> · {p.label}</li>)}</ul>}
          {result.duplicates.length > 0 && <div className="text-muted">Sudah pernah diupload (dilewati): {result.duplicates.join("; ")}</div>}
          {result.failed.length > 0 && <ul className="list-disc pl-4 text-danger">{result.failed.map((f) => <li key={f.label}>{f.label}: {f.error}</li>)}</ul>}
          <Button size="sm" variant="ghost" onClick={reset}>Tutup</Button>
        </div>
      )}
    </Card>
  );
}
