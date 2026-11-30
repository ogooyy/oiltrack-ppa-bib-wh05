import { LogoMark } from "@/components/layout/logo";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between bg-navy p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <LogoMark className="size-10" />
          <div><div className="text-lg font-bold tracking-[0.1em]">OILTRACK</div><div className="text-xs text-sidebar-fg">Oil Stock & Transaction Management System</div></div>
        </div>
        <div className="max-w-md">
          <p className="text-2xl font-semibold leading-snug">Stok oli & grease WH05 tercatat per transaksi, per shift, real time.</p>
          <dl className="mt-8 grid grid-cols-3 gap-6 text-sm">
            <div><dt className="text-sidebar-fg">Company</dt><dd className="mt-1 font-medium">PT Putra Perkasa Abadi</dd></div>
            <div><dt className="text-sidebar-fg">Jobsite</dt><dd className="mt-1 font-medium">Borneo Indobara</dd></div>
            <div><dt className="text-sidebar-fg">Dept · WH</dt><dd className="mt-1 font-medium">SCM · WH05</dd></div>
          </dl>
        </div>
        <p className="text-xs text-sidebar-fg">Akses hanya untuk user yang diundang. Waktu operasional WITA (UTC+8).</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><LogoMark className="size-10" /><div className="font-bold tracking-[0.1em]">OILTRACK</div></div>
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
