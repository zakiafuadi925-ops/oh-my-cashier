# Changelog

Perubahan dicatat berdasarkan versi paket dan pekerjaan yang diketahui. Tidak ada riwayat rilis terstruktur sebelumnya di repositori, sehingga bagian versi lama tidak direkonstruksi sebagai daftar commit.

## Unreleased

### Dokumentasi dan arsitektur

- Menambahkan panduan pengembangan dan instruksi agen.
- Memperbarui README agar sesuai dengan dependency dan struktur aktual.
- Memisahkan perhitungan dampak stok order ke `src/domain/stock.ts`.
- Memisahkan pencatatan pembayaran shift dan pembaruan loyalti ke `src/domain/finance.ts`.
- Menambahkan test otomatis Node.js untuk aturan domain stok, shift dan loyalti.
- Mempertahankan snapshot storage yang gagal validasi untuk recovery dan menolak penyimpanan data yang gagal schema.
- Memisahkan operasi pindah/gabung meja, pembayaran split bill, dan pembaruan siklus status order ke helper domain murni.
- Menyimpan penanda efek order dan mencegah penerapan ganda pada penyelesaian, open bill, pembayaran split, serta pembatalan.
- Membalik pencatatan pembayaran non-tunai dan loyalti ketika transaksi dibatalkan.
- Mencatat pembayaran equal split per tamu/shift, mengembalikan item sub-bill yang dibatalkan ke tagihan induk, dan mengecualikan tagihan induk split dari omset ganda.
- Menambahkan versi schema, validasi Zod untuk seluruh koleksi backup, serta kompatibilitas backup lama.
- Memvalidasi ulang file dan snapshot lokal sebelum restore dan mempertahankan data split payment.
- Menambahkan API Express untuk menyimpan dan mengambil backup outlet di MongoDB dengan pemeriksaan revision.
- Menambahkan transfer backup manual antara UI dan API dengan validasi, preview restore, dan konfirmasi overwrite.
- Menambahkan dokumen arsitektur, deployment, kontribusi, dan changelog.

### POS

- Menambahkan pengaturan biaya layanan dan menerapkannya ke total POS, split bill, tagihan sementara, serta struk.
- Menghitung biaya layanan dari subtotal setelah diskon; PPN tetap dihitung dari subtotal setelah diskon, lalu biaya layanan ditambahkan ke total.

## Versi paket saat ini

Versi di `package.json`: **1.26.6**.

Untuk mencatat rilis selanjutnya, buat bagian versi baru dengan tanggal rilis dan kelompokkan perubahan ke kategori `Added`, `Changed`, `Fixed`, atau `Security`. Cantumkan hanya perubahan yang benar-benar masuk ke rilis.

