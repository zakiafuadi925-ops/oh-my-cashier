# Deployment

Panduan ini menjelaskan build dari konfigurasi proyek saat ini. Hosting web dan distribusi Android adalah jalur terpisah.

## Persiapan

- Node.js dan npm yang sesuai dengan dependency proyek.
- Akses ke source repository dan dependency package.
- Untuk Android: Android Studio, Android SDK, dan toolchain Gradle/JDK yang cocok dengan Capacitor Android.
- Jangan masukkan secret ke bundle frontend: nilai yang dikompilasi ke aplikasi web dapat dibaca pengguna.

## API backend MongoDB

Salin `.env.example` menjadi `.env` dan isi `MONGODB_URI` pada environment server. File `.env` tidak boleh dimasukkan ke Git. `MONGODB_DB` dapat dipakai untuk memilih database secara eksplisit; jika tidak disetel, driver memakai database yang ada pada URI.

Jalankan API pada terminal terpisah:

```bash
npm run server
```

Secara default server hanya bind ke `127.0.0.1:3100`. Endpoint `GET /healthz` memeriksa koneksi database tanpa mengembalikan URI atau detail kredensial. Backend berjalan terpisah dari Vite dev server.

Endpoint yang tersedia:

| Method | Path | Fungsi |
| --- | --- | --- |
| `POST` | `/api/v1/auth/login` | Login dengan email/kata sandi; mengembalikan sesi 12 jam dan daftar outlet |
| `GET` | `/api/v1/auth/me` | Membaca identitas dan membership dari sesi aktif |
| `POST` | `/api/v1/auth/logout` | Mencabut sesi aktif |
| `GET` | `/api/v1/stores/:storeId/backup` | Membaca backup dan revision; outlet baru mengembalikan `backup: null`, `revision: 0` |
| `PUT` | `/api/v1/stores/:storeId/backup` | Menyimpan backup tervalidasi; body berisi `{ "expectedRevision": 0, "backup": { ... } }` |

Owner pertama dibuat hanya ketika database belum memiliki user. Atur `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD` (minimal 12 karakter), dan `BOOTSTRAP_OWNER_STORE_ID` pada environment server saat startup pertama. Hapus password bootstrap dari environment setelah owner dibuat. Jangan taruh kredensial bootstrap di frontend atau commit ke Git. User tambahan belum dapat dibuat lewat UI/API.

Login menghasilkan bearer token acak yang berlaku 12 jam; server menyimpan digest token dan mendukung pencabutan lewat logout. UI menyimpan token hanya di memori aplikasi, sehingga refresh halaman mengharuskan login kembali. Backup hanya dapat dibaca/ditulis oleh anggota dengan role `owner` atau `manager`; server memeriksa membership untuk setiap request. Setiap save harus menyertakan revision dari GET. Server menaikkan revision saat berhasil dan mengembalikan `409` jika ada perubahan bersamaan. `storeId` hanya menerima huruf, angka, `_` dan `-`.

Untuk akses remote, set `API_HOST=0.0.0.0` dan `API_CORS_ORIGINS` ke origin aplikasi yang tepat, lalu tempatkan server di balik reverse proxy HTTPS. Batasi akses jaringan serta hak user MongoDB ke database yang diperlukan. Backup dapat berisi PIN supervisor dan data pelanggan, jadi batasi pembaca database dan log. Jangan menaruh URI MongoDB atau kredensial bootstrap di variabel `VITE_*` atau source frontend.

UI dapat login, memilih outlet yang menjadi membership user, memeriksa koneksi/revision, memuat backup server melalui preview restore, dan mengunggah backup perangkat dengan konfirmasi overwrite. Ini sinkronisasi manual backup; data transaksi aktif tetap memakai `localStorage`. Undangan user, refresh sesi, REST API domain, dan sinkronisasi otomatis belum diimplementasikan; lihat [BACKEND_API.md](BACKEND_API.md) untuk batasan dan tahapan berikutnya.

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

Workflow [Android debug APK](.github/workflows/android-debug.yml) membangun APK debug pada push ke `main`, pull request, atau saat dijalankan manual, lalu menyimpan APK sebagai artifact CI selama 14 hari. APK ini hanya untuk QA/pilot dan memakai debug signing; bukan artefak distribusi produksi.

Workflow [Android signed release AAB](.github/workflows/android-release.yml) berjalan saat tag versi `v*` dibuat. Sebelum mengaktifkannya, buat environment GitHub `android-release`, wajibkan reviewer yang berwenang, dan isi secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, serta `ANDROID_KEY_PASSWORD`. Simpan backup signing/upload key pada password manager organisasi dengan akses terbatas dan prosedur recovery. Workflow memeriksa tag terhadap versi `package.json`, menyimpan AAB sebagai artifact 90 hari, dan menghapus salinan sementara key dari runner. Jangan membuat tag rilis sampai key resmi outlet/organisasi tersedia dan environment protection sudah diatur.

Aplikasi menggunakan ID `com.ohmycashier.pos`. Jangan mengubah ID setelah distribusi publik tanpa rencana migrasi aplikasi. Verifikasi nama, ikon, splash screen, orientasi, izin, penandatanganan, dan versi Android di target rilis.

Versi Android mengikuti versi paket pada `package.json`; perbarui `versionName` dan naikkan `versionCode` pada `android/app/build.gradle` untuk setiap rilis. Konfigurasi Capacitor menonaktifkan mixed content dan cleartext. Jika pengembangan membutuhkan HTTP lokal, gunakan konfigurasi khusus development dan jangan bawa izin tersebut ke build rilis.

## Data dan konfigurasi runtime

Data transaksi aktif masih disimpan di `localStorage` pada origin web atau instalasi aplikasi. Deploy web dengan origin berbeda dapat menghasilkan storage terpisah; backup JSON dapat dipindahkan manual melalui UI/API. Belum ada sinkronisasi transaksi otomatis lintas domain/perangkat.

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

Pemindai kamera native menggunakan ML Kit dan meminta izin kamera. Backup memakai native share sheet Android. Tombol cetak memakai Android Print Framework dan daftar tujuan yang tersedia bergantung pada print service di perangkat. Catat hasil uji bersama model perangkat, versi Android, versi aplikasi, hasil izin kamera, barcode produk, aplikasi tujuan berbagi, serta print service/printer yang digunakan. Semua alur ini belum diverifikasi pada perangkat fisik. Pengiriman langsung Bluetooth ESC/POS/TSPL belum tersedia.

Ikuti [ANDROID_PILOT.md](ANDROID_PILOT.md) untuk skenario uji data sintetis, restore, offline, upgrade, kamera, dan cetak. Jangan menandai pilot lulus sebelum hasil perangkat dicatat.

