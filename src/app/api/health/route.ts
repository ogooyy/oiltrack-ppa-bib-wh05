import { NextResponse } from "next/server";
import { integrationStatus } from "@/lib/env";

/** Public health check: reports which integrations are configured (never their values). */
export async function GET() {
  return NextResponse.json({ ok: true, app: "oiltrack", integrations: integrationStatus(), time: new Date().toISOString() });
}
