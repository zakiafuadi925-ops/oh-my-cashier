# Panduan Kontribusi

Terima kasih sudah membantu mengembangkan Oh My Cashier. Panduan ini melengkapi instruksi agen di [AGENT.md](AGENT.md) dan konteks teknis di [DEVELOPMENT.md](DEVELOPMENT.md).

## Sebelum mengubah kode

1. Baca [ARCHITECTURE.md](ARCHITECTURE.md) untuk memahami batas modul.
2. Periksa `git status` dan diff sebelum mengedit. Jangan membuang perubahan lokal milik orang lain.
3. Tentukan komponen/alur yang terdampak dan kontrak penyimpanan/backup terkait.
4. Untuk perubahan transaksi, ikuti stok, pembayaran shift, meja, status dapur, pelanggan dan alur void sampai selesai.

## Gaya implementasi

- Gunakan TypeScript dan model yang sudah ada di `src/types.ts`.
- Letakkan aturan domain murni di `src/domain/` bila sesuai; hindari menambah efek samping domain ke komponen presentasi.
- Pertahankan istilah UI dan format mata uang Indonesia yang digunakan aplikasi.
- Pertimbangkan desktop, tablet dan ponsel serta area aman Android.
- Hindari dependency baru bila kebutuhan dapat dipenuhi dengan pola/dependency yang ada.
- Jangan menyimpan rahasia atau data operasional nyata dalam source, fixture, dokumentasi, screenshot, maupun log.

## Perubahan data

Jika menambah atau mengubah field persisten, evaluasi secara bersamaan:

- interface di `src/types.ts`;
- schema/default dan fallback di `src/lib/storage.ts`;
- data awal di `src/mockData.ts`;
- backup, validasi, restore dan snapshot;
- data lama yang mungkin tidak memiliki field tersebut;
- perilaku saat schema gagal memvalidasi.

Jangan mengubah perilaku pembulatan atau total tagihan tanpa meninjau split bill dan rekonsiliasi kas.

## Verifikasi perubahan

Script yang tersedia saat ini:

- `npm test`: menjalankan test domain dengan Node.js `node:test`.
- `npm run lint`: pemeriksaan tipe TypeScript, bukan ESLint.
- `npm run build`: pemeriksaan tipe TypeScript dan build Vite.

Test otomatis saat ini mencakup beberapa aturan stok, pembayaran shift dan loyalti. Jalankan verifikasi yang relevan dengan perubahan dan tuliskan perintah serta hasilnya di ringkasan kontribusi. Untuk integrasi perangkat keras, sertakan hasil uji pada runtime/perangkat target bila tersedia.

## Pull request

Sertakan dalam deskripsi:

- tujuan dan ringkasan perubahan;
- alur atau model data yang terdampak;
- langkah verifikasi dan hasil;
- screenshot/video untuk perubahan UI bila membantu;
- catatan migrasi atau dampak backup/restore.

Gunakan judul dan commit yang jelas. Sebagai opsi, prefix commit dapat memakai `feat:`, `fix:`, `docs:`, `refactor:`, atau `chore:`. Jangan memasukkan perubahan yang tidak terkait ke dalam PR.

