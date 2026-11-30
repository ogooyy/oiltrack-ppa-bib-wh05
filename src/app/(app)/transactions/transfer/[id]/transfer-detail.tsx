"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Truck, Ban, FileText } from "lucide-react";
import { Button, Card, CardHeader, StatusBadge, Badge, PageHeader } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/overlays";
import { AttachmentList } from "@/components/attachments";
import { transferAction } from "../../actions";
import { fmtDateTime, fmtQty } from "@/lib/utils";

interface Item { id: string; line_no: number; qty: number; received_qty: number; reconciled_qty: number; uom: string; notes: string | null; materials: { material_code: string; description: string }; containers: { serial_no: string } | null }
interface H { id: string; transfer_no: string; transfer_date: string; status: string; has_discrepancy: boolean; requester_name: string | null; sender_name: string | null; receiver_name: string | null; driver_name: string | null; vehicle_no: string | null; remarks: string | null; dispatched_at: string | null; approved_at: string | null; lube_stations: { code: string; name: string }; transfer_items: Item[]; transfer_documents: { doc_no: string; status: string } | { doc_no: string; status: string }[] | null; delivery_notes: { id: string; dn_no: string } | null }

export function TransferDetail({ h, discrepancies, perms }: { h: H; discrepancies: { transfer_item_id: string; qty: number; resolution: string; reason: string; created_at: string }[]; perms: { ops: boolean; supervisor: boolean } }) {
  const router = useRouter();
  const items = [...h.transfer_items].sort((a, b) => a.line_no - b.line_no);
  const [cancel, setCancel] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const doc = Array.isArray(h.transfer_documents) ? h.transfer_documents[0] : h.transfer_documents;

  const act = async (a: "APPROVE" | "DISPATCH" | "CANCEL", reason?: string) => {
    setBusy(true); const r = await transferAction(h.id, a, reason); setBusy(false);
    if (!r.ok) { toast.error(r.error); return false; }
    toast.success(`Transfer ${(r.data as { status: string }).status.replaceAll("_", " ")}`); router.refresh(); return true;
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
        {perms.ops && h.status === "APPROVED" && <Button loading={busy} onClick={() => act("DISPATCH")}><Truck /> Dispatch (stok WH05 → lube station)</Button>}
        {perms.ops && ["DRAFT", "APPROVED"].includes(h.status) && <Button variant="ghost" className="text-danger" onClick={() => setCancel(true)}><Ban /> Cancel</Button>}
        {!perms.ops && <span className="text-xs text-muted">Read only</span>}
      </Card>
      <Card className="grid gap-3 p-4 text-sm sm:grid-cols-4">
        {[["Requester", h.requester_name], ["Sender", h.sender_name], ["Receiver", h.receiver_name], ["Driver", h.driver_name], ["Vehicle", h.vehicle_no], ["Approved", fmtDateTime(h.approved_at)], ["Dispatched", fmtDateTime(h.dispatched_at)], ["Remarks", h.remarks]].map(([k, v]) => <div key={k as string}><div className="text-xs text-muted">{k}</div><div className="font-medium">{v || "—"}</div></div>)}
      </Card>
      <Card>
        <CardHeader title="Material" />
        <table className="w-full text-sm"><thead className="bg-surface-2 text-[11px] uppercase text-muted"><tr>{["Material", "Qty", "IBC/GT", "Catatan"].map((x, i) => <th key={i} className={`px-3 py-2 font-semibold ${i === 1 ? "text-right" : "text-left"}`}>{x}</th>)}</tr></thead>
          <tbody>{items.map((i) => (
            <tr key={i.id} className="border-b border-border"><td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{i.materials.material_code}</span> <span className="text-xs text-muted">{i.materials.description}</span></td>
              <td className="px-3 py-2 text-right num">{fmtQty(i.qty, i.uom)}</td><td className="px-3 py-2 font-mono text-xs">{i.containers?.serial_no}</td><td className="px-3 py-2 text-xs">{i.notes}</td></tr>
          ))}</tbody></table>
      </Card>
      {discrepancies.length > 0 && (
        <Card><CardHeader title="Rekonsiliasi (data lama)" />
          <ul className="divide-y divide-border text-sm">
            {discrepancies.map((d, i) => <li key={i} className="px-4 py-2 text-danger">Selisih {fmtQty(d.qty)} → {d.resolution.replaceAll("_", " ")} · {d.reason} · <span className="text-muted">{fmtDateTime(d.created_at)}</span></li>)}
          </ul></Card>
      )}
      <Card><CardHeader title="Signed Transfer Form / lampiran" /><div className="p-4"><AttachmentList entityType="TRANSFER" entityId={h.id} uploadCategory="SIGNED_DOC" uploadLabel="Upload signed form" /></div></Card>

      <ConfirmDialog open={cancel} onOpenChange={setCancel} title="Batalkan transfer" requireReason tone="danger" onConfirm={async (r) => { if (!(await act("CANCEL", r))) throw new Error(); }} />
    </div>
  );
}
