import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { integrationStatus } from "@/lib/env";
import { PageHeader, ErrorState } from "@/components/ui/primitives";
import { UsersView } from "./users-view";

export const metadata: Metadata = { title: "Manage User" };

export default async function UsersPage() {
  const s = await requireRole("SUPER_ADMIN");
  const sb = await supabaseServer();
  const [profiles, roles, roleDefs, locs, vendors] = await Promise.all([
    sb.from("profiles").select("id, email, full_name, employee_id, is_active, created_at, last_seen_at, vendor_id").order("full_name"),
    sb.from("user_roles").select("user_id, role_code, location_id"),
    sb.from("roles").select("code, name, description").in("code", ["SUPER_ADMIN", "ADMIN", "OPERATOR", "OILMAN", "GENERAL", "VENDOR"]).order("sort_order"),
    sb.from("locations").select("id, code, name").eq("location_type", "LUBE_STATION").order("code"),
    sb.from("vendors").select("id, code").order("code"),
  ]);
  if (profiles.error) return <ErrorState message={profiles.error.message} />;
  const adminKey = integrationStatus().adminKey;
  return (
    <div>
      <PageHeader title="Manage User" eyebrow="Master · User" description="Tambah user dengan username dan password, atur role, ganti password, nonaktifkan, atau hapus. Klik baris untuk mengedit." />
      {!adminKey && <div className="mb-4"><ErrorState message="SUPABASE_SECRET_KEY belum dikonfigurasi di Vercel. Mengubah role dan status tetap bisa, tetapi menambah user, mengganti password, dan menghapus user belum bisa." /></div>}
      <UsersView me={s.userId} profiles={profiles.data ?? []} roles={roles.data ?? []} roleDefs={roleDefs.data ?? []} lubeLocations={locs.data ?? []} vendors={vendors.data ?? []} canManage={adminKey} />
    </div>
  );
}
