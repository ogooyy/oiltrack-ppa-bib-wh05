"use client";

import * as React from "react";
import { Dialog as D, Popover as P } from "radix-ui";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./primitives";

/* ---------------- Dialog & Sheet (drawer) ---------------- */
export function Modal({ open, onOpenChange, title, description, children, footer, size = "md" }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string;
  children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl";
}) {
  const w = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size];
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <D.Content className={cn("fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-rule bg-surface shadow-[0_24px_48px_-24px_rgba(0,0,0,0.35)]", w)}>
          <div className="flex items-start justify-between border-b border-border px-5 py-4">
            <div>
              <D.Title className="text-base font-semibold">{title}</D.Title>
              {description ? <D.Description className="mt-1 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close className="rounded p-1 text-muted hover:bg-surface-2" aria-label="Tutup"><X className="size-4" /></D.Close>
          </div>
          <div className="overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Drawer({ open, onOpenChange, title, description, children, footer }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <D.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col border-l border-border bg-surface shadow-[0_16px_32px_-16px_rgba(0,0,0,0.3)]">
          <div className="flex items-start justify-between border-b border-border px-5 py-4">
            <div>
              <D.Title className="text-base font-semibold">{title}</D.Title>
              {description ? <D.Description className="mt-1 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close className="rounded p-1 text-muted hover:bg-surface-2" aria-label="Tutup"><X className="size-4" /></D.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4 scroll-thin">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/* ---------------- Confirm dialog (optionally with reason) ---------------- */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = "Konfirmasi", tone = "primary", requireReason, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: React.ReactNode; confirmLabel?: string;
  tone?: "primary" | "danger" | "success"; requireReason?: boolean; onConfirm: (reason: string) => Promise<void> | void;
}) {
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (!open) setReason(""); }, [open]);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} size="sm"
      footer={<>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Batal</Button>
        <Button variant={tone} loading={busy} disabled={requireReason && !reason.trim()}
          onClick={async () => { setBusy(true); try { await onConfirm(reason.trim()); onOpenChange(false); } catch { /* caller already reported the error */ } finally { setBusy(false); } }}>
          {confirmLabel}
        </Button>
      </>}>
      {description && <div className="text-sm text-muted">{description}</div>}
      {requireReason && (
        <textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan (wajib)"
          className="mt-3 min-h-20 w-full rounded-md border border-border bg-surface p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      )}
    </Modal>
  );
}

/* ---------------- Searchable combobox ---------------- */
export interface ComboOption { value: string; label: string; sublabel?: string; disabled?: boolean }

export function Combobox({ options, value, onChange, placeholder = "Pilih…", searchPlaceholder = "Cari…", emptyText = "Tidak ditemukan", className, invalid, disabled }: {
  options: ComboOption[]; value: string | null | undefined; onChange: (v: string) => void; placeholder?: string;
  searchPlaceholder?: string; emptyText?: string; className?: string; invalid?: boolean; disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger asChild disabled={disabled}>
        <button type="button" aria-invalid={invalid}
          className={cn("flex h-10 w-full items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 aria-[invalid=true]:border-danger", className)}>
          <span className={cn("truncate", !selected && "text-muted")}>
            {selected ? <>{selected.label}{selected.sublabel && <span className="ml-2 text-xs text-muted">{selected.sublabel}</span>}</> : placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted" />
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content align="start" sideOffset={4} className="z-50 w-[var(--radix-popover-trigger-width)] min-w-64 rounded-md border border-border bg-surface p-0 shadow-[0_16px_32px_-16px_rgba(0,0,0,0.3)]">
          <Command filter={(v, s, k) => ((v + " " + (k ?? []).join(" ")).toLowerCase().includes(s.toLowerCase()) ? 1 : 0)}>
            <Command.Input placeholder={searchPlaceholder} className="h-10 w-full border-b border-border bg-transparent px-3 text-sm outline-none" />
            <Command.List className="max-h-72 overflow-y-auto p-1 scroll-thin">
              <Command.Empty className="px-3 py-6 text-center text-sm text-muted">{emptyText}</Command.Empty>
              {options.map((o) => (
                <Command.Item key={o.value} value={o.value} keywords={[o.label, o.sublabel ?? ""]} disabled={o.disabled}
                  onSelect={() => { onChange(o.value); setOpen(false); }}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm data-[selected=true]:bg-surface-2 data-[disabled=true]:opacity-50">
                  <Check className={cn("size-4", o.value === value ? "opacity-100" : "opacity-0")} />
                  <div className="min-w-0">
                    <div className="truncate">{o.label}</div>
                    {o.sublabel && <div className="truncate text-xs text-muted">{o.sublabel}</div>}
                  </div>
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
