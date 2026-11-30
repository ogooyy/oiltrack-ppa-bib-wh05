"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/overlays";
import { containerStatusAction } from "../actions";

const OPTS: { s: string; label: string; tone: "primary" | "danger" }[] = [
  { s: "READY_TO_RETURN", label: "Ready to return (kosong)", tone: "primary" },
  { s: "DAMAGED", label: "Tandai rusak", tone: "danger" },
  { s: "MISSING", label: "Tandai hilang", tone: "danger" },
];

export function ContainerActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [pick, setPick] = React.useState<(typeof OPTS)[number] | null>(null);
  return (
    <Card className="flex flex-wrap items-center gap-2 p-3">
      <span className="mr-2 text-xs text-muted">Ubah status (tanpa memindah lokasi; perpindahan lokasi lewat Delivery Note):</span>
      {OPTS.filter((o) => o.s !== status).map((o) => <Button key={o.s} size="sm" variant={o.tone === "danger" ? "outline" : "outline"} onClick={() => setPick(o)}>{o.label}</Button>)}
      {pick && <ConfirmDialog open onOpenChange={(o) => !o && setPick(null)} title={pick.label} requireReason tone={pick.tone}
        onConfirm={async (reason) => { const r = await containerStatusAction(id, pick.s, reason); if (!r.ok) { toast.error(r.error); throw new Error(); } toast.success("Status diperbarui"); router.refresh(); }} />}
    </Card>
  );
}
