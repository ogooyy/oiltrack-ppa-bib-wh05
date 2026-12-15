"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Printer, ClipboardCheck, CheckCheck, Eraser, Eye, FileText, Send, Search, X, Plus } from "lucide-react";
import { Button, Card, CardHeader, Field, Input, NativeSelect, Badge, ErrorState } from "@/components/ui/primitives";
import { Modal, ConfirmDialog } from "@/components/ui/overlays";
import { SimpleTable } from "@/components/ogdc/kpi";
import { filterOpname, scopeQuery, scopeText, type OpnameMat, type OpnameScope } from "@/lib/opname";
import { submitOpnameAction, decideOpnameAction } from "@/app/(app)/ogdc-actions";
import { fmtQty, fmtDateTime, todayWita } from "@/lib/utils";

export interface OpnameRec {
  id: string; opname_no: string; counted_at: string; status: string; pic_name: string | null; notes: string | null;
  items: { pat: string; description: string; system: number; physical: number; variance: number; reason: string | null }[];
}

type Entry = { qty: string; reason: string };
const DRAFT_KEY = "oiltrack:opname-draft";
const PICK_KEY = "oiltrack:opname-picked";
const SHIFTS = ["Shift 1", "Shift 2", "Non Shift"];

function loadDraft(): Record<string, Entry> {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "{}") as Record<string, Entry>; } catch { return {}; }
}

/** Search box that adds materials one by one (PAT or description). */
function MaterialPicker({ mats, picked, onAdd }: { mats: OpnameMat[]; picked: string[]; onAdd: (id: string) => void }) {
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [hi, setHi] = React.useState(0);
  const taken = React.useMemo(() => new Set(picked), [picked]);
  const results = React.useMemo(() => {
    const t = q.trim().toUpperCase();
    if (!t) return [];
    const words = t.split(/\s+/);
    return mats.filter((m) => !taken.has(m.id) && words.every((w) => `${m.pat} ${m.description} ${m.vendor}`.toUpperCase().includes(w))).slice(0, 8);
  }, [q, mats, taken]);
  const add = (id: string) => { onAdd(id); setQ(""); setHi(0); };
  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <Input value={q} className="pl-9" placeholder="Ketik PAT atau nama material, lalu Enter / klik untuk menambah"
        role="combobox" aria-expanded={open && results.length > 0} aria-controls="opname-pick-list" aria-label="Cari material untuk opname"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, results.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter" && results[hi]) { e.preventDefault(); add(results[hi].id); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {open && q.trim() && (
        <ul id="opname-pick-list" role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-md border border-rule bg-surface py-1 shadow-[0_16px_32px_-16px_rgba(0,0,0,0.3)]">
          {results.length ? results.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === hi}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(m.id)} onMouseEnter={() => setHi(i)}
                className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-sm ${i === hi ? "bg-surface-2" : ""}`}>
                <Plus className="size-4 shrink-0 text-accent" />
                <span className="mono w-32 shrink-0 text-xs">{m.pat}</span>
                <span className="min-w-0 flex-1 truncate">{m.description}</span>
                <span className="shrink-0 text-xs text-muted">{m.vendor} · {fmtQty(m.cur)} {m.satuan}</span>
              </button>
            </li>
          )) : <li className="px-3 py-2 text-sm text-muted">Tidak ada material cocok{q.trim() ? " atau sudah dipilih" : ""}.</li>}
        </ul>
      )}
    </div>
  );
}

function VarianceCell({ v, satuan }: { v: number | null; satuan?: string }) {
  if (v == null) return <span className="text-muted">—</span>;
  if (v === 0) return <span className="num text-success">0</span>;
  return <span className={`num font-semibold ${v < 0 ? "text-danger" : "text-success"}`}>{v > 0 ? "+" : "−"}{fmtQty(Math.abs(v))}{satuan ? ` ${satuan}` : ""}</span>;
}

export function OpnameView({ mats, recs, me, canSubmit, canPost }: { mats: OpnameMat[]; recs: OpnameRec[]; me: string; canSubmit: boolean; canPost: boolean }) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"material" | "filter">("material");
  const [picked, setPicked] = React.useState<string[]>([]);
  const [scope, setScope] = React.useState<OpnameScope>({ nonzero: false });
  const [sheet, setSheet] = React.useState({ sys: true, date: todayWita(), shift: "" });
  const [entries, setEntries] = React.useState<Record<string, Entry>>({});
  const [pic, setPic] = React.useState(me);
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<OpnameRec | null>(null);
  const [reject, setReject] = React.useState<OpnameRec | null>(null);
  const [idem, setIdem] = React.useState(() => crypto.randomUUID());

  React.useEffect(() => {
    setEntries(loadDraft());
    try { const p = JSON.parse(localStorage.getItem(PICK_KEY) ?? "[]"); if (Array.isArray(p)) setPicked(p.filter((x) => typeof x === "string")); } catch { /* storage unavailable */ }
  }, []);
  React.useEffect(() => { try { localStorage.setItem(PICK_KEY, JSON.stringify(picked)); } catch { /* storage unavailable */ } }, [picked]);
  React.useEffect(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(entries)); } catch { /* storage unavailable */ } }, [entries]);

  const vendors = React.useMemo(() => [...new Set(mats.map((m) => m.vendor).filter(Boolean))].sort(), [mats]);
  const types = React.useMemo(() => [...new Set(mats.map((m) => m.oil_type).filter(Boolean))].sort(), [mats]);
  const cats = React.useMemo(() => [...new Set(mats.map((m) => m.category))].sort(), [mats]);
  const effScope: OpnameScope = mode === "material" ? { ids: picked } : scope;
  const rows = React.useMemo(() => (mode === "material" && !picked.length ? [] : filterOpname(mats, effScope)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mats, mode, picked, scope]);
  const filled = React.useMemo(() => mats.filter((m) => (entries[m.id]?.qty ?? "") !== ""), [mats, entries]);
  const variances = filled.filter((m) => Number(entries[m.id].qty) !== m.cur);

  const setEntry = (id: string, p: Partial<Entry>) => setEntries((e) => ({ ...e, [id]: { qty: e[id]?.qty ?? "", reason: e[id]?.reason ?? "", ...p } }));
  const printHref = `/print/opname-sheet?${scopeQuery({ ...effScope, ...sheet })}`;

  const submit = async () => {
    setErr(null);
    if (!filled.length) return setErr("Belum ada hasil hitung yang diisi.");
    const bad = filled.find((m) => !(Number(entries[m.id].qty) >= 0));
    if (bad) return setErr(`Qty fisik ${bad.pat} tidak valid.`);
    const noReason = variances.find((m) => !entries[m.id].reason.trim());
    if (noReason) return setErr(`Isi keterangan untuk material yang selisih: ${noReason.pat} ${noReason.description}.`);
    setBusy(true);
    const r = await submitOpnameAction({ idempotency_key: idem, pic_name: pic, notes, items: filled.map((m) => ({ material_id: m.id, physical_qty: Number(entries[m.id].qty), reason: entries[m.id].reason.trim() || undefined })) });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`Hasil opname ${r.data.opname_no} tersimpan${r.data.has_variance ? " · ada selisih, perlu diposting" : " · tidak ada selisih"}.`);
    setEntries({}); setNotes(""); setIdem(crypto.randomUUID());
    router.refresh();
  };

  const post = async (o: OpnameRec) => {
    const r = await decideOpnameAction(o.id, true);
    if (!r.ok) return toast.error(r.error);
    toast.success(`${o.opname_no} diposting: ${r.data.adjustments} penyesuaian stok.`);
    setDetail(null); router.refresh();
  };

  return (
    <div className="space-y-5">
      {/* 1. Scope + sheet */}
      <Card>
        <CardHeader title="1 · Pilih material & cetak lembar cek" description={mode === "material" ? (picked.length ? `${picked.length} material dipilih` : "Belum ada material dipilih") : `${rows.length} material · ${scopeText(scope)}`}
          actions={<div role="tablist" aria-label="Cara memilih material" className="flex rounded-md border border-rule p-0.5">
            {([["material", "Per material"], ["filter", "Per filter"]] as const).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
                className={`mono cursor-pointer rounded-sm px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide transition-colors ${mode === k ? "bg-navy text-white dark:bg-accent dark:text-navy" : "text-muted hover:text-foreground"}`}>{label}</button>
            ))}
          </div>} />
        {mode === "material" ? (
          <div className="space-y-3 p-4">
            <MaterialPicker mats={mats} picked={picked} onAdd={(id) => setPicked((p) => [...p, id])} />
            {picked.length ? (
              <div className="rounded-md border border-border">
                <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
                  <span className="eyebrow text-muted">{picked.length} material dipilih</span>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setPicked([])}><X /> Hapus semua</Button>
                </div>
                <ol className="divide-y divide-border">
                  {rows.map((m, i) => (
                    <li key={m.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                      <span className="mono w-6 text-right text-xs text-muted">{i + 1}</span>
                      <span className="mono w-32 shrink-0 text-xs">{m.pat}</span>
                      <span className="min-w-0 flex-1 truncate">{m.description}</span>
                      <span className="hidden shrink-0 text-xs text-muted sm:inline">{m.vendor} · {fmtQty(m.cur)} {m.satuan}</span>
                      <button type="button" onClick={() => setPicked((p) => p.filter((x) => x !== m.id))} aria-label={`Hapus ${m.pat}`}
                        className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-danger"><X className="size-4" /></button>
                    </li>
                  ))}
                </ol>
              </div>
            ) : <p className="text-sm text-muted">Belum ada material dipilih. Cari lalu tambahkan material yang mau dicek, satu atau beberapa.</p>}
          </div>
        ) : (<>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Vendor"><NativeSelect value={scope.vendor ?? ""} onChange={(e) => setScope({ ...scope, vendor: e.target.value || undefined })}><option value="">Semua vendor</option>{vendors.map((v) => <option key={v}>{v}</option>)}</NativeSelect></Field>
          <Field label="Jenis"><NativeSelect value={scope.type ?? ""} onChange={(e) => setScope({ ...scope, type: e.target.value || undefined })}><option value="">Semua jenis</option>{types.map((v) => <option key={v}>{v}</option>)}</NativeSelect></Field>
          <Field label="Kategori"><NativeSelect value={scope.cat ?? ""} onChange={(e) => setScope({ ...scope, cat: e.target.value || undefined })}><option value="">Semua kategori</option>{cats.map((v) => <option key={v}>{v}</option>)}</NativeSelect></Field>
          <Field label="Cari material"><Input value={scope.q ?? ""} onChange={(e) => setScope({ ...scope, q: e.target.value || undefined })} placeholder="PAT atau deskripsi" /></Field>
        </div>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-t border-border px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={!!scope.nonzero} onChange={(e) => setScope({ ...scope, nonzero: e.target.checked })} /> Hanya material yang ada stok</label>
        </div></>)}
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-t border-border px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--accent)]" checked={sheet.sys} onChange={(e) => setSheet({ ...sheet, sys: e.target.checked })} /> Tampilkan stok sistem di lembar</label>
          <Field label="Tanggal opname" className="w-40"><Input type="date" value={sheet.date} onChange={(e) => setSheet({ ...sheet, date: e.target.value })} /></Field>
          <Field label="Shift" className="w-36"><NativeSelect value={sheet.shift} onChange={(e) => setSheet({ ...sheet, shift: e.target.value })}><option value="">—</option>{SHIFTS.map((s) => <option key={s}>{s}</option>)}</NativeSelect></Field>
          <div className="ml-auto flex gap-2">
            <Button asChild variant="outline" disabled={!rows.length}><a href={printHref} target="_blank" rel="noreferrer"><Printer /> Cetak lembar cek ({rows.length})</a></Button>
          </div>
        </div>
        {!sheet.sys && <p className="border-t border-border px-4 py-2 text-xs text-muted">Blind count: kolom stok sistem disembunyikan supaya penghitung tidak terpengaruh angka sistem.</p>}
      </Card>

      {/* 2. Count entry */}
      <Card>
        <CardHeader title="2 · Input hasil hitung fisik" description={`${filled.length} material terisi · ${variances.length} selisih · draf tersimpan otomatis di perangkat ini`}
          actions={<div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setEntries((e) => { const n = { ...e }; for (const m of rows) if (!n[m.id]?.qty) n[m.id] = { qty: String(m.cur), reason: n[m.id]?.reason ?? "" }; return n; })}><CheckCheck /> Isi = stok sistem</Button>
            <Button size="sm" variant="ghost" onClick={() => setEntries({})}><Eraser /> Kosongkan</Button>
          </div>} />
        <SimpleTable empty="Tidak ada material dalam lingkup ini"
          head={["Part number", "Material", "Vendor", "Stok sistem", "Fisik", "Selisih", "Keterangan"]} align={["l", "l", "l", "r", "l", "r", "l"]}
          rows={rows.map((m) => {
            const e = entries[m.id];
            const v = e?.qty ? Number(e.qty) - m.cur : null;
            return [
              <span key="p" className="mono text-xs">{m.pat}</span>,
              <span key="d" className="text-xs">{m.description}<span className="block text-muted">{m.kemasan}</span></span>,
              m.vendor,
              <span key="s" className="whitespace-nowrap">{fmtQty(m.cur)} <span className="text-xs text-muted">{m.satuan}</span></span>,
              <Input key="q" type="number" inputMode="decimal" min="0" step="any" className="h-8 w-28 text-right num" value={e?.qty ?? ""} onChange={(ev) => setEntry(m.id, { qty: ev.target.value })} aria-label={`Fisik ${m.pat}`} />,
              <VarianceCell key="v" v={v} />,
              <Input key="r" className="h-8 min-w-44" value={e?.reason ?? ""} onChange={(ev) => setEntry(m.id, { reason: ev.target.value })} placeholder={v ? "Wajib jika selisih" : ""} aria-invalid={!!v && !e?.reason?.trim()} />,
            ];
          })} />
        <div className="grid gap-3 border-t border-border p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
          <Field label="PIC penghitung"><Input value={pic} onChange={(e) => setPic(e.target.value)} /></Field>
          <Field label="Catatan"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="opsional, mis. opname bulanan Desember" /></Field>
          <Button loading={busy} disabled={!canSubmit || !filled.length} onClick={submit}><Send /> Simpan hasil ({filled.length})</Button>
        </div>
        <p className="px-4 pb-3 text-xs text-muted">Stok sistem dicatat ulang saat disimpan. Jika ada transaksi IN/OUT setelah halaman dibuka, selisih dihitung dari stok terbaru.</p>
        {err && <div className="px-4 pb-4"><ErrorState message={err} /></div>}
      </Card>

      {/* 3. History */}
      <Card>
        <CardHeader title="3 · Riwayat stock opname" description="Hasil yang ada selisih perlu diposting agar stok sistem disesuaikan dengan fisik." />
        <SimpleTable empty="Belum ada stock opname"
          head={["No opname", "Waktu", "PIC", "Item", "Selisih", "Status", ""]} align={["l", "l", "l", "r", "r", "l", "r"]}
          rows={recs.map((o) => {
            const nv = o.items.filter((i) => i.variance !== 0).length;
            return [
              <span key="n" className="mono text-xs">{o.opname_no}</span>,
              <span key="t" className="whitespace-nowrap text-xs">{fmtDateTime(o.counted_at)}</span>,
              o.pic_name ?? "-",
              o.items.length,
              nv ? <span key="v" className="font-semibold text-danger">{nv}</span> : <span key="v" className="text-success">0</span>,
              o.status === "APPROVED" ? <Badge key="s" tone="success">Diposting</Badge> : o.status === "REJECTED" ? <Badge key="s" tone="danger">Ditolak</Badge> : nv ? <Badge key="s" tone="warning">Perlu posting</Badge> : <Badge key="s" tone="neutral">Sesuai</Badge>,
              <div key="a" className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setDetail(o)}><Eye /> Detail</Button>
                <Button asChild size="sm" variant="ghost" className="h-7 w-7 px-0" aria-label="Cetak berita acara" title="Cetak berita acara"><a href={`/print/opname/${o.id}`} target="_blank" rel="noreferrer"><FileText /></a></Button>
              </div>,
            ];
          })} />
      </Card>

      <Modal open={!!detail} onOpenChange={(o) => !o && setDetail(null)} size="xl" title={detail?.opname_no ?? ""}
        description={detail ? `${fmtDateTime(detail.counted_at)} · PIC ${detail.pic_name ?? "-"}${detail.notes ? ` · ${detail.notes}` : ""}` : undefined}
        footer={detail ? <>
          {canPost && detail.status === "SUBMITTED" && <Button variant="ghost" className="mr-auto text-danger hover:text-danger" onClick={() => { setReject(detail); setDetail(null); }}>Tolak</Button>}
          <Button asChild variant="outline"><a href={`/print/opname/${detail.id}`} target="_blank" rel="noreferrer"><Printer /> Cetak berita acara</a></Button>
          {canPost && detail.status === "SUBMITTED" && <Button onClick={() => post(detail)}><ClipboardCheck /> Posting ke stok</Button>}
        </> : undefined}>
        {detail && <>
          {detail.status === "SUBMITTED" && !canPost && <p className="mb-3 text-sm text-muted">Posting selisih dilakukan oleh Admin.</p>}
          <SimpleTable head={["Part number", "Material", "Sistem", "Fisik", "Selisih", "Keterangan"]} align={["l", "l", "r", "r", "r", "l"]}
            rows={detail.items.map((i) => [<span key="p" className="mono text-xs">{i.pat}</span>, <span key="d" className="text-xs">{i.description}</span>, fmtQty(i.system), fmtQty(i.physical), <VarianceCell key="v" v={i.variance} />, i.reason ?? ""])} />
        </>}
      </Modal>

      <ConfirmDialog open={!!reject} onOpenChange={(o) => !o && setReject(null)} title={`Tolak ${reject?.opname_no ?? ""}?`} tone="danger" requireReason confirmLabel="Tolak"
        description="Stok tidak diubah. Hasil hitung tetap tersimpan dengan status Ditolak."
        onConfirm={async (reason) => {
          const r = await decideOpnameAction(reject!.id, false, reason ?? "");
          if (!r.ok) { toast.error(r.error); throw new Error(r.error); }
          toast.success("Opname ditolak."); setReject(null); router.refresh();
        }} />
    </div>
  );
}
