import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import { loadMaterials, loadLookups } from "@/lib/server/ogdc";
import type { FormMat } from "@/components/ogdc/trx-form";

export async function loadFormProps() {
  const sb = await supabaseServer();
  const [mats, lk, plans] = await Promise.all([
    loadMaterials({ activeOnly: true }), loadLookups(),
    sb.from("fillup_plans").select("fillup_no, vendor_name").neq("status", "Closed"),
  ]);
  const materials: FormMat[] = mats.map((m) => ({ id: m.id, pat: m.pat, description: m.description, vendor: m.vendor, satuan: m.satuan, cur: m.cur }));
  const seen = new Set<string>();
  const fillups = (plans.data ?? []).filter((p) => { const k = `${p.vendor_name}|${p.fillup_no}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((p) => ({ fillup_no: p.fillup_no, vendor: p.vendor_name ?? "" }));
  return {
    materials,
    vendors: lk.vendors.filter((v) => v.is_active && v.code !== "UNKNOWN").map((v) => v.code),
    slocs: lk.slocs.filter((s) => s.is_active).map((s) => s.name),
    fillups,
  };
}
