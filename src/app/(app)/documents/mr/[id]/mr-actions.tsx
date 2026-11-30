"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/overlays";
import { mrStatusAction } from "../../actions";

export function MrActions({ id, status, canSubmit, canApprove }: { id: string; status: string; canSubmit: boolean; canApprove: boolean }) {
  const router = useRouter();
  const [voidOpen, setVoid] = React.useState(false);
  const run = async (s: "PENDING_APPROVAL" | "APPROVED" | "VOIDED", reason?: string) => {
    const r = await mrStatusAction(id, s, reason);
    if (!r.ok) { toast.error(r.error); throw new Error(); }
    toast.success(`MR ${s.replaceAll("_", " ")}`); router.refresh();
  };
  const btns = [
    canSubmit && status === "GENERATED" && <Button key="s" variant="outline" onClick={() => run("PENDING_APPROVAL").catch(() => {})}>Ajukan approval</Button>,
    canApprove && ["GENERATED", "PENDING_APPROVAL"].includes(status) && <Button key="a" variant="success" onClick={() => run("APPROVED").catch(() => {})}>Approve</Button>,
    canApprove && status !== "VOIDED" && <Button key="v" variant="ghost" className="text-danger" onClick={() => setVoid(true)}>Void</Button>,
  ].filter(Boolean);
  if (!btns.length) return null;
  return (
    <Card className="flex flex-wrap gap-2 p-3">{btns}
      <ConfirmDialog open={voidOpen} onOpenChange={setVoid} title="Void MR" requireReason tone="danger" description="Void tidak mengubah stok. Untuk membatalkan pengeluaran, lakukan reversal issuing." onConfirm={(r) => run("VOIDED", r)} />
    </Card>
  );
}
