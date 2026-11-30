# OILTRACK — Panduan Pengguna

Semua waktu dalam **WITA**. Shift 1 = 06.00–18.00, Shift 2 = 18.00–06.00. Transaksi lewat tengah malam tetap masuk Shift 2 tanggal operasional saat shift dimulai.

## Receiving (Operator)
Transactions → Receiving → pilih vendor → isi nomor DO (sistem memperingatkan bila DO sudah pernah diposting) → tambah material: *Received* dan *Rejected* (Accepted dihitung otomatis) → alokasi ke Fill Up (tombol **Auto FIFO**) → bila ada sisa yang tidak dialokasikan, isi alasan non-Fill Up → pilih IBC/GT bila ada → upload DO & foto → **Posting Receiving**. Hanya accepted qty yang menambah stok.

## Issuing (Operator)
Transactions → Issuing → departemen, requester, unit → material & qty. Sistem menampilkan stok tersedia, safety stock, dan sisa setelah issuing; issuing melebihi stok ditolak. Setelah posting, **MR otomatis** dibuat (Document Management → Material Request).

## Draft & sinyal lemah
Form yang belum diposting tersimpan di perangkat sebagai draft. Transaksi baru dianggap berhasil setelah muncul nomor dokumen dari server. Menekan tombol posting berulang tidak membuat transaksi ganda.

## Transfer ke Lube Station
Buat transfer (Draft) → Supervisor **Approve** → Operator **Dispatch**: stok langsung pindah WH05 → lube station (status COMPLETED, tanpa tahap in-transit). Pilihan material otomatis difilter sesuai daftar **Material per LS** (centang "Semua material" untuk membuka semua). Selisih fisik dikoreksi lewat Stock Adjustment. Transfer Form otomatis; print dari detail transfer.

## Shift
Overview → Shiftly & Daily Summary → **Close Shift & Handover** (isi catatan & nama PIC berikutnya). Shift yang sudah ditutup tidak menerima transaksi; Supervisor dapat **Reopen** dengan alasan (snapshot lama tetap tersimpan).

## Fill Up (Supply PIC)
Supply → Fill Up → **Buat Fill Up** → pilih vendor → isi qty (klik angka *Suggested* untuk memakai rekomendasi) → Ajukan approval → Supervisor approve → **Email ke vendor** (preview, edit, CC, lampiran PDF/Excel) atau *Tandai terkirim manual* → catat konfirmasi vendor → penerimaan otomatis memperbarui outstanding.

## Container & Delivery Note
Container → IBC / Grease Tank Monitoring untuk lokasi, aging, dan DN terakhir. Buat Delivery Note → Issue → **Confirm handover** (lokasi & custody container berubah saat konfirmasi). Scan QR: Container → Scan QR (atau kamera bawaan HP).

## Stock Opname & Adjustment
Stock Opname → isi physical qty → Submit → Supervisor approve → selisih diposting sebagai adjustment. Adjustment manual juga butuh approval Supervisor.

## Reversal
Transaction History → klik transaksi → **Reverse** (Supervisor, wajib alasan). Data asli tidak dihapus; MR terkait di-void.

## Report & Export
Reporting → pilih laporan → atur filter → Export Excel / CSV / PDF. Export selalu memuat seluruh data sesuai filter, bukan hanya halaman yang tampil.
