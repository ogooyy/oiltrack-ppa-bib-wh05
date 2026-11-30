"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Truck, Handshake, Ban } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { dnAction } from "../../actions";

export function DnActions({ id, status, receiver }: { id: string; status: string; receiver: string }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [cancel, setCancel] = React.useState(false);
  const [name, setName] = React.useState(receiver);
  const [busy, setBusy] = React.useState(false);
  const run = async (a: "ISSUE" | "IN_TRANSIT" | "CONFIRM" | "CANCEL", rec?: string, reason?: string) => {
    setBusy(true); const r = await dnAction(id, a, rec, reason); setBusy(false);
    if (!r.ok) { toast.error(r.error); return false; }
    toast.success(`DN ${r.data.status}`); router.refresh(); return true;
  };
  if (["COMPLETED", "CANCELLED"].includes(status)) return null;
  return (
    <Card className="flex flex-wrap gap-2 p-3">
      {status === "DRAFT" && <Button loading={busy} onClick={() => run("ISSUE")}><Send /> Issue DN</Button>}
      {status === "ISSUED" && <Button variant="outline" loading={busy} onClick={() => run("IN_TRANSIT")}><Truck /> In transit</Button>}
      {["ISSUED", "IN_TRANSIT"].includes(status) && <Button variant="success" onClick={() => setConfirmOpen(true)}><Handshake /> Confirm handover</Button>}
      {["DRAFT", "ISSUED"].includes(status) && <Button variant="ghost" className="text-danger" onClick={() => setCancel(true)}><Ban /> Cancel</Button>}
      <Modal open={confirmOpen} onOpenChange={setConfirmOpen} title="Konfirmasi handover" size="sm" description="Lokasi, status, isi & custody setiap container akan diperbarui sesuai DN ini."
        footer={<Button variant="success" loading={busy} onClick={async () => { if (await run("CONFIRM", name)) setConfirmOpen(false); }}>Konfirmasi</Button>}>
        <Field label="Nama penerima"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </Modal>
      <ConfirmDialog open={cancel} onOpenChange={setCancel} title="Batalkan DN" requireReason tone="danger" onConfirm={async (r) => { if (!(await run("CANCEL", undefined, r))) throw new Error(); }} />
    </Card>
  );
}
