# Deployment

Panduan ini menjelaskan build dari konfigurasi proyek saat ini. Hosting web dan distribusi Android adalah jalur terpisah.

## Persiapan

- Node.js dan npm yang sesuai dengan dependency proyek.
- Akses ke source repository dan dependency package.
- Untuk Android: Android Studio, Android SDK, dan toolchain Gradle/JDK yang cocok dengan Capacitor Android.
- Jangan masukkan secret ke bundle frontend: nilai yang dikompilasi ke aplikasi web dapat dibaca pengguna.

## Build web

Dari root repository:

```bash
npm ci
npm run build
```

Build menjalankan pemeriksaan TypeScript lalu Vite. Hasil statis berada di `dist/`. Publikasikan isi direktori tersebut ke static hosting. Hosting harus menyajikan `index.html` untuk rute fallback jika navigasi URL ditambahkan kelak; navigasi saat ini berbasis tab dan tidak memakai router.

Untuk inspeksi lokal setelah build:

```bash
npm run preview
```

Vite preview ditujukan untuk pemeriksaan build lokal, bukan server produksi.

## Android

### Setup platform pertama kali

Jika platform Android belum ada dalam checkout:

```bash
npx cap add android
```

### Sinkronisasi dan buka IDE

```bash
npm run cap:build
npm run cap:android
```

Perintah pertama membangun aset web ke `dist/` lalu menjalankan Capacitor sync. Perintah kedua membuka proyek Android di Android Studio. Build APK/AAB dilakukan dari Android Studio atau Gradle sesuai konfigurasi rilis tim.

Aplikasi menggunakan ID `com.ohmycashier.pos`. Jangan mengubah ID setelah distribusi publik tanpa rencana migrasi aplikasi. Verifikasi nama, ikon, splash screen, orientasi, izin, penandatanganan, dan versi Android di target rilis.

## Data dan konfigurasi runtime

Data bisnis disimpan di `localStorage` pada origin web atau instalasi aplikasi. Deploy web dengan origin berbeda dapat menghasilkan storage terpisah; backup dan restore JSON dapat dipakai untuk memindahkan data. Tidak ada migrasi data otomatis lintas domain atau sinkronisasi server.

Sebelum mengganti origin, memperbarui aplikasi native, atau melakukan operasi yang berpotensi menghapus storage:

1. Ekspor backup JSON dari pengaturan aplikasi.
2. Simpan file di lokasi yang dikelola operator.
3. Pastikan file backup dapat dipilih dan valid sebelum memulihkan data.
4. Jangan menganggap backup lokal browser sebagai satu-satunya salinan data penting.

Konfigurasi Vite saat ini tidak mendefinisikan daftar environment variable aplikasi. Jangan mengasumsikan variabel di file lokal akan tersedia di browser. Hindari mengirim nilai rahasia ke proses dokumentasi/log.

## Checklist rilis

- [ ] Versi paket dan catatan [CHANGELOG.md](CHANGELOG.md) diperbarui.
- [ ] `npm run build` berhasil pada environment rilis.
- [ ] Uji smoke POS, transaksi, void, backup/restore, dan tampilan perangkat target.
- [ ] Backup produksi terbaru tersedia dan dapat diakses operator.
- [ ] Untuk Android, uji cetak, kamera/barcode, share, area aman layar dan navigasi di perangkat fisik.
- [ ] Artefak web/APK/AAB dan metadata rilis disimpan sesuai proses tim.

