export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "../auth-card";
import { SetupForm } from "./setup-form";
import { supabaseAdmin } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Setup Super Admin" };

export default async function SetupPage() {
  const admin = supabaseAdmin();
  const configured = Boolean(admin && process.env.SETUP_TOKEN);
  const { data: exists } = admin ? await admin.rpc("has_super_admin") : { data: null };
  return (
    <AuthCard title="Setup Super Admin pertama" subtitle="Hanya bisa dipakai sekali, sebelum ada Super Admin.">
      {!configured ? (
        <p className="text-sm text-muted">Server belum memiliki <code>SUPABASE_SECRET_KEY</code> dan <code>SETUP_TOKEN</code>. Tambahkan di Vercel Environment Variables lalu redeploy.</p>
      ) : exists ? (
        <p className="text-sm text-muted">Super Admin sudah dibuat. Halaman ini tidak berlaku lagi. <Link href="/login" className="text-accent-ink underline">Ke halaman login</Link>.</p>
      ) : <SetupForm />}
    </AuthCard>
  );
}
