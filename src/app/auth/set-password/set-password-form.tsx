"use client";

import { useActionState } from "react";
import { setPasswordAction } from "@/app/(auth)/actions";
import { Button, Field, Input, ErrorState } from "@/components/ui/primitives";

export function SetPasswordForm() {
  const [state, action, pending] = useActionState(setPasswordAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Password baru" hint="Min. 10 karakter, huruf besar, huruf kecil, angka."><Input name="password" type="password" required autoComplete="new-password" autoFocus /></Field>
      <Field label="Ulangi password"><Input name="confirm" type="password" required autoComplete="new-password" /></Field>
      {state?.error && <ErrorState message={state.error} />}
      <Button type="submit" size="lg" loading={pending}>Simpan & masuk</Button>
    </form>
  );
}
