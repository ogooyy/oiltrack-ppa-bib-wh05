"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader, Field, Input, Badge } from "@/components/ui/primitives";
import { saveTemplateAction } from "../actions";

interface T { id: string; doc_type: string; name: string; is_official: boolean; config: { title?: string; watermark?: string; signatures?: string[]; footer?: string } }

export function TemplateEditor({ t, canEdit }: { t: T; canEdit: boolean }) {
  const [f, setF] = React.useState({ title: t.config.title ?? "", watermark: t.config.watermark ?? "", signatures: (t.config.signatures ?? []).join(", "), footer: t.config.footer ?? "", official: t.is_official });
  const [busy, setBusy] = React.useState(false);
  return (
    <Card>
      <CardHeader title={t.name} description={t.doc_type} actions={f.official ? <Badge tone="success">Resmi</Badge> : <Badge tone="warning">Draft template</Badge>} />
      <div className="space-y-3 p-4">
        <Field label="Judul dokumen"><Input disabled={!canEdit} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Watermark (kosongkan untuk template resmi)"><Input disabled={!canEdit} value={f.watermark} onChange={(e) => setF({ ...f, watermark: e.target.value })} /></Field>
        <Field label="Kotak tanda tangan" hint="Pisahkan dengan koma, maks 4. Tanda tangan diisi manual — tidak ada tanda tangan otomatis."><Input disabled={!canEdit} value={f.signatures} onChange={(e) => setF({ ...f, signatures: e.target.value })} /></Field>
        <Field label="Footer"><Input disabled={!canEdit} value={f.footer} onChange={(e) => setF({ ...f, footer: e.target.value })} /></Field>
        {canEdit && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.official} onChange={(e) => setF({ ...f, official: e.target.checked })} /> Template resmi</label>}
        {canEdit && <Button loading={busy} onClick={async () => { setBusy(true); const r = await saveTemplateAction(t.id, { title: f.title, watermark: f.watermark, signatures: f.signatures.split(",").map((x) => x.trim()).filter(Boolean), footer: f.footer }, f.official); setBusy(false); if (r.ok) toast.success("Template disimpan"); else toast.error(r.error); }}>Simpan</Button>}
      </div>
    </Card>
  );
}
