import Link from "next/link";
import { LogoMark } from "@/components/layout/logo";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <LogoMark className="size-9" />
        <div className="eyebrow mt-8 flex items-center gap-2 text-muted"><span aria-hidden className="h-px w-5 bg-accent" />Error 404</div>
        <h1 className="mt-2 text-[26px] font-semibold leading-tight">Halaman tidak ditemukan</h1>
        <p className="mt-1.5 text-sm text-muted">Alamat ini tidak ada atau sudah dipindahkan.</p>
        <Link href="/dashboard" className="mt-6 inline-flex h-9 items-center rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-2">Kembali ke Dashboard</Link>
      </div>
    </main>
  );
}
