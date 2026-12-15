"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Save, Printer, Camera, Pencil } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, Textarea, ErrorState } from "@/components/ui/primitives";
import { Combobox } from "@/components/ui/overlays";
import { useIdempotencyKey } from "@/lib/client-hooks";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fmtQty, todayWita } from "@/lib/utils";
import { submitTrxAction, editTrxAction, createOutRequestAction } from "@/app/(app)/ogdc-actions";

export interface FormMat { id: string; pat: string; description: string; vendor: string; satuan: string; cur: number }
export type TrxMode = "IN" | "OUT" | "REQUEST" | "TRANSFER";
interface Line { key: string; materialId: string; qty: string; satuan: string; noLambung: string; sa: string; sk: string; fa: string; fk: string }
export interface TrxInitial {
  date?: string; shift?: string; vendor?: string; penerima?: string; sumber?: string; tujuan?: string; doNumber?: string; fillupNo?: string;
  receivingTime?: string; transporter?: string; driver?: string; vehicleNo?: string; security?: string; groupLeader?: string; remarks?: string;
  lines?: { materialId: string; qty: number; satuan: string; noLambung: string; soundingAwal?: number | null; soundingAkhir?: number | null; flowmeterAwal?: number | null; flowmeterAkhir?: number | null }[];
}

const SHIFTS = ["Shift 1", "Shift 2", "Non Shift"];
const nl = (): Line => ({ key: crypto.randomUUID(), materialId: "", qty: "", satuan: "", noLambung: "", sa: "", sk: "", fa: "", fk: "" });
const str = (v: number | null | undefined) => (v == null ? "" : String(v));
const nowTime = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Makassar", hour: "2-digit", minute: "2-digit" }).format(new Date());

export async function uploadPhoto(file: File, folder: string): Promise<string> {
  const path = `ogdc/${folder}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
  const { error } = await supabaseBrowser().storage.from("oiltrack-private").upload(path, file, { contentType: file.type });
  if (error) throw new Error(error.message);
  return path;
}

export function TrxForm({ mode, materials, vendors, slocs, fillups, initial, editId }: {
  mode: TrxMode; materials: FormMat[]; vendors: string[]; slocs: string[]; fillups: { fillup_no: string; vendor: string }[];
  initial?: TrxInitial; editId?: string;
}) {
  const router = useRouter();
  const isIn = mode === "IN";
  const isTf = mode === "TRANSFER";
  const idem = useIdempotencyKey();
  const [h, setH] = React.useState<Required<Omit<TrxInitial, "lines">>>(() => ({
    date: initial?.date ?? todayWita(), shift: initial?.shift ?? "", vendor: initial?.vendor ?? "", penerima: initial?.penerima ?? "",
    sumber: initial?.sumber ?? (isIn ? "" : "WH05"), tujuan: initial?.tujuan ?? (isIn ? "WH05" : ""), doNumber: initial?.doNumber ?? "",
    fillupNo: initial?.fillupNo ?? "", receivingTime: initial?.receivingTime ?? (isIn || isTf ? nowTime() : ""), transporter: initial?.transporter ?? "",
    driver: initial?.driver ?? "", vehicleNo: initial?.vehicleNo ?? "", security: initial?.security ?? "", groupLeader: initial?.groupLeader ?? "",
    remarks: initial?.remarks ?? "",
  }));
  const [lines, setLines] = React.useState<Line[]>(() => initial?.lines?.length
    ? initial.lines.map((l) => ({ key: crypto.randomUUID(), materialId: l.materialId, qty: String(l.qty), satuan: l.satuan, noLambung: l.noLambung,
      sa: str(l.soundingAwal), sk: str(l.soundingAkhir), fa: str(l.flowmeterAwal), fk: str(l.flowmeterAkhir) })) : [nl()]);
  const [photo, setPhoto] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<{ id?: string; no: string; request?: boolean } | null>(null);
  const [editReason, setEditReason] = React.useState("");
  /** On edit, the original OUT quantity returns to stock first, so it counts as available. */
  const origQty = React.useMemo(() => {
    const m = new Map<string, number>();
    if (editId && !isIn) for (const l of initial?.lines ?? []) m.set(l.materialId, (m.get(l.materialId) ?? 0) + Number(l.qty));
    return m;
  }, [editId, isIn, initial]);
  const set = (k: keyof typeof h, v: string) => setH((x) => ({ ...x, [k]: v }));
  const mMap = React.useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const opts = materials.filter((m) => !isIn || !h.vendor || m.vendor === h.vendor)
    .map((m) => ({ value: m.id, label: m.pat, sublabel: `${m.description} · ${m.vendor} · stok ${fmtQty(m.cur, m.satuan)}` }));
  const setLine = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const fillupOpts = fillups.filter((f) => !h.vendor || f.vendor === h.vendor);
  /** Qty transfer otomatis = flowmeter akhir - awal (selama user belum mengubahnya manual). */
  const flow = (l: Line, p: Partial<Line>): Partial<Line> => {
    const n = { ...l, ...p };
    const prevAuto = l.fa !== "" && l.fk !== "" ? String(Number(l.fk) - Number(l.fa)) : "";
    if (n.fa !== "" && n.fk !== "" && (l.qty === "" || l.qty === prevAuto)) { const d = Number(n.fk) - Number(n.fa); if (d > 0) return { ...p, qty: String(d) }; }
    return p;
  };

  const submit = async () => {
    if (editId && editReason.trim().length < 3) { setErr("Isi alasan edit dulu (minimal 3 karakter)."); return; }
    setBusy(true); setErr(null);
    try {
      const photoPath = photo ? await uploadPhoto(photo, mode.toLowerCase()) : undefined;
      const payload = { ...h, type: isIn ? "IN" : "OUT", docKind: isTf ? "TRANSFER_LT" : "STD", photoPath, idempotencyKey: idem.key,
        lines: lines.filter((l) => l.materialId).map((l) => ({ materialId: l.materialId, qty: Number(l.qty), satuan: l.satuan || mMap.get(l.materialId)?.satuan, noLambung: l.noLambung,
          soundingAwal: l.sa, soundingAkhir: l.sk, flowmeterAwal: l.fa, flowmeterAkhir: l.fk })) };
      if (mode === "REQUEST") {
        const r = await createOutRequestAction(payload);
        if (!r.ok) return setErr(r.error);
        toast.success("Pengajuan Data OUT berhasil dikirim. Menunggu persetujuan Admin.");
        setSaved({ no: r.data.request_no, request: true });
      } else if (editId) {
        const r = await editTrxAction(editId, { ...payload, editReason: editReason.trim() });
        if (!r.ok) return setErr(r.error);
        toast.success(`Transaksi ${r.data.trx_no} berhasil diperbarui.`);
        router.push("/history");
        return;
      } else {
        const r = await submitTrxAction(payload);
        if (!r.ok) return setErr(r.error);
        toast.success(`${isTf ? "Transfer ke LT" : `Data ${isIn ? "IN" : "OUT"}`} berhasil disimpan: ${r.data.trx_no}`);
        setSaved({ id: r.data.id, no: r.data.trx_no });
      }
      idem.renew(); setLines([nl()]); setPhoto(null);
      router.refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {saved && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-success p-4">
          <div><div className="text-sm text-muted">{saved.request ? "Pengajuan terkirim" : "Tersimpan"}</div><div className="font-mono font-semibold">{saved.no}</div></div>
          {saved.id && <div className="flex gap-2">
            <Button asChild variant="outline"><a href={`/print/${isIn ? "ba" : isTf ? "tf" : "mr"}/${saved.id}`} target="_blank" rel="noreferrer"><Printer /> {isIn ? "Cetak Berita Acara" : isTf ? "Cetak Form Transfer" : "Cetak Material Request"}</a></Button>
            <Button asChild variant="outline"><Link href={`/history/${saved.id}/edit`}><Pencil /> Edit (salah input?)</Link></Button>
            <Button asChild variant="ghost"><Link href="/history">Lihat riwayat</Link></Button>
          </div>}
        </Card>
      )}
      <Card>
        <CardHeader title={isIn ? "Data Penerimaan (Berita Acara)" : isTf ? "Form Transfer Oli & Coolant ke LT" : mode === "REQUEST" ? "Pengajuan Data OUT" : "Data Pengeluaran"} />
        <div className="grid gap-3 p-4 md:grid-cols-3">
          <Field label={isIn ? "Tanggal penerimaan" : "Tanggal"} required><Input type="date" value={h.date} onChange={(e) => set("date", e.target.value)} /></Field>
          <Field label="Shift" required={isIn}><NativeSelect value={h.shift} onChange={(e) => set("shift", e.target.value)}><option value="">Pilih shift</option>{SHIFTS.map((s) => <option key={s}>{s}</option>)}</NativeSelect></Field>
          {isIn ? (<>
            <Field label="Supplier / Vendor" required><NativeSelect value={h.vendor} onChange={(e) => set("vendor", e.target.value)}><option value="">Pilih vendor</option>{vendors.map((v) => <option key={v}>{v}</option>)}</NativeSelect></Field>
            <Field label="Jam penerimaan" required><Input type="time" value={h.receivingTime} onChange={(e) => set("receivingTime", e.target.value)} /></Field>
            <Field label="Penerima / Crew Oil Storage" required><Input value={h.penerima} onChange={(e) => set("penerima", e.target.value)} /></Field>
            <Field label="Transportir / Ekspedisi" required><Input value={h.transporter} onChange={(e) => set("transporter", e.target.value)} /></Field>
            <Field label="Driver supplier" required><Input value={h.driver} onChange={(e) => set("driver", e.target.value)} /></Field>
            <Field label="No. Polisi" required><Input value={h.vehicleNo} onChange={(e) => set("vehicleNo", e.target.value)} /></Field>
            <Field label="Nomor PO / No Fill Up" required hint="Dipakai untuk realisasi rencana Fill Up">
              <Input list="fillup-list" value={h.fillupNo} onChange={(e) => set("fillupNo", e.target.value.toUpperCase())} />
              <datalist id="fillup-list">{fillupOpts.map((f) => <option key={f.vendor + f.fillup_no} value={f.fillup_no}>{f.vendor}</option>)}</datalist>
            </Field>
            <Field label="Nomor Surat Jalan / DO" required><Input value={h.doNumber} onChange={(e) => set("doNumber", e.target.value)} /></Field>
            <Field label="Security (diperiksa oleh)" required><Input value={h.security} onChange={(e) => set("security", e.target.value)} /></Field>
            <Field label="Group Leader (diketahui oleh)" required><Input value={h.groupLeader} onChange={(e) => set("groupLeader", e.target.value)} /></Field>
            <Field label="Sumber"><Input list="sloc-list" value={h.sumber} onChange={(e) => set("sumber", e.target.value.toUpperCase())} placeholder="mis. PERTAMINA" /></Field>
          </>) : isTf ? (<>
            <Field label="No Unit (LT)" required><Input list="sloc-list" value={h.tujuan} onChange={(e) => set("tujuan", e.target.value.toUpperCase())} placeholder="mis. LT2601" /></Field>
            <Field label="Nama Oil Man" required><Input value={h.penerima} onChange={(e) => set("penerima", e.target.value)} /></Field>
            <Field label="Jam"><Input type="time" value={h.receivingTime} onChange={(e) => set("receivingTime", e.target.value)} /></Field>
            <Field label="Sumber"><Input list="sloc-list" value={h.sumber} onChange={(e) => set("sumber", e.target.value.toUpperCase())} /></Field>
          </>) : (<>
            <Field label="Diminta oleh / Penerima"><Input value={h.penerima} onChange={(e) => set("penerima", e.target.value)} /></Field>
            <Field label="Sumber"><Input list="sloc-list" value={h.sumber} onChange={(e) => set("sumber", e.target.value.toUpperCase())} /></Field>
            <Field label="Tujuan / Unit transfer" hint="SLOC, lube station, atau unit"><Input list="sloc-list" value={h.tujuan} onChange={(e) => set("tujuan", e.target.value.toUpperCase())} /></Field>
            <Field label="No MR / Dokumen" hint="Kosong = nomor MR otomatis"><Input value={h.doNumber} onChange={(e) => set("doNumber", e.target.value)} /></Field>
          </>)}
          <datalist id="sloc-list">{slocs.map((s) => <option key={s} value={s} />)}</datalist>
          <Field label="Foto bukti" className="md:col-span-1">
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-md border border-dashed border-border px-3 text-sm text-muted hover:bg-surface-2">
              <Camera className="size-4" /> {photo ? photo.name : "Pilih / ambil foto"}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
            </label>
          </Field>
          {isIn && <Field label="Remarks" className="md:col-span-3"><Textarea rows={2} value={h.remarks} onChange={(e) => set("remarks", e.target.value)} /></Field>}
        </div>
      </Card>

      <Card>
        <CardHeader title="Detail material" description={isTf ? "Qty transfer terisi otomatis dari Flowmeter Akhir − Flowmeter Awal (bisa diubah)." : "Beberapa No Lambung dipisah koma: qty dibagi rata per No Lambung (seperti OGDC)."}
          actions={<Button size="sm" variant="outline" onClick={() => setLines((l) => [...l, nl()])}><Plus /> Tambah baris</Button>} />
        <div className="divide-y divide-border">
          {lines.map((l, i) => {
            const m = mMap.get(l.materialId);
            const avail = m ? m.cur + (origQty.get(m.id) ?? 0) : 0;
            const over = !isIn && m && Number(l.qty) > avail;
            return (
              <div key={l.key} className={isTf ? "grid gap-3 p-4 md:grid-cols-4 lg:grid-cols-[2fr_repeat(5,1fr)_auto] md:items-end" : "grid gap-3 p-4 md:grid-cols-[2fr_1fr_1fr_1.4fr_auto] md:items-end"}>
                <Field label={`Material ${i + 1}`}><Combobox options={opts} value={l.materialId} onChange={(v) => setLine(l.key, { materialId: v, satuan: mMap.get(v)?.satuan ?? "" })} /></Field>
                {isTf && <>
                  <Field label="Sounding awal"><Input type="number" step="any" value={l.sa} onChange={(e) => setLine(l.key, { sa: e.target.value })} /></Field>
                  <Field label="Sounding akhir"><Input type="number" step="any" value={l.sk} onChange={(e) => setLine(l.key, { sk: e.target.value })} /></Field>
                  <Field label="Flowmeter awal"><Input type="number" step="any" value={l.fa} onChange={(e) => setLine(l.key, flow(l, { fa: e.target.value }))} /></Field>
                  <Field label="Flowmeter akhir"><Input type="number" step="any" value={l.fk} onChange={(e) => setLine(l.key, flow(l, { fk: e.target.value }))} /></Field>
                </>}
                <Field label={isIn ? "Qty IN" : isTf ? "Qty transfer" : "Qty OUT"} error={over ? `Stok tersedia ${fmtQty(avail)}` : undefined} hint={m ? `Stok ${fmtQty(avail, m.satuan)}${origQty.get(m.id) ? " (termasuk qty lama)" : ""}` : undefined}>
                  <Input type="number" inputMode="decimal" min="0" step="any" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} aria-invalid={!!over} />
                </Field>
                {!isTf && <Field label="Satuan"><Input value={l.satuan} onChange={(e) => setLine(l.key, { satuan: e.target.value.toUpperCase() })} /></Field>}
                {!isTf && <Field label="No Lambung"><Input value={l.noLambung} onChange={(e) => setLine(l.key, { noLambung: e.target.value.toUpperCase() })} placeholder="mis. KKJ1234, KKJ5678" /></Field>}
                <Button variant="ghost" size="sm" aria-label="Hapus baris" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 /></Button>
              </div>
            );
          })}
        </div>
      </Card>
      {editId && (
        <Card className="border-l-[3px] border-l-accent p-4">
          <Field label="Alasan edit" required hint="Wajib diisi. Tercatat di Riwayat bersama versi lama transaksi.">
            <Input value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="mis. qty salah ketik, salah material, salah tujuan" maxLength={300} />
          </Field>
        </Card>
      )}
      {err && <ErrorState message={err} />}
      <div className="flex justify-end gap-2">
        <Button size="lg" loading={busy} onClick={submit}><Save /> {mode === "REQUEST" ? "Kirim pengajuan" : editId ? "Simpan perubahan" : isTf ? "Simpan transfer" : `Simpan Data ${isIn ? "IN" : "OUT"}`}</Button>
      </div>
    </div>
  );
}
