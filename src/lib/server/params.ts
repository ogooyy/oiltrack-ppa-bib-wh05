import { todayWita } from "@/lib/utils";

type SP = Record<string, string | string[] | undefined>;

export function str(sp: SP, k: string, d = ""): string {
  const v = sp[k];
  return typeof v === "string" ? v : Array.isArray(v) ? v[0] ?? d : d;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function dateRange(sp: SP, defaultDays = 13) {
  const from = str(sp, "from");
  const to = str(sp, "to");
  return { from: DATE.test(from) ? from : todayWita(-defaultDays), to: DATE.test(to) ? to : todayWita() };
}

const UUID = /^[0-9a-f-]{36}$/i;
export function uuid(sp: SP, k: string): string | null {
  const v = str(sp, k);
  return UUID.test(v) ? v : null;
}
