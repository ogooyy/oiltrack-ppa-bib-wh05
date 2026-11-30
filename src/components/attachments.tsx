"use client";

import * as React from "react";
import { Paperclip, Upload, FileText, Image as ImageIcon, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supabaseBrowser } from "@/lib/supabase/client";
import { uploadAttachments } from "@/lib/client-hooks";
import { Button } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/utils";

export function FilePicker({ label, files, onChange, accept = "image/*,application/pdf", capture }: { label: string; files: File[]; onChange: (f: File[]) => void; accept?: string; capture?: boolean }) {
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <div>
      <input ref={ref} type="file" multiple accept={accept} capture={capture ? "environment" : undefined} className="hidden"
        onChange={(e) => { onChange([...files, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
      <Button type="button" variant="outline" size="sm" onClick={() => ref.current?.click()}><Paperclip /> {label}</Button>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs">{files.map((f, i) => (
          <li key={i} className="flex items-center gap-2"><FileText className="size-3.5 text-muted" />{f.name} <span className="text-muted">({Math.round(f.size / 1024)} KB)</span>
            <button type="button" className="text-danger" onClick={() => onChange(files.filter((_, j) => j !== i))}>hapus</button></li>
        ))}</ul>
      )}
    </div>
  );
}

interface Att { id: string; file_name: string; mime_type: string | null; path: string; category: string | null; created_at: string }

/** Lists attachments with short-lived signed URLs; optional upload (e.g. signed documents). */
export function AttachmentList({ entityType, entityId, uploadCategory, uploadLabel = "Upload dokumen" }: { entityType: string; entityId: string; uploadCategory?: string; uploadLabel?: string }) {
  const [items, setItems] = React.useState<Att[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const ref = React.useRef<HTMLInputElement>(null);
  const load = React.useCallback(async () => {
    const { data } = await supabaseBrowser().from("attachments").select("id, file_name, mime_type, path, category, created_at").eq("entity_type", entityType).eq("entity_id", entityId).order("created_at");
    setItems((data ?? []) as Att[]);
  }, [entityType, entityId]);
  React.useEffect(() => { load(); }, [load]);
  const open = async (a: Att) => {
    const { data, error } = await supabaseBrowser().storage.from("oiltrack-private").createSignedUrl(a.path, 120);
    if (error || !data) return toast.error("Gagal membuka file: " + (error?.message ?? ""));
    window.open(data.signedUrl, "_blank", "noopener");
  };
  return (
    <div className="space-y-2">
      {items === null ? <p className="text-xs text-muted">Memuat lampiran…</p> : items.length === 0 ? <p className="text-xs text-muted">Belum ada lampiran.</p> : (
        <ul className="space-y-1">{items.map((a) => (
          <li key={a.id}><button onClick={() => open(a)} className="flex items-center gap-2 text-sm text-navy-2 hover:underline dark:text-accent">
            {a.mime_type?.startsWith("image/") ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}{a.file_name}<ExternalLink className="size-3" />
            <span className="text-xs text-muted">{a.category} · {fmtDateTime(a.created_at)}</span></button></li>
        ))}</ul>
      )}
      {uploadCategory && (<>
        <input ref={ref} type="file" accept="image/*,application/pdf" className="hidden" onChange={async (e) => {
          const files = Array.from(e.target.files ?? []); e.target.value = ""; if (!files.length) return;
          setBusy(true); const errs = await uploadAttachments(entityType, entityId, files, uploadCategory); setBusy(false);
          if (errs.length) toast.error(errs.join("\n")); else toast.success("Dokumen terupload"); load();
        }} />
        <Button size="sm" variant="outline" loading={busy} onClick={() => ref.current?.click()}><Upload /> {uploadLabel}</Button>
      </>)}
    </div>
  );
}
