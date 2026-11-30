"use client";

import * as React from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Keeps an unsent form draft on this device (never used as data storage; cleared after the server confirms). */
export function useDraft<T>(key: string, initial: T) {
  const [value, setValue] = React.useState<T>(initial);
  const [restored, setRestored] = React.useState(false);
  React.useEffect(() => {
    try { const raw = localStorage.getItem(`ot-draft:${key}`); if (raw) { setValue({ ...initial, ...JSON.parse(raw) }); setRestored(true); } } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  React.useEffect(() => { try { localStorage.setItem(`ot-draft:${key}`, JSON.stringify(value)); } catch { /* ignore */ } }, [key, value]);
  const clear = React.useCallback(() => { try { localStorage.removeItem(`ot-draft:${key}`); } catch { /* ignore */ } setValue(initial); setRestored(false); }, [key, initial]);
  return { value, setValue, clear, restored };
}

/** One idempotency key per submission attempt; reused on retry/double click, renewed after success. */
export function useIdempotencyKey() {
  const [k, setK] = React.useState<string>(() => crypto.randomUUID());
  return { key: k, renew: () => setK(crypto.randomUUID()) };
}

/** Upload files to the private bucket and register them. Paths are random; reads use signed URLs. */
export async function uploadAttachments(entityType: string, entityId: string, files: File[], category: string) {
  const sb = supabaseBrowser();
  const { data: u } = await sb.auth.getUser();
  const errors: string[] = [];
  for (const f of files) {
    if (f.size > 10 * 1024 * 1024) { errors.push(`${f.name}: maksimal 10 MB`); continue; }
    const ext = f.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const path = `${entityType.toLowerCase()}/${entityId}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from("oiltrack-private").upload(path, f, { contentType: f.type, upsert: false });
    if (up.error) { errors.push(`${f.name}: ${up.error.message}`); continue; }
    const ins = await sb.from("attachments").insert({ entity_type: entityType, entity_id: entityId, category, path, file_name: f.name, mime_type: f.type, size_bytes: f.size, uploaded_by: u.user?.id });
    if (ins.error) errors.push(`${f.name}: ${ins.error.message}`);
  }
  return errors;
}
