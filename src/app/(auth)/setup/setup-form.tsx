"use client";

import Link from "next/link";
import { useActionState } from "react";
import { setupAction } from "../actions";
import { Button, Field, Input, ErrorState } from "@/components/ui/primitives";

export function SetupForm() {
  const [state, action, pending] = useActionState(setupAction, undefined);
  if (state?.ok) return (
    <div className="rounded-md border border-success/35 border-l-[3px] border-l-success bg-success/10 p-4 text-sm text-foreground">
      Super Admin berhasil dibuat. <Link href="/login" className="font-semibold underline">Login sekarang</Link>.
    </div>
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Setup token" hint="Diberikan saat deployment. Tidak disimpan di browser."><Input name="token" type="password" required autoComplete="off" /></Field>
      <Field label="Nama lengkap"><Input name="fullName" required /></Field>
      <Field label="Email"><Input name="email" type="email" required autoComplete="username" /></Field>
      <Field label="Password" hint="Min. 10 karakter, huruf besar, huruf kecil, angka."><Input name="password" type="password" required autoComplete="new-password" /></Field>
      {state?.error && <ErrorState message={state.error} />}
      <Button type="submit" size="lg" loading={pending}>Buat Super Admin</Button>
    </form>
  );
}
