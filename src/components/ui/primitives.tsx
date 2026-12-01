"use client";

import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2, Inbox, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------------- Button ---------------- */
export const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[background-color,color,border-color,transform] duration-150 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-navy text-white hover:bg-navy-2 dark:bg-accent dark:text-navy dark:hover:brightness-110",
        accent: "bg-accent text-navy hover:brightness-105",
        outline: "border border-rule bg-surface hover:border-foreground/40 hover:bg-surface-2",
        ghost: "text-foreground/80 hover:bg-surface-2 hover:text-foreground",
        danger: "bg-danger text-white hover:brightness-110",
        success: "bg-success text-white hover:brightness-110",
        link: "text-accent-ink underline decoration-accent/40 underline-offset-4 hover:decoration-accent",
      },
      size: { sm: "h-8 px-3 text-xs", md: "h-9 px-4", lg: "h-11 px-6 text-base", icon: "h-9 w-9" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, loading, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot.Root : "button";
    return (
      <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
        {asChild ? children : (<>{loading && <Loader2 className="animate-spin" />}{children}</>)}
      </Comp>
    );
  },
);
Button.displayName = "Button";

/* ---------------- Inputs ---------------- */
const inputBase =
  "flex w-full rounded-md border border-rule bg-surface px-3 text-sm text-foreground transition-colors placeholder:text-muted/80 hover:border-foreground/35 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 disabled:opacity-60 aria-[invalid=true]:border-danger";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(inputBase, "h-9", className)} {...props} />,
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(inputBase, "min-h-20 py-2", className)} {...props} />,
);
Textarea.displayName = "Textarea";

export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn(inputBase, "h-9 cursor-pointer pr-8", className)} {...props}>{children}</select>
  ),
);
NativeSelect.displayName = "NativeSelect";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("eyebrow text-muted", className)} {...props} />;
}

export function Field({ label, error, hint, required, children, className }: {
  label: string; error?: string; hint?: string; required?: boolean; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label>{label}{required && <span className="text-danger"> *</span>}</Label>
      {children}
      {error ? <p className="text-xs text-danger">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

/* ---------------- Card ---------------- */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-lg border border-border bg-surface", className)} {...props} />;
}
export function CardHeader({ title, description, actions, className }: {
  title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3", className)}>
      <div>
        <h3 className="flex items-center gap-2 text-[14px] font-semibold"><span aria-hidden className="size-1.5 shrink-0 bg-accent" />{title}</h3>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------------- Badge ---------------- */
const badgeTone: Record<string, string> = {
  neutral: "border-rule bg-surface-2 text-muted",
  info: "border-foreground/20 bg-surface text-foreground",
  success: "border-success/35 bg-success/10 text-success",
  warning: "border-warning/40 bg-warning/10 text-warning",
  danger: "border-danger/35 bg-danger/10 text-danger",
  navy: "border-navy bg-navy text-white",
};
export function Badge({ tone = "neutral", className, children }: { tone?: keyof typeof badgeTone; className?: string; children: React.ReactNode }) {
  return <span className={cn("mono inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 py-px text-[10.5px] font-medium uppercase tracking-[0.06em]", badgeTone[tone], className)}>{children}</span>;
}

const STATUS_TONE: Record<string, keyof typeof badgeTone> = {
  OUT_OF_STOCK: "danger", CRITICAL: "danger", LOW_STOCK: "warning", NORMAL: "success", OVERSTOCK: "info",
  POSTED: "success", REVERSED: "neutral", DRAFT: "neutral", PENDING_APPROVAL: "warning", APPROVED: "info",
  SENT_TO_VENDOR: "info", CONFIRMED: "info", IN_TRANSIT: "warning", PARTIAL_RECEIVED: "warning", FULLY_RECEIVED: "success",
  CLOSED: "neutral", REJECTED: "danger", CANCELLED: "neutral", ON_HOLD: "warning", GENERATED: "info", VOIDED: "neutral",
  OPEN: "success", REOPENED: "warning", COMPLETED: "success", RECEIVED: "success", ISSUED: "info", DISPATCHED: "warning",
  SENT: "success", FAILED: "danger", QUEUED: "warning", PENDING: "warning", SENDING: "warning", NOT_SENT: "neutral",
  AT_WH05: "info", AT_LUBE_STATION: "info", AT_VENDOR: "neutral", READY_TO_RETURN: "warning", RETURNED: "success",
  DAMAGED: "danger", MISSING: "danger", SUBMITTED: "warning",
};
export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="text-muted">—</span>;
  return <Badge tone={STATUS_TONE[status] ?? "neutral"}>{status.replaceAll("_", " ")}</Badge>;
}

/* ---------------- Skeleton / states ---------------- */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-border/70", className)} />;
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="border border-dashed border-rule p-3 text-muted">{icon ?? <Inbox className="size-5" />}</div>
      <p className="text-sm font-semibold">{title}</p>
      {description && <p className="max-w-sm text-xs text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, action }: { message: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-danger/35 border-l-[3px] border-l-danger bg-danger/5 p-4 text-sm text-foreground">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
      <div className="flex-1">{message}{action && <div className="mt-2">{action}</div>}</div>
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow = "WH05 · PPA BIB" }: { title: string; description?: string; actions?: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-4">
      <div className="min-w-0">
        <div className="eyebrow flex items-center gap-2 text-muted"><span aria-hidden className="h-px w-5 bg-accent" />{eyebrow}</div>
        <h1 className="mt-1.5 text-[26px] font-semibold leading-[1.1] text-balance">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}
