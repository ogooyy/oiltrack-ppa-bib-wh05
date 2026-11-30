import "server-only";
import { headers } from "next/headers";

/**
 * Best-effort sliding-window limiter for sensitive endpoints (login, setup, invites, email).
 * Per server instance; Supabase Auth applies its own global limits on top.
 */
const buckets = new Map<string, number[]>();

export async function rateLimit(scope: string, limit: number, windowMs: number): Promise<boolean> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  const k = `${scope}:${ip}`;
  const now = Date.now();
  const hits = (buckets.get(k) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) { buckets.set(k, hits); return false; }
  hits.push(now);
  buckets.set(k, hits);
  if (buckets.size > 5000) for (const [key, v] of buckets) if (!v.some((t) => now - t < windowMs)) buckets.delete(key);
  return true;
}
