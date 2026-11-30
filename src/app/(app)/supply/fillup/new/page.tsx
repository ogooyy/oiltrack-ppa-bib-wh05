import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader } from "@/components/ui/primitives";
import { FillupForm } from "./fillup-form";

export const metadata: Metadata = { title: "Buat Fill Up" };

export default async function NewFillupPage() {
  await requireRole("SUPPLY_PIC", "SUPERVISOR");
  const sb = await supabaseServer();
  const [vendors, sugg] = await Promise.all([
    sb.from("vendors").select("id, code, name, lead_time_days").eq("is_active", true).order("code"),
    sb.rpc("get_restock_suggestions", { p_vendor: null }),
  ]);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Buat Fill Up Request" description="Suggested = Max − Current − Open outstanding (min 0). Tanpa max stock, tidak ada rekomendasi." />
      <FillupForm vendors={vendors.data ?? []} suggestions={(sugg.data ?? []) as never} />
    </div>
  );
}
