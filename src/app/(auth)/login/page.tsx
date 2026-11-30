import type { Metadata } from "next";
import { AuthCard } from "../auth-card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Login" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  return (
    <AuthCard title="Masuk ke OILTRACK" subtitle="Gunakan akun yang diundang oleh Super Admin.">
      <LoginForm next={next} />
    </AuthCard>
  );
}
