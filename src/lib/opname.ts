/** Shared (client + server) helpers for stock opname: material scope filters and display text. */
export interface OpnameMat {
  id: string; pat: string; description: string; vendor: string; oil_type: string; category: string;
  kemasan: string; satuan: string; cur: number;
}

export interface OpnameScope { vendor?: string; type?: string; cat?: string; nonzero?: boolean; q?: string; ids?: string[] }

export function filterOpname(mats: OpnameMat[], s: OpnameScope): OpnameMat[] {
  const q = (s.q ?? "").trim().toUpperCase();
  const ids = s.ids?.length ? new Set(s.ids) : null;
  return mats
    .filter((m) => (!ids || ids.has(m.id)) && (!s.vendor || m.vendor === s.vendor) && (!s.type || m.oil_type === s.type) && (!s.cat || m.category === s.cat)
      && (!s.nonzero || m.cur > 0) && (!q || `${m.pat} ${m.description}`.toUpperCase().includes(q)))
    .sort((a, b) => a.vendor.localeCompare(b.vendor) || a.description.localeCompare(b.description));
}

export function scopeText(s: OpnameScope): string {
  const parts = [s.vendor ? `Vendor ${s.vendor}` : "Semua vendor", s.type, s.cat, s.nonzero ? "stok > 0" : null, s.ids?.length ? `${s.ids.length} material dipilih` : null, s.q ? `cari "${s.q}"` : null];
  return parts.filter(Boolean).join(" · ");
}

export function scopeQuery(s: OpnameScope & { sys?: boolean; date?: string; shift?: string }): string {
  const p = new URLSearchParams();
  if (s.vendor) p.set("vendor", s.vendor);
  if (s.type) p.set("type", s.type);
  if (s.cat) p.set("cat", s.cat);
  if (s.nonzero) p.set("nonzero", "1");
  if (s.q) p.set("q", s.q);
  if (s.ids?.length) p.set("ids", s.ids.join(","));
  if (s.sys) p.set("sys", "1");
  if (s.date) p.set("date", s.date);
  if (s.shift) p.set("shift", s.shift);
  return p.toString();
}

export function parseScope(sp: URLSearchParams): OpnameScope & { sys: boolean; date?: string; shift?: string } {
  const g = (k: string) => sp.get(k) || undefined;
  return { vendor: g("vendor"), type: g("type"), cat: g("cat"), nonzero: sp.get("nonzero") === "1", q: g("q"),
    ids: g("ids")?.split(",").filter(Boolean), sys: sp.get("sys") === "1", date: g("date"), shift: g("shift") };
}
