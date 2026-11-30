# OILTRACK — Panduan Administrator

## 1. Arsitektur singkat
- **Frontend/API:** Next.js di Vercel (project `oiltrack-ppa-bib-wh05`, region sin1). Push ke branch `main` di GitHub = deploy production otomatis.
- **Database:** Supabase project `oiltrack-ppa-bib-wh05` (ap-southeast-1). Seluruh aturan bisnis (stok, ledger, approval, penomoran) ada di fungsi PostgreSQL pada `supabase/migrations/`.
- **Sumber kebenaran stok:** tabel `stock_movements` (append-only). `inventory_balances` adalah cache terkunci yang hanya diubah oleh fungsi posting. Rekonsiliasi: `select * from v_ledger_reconciliation where difference <> 0` harus kosong.

## 2. Environment variables (Vercel → Settings → Environment Variables)
| Variabel | Wajib | Keterangan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ya | sudah diisi |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ya | sudah diisi |
| `NEXT_PUBLIC_APP_URL` | ya | URL production, dipakai untuk link aktivasi & QR |
| `SUPABASE_SECRET_KEY` | ya | Supabase → Project Settings → API Keys → *secret key*. Tipe **Sensitive**. Untuk undangan user, `/setup`, email outbox, cron |
| `SETUP_TOKEN` | sekali | Token halaman `/setup` (Super Admin pertama). Boleh dihapus setelah Super Admin dibuat |
| `RESEND_API_KEY`, `EMAIL_FROM` | opsional | Email Fill Up ke vendor. `EMAIL_FROM` harus memakai domain yang sudah diverifikasi di Resend |
| `CRON_SECRET` | ya | Melindungi `/api/cron/alerts` (dijalankan harian oleh Vercel Cron) |

Setelah mengubah env var: Vercel → Deployments → Redeploy.

## 3. Super Admin pertama
1. Pastikan `SUPABASE_SECRET_KEY` & `SETUP_TOKEN` terisi lalu redeploy.
2. Buka `https://<app>/setup`, isi setup token, nama, email, password (≥10 karakter, huruf besar/kecil, angka).
3. Halaman setup otomatis tidak berlaku setelah ada Super Admin.

## 4. Mengundang user
Master Data → User Management → **Undang user** → isi nama, email, role (LUBE_PIC dapat dibatasi ke lube station tertentu) → salin **link aktivasi sekali pakai** dan kirim via kanal resmi. User membuat password sendiri. Tidak ada password default.
- Reset password: buka user → *Salin link reset password*.
- Nonaktifkan: buka user → *Nonaktifkan* (akun di-ban di Supabase Auth dan profil nonaktif).
- Registrasi publik: akun yang mendaftar sendiri via API otomatis **nonaktif** dan tidak bisa membaca data. Disarankan juga mematikan *Allow new users to sign up* di Supabase → Authentication.

## 5. Role
| Role | Hak utama |
|---|---|
| SUPER_ADMIN | Semua, termasuk master data, user, settings, audit |
| SUPERVISOR | Approve Fill Up / adjustment / opname / transfer / MR, reversal, reopen shift, opening stock |
| OPERATOR | Receiving, issuing, transfer, DN, opname, close shift |
| SUPPLY_PIC | Fill Up, email vendor, konfirmasi vendor |
| LUBE_PIC | Konfirmasi penerimaan transfer di lube station-nya, DN |
| VIEWER | Read only + export |
Semua izin divalidasi di database (RLS + fungsi `app.require_role`), bukan hanya disembunyikan di UI.

## 6. Import master & opening stock
1. Material Master / Vendor Master / Department / Container Master → **Template** (unduh xlsx) → isi → **Import Excel** → periksa preview (NEW / UPDATE / ERROR + cek duplikat) → **Simpan**.
   - Kolom vendor diisi **kode vendor** (SEFAS, PPN, UT, SWI, EON); kategori diisi kode/nama kategori; UOM: L / KG / DRUM / PAIL.
2. Opening stock: Material Master → **Opening stock** (role Supervisor) → pilih lokasi → isi manual atau import template `material_code, qty` → Posting. Opening hanya sekali per material per lokasi; koreksi berikutnya lewat Stock Adjustment.

## 7. Konfigurasi
System Settings: zona waktu (tetap WITA), periode rata-rata konsumsi, batas aging container, target pengembalian container, template email, auto-send email setelah approval (default OFF), definisi shift, format penomoran dokumen (`{PREFIX}-{WH}-{YYYYMM}-{SEQ:4}`).

## 8. Mengganti template MR / DN / Fill Up / Transfer Form
Document Management → Document Templates: ubah judul, kotak tanda tangan, footer, hapus watermark *DRAFT TEMPLATE*, centang *Template resmi*. Jika layout resmi berbeda total, tambahkan renderer baru di `src/lib/server/pdf/documents.tsx`; data dokumen tetap dari `src/lib/server/doc-models.ts` sehingga logika transaksi tidak berubah.

## 9. Migrasi database
File SQL di `supabase/migrations/` berurutan. Uji lokal: `npm run test:db` (PostgreSQL lokal + stub Supabase, 26 acceptance test). Terapkan ke Supabase lewat Supabase CLI (`supabase db push`) atau SQL editor, dengan urutan yang sama.

## 10. Operasional & pemeliharaan
- Notifikasi berbasis waktu diperbarui saat dashboard dibuka dan oleh cron harian.
- Audit Trail mencatat user, waktu, aksi, modul, record, nilai lama/baru, alasan.
- Backup: Supabase Free menyediakan backup harian terbatas; untuk produksi jangka panjang pertimbangkan plan berbayar (perlu persetujuan biaya).
