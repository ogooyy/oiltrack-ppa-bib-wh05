"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card, CardHeader, Input, EmptyState, ErrorState } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { saveStationMaterialsAction } from "./actions";

interface Station { id: string; code: string; name: string }
interface Material { id: string; material_code: string; description: string; base_uom: string; is_active: boolean }

export function StationMaterialsEditor({ stations, materials, mapping, canEdit }: { stations: Station[]; materials: Material[]; mapping: { lube_station_id: string; material_id: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [stationId, setStationId] = React.useState(stations[0]?.id ?? "");
  const saved = React.useMemo(() => new Set(mapping.filter((m) => m.lube_station_id === stationId).map((m) => m.material_id)), [mapping, stationId]);
  const [sel, setSel] = React.useState<Set<string>>(saved);
  const [q, setQ] = React.useState("");
  const [onlySelected, setOnlySelected] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const counts = React.useMemo(() => { const c = new Map<string, number>(); for (const m of mapping) c.set(m.lube_station_id, (c.get(m.lube_station_id) ?? 0) + 1); return c; }, [mapping]);

  const pick = (id: string) => { setStationId(id); setSel(new Set(mapping.filter((m) => m.lube_station_id === id).map((m) => m.material_id))); setErr(null); };
  const dirty = sel.size !== saved.size || [...sel].some((x) => !saved.has(x));
  const term = q.trim().toLowerCase();
  const list = materials.filter((m) => (!onlySelected || sel.has(m.id)) && (!term || `${m.material_code} ${m.description}`.toLowerCase().includes(term)));

  const save = async () => {
    setBusy(true); setErr(null);
    const r = await saveStationMaterialsAction({ stationId, materialIds: [...sel] });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`Tersimpan · ${r.data.count} material`); router.refresh();
  };

  if (!stations.length) return <EmptyState title="Belum ada lube station" description="Tambahkan di Master Data → Lube Station." />;
  return (
    <div className="grid gap-4 md:grid-cols-[220px_1fr]">
      <Card>
        <CardHeader title="Lube Station" />
        <div className="max-h-[70vh] overflow-y-auto p-2">{stations.map((s) => (
          <button key={s.id} type="button" onClick={() => pick(s.id)} disabled={dirty && s.id !== stationId}
            className={cn("flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm disabled:opacity-50", s.id === stationId ? "bg-primary/10 font-medium" : "hover:bg-muted/40")}>
            <span>{s.code}<span className="block text-xs text-muted">{s.name}</span></span>
            <span className="text-xs text-muted">{counts.get(s.id) ?? 0}</span>
          </button>))}</div>
      </Card>
      <Card>
        <CardHeader title={`${stations.find((s) => s.id === stationId)?.code ?? ""} · ${sel.size} material dipilih`}
          actions={canEdit ? <div className="flex gap-2">{dirty && <Button size="sm" variant="ghost" onClick={() => setSel(saved)}>Batal</Button>}<Button size="sm" loading={busy} disabled={!dirty} onClick={save}>Simpan</Button></div> : undefined} />
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-3">
          <Input placeholder="Cari kode / deskripsi…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} /> Hanya yang dipilih</label>
          {dirty && <span className="text-xs text-warning">Ada perubahan belum disimpan</span>}
        </div>
        {err && <div className="p-3"><ErrorState message={err} /></div>}
        <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">{list.map((m) => (
          <li key={m.id}><label className={cn("flex items-center gap-3 px-4 py-2 text-sm", canEdit && "cursor-pointer hover:bg-muted/30")}>
            <input type="checkbox" disabled={!canEdit} checked={sel.has(m.id)} onChange={(e) => setSel((p) => { const n = new Set(p); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} />
            <span className="w-36 shrink-0 font-mono text-xs">{m.material_code}</span>
            <span className="flex-1">{m.description}{!m.is_active && <span className="ml-2 text-xs text-muted">(nonaktif)</span>}</span>
            <span className="text-xs text-muted">{m.base_uom}</span>
          </label></li>))}
          {!list.length && <li className="p-6 text-center text-sm text-muted">Tidak ada material</li>}
        </ul>
      </Card>
    </div>
  );
}
