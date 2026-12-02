# Panduan Pengembangan

Dokumen ini merangkum implementasi yang ada di repositori saat ini. Ini menjadi acuan teknis untuk perubahan fitur; bila implementasi berubah, perbarui dokumen ini dan `DESIGN.md`/`ROADMAP.md` yang terkait.

## Kondisi proyek

- Aplikasi satu halaman React 18 + TypeScript, dibangun dengan Vite 6.
- `src/App.tsx` adalah shell dan koordinator state lintas fitur. Navigasi tab diatur oleh komponen Sidebar, bukan router URL.
- UI masih menyimpan transaksi di `localStorage`. Settings dapat mentransfer backup manual melalui API opsional di `server/index.ts`; sinkronisasi transaksi otomatis belum tersedia.
- Capacitor dikonfigurasi untuk Android, tetapi keberadaan platform native perlu dicek pada checkout masing-masing.
- `npm run build` memeriksa tipe frontend/backend lalu menjalankan Vite build. `npm run lint` memeriksa tipe; belum ada lint ESLint pada `package.json`.

## Peta modul

| Lokasi | Tanggung jawab |
| --- | --- |
| `src/App.tsx` | State utama, pemuatan/penyimpanan, navigasi dan orkestrasi transaksi, stok, shift, backup/restore |
| `src/types.ts` | Tipe produk, pelanggan, pesanan, bahan, shift, pengaturan, backup, lisensi, tema |
| `src/mockData.ts` | Data awal yang menjadi fallback saat belum ada data lokal |
| `src/lib/storage.ts` | Schema Zod, validasi dan migrasi nama key localStorage |
| `src/domain/orders.ts` | Perubahan status order, alur KDS, meja, dan pembaruan split bill |
| `src/utils/mobileStorage.ts` | Ekspor/impor JSON, snapshot lokal, validasi backup, jalur berbagi/unduh mobile |
| `src/utils/license.ts` | Informasi lisensi lokal dan aktivasi |
| `server/index.ts` | Login, sesi, membership outlet, API katalog produk dan backup berbasis Express/MongoDB |
| `src/components/POS/` | POS, pembayaran, pre-bill, varian, struk |
| `src/components/Tables/` | Meja, pindah/gabung meja, split bill |
| `src/components/Kitchen/` | KDS, tiket dapur, label cup |
| `src/components/Products/`, `Inventory/` | Katalog, kategori, resep, stok bahan dan batch |
| `src/components/Transactions/`, `Shift/`, `Reports/` | Riwayat, rekonsiliasi kas dan laporan |
| `src/components/Settings/`, `Auth/` | Pengaturan, backup/restore, aktivasi, PIN supervisor |

Komponen fitur menerima state dan callback dari `App.tsx`. Sebelum memindahkan state atau menambah store, identifikasi semua callback konsumen agar perubahan alur transaksi tetap atomik secara logis.

## Alur data dan penyimpanan

Saat aplikasi dimuat, `App.tsx` memanggil `safeLoad` untuk produk, kategori, pelanggan, bahan, pesanan, shift dan pengaturan. Storage mencoba key `omc_*`, lalu key lama `ohmycashier_*` dan `kasgo_*`, hanya menerima data yang lolos schema, dan memigrasikan data valid ke key `omc_*`. Kandidat yang gagal parse atau validasi disalin satu kali ke `omc_recovery_<key>` untuk pemulihan manual; jika tidak ada kandidat valid, aplikasi memakai fallback. `safeSave` menolak data yang gagal schema dan tidak mengganti nilai tersimpan.

Schema storage berada di `src/lib/storage.ts`; tipe statis berada di `src/types.ts`. Keduanya harus diperbarui bersama. Order baru menyimpan `appliedEffects` untuk melacak pengurangan/pemulihan stok, pencatatan shift dan loyalti. Pembayaran split sama rata mencatat `shiftRecorded` per tamu dan `recordedShiftId` bila masuk ke shift terbuka; pembayaran parsial tidak dihitung dua kali, dan pembatalan hanya membalik nominal pada shift yang cocok. Order lama tanpa penanda memakai inferensi kompatibilitas berdasarkan status, jumlah dibayar, dan relasi split bill. Penanda ini bagian dari backup order.

Key utama:

| Key | Data |
| --- | --- |
| `omc_products` | Produk, termasuk varian dan referensi resep |
| `omc_categories` | Kategori |
| `omc_customers` | Pelanggan dan ringkasan loyalti |
| `omc_orders` | Riwayat transaksi dan pesanan meja |
| `omc_ingredients` | Stok, biaya, batch, kedaluwarsa |
| `omc_shift` | Shift kas aktif/terakhir dan entri kas |
| `omc_settings` | Identitas toko, pajak, struk dan PIN supervisor |
| `omc_active_cart` | Keranjang sementara; digunakan POS dan migrasi key |
| `omc_theme` | Tema tampilan |

> PIN supervisor dan data lisensi disimpan di perangkat. Ini mekanisme operasional lokal, bukan autentikasi server atau perlindungan terhadap pengguna yang dapat mengakses storage browser.

## Panduan mengubah model atau fitur

1. Perbarui interface/type dalam `src/types.ts`.
2. Perbarui schema terkait di `src/lib/storage.ts`, termasuk nilai lama yang mungkin tidak memiliki field baru. Pilih default yang kompatibel.
3. Periksa `src/mockData.ts`, pembentukan objek baru, backup/restore (`src/utils/mobileStorage.ts` dan handler di `App.tsx`), serta seluruh komponen yang membaca model.
4. Untuk data persisten baru, tentukan key, fallback/migrasi, validasi, dan apakah data masuk ke backup. Jangan menyimpan state turunan yang bisa dihitung tanpa alasan kuat.
5. Untuk perubahan transaksi, telusuri efek samping: stok produk, resep bahan, shift/kas, status dapur/meja, pelanggan dan void/refund.
6. Pertahankan tampilan responsif, alur sentuh, format IDR, status kosong/loading/error, serta perilaku cetak/berbagi bila fitur menyentuh struk.
7. Perbarui dokumentasi produk/roadmap hanya setelah memeriksa perilaku yang benar-benar aktif.

## Invarian transaksi yang perlu dijaga

- Order menyimpan snapshot item dan harga pada saat transaksi, bukan hanya referensi ke data produk yang bisa berubah.
- Penyelesaian order memengaruhi daftar order, stok produk, bahan resep, dan metrik shift. Periksa agar tiap efek terjadi sekali.
- Void harus membalikkan efek stok dan keuangan yang sebelumnya diterapkan, tanpa mengubah data order yang tidak terkait.
- Pesanan meja/Draft, split bill, pre-order, dan order selesai memiliki status berbeda. Jangan menyamakan status dapur dengan status pembayaran.
- Nilai uang disimpan sebagai angka; format tampilan berada di helper UI. Pembagian tagihan perlu mempertahankan jumlah total, termasuk sisa pembulatan.
- Backup harus mencakup seluruh data yang diperlukan untuk melanjutkan operasi pada perangkat lain. Validasi file sebelum menerapkan restore.

## Perintah kerja

```bash
npm install
npm run dev
npm run lint
npm run build
```

Untuk Android, setup awal memerlukan Android Studio/SDK dan `npx cap add android`. Setelah perubahan web, jalankan `npm run cap:build`, lalu buka proyek dengan `npm run cap:android`. Pencetakan, kamera/barcode dan perilaku share perlu diperiksa pada browser/perangkat target; build web saja tidak membuktikan integrasi hardware bekerja.

## Prioritas teknis yang terlihat

Daftar ini merupakan catatan analisis, bukan klaim bug yang sudah direproduksi:

1. **Lanjutkan pemisahan operasi domain dari shell UI.** Dampak stok order berada di `src/domain/stock.ts`; pencatatan pembayaran shift dan loyalti berada di `src/domain/finance.ts`. Keduanya dipakai dari handler order di `App.tsx`. Shell masih mengorkestrasi efek samping lain seperti operasi meja, penutupan shift dan pelaporan.
2. **Perkuat validasi dan migrasi.** Storage mempertahankan snapshot invalid di key recovery dan menguji kompatibilitas key lama. Migrasi versi eksplisit dan UI pemulihan tetap menjadi tindak lanjut.
3. **Tetapkan batas ukuran/retensi data lokal.** Riwayat order dan snapshot JSON terus berkembang dan `localStorage` memiliki kuota terbatas. Rencanakan retensi atau perpindahan ke IndexedDB sebelum menambah beban data.
4. **Perjelas keamanan lokal.** PIN default dan penyimpanannya dapat dilihat di kode/storage; gunakan hanya sebagai gate UI lokal. Jangan menganggapnya otorisasi kuat untuk operasi bernilai tinggi.
5. **Tambah strategi verifikasi.** Belum ada script test otomatis. Mulai dengan pengujian fungsi perhitungan total, split bill, deduksi/pengembalian stok dan validasi backup, kemudian jalur UI kritis.
6. **Selaraskan dokumen.** README sebelumnya menyebut React 19, Svelte, Tailwind 4 dan Capacitor 6; dependency aktual menunjukkan React 18, Tailwind 3 dan Capacitor 8. Struktur repo juga berbeda dari struktur contoh lama.

## Checklist review perubahan

- [ ] Tipe dan schema runtime selaras.
- [ ] Data lama/default tetap dapat dimuat atau dimigrasikan.
- [ ] Semua efek samping transaksi diperiksa termasuk void dan split bill.
- [ ] Backup/restore menangani field baru.
- [ ] Tampilan desktop dan ukuran mobile dipertimbangkan.
- [ ] Instruksi UI/dokumen tidak menjanjikan integrasi yang belum diuji di perangkat.

