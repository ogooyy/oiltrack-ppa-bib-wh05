import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getSession } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signOutAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/primitives";
import { LogoMark } from "@/components/layout/logo";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.isActive) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md text-center">
          <LogoMark className="mx-auto size-12" />
          <h1 className="mt-4 text-lg font-semibold">Akun belum aktif</h1>
          <p className="mt-2 text-sm text-muted">Akun {s.email} belum diaktifkan atau sudah dinonaktifkan. OILTRACK hanya dapat diakses oleh user yang diundang Super Admin.</p>
          <form action={signOutAction} className="mt-6"><Button variant="outline">Keluar</Button></form>
        </div>
      </div>
    );
  }
  const supabase = await supabaseServer();
  const { data: shifts } = await supabase.from("shift_definitions").select("shift_no, name, start_time, end_time").eq("is_active", true).order("shift_no");
  return (
    <AppShell user={{ name: s.fullName, email: s.email, roles: s.roles.map((r) => r.role_code) }} shifts={shifts ?? []}>
      {children}
    </AppShell>
  );
}
