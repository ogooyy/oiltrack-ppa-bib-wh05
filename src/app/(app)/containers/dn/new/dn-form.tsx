"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, Textarea, ErrorState } from "@/components/ui/primitives";
import { Combobox } from "@/components/ui/overlays";
import { useIdempotencyKey } from "@/lib/client-hooks";
import { saveDnAction } from "../../actions";

interface Vendor { id: string; code: string; name: string; location_id: string | null }
interface Loc { id: string; code: string; name: string; location_type: string }
interface Cont { id: string; container_type: string; serial_no: string; owner_vendor_id: string; status: string; content_status: string; physical_condition: string; current_location_id: string | null }
interface Line { key: string; container_id: string; content_status: string; physical_condition: string; remarks: string }

export function DnForm({ vendors, locations, containers, refs, sender }: { vendors: Vendor[]; locations: Loc[]; containers: Cont[]; refs: { type: string; id: string; no: string }[]; sender: string }) {
  const router = useRouter();
  const idem = useIdempotencyKey();
  const [h, setH] = React.useState({ movement_type: "OUT", vendor_id: "", origin_location_id: locations.find((l) => l.code === "WH05")?.id ?? "", destination_location_id: "", vehicle_no: "", driver_name: "", sender_name: sender, receiver_name: "", ref: "", notes: "" });
  const [lines, setLines] = React.useState<Line[]>([{ key: crypto.randomUUID(), container_id: "", content_status: "EMPTY", physical_condition: "GOOD", remarks: "" }]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const cMap = new Map(containers.map((c) => [c.id, c]));
  const avail = containers.filter((c) => !h.vendor_id || c.owner_vendor_id === h.vendor_id);
  const setLine = (k: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...p } : l)));

  React.useEffect(() => {
    if (h.movement_type === "OUT" && h.vendor_id) { const v = vendors.find((x) => x.id === h.vendor_id); if (v?.location_id) setH((p) => ({ ...p, destination_location_id: v.location_id! })); }
  }, [h.movement_type, h.vendor_id, vendors]);

  const save = async () => {
    setErr(null);
    if (!h.destination_location_id) return setErr("Pilih tujuan");
    if (lines.some((l) => !l.container_id)) return setErr("Pilih container di setiap baris");
    const ref = refs.find((r) => r.id === h.ref);
    setBusy(true);
    const r = await saveDnAction({ idempotency_key: idem.key, movement_type: h.movement_type, vendor_id: h.vendor_id || undefined, origin_location_id: h.origin_location_id || undefined, destination_location_id: h.destination_location_id,
      vehicle_no: h.vehicle_no, driver_name: h.driver_name, sender_name: h.sender_name, receiver_name: h.receiver_name, ref_type: ref?.type, ref_id: ref?.id, ref_no: ref?.no, notes: h.notes,
      items: lines.map((l) => ({ container_id: l.container_id, content_status: l.content_status, physical_condition: l.physical_condition, remarks: l.remarks })) });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`${r.data.dn_no} dibuat (DRAFT)`); router.push(`/containers/dn/${r.data.id}`);
  };

  const locOpts = locations.map((l) => ({ value: l.id, label: l.code, sublabel: `${l.name} · ${l.location_type}` }));
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Header" />
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Movement type" required><NativeSelect value={h.movement_type} onChange={(e) => setH({ ...h, movement_type: e.target.value })}><option value="IN">IN (vendor → WH05)</option><option value="OUT">OUT (WH05 → vendor)</option><option value="TRANSFER">TRANSFER (WH05 ↔ Lube Station)</option></NativeSelect></Field>
          <Field label="Vendor"><Combobox options={vendors.map((v) => ({ value: v.id, label: v.code, sublabel: v.name }))} value={h.vendor_id} onChange={(v) => setH({ ...h, vendor_id: v })} placeholder="(opsional)" /></Field>
          <Field label="Referensi transaksi"><NativeSelect value={h.ref} onChange={(e) => setH({ ...h, ref: e.target.value })}><option value="">—</option>{refs.map((r) => <option key={r.id} value={r.id}>{r.type} · {r.no}</option>)}</NativeSelect></Field>
          <Field label="Origin"><Combobox options={locOpts} value={h.origin_location_id} onChange={(v) => setH({ ...h, origin_location_id: v })} /></Field>
          <Field label="Destination" required><Combobox options={locOpts} value={h.destination_location_id} onChange={(v) => setH({ ...h, destination_location_id: v })} /></Field>
          <Field label="Vehicle"><Input value={h.vehicle_no} onChange={(e) => setH({ ...h, vehicle_no: e.target.value.toUpperCase() })} /></Field>
          <Field label="Driver"><Input value={h.driver_name} onChange={(e) => setH({ ...h, driver_name: e.target.value })} /></Field>
          <Field label="Sender"><Input value={h.sender_name} onChange={(e) => setH({ ...h, sender_name: e.target.value })} /></Field>
          <Field label="Receiver"><Input value={h.receiver_name} onChange={(e) => setH({ ...h, receiver_name: e.target.value })} /></Field>
          <Field label="Notes" className="sm:col-span-2 lg:col-span-3"><Textarea value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} className="min-h-14" /></Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Container" actions={<Button size="sm" variant="outline" onClick={() => setLines([...lines, { key: crypto.randomUUID(), container_id: "", content_status: "EMPTY", physical_condition: "GOOD", remarks: "" }])}><Plus /> Tambah</Button>} />
        <div className="space-y-3 p-4">{lines.map((l) => {
          const c = cMap.get(l.container_id);
          return (
            <div key={l.key} className="grid items-end gap-3 rounded-md border border-border p-3 sm:grid-cols-[2fr_1fr_1fr_2fr_auto]">
              <Field label="IBC / GT"><Combobox options={avail.map((x) => ({ value: x.id, label: `${x.container_type === "IBC" ? "IBC" : "GT"} ${x.serial_no}`, sublabel: x.status, disabled: lines.some((o) => o.key !== l.key && o.container_id === x.id) }))}
                value={l.container_id} onChange={(v) => { const x = cMap.get(v); setLine(l.key, { container_id: v, content_status: x?.content_status ?? "EMPTY", physical_condition: x?.physical_condition ?? "GOOD" }); }} /></Field>
              <Field label="Isi"><NativeSelect value={l.content_status} onChange={(e) => setLine(l.key, { content_status: e.target.value })}>{["FULL", "PARTIAL", "EMPTY"].map((x) => <option key={x}>{x}</option>)}</NativeSelect></Field>
              <Field label="Kondisi"><NativeSelect value={l.physical_condition} onChange={(e) => setLine(l.key, { physical_condition: e.target.value })}>{["GOOD", "MINOR_DAMAGE", "DAMAGED"].map((x) => <option key={x}>{x}</option>)}</NativeSelect></Field>
              <Field label={c ? `Remarks · saat ini ${c.status}` : "Remarks"}><Input value={l.remarks} onChange={(e) => setLine(l.key, { remarks: e.target.value })} /></Field>
              {lines.length > 1 && <Button size="icon" variant="ghost" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} aria-label="Hapus"><Trash2 className="text-danger" /></Button>}
            </div>
          );
        })}</div>
      </Card>
      {err && <ErrorState message={err} />}
      <div className="flex justify-end"><Button size="lg" loading={busy} onClick={save}>Simpan DN (Draft)</Button></div>
    </div>
  );
}
