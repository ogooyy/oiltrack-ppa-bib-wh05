import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { integrationStatus } from "@/lib/env";
import { PageHeader, Card, CardHeader, Badge } from "@/components/ui/primitives";
import { SettingsForms } from "./settings-forms";

export const metadata: Metadata = { title: "System Settings" };

export default async function SettingsPage() {
  await requireRole("SUPER_ADMIN");
  const sb = await supabaseServer();
  const [settings, shifts, docs] = await Promise.all([
    sb.from("system_settings").select("key, value, description").order("key"),
    sb.from("shift_definitions").select("*").order("shift_no"),
    sb.from("document_types").select("*").order("code"),
  ]);
  const st = integrationStatus();
  const pill = (ok: boolean, yes: string, no: string) => <Badge tone={ok ? "success" : "warning"}>{ok ? yes : no}</Badge>;
  return (
    <div className="space-y-4">
      <PageHeader title="System Settings" description="Konfigurasi operasional. Semua perubahan tercatat di Audit Trail." />
      <Card>
        <CardHeader title="Status integrasi" description="Nilai rahasia tidak pernah ditampilkan." />
        <div className="grid gap-3 p-4 text-sm sm:grid-cols-3">
          <div>Database (Supabase) {pill(st.database, "Connected", "Not configured")}</div>
          <div>Server secret key {pill(st.adminKey, "Configured", "Missing")}</div>
          <div>Email (Resend) {pill(st.email, "Configured", "Not configured")}</div>
        </div>
      </Card>
      <SettingsForms settings={settings.data ?? []} shifts={shifts.data ?? []} docs={docs.data ?? []} />
    </div>
  );
}
