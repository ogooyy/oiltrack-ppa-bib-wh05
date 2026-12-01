import type { Metadata } from "next";
import { requireSession } from "@/lib/server/session";
import { PageHeader, Card, CardHeader, Badge } from "@/components/ui/primitives";
import { SetPasswordForm } from "@/app/auth/set-password/set-password-form";
import { displayLogin } from "@/lib/validation";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
  const s = await requireSession();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Profil" />
      <Card className="space-y-2 p-4 text-sm">
        <div><span className="text-muted">Nama:</span> <b>{s.fullName}</b></div>
        {(() => { const d = displayLogin(s.email); return <div><span className="text-muted">{d.isUsername ? "Username" : "Email"}:</span> <span className="mono">{d.login}</span></div>; })()}
        <div className="flex flex-wrap gap-1"><span className="text-muted">Role:</span> {s.roles.map((r) => <Badge key={r.role_code + r.location_id} tone="info">{r.role_code.replaceAll("_", " ")}</Badge>)}</div>
      </Card>
      <Card><CardHeader title="Ganti password" /><div className="p-4"><SetPasswordForm /></div></Card>
    </div>
  );
}
