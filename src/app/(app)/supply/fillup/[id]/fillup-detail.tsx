"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, CheckCircle2, XCircle, Truck, Pause, Play, Ban, Archive, FileText, FileSpreadsheet, Mail, RotateCw, PhoneCall, ArrowLeft, MinusCircle } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, Textarea, StatusBadge, Badge, PageHeader, ErrorState, NativeSelect } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { fillupTransitionAction, cancelLineAction, vendorConfirmAction, emailDraftAction, sendFillupEmailAction } from "../../actions";
import { fmtDate, fmtDateTime, fmtQty, todayWita, cn } from "@/lib/utils";

type R = Record<string, unknown>;
interface H { id: string; fillup_no: string | null; status: string; approval_status: string; email_status: string; fulfillment_status: string; request_date: string; eta_date: string | null; priority: string; remarks: string | null; approved_at: string | null; sent_at: string | null; vendors: { code: string; name: string; primary_email: string | null; pic_name: string | null } }
interface Item { id: string; line_no: number; requested_qty: number; received_qty: number; cancelled_qty: number; uom: string; suggested_qty: number | null; stock_at_request: number | null; required_date: string | null; materials: { material_code: string; description: string } }

export function FillupDetail({ h, items, history, confirmations, emails, allocations, emailConfigured, perms }: {
  h: H; items: Item[]; history: R[]; confirmations: R[]; emails: R[]; allocations: R[]; emailConfigured: boolean; perms: { supply: boolean; supervisor: boolean };
}) {
  const router = useRouter();
  const [confirm, setConfirm] = React.useState<{ action: string; title: string; reason?: boolean; tone?: "danger" | "primary" | "success" } | null>(null);
  const [cancelLine, setCancelLine] = React.useState<Item | null>(null);
  const [cancelQty, setCancelQty] = React.useState("");
  const [vc, setVc] = React.useState(false);
  const [vcForm, setVcForm] = React.useState({ eta: "", by: "", channel: "EMAIL", note: "" });
  const [mail, setMail] = React.useState<{ to: string; cc: string; subject: string; body: string; pdf: boolean; xlsx: boolean; key: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const st = h.status;
  const open = ["APPROVED", "SENT_TO_VENDOR", "CONFIRMED", "IN_TRANSIT", "PARTIAL_RECEIVED"].includes(st);
  const overdue = open && h.eta_date && h.eta_date < todayWita() && items.some((i) => i.requested_qty - i.received_qty - i.cancelled_qty > 0);

  const act = async (action: string, reason?: string) => {
    const r = await fillupTransitionAction(h.id, action, reason);
    if (!r.ok) { toast.error(r.error); throw new Error(r.error); }
    toast.success(`Status: ${r.data.status.replaceAll("_", " ")}`); router.refresh();
  };
  const openMail = async () => {
    setErr(null);
    const d = await emailDraftAction(h.id);
    if (!d.ok) return toast.error(d.error);
    setMail({ to: d.data.to.join(", "), cc: d.data.cc.join(", "), subject: d.data.subject, body: d.data.body, pdf: true, xlsx: false, key: crypto.randomUUID() });
  };
  const send = async () => {
    if (!mail) return; setBusy(true); setErr(null);
    const r = await sendFillupEmailAction({ fillup_id: h.id, idempotency_key: mail.key, to: mail.to.split(/[,;\s]+/).filter(Boolean), cc: mail.cc.split(/[,;\s]+/).filter(Boolean), subject: mail.subject, body: mail.body, attachPdf: mail.pdf, attachXlsx: mail.xlsx });
    setBusy(false);
    if (!r.ok) { setErr(r.error); router.refresh(); return; }
    toast.success(`Email: ${r.data.status}${r.data.message ? ` · ${r.data.message}` : ""}`); setMail(null); router.refresh();
  };
  const retry = async (e: R) => {
    const r = await sendFillupEmailAction({ fillup_id: h.id, idempotency_key: "", outboxId: e.id as string, to: e.to_emails as string[], cc: e.cc_emails as string[], subject: e.subject as string, body: "", attachPdf: true, attachXlsx: false });
    if (!r.ok) toast.error(r.error); else toast.success(`Email ${r.data.status}`); router.refresh();
  };

  const buttons: React.ReactNode[] = [];
  if (perms.supply && st === "DRAFT") buttons.push(<Button key="sub" onClick={() => setConfirm({ action: "SUBMIT", title: "Ajukan untuk approval?" })}><Send /> Submit</Button>);
  if (perms.supervisor && st === "PENDING_APPROVAL") buttons.push(<Button key="ap" variant="success" onClick={() => setConfirm({ action: "APPROVE", title: "Approve Fill Up?", tone: "success" })}><CheckCircle2 /> Approve</Button>, <Button key="rj" variant="danger" onClick={() => setConfirm({ action: "REJECT", title: "Reject Fill Up", reason: true, tone: "danger" })}><XCircle /> Reject</Button>);
  if (perms.supply && h.approval_status === "APPROVED" && !["CANCELLED", "CLOSED", "REJECTED"].includes(st)) buttons.push(<Button key="em" onClick={openMail}><Mail /> {h.email_status === "SENT" ? "Resend email" : "Email ke vendor"}</Button>);
  if (perms.supply && st === "APPROVED") buttons.push(<Button key="ms" variant="outline" onClick={() => setConfirm({ action: "MARK_SENT", title: "Tandai sudah dikirim manual (di luar aplikasi)?" })}>Tandai terkirim manual</Button>);
  if (perms.supply && ["APPROVED", "SENT_TO_VENDOR"].includes(st)) buttons.push(<Button key="vc" variant="outline" onClick={() => setVc(true)}><PhoneCall /> Konfirmasi vendor</Button>);
  if (perms.supply && ["APPROVED", "SENT_TO_VENDOR", "CONFIRMED"].includes(st)) buttons.push(<Button key="it" variant="outline" onClick={() => setConfirm({ action: "IN_TRANSIT", title: "Tandai In Transit?" })}><Truck /> In transit</Button>);
  if (perms.supply && !["CLOSED", "CANCELLED", "REJECTED", "FULLY_RECEIVED", "ON_HOLD", "DRAFT"].includes(st)) buttons.push(<Button key="hd" variant="ghost" onClick={() => setConfirm({ action: "HOLD", title: "On hold", reason: true })}><Pause /> Hold</Button>);
  if (perms.supply && st === "ON_HOLD") buttons.push(<Button key="rs" variant="outline" onClick={() => setConfirm({ action: "RESUME", title: "Lanjutkan Fill Up?" })}><Play /> Resume</Button>);
  if (perms.supply && ["FULLY_RECEIVED", "PARTIAL_RECEIVED"].includes(st)) buttons.push(<Button key="cl" variant="outline" onClick={() => setConfirm({ action: "CLOSE", title: "Close Fill Up", reason: st === "PARTIAL_RECEIVED" })}><Archive /> Close</Button>);
  if (perms.supervisor && !["CLOSED", "CANCELLED", "FULLY_RECEIVED", "REJECTED"].includes(st)) buttons.push(<Button key="cn" variant="ghost" className="text-danger" onClick={() => setConfirm({ action: "CANCEL", title: "Batalkan Fill Up (sisa outstanding)", reason: true, tone: "danger" })}><Ban /> Cancel</Button>);

  return (
    <div>
      <Link href="/supply/fillup" className="mb-2 inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"><ArrowLeft className="size-3" /> Fill Up</Link>
      <PageHeader title={h.fillup_no ?? "Fill Up (DRAFT)"} description={`${h.vendors.code} · ${h.vendors.name} · request ${fmtDate(h.request_date)} · ETA ${fmtDate(h.eta_date)}`}
        actions={<><Button variant="outline" size="sm" asChild><a href={`/api/documents/fu/${h.id}`} target="_blank" rel="noreferrer"><FileText /> PDF</a></Button>
          <Button variant="outline" size="sm" asChild><a href={`/api/documents/fu/${h.id}?format=xlsx`}><FileSpreadsheet /> Excel</a></Button></>} />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <span>Workflow <StatusBadge status={st} /></span><span>Approval <StatusBadge status={h.approval_status} /></span>
        <span>Email <StatusBadge status={h.email_status} /></span><span>Fulfillment <Badge tone={h.fulfillment_status === "FULL" ? "success" : h.fulfillment_status === "PARTIAL" ? "warning" : "neutral"}>{h.fulfillment_status}</Badge></span>
        <Badge tone={h.priority === "URGENT" ? "danger" : "neutral"}>{h.priority}</Badge>{overdue && <Badge tone="danger">OVERDUE</Badge>}
      </div>
      {buttons.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{buttons}</div>}
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Material" description="Outstanding = approved requested − accepted received − cancelled" />
            <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm">
              <thead className="bg-surface-2 text-[11px] uppercase text-muted"><tr>{["Material", "Requested", "Received", "Cancelled", "Outstanding", "Required", ""].map((x, i) => <th key={i} className={cn("whitespace-nowrap px-3 py-2 font-semibold", i && i < 5 ? "text-right" : "text-left")}>{x}</th>)}</tr></thead>
              <tbody>{items.map((i) => { const o = i.requested_qty - i.received_qty - i.cancelled_qty; return (
                <tr key={i.id} className="border-b border-border">
                  <td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{i.materials.material_code}</span> <span className="text-xs text-muted">{i.materials.description}</span></td>
                  <td className="px-3 py-2 text-right num">{fmtQty(i.requested_qty, i.uom)}</td><td className="px-3 py-2 text-right num text-success">{fmtQty(i.received_qty)}</td>
                  <td className="px-3 py-2 text-right num">{fmtQty(i.cancelled_qty)}</td><td className="px-3 py-2 text-right font-semibold num">{fmtQty(o)}</td>
                  <td className="px-3 py-2 text-xs">{fmtDate(i.required_date)}</td>
                  <td className="px-3 py-2">{perms.supervisor && open && o > 0 && <Button size="sm" variant="ghost" title="Cancel sebagian" onClick={() => { setCancelLine(i); setCancelQty(String(o)); }}><MinusCircle className="text-danger" /></Button>}</td>
                </tr>); })}</tbody>
            </table></div>
          </Card>
          <Card>
            <CardHeader title="Partial delivery history" />
            {allocations.length === 0 ? <p className="p-4 text-sm text-muted">Belum ada penerimaan.</p> : (
              <table className="w-full text-sm"><tbody>{allocations.map((a, i) => { const rh = (a.receiving_items as R)?.receiving_headers as R; const it = items.find((x) => x.id === a.fillup_item_id); return (
                <tr key={i} className={cn("border-b border-border", Boolean(a.is_reversed) && "line-through opacity-50")}><td className="px-4 py-2 text-xs text-muted">{fmtDateTime(rh?.received_at as string)}</td>
                  <td className="px-2 py-2"><Link className="font-mono text-xs text-navy-2 underline dark:text-accent" href={`/transactions/history?ref=${rh?.receiving_no}`}>{String(rh?.receiving_no)}</Link></td>
                  <td className="px-2 py-2 text-xs">DO {String(rh?.vendor_do_no)}</td><td className="px-2 py-2 font-mono text-xs">{it?.materials.material_code}</td>
                  <td className="px-4 py-2 text-right num">{fmtQty(a.qty as number, it?.uom)}</td></tr>); })}</tbody></table>
            )}
          </Card>
          <Card>
            <CardHeader title="Email history" description={emailConfigured ? "Status SENT = diterima provider; DELIVERED hanya jika provider mengonfirmasi." : "Provider email belum dikonfigurasi: pengiriman akan tercatat FAILED (tidak ada sukses palsu)."} />
            {emails.length === 0 ? <p className="p-4 text-sm text-muted">Belum ada email.</p> : (
              <table className="w-full text-xs"><tbody>{emails.map((e) => (
                <tr key={e.id as string} className="border-b border-border align-top"><td className="px-4 py-2 text-muted">{fmtDateTime(e.created_at as string)}</td>
                  <td className="px-2 py-2">{(e.to_emails as string[]).join(", ")}{(e.cc_emails as string[]).length ? <div className="text-muted">cc {(e.cc_emails as string[]).join(", ")}</div> : null}<div className="text-muted">{String(e.subject)}</div></td>
                  <td className="px-2 py-2"><StatusBadge status={e.status as string} />{Boolean(e.error_message) && <div className="mt-1 max-w-56 text-danger">{String(e.error_message)}</div>}{Boolean(e.provider_message_id) && <div className="mt-1 font-mono text-muted">{String(e.provider_message_id)}</div>}</td>
                  <td className="px-2 py-2">retry {String(e.retry_count)}</td>
                  <td className="px-4 py-2">{perms.supply && e.status === "FAILED" && <Button size="sm" variant="outline" onClick={() => retry(e)}><RotateCw /> Retry</Button>}</td></tr>
              ))}</tbody></table>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Timeline" />
            <ol className="space-y-3 p-4">{history.map((x, i) => (
              <li key={i} className="flex gap-3 text-sm"><span className="mt-1.5 size-2 shrink-0 rounded-full bg-navy-2 dark:bg-accent" />
                <div><div><StatusBadge status={x.to_status as string} /></div><div className="text-xs text-muted">{fmtDateTime(x.created_at as string)}</div>{Boolean(x.note) && <div className="text-xs">{String(x.note)}</div>}</div></li>
            ))}</ol>
          </Card>
          <Card>
            <CardHeader title="Vendor confirmation" />
            {confirmations.length === 0 ? <p className="p-4 text-sm text-muted">Belum ada konfirmasi.</p> : confirmations.map((c, i) => (
              <div key={i} className="border-b border-border px-4 py-2 text-sm last:border-0"><div>ETA {fmtDate(c.confirmed_eta as string)} · {String(c.channel ?? "")}</div><div className="text-xs text-muted">{String(c.confirmed_by_vendor ?? "")} · {fmtDateTime(c.created_at as string)}</div>{Boolean(c.note) && <div className="text-xs">{String(c.note)}</div>}</div>
            ))}
          </Card>
          {h.remarks && <Card className="p-4 text-sm"><div className="text-xs text-muted">Remarks</div>{h.remarks}</Card>}
        </div>
      </div>

      {confirm && <ConfirmDialog open onOpenChange={(o) => !o && setConfirm(null)} title={confirm.title} requireReason={confirm.reason} tone={confirm.tone ?? "primary"} onConfirm={(r) => act(confirm.action, r)} />}
      <Modal open={!!cancelLine} onOpenChange={(o) => !o && setCancelLine(null)} title={`Cancel qty · ${cancelLine?.materials.material_code}`} size="sm"
        footer={<Button variant="danger" loading={busy} onClick={async () => { const reason = (document.getElementById("cl-reason") as HTMLTextAreaElement)?.value ?? ""; setBusy(true); const r = await cancelLineAction(cancelLine!.id, Number(cancelQty), reason); setBusy(false); if (!r.ok) return toast.error(r.error); toast.success("Qty dibatalkan"); setCancelLine(null); router.refresh(); }}>Cancel qty</Button>}>
        <div className="space-y-3"><Field label="Qty"><Input type="number" min="0" step="any" value={cancelQty} onChange={(e) => setCancelQty(e.target.value)} /></Field><Field label="Alasan" required><Textarea id="cl-reason" /></Field></div>
      </Modal>
      <Modal open={vc} onOpenChange={setVc} title="Catat konfirmasi vendor" size="sm"
        footer={<Button loading={busy} onClick={async () => { setBusy(true); const r = await vendorConfirmAction(h.id, vcForm.eta, vcForm.by, vcForm.channel, vcForm.note); setBusy(false); if (!r.ok) return toast.error(r.error); toast.success("Konfirmasi tercatat"); setVc(false); router.refresh(); }}>Simpan</Button>}>
        <div className="space-y-3">
          <Field label="ETA dikonfirmasi"><Input type="date" value={vcForm.eta} onChange={(e) => setVcForm({ ...vcForm, eta: e.target.value })} /></Field>
          <Field label="Dikonfirmasi oleh (vendor)"><Input value={vcForm.by} onChange={(e) => setVcForm({ ...vcForm, by: e.target.value })} /></Field>
          <Field label="Kanal"><NativeSelect value={vcForm.channel} onChange={(e) => setVcForm({ ...vcForm, channel: e.target.value })}>{["EMAIL", "PHONE", "WHATSAPP", "OTHER"].map((x) => <option key={x}>{x}</option>)}</NativeSelect></Field>
          <Field label="Catatan"><Textarea value={vcForm.note} onChange={(e) => setVcForm({ ...vcForm, note: e.target.value })} /></Field>
        </div>
      </Modal>
      <Modal open={!!mail} onOpenChange={(o) => !o && setMail(null)} title="Preview & kirim email Fill Up" size="lg" description={emailConfigured ? "Penerima diambil dari Vendor Master." : "Provider email belum dikonfigurasi — percobaan kirim akan tercatat FAILED."}
        footer={<><Button variant="outline" onClick={() => setMail(null)}>Batal</Button><Button loading={busy} onClick={send}><Send /> Kirim</Button></>}>
        {mail && (
          <div className="space-y-3">
            <Field label="To" required error={!mail.to ? "Email vendor belum diisi di Vendor Master" : undefined}><Input value={mail.to} onChange={(e) => setMail({ ...mail, to: e.target.value })} /></Field>
            <Field label="CC"><Input value={mail.cc} onChange={(e) => setMail({ ...mail, cc: e.target.value })} /></Field>
            <Field label="Subject"><Input value={mail.subject} onChange={(e) => setMail({ ...mail, subject: e.target.value })} /></Field>
            <Field label="Body"><Textarea value={mail.body} onChange={(e) => setMail({ ...mail, body: e.target.value })} className="min-h-56 font-mono text-xs" /></Field>
            <div className="flex gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={mail.pdf} onChange={(e) => setMail({ ...mail, pdf: e.target.checked })} /> Lampirkan PDF</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={mail.xlsx} onChange={(e) => setMail({ ...mail, xlsx: e.target.checked })} /> Lampirkan Excel</label></div>
            {err && <ErrorState message={err} />}
          </div>
        )}
      </Modal>
    </div>
  );
}
