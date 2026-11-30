# Panduan Agen — Oh My Cashier

Baca panduan ini sebelum mengubah kode di repositori.

## Konteks proyek

- Aplikasi POS F&B satu halaman menggunakan React 18, TypeScript, Vite 6, Tailwind CSS 3, Zod, dan Capacitor 8.
- `src/App.tsx` mengatur navigasi tab dan state lintas fitur.
- Operasi domain yang sudah dipisah berada di `src/domain/` (saat ini stok dan keuangan).
- UI menyimpan data transaksi di `localStorage`. API opsional di `server/index.ts` menyimpan/mengambil backup per outlet di MongoDB; Settings mendukung transfer backup manual, tanpa sinkronisasi transaksi otomatis.
- Struktur modul, key penyimpanan, perintah pengembangan, serta prioritas teknis tercatat di `DEVELOPMENT.md`.

## Aturan perubahan

1. Periksa perubahan lokal (`git status` dan diff file terkait) sebelum mengedit. Pertahankan perubahan pengguna dan hindari menimpa pekerjaan yang tidak terkait.
2. Gunakan tipe domain dari `src/types.ts`. Jika bentuk data tersimpan berubah, perbarui schema Zod di `src/lib/storage.ts`, data awal di `src/mockData.ts`, dan kompatibilitas data lama bila diperlukan.
3. Ketika menambah atau mengubah data persisten, evaluasi migrasi key, backup/restore, fallback, dan perilaku ketika data tidak valid.
4. Untuk alur transaksi, telusuri dampaknya pada stok produk, stok resep, shift/kas, pelanggan, meja, split bill, dapur, dan pembatalan. Jangan menggandakan atau menghilangkan efek samping.
5. Tempatkan perhitungan domain murni di `src/domain/` bila dapat dipisahkan dari React. Komponen UI sebaiknya menangani input dan presentasi; orkestrasi state tetap di shell sampai refaktor yang terarah dilakukan.
6. Pertahankan tampilan responsif dan dukungan area aman Android. Pertimbangkan alur sentuh, cetak, kamera/barcode, dan share bila perubahan menyentuh kemampuan tersebut.
7. Jangan mengklaim dukungan backend, keamanan server, sinkronisasi perangkat, atau integrasi perangkat keras yang belum diterapkan dan diverifikasi.
8. Jangan membaca, menyalin, atau memasukkan rahasia dari `.env` ke dokumentasi, log, atau output.
9. `MONGODB_URI` hanya boleh digunakan pada proses server. Jangan mengeksposnya melalui `VITE_*`, bundle frontend, atau response API.
10. Perbarui dokumentasi terkait ketika arsitektur, perintah, atau kemampuan produk berubah. Selaraskan klaim dengan kode aktual.

## Perintah proyek

- `npm run dev`: server pengembangan Vite pada port 3000.
- `npm run lint`: pemeriksaan tipe frontend dan backend, bukan ESLint.
- `npm run build`: memeriksa tipe frontend/backend lalu build Vite ke `dist/`.
- `npm run server`: menjalankan API MongoDB dari konfigurasi environment server.
- `npm run cap:build`: build web dan sinkronisasi Capacitor.
- `npm run cap:android`: buka proyek Android di Android Studio; memerlukan platform Android yang sudah tersedia.

Pilih verifikasi yang sesuai dengan perubahan. Bila pemeriksaan tidak dijalankan, nyatakan itu dengan jelas pada rangkuman.

## Penyimpanan dan keamanan lokal

- Key utama memakai prefiks `omc_`; fallback migrasi lama mencakup `ohmycashier_` dan `kasgo_`.
- `localStorage` terbatas pada perangkat/browser dan kuotanya terbatas. Jangan memperlakukannya sebagai database bersama atau backup.
- PIN supervisor tersimpan lokal dan hanya merupakan gate UI. Jangan menganggapnya autentikasi atau otorisasi aman terhadap akses langsung ke storage.
- Backup/restore adalah bagian dari kontrak data: field baru yang perlu dipulihkan harus tercakup dan divalidasi.

## Checklist sebelum menyelesaikan perubahan

- Tipe, schema runtime, data awal, dan format backup tetap selaras.
- Perubahan tidak menghapus atau mengganti edit pengguna lain.
- Perhitungan uang mempertahankan total dan aturan pembulatan.
- Operasi stok aman terhadap transaksi yang relevan, termasuk void.
- Hasil verifikasi dan batasan yang diketahui dijelaskan secara ringkas.

