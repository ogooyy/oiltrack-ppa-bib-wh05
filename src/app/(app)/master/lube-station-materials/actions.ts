"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callRpc, type ActionResult } from "@/lib/server/rpc";

const schema = z.object({ stationId: z.string().uuid(), materialIds: z.array(z.string().uuid()).max(500) });

export async function saveStationMaterialsAction(input: { stationId: string; materialIds: string[] }): Promise<ActionResult<{ count: number }>> {
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, code: "VALIDATION", error: "Data tidak valid" };
  const r = await callRpc<{ count: number }>("set_lube_station_materials", { p_station: p.data.stationId, p_materials: [...new Set(p.data.materialIds)] });
  if (r.ok) { revalidatePath("/master/lube-station-materials"); revalidatePath("/transactions/transfer/new"); }
  return r;
}
