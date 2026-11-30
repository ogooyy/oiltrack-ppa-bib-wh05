import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { PageHeader } from "@/components/ui/primitives";
import { StationMaterialsEditor } from "./editor";

export const metadata: Metadata = { title: "Material per Lube Station" };

export default async function LubeStationMaterialsPage() {
  const s = await requireSession();
  const sb = await supabaseServer();
  const [ls, mats, map] = await Promise.all([
    sb.from("lube_stations").select("id, code, name").order("code"),
    sb.from("materials").select("id, material_code, description, base_uom, is_active").order("material_code"),
    sb.from("lube_station_materials").select("lube_station_id, material_id"),
  ]);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Material per Lube Station" description="Daftar material yang dilayani tiap lube station (SLOC). Dipakai untuk memfilter pilihan material di form transfer." />
      <StationMaterialsEditor stations={ls.data ?? []} materials={mats.data ?? []} mapping={map.data ?? []} canEdit={s.roles.some((r) => r.role_code === "SUPER_ADMIN")} />
    </div>
  );
}
