import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export type RoleCode = "SUPER_ADMIN" | "ADMIN" | "SUPERVISOR" | "OPERATOR" | "OILMAN" | "GENERAL" | "VENDOR" | "SUPPLY_PIC" | "LUBE_PIC" | "VIEWER";

export interface SessionCtx {
  userId: string;
  email: string;
  fullName: string;
  isActive: boolean;
  roles: { role_code: RoleCode; location_id: string | null }[];
  can: (...roles: RoleCode[]) => boolean;
}

/** Cached per request. Returns null for anonymous users. */
export const getSession = cache(async (): Promise<SessionCtx | null> => {
  const supabase = await supabaseServer();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return null;
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("full_name, email, is_active").eq("id", claims.sub).maybeSingle(),
    supabase.rpc("my_roles"),
  ]);
  const roleList = (roles ?? []) as SessionCtx["roles"];
  const codes = new Set(roleList.map((r) => r.role_code));
  return {
    userId: claims.sub,
    email: (profile?.email as string) ?? (claims.email as string) ?? "",
    fullName: (profile?.full_name as string) || ((claims.email as string) ?? "").split("@")[0],
    isActive: profile?.is_active ?? false,
    roles: roleList,
    can: (...r) => codes.has("SUPER_ADMIN") || r.some((x) => codes.has(x)),
  };
});

export async function requireSession(): Promise<SessionCtx> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Page-level guard (UX). The database enforces the same rule independently. */
export async function requireRole(...roles: RoleCode[]): Promise<SessionCtx> {
  const s = await requireSession();
  if (!s.can(...roles)) redirect("/dashboard?denied=1");
  return s;
}
