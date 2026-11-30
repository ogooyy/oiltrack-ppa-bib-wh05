import "server-only";
import { supabaseServer } from "@/lib/supabase/server";

export type ActionResult<T = Record<string, unknown>> = { ok: true; data: T } | { ok: false; error: string; code: string | null };

function parse(msg: string) {
  const m = msg.match(/^([A-Z_]+):\s*([\s\S]*)$/);
  return m ? { code: m[1], error: m[2] } : { code: null, error: msg };
}

/** Calls a Postgres RPC as the signed-in user. All business validation happens in the DB function. */
export async function callRpc<T = Record<string, unknown>>(fn: string, args: Record<string, unknown>): Promise<ActionResult<T>> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const p = parse(error.message);
    if (error.code === "42501" && !p.code) return { ok: false, code: "FORBIDDEN", error: "Anda tidak memiliki izin untuk aksi ini." };
    return { ok: false, ...p };
  }
  return { ok: true, data: data as T };
}
