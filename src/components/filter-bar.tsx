"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Button, Input, NativeSelect, Label } from "@/components/ui/primitives";

export interface FilterSelect { name: string; label: string; options: { value: string; label: string }[] }

/** URL-driven filters: every change updates the query string so server pages and exports read the same filters. */
export function FilterBar({ dateRange = true, selects = [], defaults }: { dateRange?: boolean; selects?: FilterSelect[]; defaults: Record<string, string> }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const get = (k: string) => sp.get(k) ?? defaults[k] ?? "";
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    n.delete("page");
    router.replace(`${path}?${n.toString()}`, { scroll: false });
  };
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-3 no-print">
      {dateRange && (<>
        <div className="flex flex-col gap-1"><Label>Dari</Label><Input type="date" value={get("from")} onChange={(e) => set("from", e.target.value)} className="h-9 w-40" /></div>
        <div className="flex flex-col gap-1"><Label>Sampai</Label><Input type="date" value={get("to")} onChange={(e) => set("to", e.target.value)} className="h-9 w-40" /></div>
      </>)}
      {selects.map((s) => (
        <div key={s.name} className="flex flex-col gap-1"><Label>{s.label}</Label>
          <NativeSelect value={get(s.name)} onChange={(e) => set(s.name, e.target.value)} className="h-9 w-44">
            <option value="">Semua</option>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </NativeSelect>
        </div>
      ))}
      <Button variant="ghost" size="sm" onClick={() => router.replace(path, { scroll: false })}><RotateCcw /> Reset</Button>
    </div>
  );
}
