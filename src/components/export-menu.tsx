"use client";

import { useSearchParams } from "next/navigation";
import { DropdownMenu as DM } from "radix-ui";
import { Download, FileSpreadsheet, FileText, Printer, Sheet } from "lucide-react";
import { Button } from "@/components/ui/primitives";

/** Export always uses the active URL filters and the full result set (server side). */
export function ExportMenu({ report, extra }: { report: string; extra?: Record<string, string> }) {
  const sp = useSearchParams();
  const href = (format: string) => {
    const p = new URLSearchParams(sp.toString());
    Object.entries(extra ?? {}).forEach(([k, v]) => p.set(k, v));
    p.set("format", format);
    return `/api/export/${report}?${p.toString()}`;
  };
  const item = "flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2";
  return (
    <DM.Root>
      <DM.Trigger asChild><Button variant="outline" size="sm"><Download /> Export</Button></DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={6} className="z-50 min-w-44 rounded-lg border border-border bg-surface p-1 shadow-[0_16px_32px_-16px_rgba(0,0,0,0.3)]">
          <DM.Item asChild><a className={item} href={href("xlsx")}><FileSpreadsheet className="size-4 text-success" /> Excel (.xlsx)</a></DM.Item>
          <DM.Item asChild><a className={item} href={href("csv")}><Sheet className="size-4" /> CSV</a></DM.Item>
          <DM.Item asChild><a className={item} href={href("pdf")} target="_blank" rel="noreferrer"><FileText className="size-4 text-danger" /> PDF</a></DM.Item>
          <DM.Separator className="my-1 h-px bg-border" />
          <DM.Item className={item} onSelect={() => window.print()}><Printer className="size-4" /> Print halaman</DM.Item>
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
