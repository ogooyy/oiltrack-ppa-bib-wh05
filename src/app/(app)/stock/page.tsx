import type { Metadata } from "next";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { str, uuid } from "@/lib/server/params";
import { PageHeader, ErrorState, Card } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { ExportMenu } from "@/components/export-menu";
import { StockTable, type StockRow } from "./stock-table";
import { todayWita } from "@/lib/utils";

export const metadata: Metadata = { title: "Stock Monitoring" };

export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  await requireSession();
  const sp = await searchParams;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(str(sp, "from")) ? str(sp, "from") : todayWita().slice(0, 8) + "01";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(str(sp, "to")) ? str(sp, "to") : todayWita();
  const location = uuid(sp, "location");
  const supabase = await supabaseServer();
  const [{ data, error }, { data: locs }, { data: setting }] = await Promise.all([
    supabase.rpc("get_stock_monitoring", { p_location: location, p_from: from, p_to: to }),
    supabase.from("locations").select("id, code, name").in("location_type", ["WAREHOUSE", "LUBE_STATION", "IN_TRANSIT"]).eq("is_active", true).order("code"),
    supabase.from("system_settings").select("value").eq("key", "consumption_window_days").maybeSingle(),
  ]);
  if (error) return <ErrorState message={`Gagal memuat stok: ${error.message}`} />;
  return (
    <div>
      <PageHeader title="Realtime Stock Monitoring" description={`Mutasi periode ${from} s/d ${to} · current stock real time · avg konsumsi rolling ${setting?.value ?? 30} hari`}
        actions={<Suspense><ExportMenu report="stock" extra={{ from, to }} /></Suspense>} />
      <Suspense>
        <FilterBar defaults={{ from, to }} selects={[{ name: "location", label: "Lokasi", options: (locs ?? []).map((l) => ({ value: l.id, label: `${l.code} · ${l.name}` })) }]} />
      </Suspense>
      <Card>
        <Suspense><StockTable rows={(data ?? []) as StockRow[]} initialStatus={str(sp, "status")} focusMaterial={uuid(sp, "material")} /></Suspense>
      </Card>
    </div>
  );
}
