import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";

/** Activation links created by admins: /auth/confirm?token_hash=...&type=invite|recovery */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const token_hash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const fail = new URL("/login?error=link", url.origin);
  if (!token_hash || !type || !["invite", "recovery", "magiclink", "signup"].includes(type)) return NextResponse.redirect(fail);
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.verifyOtp({ token_hash, type });
  if (error) return NextResponse.redirect(fail);
  return NextResponse.redirect(new URL("/auth/set-password", url.origin));
}
