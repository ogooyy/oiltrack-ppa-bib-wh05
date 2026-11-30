"use client";

import { useActionState } from "react";
import { signInAction } from "../actions";
import { Button, Field, Input, ErrorState } from "@/components/ui/primitives";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email"><Input name="email" type="email" autoComplete="username" required autoFocus /></Field>
      <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
      {state?.error && <ErrorState message={state.error} />}
      <Button type="submit" size="lg" loading={pending}>Masuk</Button>
    </form>
  );
}
