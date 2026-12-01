"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardCheck, CheckCircle2, XCircle } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, StatusBadge, ErrorState, EmptyState } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { AttachmentList } from "@/components/attachments";
import { useIdempotencyKey, uploadAttachments } from "@/lib/client-hooks";
import { FilePicker } from "@/components/attachments";
import { submitOpnameAction, approveOpnameAction } from "../actions";
import { cn, fmtDateTime, fmtQty } from "@/lib/utils";

interface Stock { material_id: string; material_code: string; description: string; uom: string; current_qty: number; is_active: boolean }
interface Op { id: string; opname_no: string; counted_at: string; status: string; pic_name: string | null; notes: string | null; locations: { code: string }; stock_opname_items: { id: string; system_qty: number; physical_qty: number; variance_qty: number; reason: string | null; materials: { material_code: string; description: string; base_uom: string } }[] }

export function OpnameView({ opnames, stock, locations, canApprove }: { opnames: Op[]; stock: Stock[]; locations: { id: string; code: string; name: string }[]; canApprove: boolean }) {
  const router = useRouter();
  const idem = useIdempotencyKey();
  const [open, setOpen] = React.useState(false);
  const [loc, setLoc] = React.useState(locations.find((l) => l.code === "WH05")?.id ?? "");
  const [phys, setPhys] = React.useState<Record<string, string>>({});
  const [reason, setReason] = React.useState<Record<string, string>>({});
  const [notes, setNotes] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [sel, setSel] = React.useState<Op | null>(null);
  const [reject, setReject] = React.useState(false);
  const counted = stock.filter((s) => phys[s.material_id] !== undefined && phys[s.material_id] !== "");

  const submit = async () => {
    setErr(null);
    if (!counted.length) return setErr("Isi physical qty minimal satu material");
    setBusy(true);
    const r = await submitOpnameAction({ idempotency_key: idem.key, location_id: loc, notes, items: counted.map((s) => ({ material_id: s.material_id, physical_qty: Number(phys[s.material_id]), reason: reason[s.material_id] })) });
    if (!r.ok) { setBusy(false); return setErr(r.error); }
    if (files.length) { const e = await uploadAttachments("OPNAME", r.data.id, files, "EVIDENCE"); if (e.length) toast.warning(e.join("; ")); }
    setBusy(false); toast.success(`${r.data.opname_no} disubmit${r.data.has_variance ? " · ada selisih, menunggu approval" : " · tanpa selisih"}`);
    setOpen(false); setPhys({}); setReason({}); setFiles([]); idem.renew(); router.refresh();
  };
  const approve = async (ok: boolean, why?: string) => {
    const r = await approveOpnameAction(sel!.id, ok, why);
    if (!r.ok) { toast.error(r.error); throw new Error(); }
    toast.success(ok ? `Disetujui · ${(r.data as { adjustments: number }).adjustments} adjustment diposting` : "Opname ditolak"); setSel(null); router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setOpen(true)}><ClipboardCheck /> Mulai stock opname</Button></div>
      <Card>
        <CardHeader title="Riwayat opname" />
        {opnames.length === 0 ? <EmptyState title="Belum ada stock opname" /> : (
          <table className="w-full text-sm"><thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr>{["No", "Waktu", "Lokasi", "PIC", "Item", "Selisih", "Status"].map((h) => <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
            <tbody>{opnames.map((o) => { const v = o.stock_opname_items.filter((i) => Number(i.variance_qty) !== 0).length; return (
              <tr key={o.id} onClick={() => setSel(o)} className="cursor-pointer border-b border-border hover:bg-surface-2/70"><td className="px-3 py-2 font-mono text-xs font-semibold">{o.opname_no}</td><td className="px-3 py-2 text-xs">{fmtDateTime(o.counted_at)}</td>
                <td className="px-3 py-2">{o.locations.code}</td><td className="px-3 py-2">{o.pic_name}</td><td className="px-3 py-2">{o.stock_opname_items.length}</td><td className={cn("px-3 py-2", v && "font-semibold text-danger")}>{v}</td><td className="px-3 py-2"><StatusBadge status={o.status} /></td></tr>); })}</tbody></table>
        )}
      </Card>

      <Modal open={open} onOpenChange={setOpen} title="Stock opname" size="xl" description="System qty diambil dari saldo saat submit. Kosongkan material yang tidak dihitung."
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Batal</Button><Button loading={busy} onClick={submit}>Submit ({counted.length})</Button></>}>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <Field label="Lokasi"><NativeSelect value={loc} onChange={(e) => setLoc(e.target.value)} className="w-56">{locations.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</NativeSelect></Field>
          <Field label="Catatan" className="flex-1"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <FilePicker label="Foto bukti" files={files} onChange={setFiles} accept="image/*,application/pdf" capture />
        </div>
        <div className="max-h-[55vh] overflow-auto scroll-thin"><table className="w-full text-sm">
          <thead className="eyebrow sticky top-0 z-10 border-b border-rule bg-surface text-muted [&_th]:font-medium"><tr><th className="px-2 py-1 text-left">Material</th><th className="px-2 py-1 text-right">System{loc !== locations.find((l) => l.code === "WH05")?.id && " (WH05)"}</th><th className="px-2 py-1 text-right">Physical</th><th className="px-2 py-1 text-right">Variance</th><th className="px-2 py-1 text-left">Alasan</th></tr></thead>
          <tbody>{stock.filter((s) => s.is_active).map((s) => { const p = phys[s.material_id]; const v = p !== undefined && p !== "" ? Number(p) - Number(s.current_qty) : null; return (
            <tr key={s.material_id} className="border-b border-border"><td className="px-2 py-1.5"><span className="font-mono text-xs font-semibold">{s.material_code}</span> <span className="text-xs text-muted">{s.description}</span></td>
              <td className="px-2 py-1.5 text-right num">{fmtQty(s.current_qty, s.uom)}</td>
              <td className="w-28 px-2 py-1.5"><Input className="h-8 text-right" type="number" min="0" step="any" inputMode="decimal" value={p ?? ""} onChange={(e) => setPhys({ ...phys, [s.material_id]: e.target.value })} /></td>
              <td className={cn("px-2 py-1.5 text-right num", v && (v < 0 ? "text-danger" : "text-success"))}>{v === null ? "" : fmtQty(v)}</td>
              <td className="px-2 py-1.5">{v ? <Input className="h-8" value={reason[s.material_id] ?? ""} onChange={(e) => setReason({ ...reason, [s.material_id]: e.target.value })} placeholder="alasan selisih" /> : null}</td></tr>); })}</tbody></table></div>
        <p className="mt-2 text-xs text-muted">Untuk lokasi selain WH05, system qty final diambil dari saldo lokasi tersebut di server.</p>
        {err && <div className="mt-3"><ErrorState message={err} /></div>}
      </Modal>

      <Modal open={!!sel} onOpenChange={(o) => !o && setSel(null)} title={sel?.opname_no ?? ""} size="lg" description={sel ? `${sel.locations.code} · ${fmtDateTime(sel.counted_at)} · ${sel.pic_name ?? ""}` : undefined}
        footer={canApprove && sel?.status === "SUBMITTED" ? <><Button variant="danger" onClick={() => setReject(true)}><XCircle /> Reject</Button><Button variant="success" onClick={() => approve(true).catch(() => {})}><CheckCircle2 /> Approve & posting adjustment</Button></> : undefined}>
        {sel && (<div className="space-y-4">
          <table className="w-full text-sm"><thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr><th className="py-1 text-left">Material</th><th className="text-right">System</th><th className="text-right">Physical</th><th className="text-right">Variance</th><th className="pl-3 text-left">Alasan</th></tr></thead>
            <tbody>{sel.stock_opname_items.map((i) => <tr key={i.id} className="border-t border-border"><td className="py-1.5 font-mono text-xs">{i.materials.material_code}</td><td className="text-right num">{fmtQty(i.system_qty)}</td><td className="text-right num">{fmtQty(i.physical_qty)}</td>
              <td className={cn("text-right num font-semibold", Number(i.variance_qty) < 0 ? "text-danger" : Number(i.variance_qty) > 0 ? "text-success" : "")}>{fmtQty(i.variance_qty, i.materials.base_uom)}</td><td className="pl-3 text-xs">{i.reason}</td></tr>)}</tbody></table>
          <AttachmentList entityType="OPNAME" entityId={sel.id} />
        </div>)}
      </Modal>
      <ConfirmDialog open={reject} onOpenChange={setReject} title="Reject stock opname" requireReason tone="danger" onConfirm={(r) => approve(false, r)} />
    </div>
  );
}
