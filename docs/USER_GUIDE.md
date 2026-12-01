# OILTRACK — Panduan Pengguna

OILTRACK mengikuti alur **Inventory OGDC**: Data IN, Data OUT, pengajuan OUT, Rencana & Realisasi Fill Up, Input & Monitoring IBC, serta master Material / SLOC / Vendor. Semua stok ada di **WH05** dan waktu memakai **WITA**.

## Role
| Role | Bisa |
|---|---|
| Super Admin / Admin | Semua menu, master data, menyetujui / menolak pengajuan OUT |
| Operator / Oilman | Data IN, Data OUT, edit & hapus transaksi, Input IBC |
| General | Mengajukan Data OUT (stok berkurang setelah Admin setuju), melihat pengajuan & OUT miliknya |
| Vendor | Melihat dashboard, readiness, rencana, riwayat, dan material milik vendornya saja |

## Dashboard & Readiness
- **Dashboard**: material aktif, total IN/OUT, current stock, material di bawah minimum, readiness, tren harian, coverage, fast moving, progres Fill Up, status IBC, aktivitas terakhir. Filter tanggal, vendor, shift.
- **Readiness**: AV bila stok ≥ min stock (atau > 0 bila min kosong), target 95%, per vendor & kategori.

## Data IN (Berita Acara Penerimaan)
Isi tanggal, shift, vendor, jam, penerima, transportir, driver, no. polisi, **No PO / Fill Up**, No Surat Jalan/DO, security, group leader → material & qty → **Simpan**. Beberapa No Lambung dipisah koma membagi qty rata. Setelah tersimpan, klik **Cetak Berita Acara** (form PPA-BIB-F-FLO-27).

## Data OUT (Material Request)
Isi tanggal, shift, penerima, sumber, tujuan (SLOC / LS / unit), material, qty, No Lambung → **Simpan** → **Cetak Material Request**. Stok kurang → ditolak. Role General: tombolnya **Kirim pengajuan**.

## Pengajuan OUT
Admin melihat pengajuan MENUNGGU → **Setujui** (transaksi OUT dibuat & stok berkurang) atau **Tolak** (wajib alasan). Pemohon bisa **Batalkan** selama masih MENUNGGU.

## Riwayat
Filter tanggal / tipe / shift / vendor / status. Klik baris untuk detail (stok sebelum & sesudah, foto). **Edit** = transaksi lama dibatalkan lalu diposting ulang dengan nomor sama. **Hapus** = stok dikembalikan, data tetap tersimpan sebagai VOID.

## Rencana & Realisasi
Rencana per No Fill Up + part number (input manual atau **Import Excel**). Realisasi otomatis dari Data IN dengan No Fill Up, vendor, dan part number yang sama. Klik Fill Up untuk melihat penerimaan yang memakainya.

## Input & Monitoring IBC
Input pergerakan IBC / grease tank (No IBC / GT per baris, status KELUAR → DALAM PERJALANAN → DITERIMA VENDOR / SELESAI). Cetak **Delivery Note** per data, atau **PDF Monitoring** sesuai filter.

## Master
- **Material**: PAT number boleh sama untuk kemasan berbeda. Mengubah current stock dicatat sebagai adjustment.
- **SLOC** & **Vendor**: tambah / edit / import Excel.
- **User** (Super Admin): undang user, atur role; untuk role Vendor pilih vendornya.

Dokumen cetak terbuka di tab baru: pilih **Cetak / Simpan PDF**.
