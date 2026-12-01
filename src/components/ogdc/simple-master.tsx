"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Badge, Button, Field, Input, ErrorState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import { ImportButton } from "@/components/ogdc/import-button";
import { saveSlocAction, saveVendorAction } from "@/app/(app)/ogdc-actions";

interface Row { id: string; name: string; extra: string; isActive: boolean }

export function SimpleMaster({ kind, rows, extraLabel }: { kind: "sloc" | "vendor"; rows: Row[]; extraLabel: string }) {
  const router = useRouter();
  const [f, setF] = React.useState<Row | null>(null);
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  const save = async () => {
    if (!f) return;
    setBusy(true); setErr(null);
    const p = kind === "sloc" ? { id: f.id || undefined, name: f.name, keterangan: f.extra, isActive: f.isActive } : { id: f.id || undefined, name: f.name, email: f.extra, isActive: f.isActive };
    const r = kind === "sloc" ? await saveSlocAction(p) : await saveVendorAction(p);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`${kind === "sloc" ? "SLOC" : "Vendor"} berhasil disimpan.`); setF(null); router.refresh();
  };
  const cols: ColumnDef<Row, unknown>[] = [
    { accessorKey: "name", header: kind === "sloc" ? "Nama SLOC" : "Nama vendor", cell: (c) => <span className="font-semibold">{c.getValue() as string}</span> },
    { accessorKey: "extra", header: extraLabel },
    { accessorKey: "isActive", header: "Status", cell: (c) => <Badge tone={c.getValue() ? "success" : "neutral"}>{c.getValue() ? "Active" : "Inactive"}</Badge> },
    { id: "act", header: "", cell: (c) => <div className="flex justify-end"><Button size="sm" variant="ghost" aria-label="Edit" onClick={() => { setErr(null); setF({ ...c.row.original }); }}><Pencil /></Button></div> },
  ];
  return (<>
    <DataTable columns={cols} data={rows} pageSize={100}
      toolbar={<div className="flex gap-2"><ImportButton kind={kind} /><Button size="sm" onClick={() => { setErr(null); setF({ id: "", name: "", extra: "", isActive: true }); }}><Plus /> Tambah</Button></div>} />
    <Modal open={!!f} onOpenChange={(o) => !o && setF(null)} title={f?.id ? "Edit" : "Tambah"}
      footer={<><Button variant="outline" onClick={() => setF(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
      {f && <div className="grid gap-3">
        <Field label={kind === "sloc" ? "Nama SLOC" : "Nama vendor"} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.toUpperCase() })} /></Field>
        <Field label={extraLabel}><Input type={kind === "vendor" ? "email" : "text"} value={f.extra} onChange={(e) => setF({ ...f, extra: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Aktif</label>
        {err && <ErrorState message={err} />}
      </div>}
    </Modal>
  </>);
}
