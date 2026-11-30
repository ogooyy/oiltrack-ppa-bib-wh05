import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/app/(auth)/auth-card";
import { SetPasswordForm } from "./set-password-form";
import { getSession } from "@/lib/server/session";

export const metadata: Metadata = { title: "Buat password" };

export default async function SetPasswordPage() {
  const s = await getSession();
  if (!s) redirect("/login?error=link");
  return (
    <AuthCard title="Buat password" subtitle={`Akun ${s.email}. Password ini dipakai untuk login berikutnya.`}>
      <SetPasswordForm />
    </AuthCard>
  );
}
