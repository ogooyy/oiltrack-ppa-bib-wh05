"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Upload, Download, Check, X } from "lucide-react";
import type { MasterDef, MasterField } from "@/lib/master-config";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/overlays";
import { Button, Card, Field, Input, NativeSelect, Textarea, Badge, ErrorState } from "@/components/ui/primitives";
import { saveMasterAction, previewImportAction, commitImportAction, type ImportPreview } from "../actions";
import { fmtQty } from "@/lib/utils";

type Row = Record<string, unknown> & { id: string };
type Lookups = Record<string, { value: string; label: string }[]>;

function display(f: MasterField, v: unknown, lk: Lookups) {
  if (v === null || v === undefined || v === "") return <span className="text-muted">—</span>;
  if (f.type === "bool") return v ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>;
  if (f.type === "number") return fmtQty(v as number);
  if (f.type === "emails") return (v as string[]).join(", ");
  if (f.type === "select" && f.options) return lk[f.options]?.find((o) => o.value === v)?.label ?? String(v);
  return String(v);
}

export function MasterCrud({ def, rows, lookups, canEdit, canImport }: { def: MasterDef; rows: Row[]; lookups: Lookups; canEdit: boolean; canImport: boolean }) {
  const router = useRouter();
  const [edit, setEdit] = React.useState<Row | "new" | null>(null);
  const [form, setForm] = React.useState<Record<string, unknown>>({});
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [imp, setImp] = React.useState(false);

  const columns: ColumnDef<Row, unknown>[] = def.fields.filter((f) => f.table).map((f) => ({
    accessorKey: f.name, header: f.label, meta: f.type === "number" || f.type === "int" ? { align: "right" } : undefined,
    cell: (c) => (f.name === def.codeField ? <span className="font-mono text-xs font-semibold">{String(c.getValue() ?? "")}</span> : display(f, c.getValue(), lookups)),
  }));

  const openEdit = (r: Row | "new") => {
    setErr(null); setEdit(r);
    setForm(r === "new" ? Object.fromEntries(def.fields.map((f) => [f.name, f.type === "bool" ? true : ""])) : Object.fromEntries(def.fields.map((f) => [f.name, f.type === "emails" ? ((r[f.name] as string[]) ?? []).join(", ") : r[f.name] ?? ""])));
  };
  const save = async () => {
    setBusy(true); setErr(null);
    const res = await saveMasterAction(def.key, edit === "new" ? null : (edit as Row).id, form);
    setBusy(false);
    if (!res.ok) return setErr(res.error);
    toast.success("Tersimpan"); setEdit(null); router.refresh();
  };

  const input = (f: MasterField) => {
    const v = form[f.name];
    const on = (x: unknown) => setForm((p) => ({ ...p, [f.name]: x }));
    if (f.type === "bool") return <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(v)} onChange={(e) => on(e.target.checked)} className="size-4 accent-[#102C46]" /> {f.label}</label>;
    if (f.type === "textarea") return <Textarea value={String(v ?? "")} onChange={(e) => on(e.target.value)} />;
    if (f.type === "select") return (
      <NativeSelect value={String(v ?? "")} onChange={(e) => on(e.target.value)}>
        <option value="">—</option>
        {(f.staticOptions ?? lookups[f.options ?? ""] ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </NativeSelect>
    );
    return <Input type={f.type === "number" || f.type === "int" ? "number" : f.type === "email" ? "email" : "text"} step={f.type === "number" ? "any" : undefined} min={f.type === "number" || f.type === "int" ? 0 : undefined}
      value={String(v ?? "")} onChange={(e) => on(f.upper ? e.target.value.toUpperCase() : e.target.value)} />;
  };

  return (
    <>
      <Card>
        <DataTable columns={columns} data={rows} onRowClick={canEdit ? openEdit : undefined} searchPlaceholder={`Cari ${def.title.toLowerCase()}…`}
          emptyTitle="Belum ada data" emptyDescription={canEdit ? "Klik Tambah atau import Excel." : undefined}
          toolbar={<>
            {canImport && def.importable && <><Button size="sm" variant="outline" asChild><a href={`/api/import-template/${def.key}`}><Download /> Template</a></Button>
              <Button size="sm" variant="outline" onClick={() => setImp(true)}><Upload /> Import Excel</Button></>}
            {canEdit && <Button size="sm" onClick={() => openEdit("new")}><Plus /> Tambah</Button>}
          </>} />
      </Card>
      <Modal open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit === "new" ? `Tambah ${def.title}` : `Edit ${def.title}`} size="lg"
        footer={<><Button variant="outline" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {def.fields.map((f) => (
            f.type === "bool" ? <div key={f.name}>{input(f)}</div> :
              <Field key={f.name} label={f.label} required={f.required} hint={f.hint} className={f.type === "textarea" ? "sm:col-span-2" : ""}>{input(f)}</Field>
          ))}
        </div>
        {err && <div className="mt-4"><ErrorState message={err} /></div>}
      </Modal>
      {imp && <ImportDialog def={def} onClose={() => { setImp(false); router.refresh(); }} />}
    </>
  );
}

function ImportDialog({ def, onClose }: { def: MasterDef; onClose: () => void }) {
  const [preview, setPreview] = React.useState<ImportPreview | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [update, setUpdate] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const ok = preview?.rows.filter((r) => r.status !== "ERROR") ?? [];
  const doPreview = async () => {
    const f = fileRef.current?.files?.[0]; if (!f) return setErr("Pilih file");
    setBusy(true); setErr(null);
    const fd = new FormData(); fd.set("file", f);
    const r = await previewImportAction(def.key, fd); setBusy(false);
    if (!r.ok) return setErr(r.error);
    setPreview(r.data);
  };
  const commit = async () => {
    setBusy(true);
    const rows = ok.filter((r) => update || r.status === "NEW").map((r) => r.values);
    const r = await commitImportAction(def.key, rows, update); setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`Import selesai: ${r.data.inserted} baru, ${r.data.updated} diperbarui${r.data.failed.length ? `, ${r.data.failed.length} gagal` : ""}`);
    if (r.data.failed.length) setErr(r.data.failed.map((x) => `#${x.line}: ${x.error}`).join(" · ")); else onClose();
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Import ${def.title}`} size="xl" description="Baris pertama = header (gunakan Template). Data divalidasi dan dicek duplikasinya sebelum disimpan."
      footer={<><Button variant="outline" onClick={onClose}>Tutup</Button>{preview ? <Button loading={busy} disabled={!ok.length} onClick={commit}>Simpan {ok.filter((r) => update || r.status === "NEW").length} baris</Button> : <Button loading={busy} onClick={doPreview}>Preview</Button>}</>}>
      {!preview ? <input ref={fileRef} type="file" accept=".xlsx" className="text-sm" /> : (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
            <Badge tone="success">{preview.rows.filter((r) => r.status === "NEW").length} baru</Badge>
            <Badge tone="info">{preview.rows.filter((r) => r.status === "UPDATE").length} sudah ada</Badge>
            <Badge tone="danger">{preview.rows.filter((r) => r.status === "ERROR").length} error</Badge>
            <label className="ml-auto flex items-center gap-2"><input type="checkbox" checked={update} onChange={(e) => setUpdate(e.target.checked)} /> Perbarui data yang sudah ada</label>
          </div>
          <div className="max-h-[50vh] overflow-auto rounded border border-border scroll-thin">
            <table className="w-full text-xs"><thead className="sticky top-0 bg-surface-2"><tr><th className="px-2 py-1 text-left">#</th><th className="px-2 py-1 text-left">Status</th>{def.fields.slice(0, 6).map((f) => <th key={f.name} className="px-2 py-1 text-left">{f.label}</th>)}</tr></thead>
              <tbody>{preview.rows.map((r) => (
                <tr key={r.line} className="border-t border-border"><td className="px-2 py-1">{r.line}</td>
                  <td className="px-2 py-1">{r.status === "ERROR" ? <span className="flex items-center gap-1 text-danger"><X className="size-3" />{r.error}</span> : <span className="flex items-center gap-1 text-success"><Check className="size-3" />{r.status}</span>}</td>
                  {def.fields.slice(0, 6).map((f) => <td key={f.name} className="px-2 py-1">{String(r.values[f.name] ?? "")}</td>)}</tr>
              ))}</tbody></table>
          </div>
        </div>
      )}
      {err && <div className="mt-3"><ErrorState message={err} /></div>}
    </Modal>
  );
}
