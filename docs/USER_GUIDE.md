# OILTRACK — Panduan Pengguna (versi sederhana)

Semua waktu dalam **WITA**. Shift 1 = 06.00–18.00, Shift 2 = 18.00–06.00. Transaksi lewat tengah malam tetap masuk Shift 2 tanggal operasional saat shift dimulai. Tidak ada approval: setiap transaksi yang disimpan langsung memperbarui stok.

## 1. Stok realtime & histori
- **Stok → Stok Realtime**: sisa stok tiap material, langsung berubah setiap ada transaksi.
- **Stok → Histori Shift & Harian**: rekap awal / masuk / keluar / akhir per shift dan per hari.
- **Stok → Riwayat Transaksi**: semua transaksi. Transaksi salah dibatalkan dengan **Reverse** (wajib alasan); data asli tidak dihapus.

## 2. Penerimaan & Pengeluaran WH05
- **Penerimaan**: pilih vendor (SEFAS, PPN, UT, SWI, EON) → nomor DO → material, qty diterima / ditolak → alokasikan ke Fill Up (tombol **Auto FIFO**) → pilih IBC/GT bila ada → **Posting**. Stok bertambah sebesar qty diterima.
- **Pengeluaran**: departemen, peminta, unit → material & qty → **Posting**. Stok berkurang dan **MR dibuat otomatis**.
- **Stock Adjustment**: koreksi tambah / kurang stok dengan alasan. Langsung memperbarui stok.

## 3 & 5. Fill Up ke vendor & outstanding
- **Fill Up / ReStock → Buat Fill Up** → pilih vendor → isi qty → **Finalisasi** (nomor FU dibuat) → **Email ke vendor** (bisa diedit, lampiran PDF/Excel) atau *Tandai terkirim manual*.
- **Outstanding per Vendor**: qty yang belum disuplai tiap vendor. Detail Fill Up menunjukkan penerimaan mana saja yang memakai Fill Up tersebut.

## 4. Delivery Note IBC & Grease Tank
- **Daftar IBC / GT**: daftar nomor IBC dan GT beserta posisinya.
- **Delivery Note** → buat DN (pilih nomor IBC / GT) → Issue → **Confirm handover**. Posisi container berubah saat konfirmasi.

## 6. Material Request
Dibuat otomatis setiap pengeluaran. **Dokumen → Material Request** untuk lihat & print (PDF / Excel).

## 7. Transfer ke Lube Station
**Transfer ke Lube Station → Buat** → pilih LS → material (otomatis difilter sesuai **Material per LS**) → **Simpan**. Stok WH05 langsung berkurang dan stok LS bertambah. Transfer Form bisa di-print dari detail transfer.

## Catatan
- Form yang belum diposting tersimpan di perangkat sebagai draft. Transaksi berhasil bila nomor dokumen muncul. Menekan tombol berulang tidak membuat transaksi ganda.
