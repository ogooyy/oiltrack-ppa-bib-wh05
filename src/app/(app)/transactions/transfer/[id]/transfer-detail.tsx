"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Truck, PackageCheck, Ban, FileText, Scale } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, StatusBadge, Badge, PageHeader, ErrorState } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { AttachmentList } from "@/components/attachments";
import { useIdempotencyKey } from "@/lib/client-hooks";
import { transferAction, receiveTransferAction, resolveDiscrepancyAction } from "../../actions";
import { fmtDateTime, fmtQty } from "@/lib/utils";

interface Item { id: string; line_no: number; qty: number; received_qty: number; reconciled_qty: number; uom: string; notes: string | null; materials: { material_code: string; description: string }; containers: { serial_no: string } | null }
interface H { id: string; transfer_no: string; transfer_date: string; status: string; has_discrepancy: boolean; requester_name: string | null; sender_name: string | null; receiver_name: string | null; driver_name: string | null; vehicle_no: string | null; remarks: string | null; dispatched_at: string | null; approved_at: string | null; lube_stations: { code: string; name: string }; transfer_items: Item[]; transfer_documents: { doc_no: string; status: string } | { doc_no: string; status: string }[] | null; delivery_notes: { id: string; dn_no: string } | null }

export function TransferDetail({ h, receipts, discrepancies, perms }: { h: H; receipts: { transfer_item_id: string; received_qty: number; received_at: string; receiver_name: string | null }[]; discrepancies: { transfer_item_id: string; qty: number; resolution: string; reason: string; created_at: string }[]; perms: { ops: boolean; supervisor: boolean; receive: boolean } }) {
  const router = useRouter();
  const items = [...h.transfer_items].sort((a, b) => a.line_no - b.line_no);
  const idem = useIdempotencyKey();
  const [rcv, setRcv] = React.useState(false);
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [receiver, setReceiver] = React.useState(h.receiver_name ?? "");
  const [cancel, setCancel] = React.useState(false);
  const [disc, setDisc] = React.useState<Item | null>(null);
  const [dForm, setDForm] = React.useState({ qty: "", resolution: "RETURN_TO_ORIGIN", reason: "" });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const doc = Array.isArray(h.transfer_documents) ? h.transfer_documents[0] : h.transfer_documents;
  const open = (i: Item) => Number(i.qty) - Number(i.received_qty) - Number(i.reconciled_qty);

  const act = async (a: "APPROVE" | "DISPATCH" | "CANCEL", reason?: string) => {
    setBusy(true); const r = await transferAction(h.id, a, reason); setBusy(false);
    if (!r.ok) { toast.error(r.error); return false; }
    toast.success(`Transfer ${(r.data as { status: string }).status.replaceAll("_", " ")}`); router.refresh(); return true;
  };
  const receive = async () => {
    setErr(null);
    const lines = items.map((i) => ({ transfer_item_id: i.id, received_qty: Number(qty[i.id] ?? 0) })).filter((l) => l.received_qty > 0);
    if (!lines.length) return setErr("Isi qty diterima");
    setBusy(true); const r = await receiveTransferAction({ transfer_id: h.id, idempotency_key: idem.key, receiver_name: receiver, items: lines }); setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success("Penerimaan dikonfirmasi"); idem.renew(); setRcv(false); router.refresh();
  };

  return (
    <div className="space-y-4">
      <Link href="/transactions/transfer" className="inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"><ArrowLeft className="size-3" /> Transfer</Link>
      <PageHeader title={h.transfer_no} description={`WH05 → ${h.lube_stations.code} · ${h.lube_stations.name} · ${fmtDateTime(h.transfer_date)}`}
        actions={<Button variant="outline" size="sm" asChild><a href={`/api/documents/tf/${h.id}`} target="_blank" rel="noreferrer"><FileText /> Transfer Form {doc?.doc_no ? `(${doc.doc_no})` : ""}</a></Button>} />
      <div className="flex flex-wrap items-center gap-2"><StatusBadge status={h.status} />{h.has_discrepancy && <Badge tone="danger">Ada selisih</Badge>}
        {h.delivery_notes && <Link href={`/containers/dn/${h.delivery_notes.id}`} className="text-xs text-navy-2 underline dark:text-accent">DN {h.delivery_notes.dn_no}</Link>}</div>
      <Card className="flex flex-wrap gap-2 p-3">
        {perms.supervisor && h.status === "DRAFT" && <Button variant="success" loading={busy} onClick={() => act("APPROVE")}><CheckCircle2 /> Approve</Button>}
        {perms.ops && h.status === "APPROVED" && <Button loading={busy} onClick={() => act("DISPATCH")}><Truck /> Dispatch (stok keluar WH05)</Button>}
        {perms.receive && ["IN_TRANSIT", "PARTIAL_RECEIVED"].includes(h.status) && <Button variant="success" onClick={() => { setRcv(true); setQty(Object.fromEntries(items.map((i) => [i.id, String(open(i))]))); }}><PackageCheck /> Konfirmasi penerimaan</Button>}
        {perms.ops && ["DRAFT", "APPROVED"].includes(h.status) && <Button variant="ghost" className="text-danger" onClick={() => setCancel(true)}><Ban /> Cancel</Button>}
        {!perms.ops && !perms.receive && <span className="text-xs text-muted">Read only</span>}
      </Card>
      <Card className="grid gap-3 p-4 text-sm sm:grid-cols-4">
        {[["Requester", h.requester_name], ["Sender", h.sender_name], ["Receiver", h.receiver_name], ["Driver", h.driver_name], ["Vehicle", h.vehicle_no], ["Approved", fmtDateTime(h.approved_at)], ["Dispatched", fmtDateTime(h.dispatched_at)], ["Remarks", h.remarks]].map(([k, v]) => <div key={k as string}><div className="text-xs text-muted">{k}</div><div className="font-medium">{v || "—"}</div></div>)}
      </Card>
      <Card>
        <CardHeader title="Material" />
        <table className="w-full text-sm"><thead className="bg-surface-2 text-[11px] uppercase text-muted"><tr>{["Material", "Dispatched", "Received", "Reconciled", "In transit", "IBC/GT", ""].map((x, i) => <th key={i} className={`px-3 py-2 font-semibold ${i && i < 5 ? "text-right" : "text-left"}`}>{x}</th>)}</tr></thead>
          <tbody>{items.map((i) => (
            <tr key={i.id} className="border-b border-border"><td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{i.materials.material_code}</span> <span className="text-xs text-muted">{i.materials.description}</span></td>
              <td className="px-3 py-2 text-right num">{fmtQty(i.qty, i.uom)}</td><td className="px-3 py-2 text-right num text-success">{fmtQty(i.received_qty)}</td><td className="px-3 py-2 text-right num">{fmtQty(i.reconciled_qty)}</td>
              <td className="px-3 py-2 text-right font-semibold num">{["IN_TRANSIT", "PARTIAL_RECEIVED"].includes(h.status) ? fmtQty(open(i)) : "—"}</td><td className="px-3 py-2 font-mono text-xs">{i.containers?.serial_no}</td>
              <td className="px-3 py-2">{perms.supervisor && h.status === "PARTIAL_RECEIVED" && open(i) > 0 && <Button size="sm" variant="outline" onClick={() => { setDisc(i); setDForm({ qty: String(open(i)), resolution: "RETURN_TO_ORIGIN", reason: "" }); }}><Scale /> Rekonsiliasi</Button>}</td></tr>
          ))}</tbody></table>
      </Card>
      {(receipts.length > 0 || discrepancies.length > 0) && (
        <Card><CardHeader title="Penerimaan & rekonsiliasi" />
          <ul className="divide-y divide-border text-sm">
            {receipts.map((r, i) => <li key={i} className="px-4 py-2">Diterima {fmtQty(r.received_qty, items.find((x) => x.id === r.transfer_item_id)?.uom)} · {items.find((x) => x.id === r.transfer_item_id)?.materials.material_code} · {r.receiver_name} · <span className="text-muted">{fmtDateTime(r.received_at)}</span></li>)}
            {discrepancies.map((d, i) => <li key={`d${i}`} className="px-4 py-2 text-danger">Selisih {fmtQty(d.qty)} → {d.resolution.replaceAll("_", " ")} · {d.reason} · <span className="text-muted">{fmtDateTime(d.created_at)}</span></li>)}
          </ul></Card>
      )}
      <Card><CardHeader title="Signed Transfer Form / lampiran" /><div className="p-4"><AttachmentList entityType="TRANSFER" entityId={h.id} uploadCategory="SIGNED_DOC" uploadLabel="Upload signed form" /></div></Card>

      <Modal open={rcv} onOpenChange={setRcv} title="Konfirmasi penerimaan di lube station" description="Partial receipt diperbolehkan. Sisa tetap in transit sampai diterima atau direkonsiliasi supervisor."
        footer={<Button variant="success" loading={busy} onClick={receive}>Konfirmasi</Button>}>
        <div className="space-y-3">
          {items.filter((i) => open(i) > 0).map((i) => (
            <div key={i.id} className="flex items-center gap-3"><span className="flex-1 text-sm"><b className="font-mono text-xs">{i.materials.material_code}</b> · sisa {fmtQty(open(i), i.uom)}</span>
              <Input className="w-32" type="number" min="0" step="any" inputMode="decimal" value={qty[i.id] ?? ""} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} /></div>
          ))}
          <Field label="Nama penerima"><Input value={receiver} onChange={(e) => setReceiver(e.target.value)} /></Field>
          {err && <ErrorState message={err} />}
        </div>
      </Modal>
      <Modal open={!!disc} onOpenChange={(o) => !o && setDisc(null)} title={`Rekonsiliasi selisih · ${disc?.materials.material_code}`} size="sm"
        footer={<Button variant="danger" loading={busy} onClick={async () => { setBusy(true); const r = await resolveDiscrepancyAction(disc!.id, Number(dForm.qty), dForm.resolution as "RETURN_TO_ORIGIN" | "WRITE_OFF", dForm.reason); setBusy(false); if (!r.ok) return toast.error(r.error); toast.success("Selisih direkonsiliasi"); setDisc(null); router.refresh(); }}>Simpan</Button>}>
        <div className="space-y-3">
          <Field label="Qty"><Input type="number" min="0" step="any" value={dForm.qty} onChange={(e) => setDForm({ ...dForm, qty: e.target.value })} /></Field>
          <Field label="Penyelesaian"><NativeSelect value={dForm.resolution} onChange={(e) => setDForm({ ...dForm, resolution: e.target.value })}><option value="RETURN_TO_ORIGIN">Kembali ke WH05</option><option value="WRITE_OFF">Write-off (adjustment out)</option></NativeSelect></Field>
          <Field label="Alasan" required><Input value={dForm.reason} onChange={(e) => setDForm({ ...dForm, reason: e.target.value })} /></Field>
        </div>
      </Modal>
      <ConfirmDialog open={cancel} onOpenChange={setCancel} title="Batalkan transfer" requireReason tone="danger" onConfirm={async (r) => { if (!(await act("CANCEL", r))) throw new Error(); }} />
    </div>
  );
}
