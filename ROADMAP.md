# Oh My Cashier — Roadmap

Roadmap ini memprioritaskan keandalan operasional lebih dulu, kemudian kesiapan Android dan sinkronisasi multi-perangkat. Status fitur lama mengikuti catatan proyek; item rencana baru belum dianggap selesai sampai implementasi dan verifikasinya tersedia.

## Kondisi saat ini

Versi paket: **1.26.6**. Aplikasi telah memiliki POS, produk/varian, transaksi, pembayaran, shift, inventory/resep, meja dan split bill, pre-order/delivery, KDS, laporan, backup/restore JSON, serta konfigurasi Capacitor Android.

Fondasi aktual:

- React 18, TypeScript, Vite 6, Tailwind CSS 3, Capacitor 8.
- Penyimpanan bisnis di `localStorage` lokal per browser/perangkat.
- State aplikasi dan orkestrasi masih cukup terpusat di `src/App.tsx`.
- Fungsi domain stok dan keuangan mulai dipisah di `src/domain/`.
- Script `npm run lint` adalah pemeriksaan tipe TypeScript; belum ada test runner otomatis.
- Build Capacitor telah dikonfigurasi, tetapi platform Android/perangkat rilis harus diverifikasi pada environment yang dituju.

## Prinsip urutan kerja

1. **Jaga integritas transaksi dan data.** POS yang konsisten lebih penting daripada menambah fitur lintas perangkat.
2. **Ukur pada perangkat target.** Cetak, kamera, share, dan safe area tidak cukup diperiksa lewat build web.
3. **Buat migrasi dan recovery sebelum memperbesar data.** Perubahan schema perlu tetap dapat membaca data lama.
4. **Tunda cloud sync sampai kontrak data dan operasi offline siap.** Sinkronisasi memerlukan akun, otorisasi, resolusi konflik, backup, dan kebijakan privasi.

## Tahap 1 — Keandalan transaksi dan data lokal (Prioritas tertinggi)

### 1.1 Uji otomatis untuk aturan bisnis

- [x] Tambahkan test runner ringan berbasis Node.js `node:test`.
- [x] Uji fungsi stok: deduksi resep, stok batas nol, bahan tidak ditemukan, dan pemulihan stok.
- [x] Uji metrik shift: tunai, non-tunai, reversal tunai, dan split payment.
- [x] Uji pembaruan loyalti dan poin pelanggan.
- [x] Uji total, pajak, pembulatan, diskon, biaya layanan, ongkir dan pembagian sisa split bill.
- [x] Uji migrasi storage dengan fixture data dari key lama dan field opsional yang tidak ada.

**Selesai bila:** aturan uang/stok kritis memiliki test deterministik dan perubahan helper domain dapat diverifikasi tanpa menjalankan seluruh UI.

### 1.2 Kuatkan validasi, backup dan restore

- [x] Tambahkan versi schema pada backup baru dan migrasikan backup lama tanpa versi.
- [x] Validasi koleksi produk, kategori, pelanggan, bahan, order, shift dan pengaturan sebelum restore; tampilkan lokasi field yang tidak valid.
- [x] Validasi ulang file dan snapshot tepat sebelum restore agar payload tidak valid tidak diterapkan.
- [x] Tinjau penanganan schema gagal di `safeLoad`/ `safeSave`; hindari meneruskan data rusak seolah sudah tervalidasi.
- [x] Tambahkan versi aplikasi, versi schema, waktu ekspor dan jumlah koleksi pada backup.
- [x] Pertahankan data split payment ketika backup divalidasi dan dipulihkan.

**Selesai bila:** backup lama punya jalur kompatibilitas terdokumentasi, restore invalid tidak menimpa data berjalan, dan penanganan data storage rusak telah ditetapkan serta diuji.

### 1.3 Pecah orkestrasi transaksi dari App

- [x] Lanjutkan ekstraksi operasi meja dan siklus status ke helper domain.
- [x] Satukan penerapan efek order (stok, shift, pelanggan) dalam operasi yang idempoten atau terdokumentasi jelas.
- [x] Tangani secara eksplisit order Draft/open bill, pembayaran parsial dan pembatalan agar efek kas/stok tidak ganda.
- [ ] Pertahankan komponen UI dan callback selama refaktor bertahap.

**Selesai bila:** operasi domain kritis terisolasi, punya test, dan `App.tsx` terutama menghubungkan state dengan UI.

## Tahap 2 — Kesiapan rilis Android dan pilot operasional

- [x] Pastikan platform `android/` dibuat serta dapat disinkronkan dengan Capacitor 8.
- [x] Selesaikan ikon, splash screen, nama aplikasi, package ID, orientasi dan versi rilis.
- [ ] Uji install, pembukaan ulang, upgrade, rotasi/ukuran layar, safe area dan lifecycle offline pada emulator serta perangkat fisik.
- [ ] Uji barcode kamera dan izin kamera, cetak receipt/KOT/label pada printer yang benar-benar didukung, serta share file/nota.
- Pemindai kamera memakai ML Kit, ekspor backup Android memakai native share sheet, dan tombol cetak memakai dialog Android Print Framework. Belum diuji pada perangkat karena environment pengembangan tidak menyediakan JDK, Android SDK, `adb`, atau emulator. Koneksi langsung Bluetooth ESC/POS/TSPL belum tersedia.
- Prosedur uji pilot Android dengan data sintetis tersedia di [ANDROID_PILOT.md](ANDROID_PILOT.md); hasil eksekusi pada perangkat masih menunggu.
- [x] Tinjau `allowMixedContent` dan `cleartext` di konfigurasi Capacitor; keduanya dimatikan untuk rilis.
- [ ] Jalankan pilot dengan data non-produksi, uji restore, dan tulis prosedur backup untuk operator.
- [ ] Sediakan proses rilis dan penyimpanan artefak APK/AAB serta signing key yang aman.
- Workflow CI untuk APK debug dan penyimpanan artifact QA 14 hari tersedia di `.github/workflows/android-debug.yml`; signing rilis produksi belum dikonfigurasi.
- Workflow AAB bertanda tangan dan pemindahan key melalui GitHub environment secrets tersedia di `.github/workflows/android-release.yml`; workflow menunggu environment protection dan signing key resmi.

**Selesai bila:** build rilis bisa dipasang dan alur kasir inti berjalan di perangkat target tanpa mengandalkan browser desktop.

## Tahap 3 — Operasional, observabilitas dan UX

- [ ] Buat ringkasan error storage yang dapat ditindaklanjuti tanpa mengekspos data pelanggan.
- [ ] Tampilkan status backup terakhir dan pengingat backup yang tidak menghambat transaksi.
- [ ] Tentukan kebijakan retensi/arsip untuk order dan snapshot agar kuota localStorage tidak terus membesar.
- [ ] Audit aksesibilitas dasar, kontras, target sentuh, fokus keyboard, dan navigasi modal.
- [ ] Standarkan empty/loading/error states dan konfirmasi untuk aksi destruktif.
- [ ] Kumpulkan masukan pilot sebelum menambah fitur laporan baru.

**Selesai bila:** operator dapat mengenali kondisi data/perangkat, memulihkan dari backup, dan menyelesaikan alur umum dengan jelas.

## Tahap 4 — Sinkronisasi multi-perangkat (eksplorasi setelah tahap sebelumnya)

- [x] Sediakan API backend awal untuk menyimpan dan mengambil backup outlet di MongoDB dengan revision check.
- [x] Tambahkan transfer backup manual dari UI, preview restore server, login user, pemilihan outlet, dan konfirmasi saat overwrite.

Kondisi API saat ini: katalog produk dapat disinkronkan manual melalui Settings, endpoint order menyimpan dengan idempotency key, dan backup ditransfer manual. Operasi POS tetap memakai state lokal serta belum mengirim order ke API. Resource pelanggan, stok bahan, dan shift belum tersedia. Rincian ada di [BACKEND_API.md](BACKEND_API.md).

#### 4.1 Identitas dan akses outlet

- [ ] Tentukan kebutuhan bisnis: akun, jumlah outlet/perangkat, siapa yang boleh mengakses data, dan data apa yang dibagi.
- [x] Bootstrap owner dari environment server, login/logout dengan sesi yang dapat dicabut, dan membership user-outlet.
- [x] Terapkan pemeriksaan role di backup API; hanya owner/manager dapat membaca atau menulis snapshot penuh.
- [ ] Tambahkan undangan user, perubahan/reset kata sandi, dan pengelolaan sesi.
- [x] Hapus autentikasi `API_TOKEN` bersama dari backend dan UI Settings.
- [ ] Siapkan HTTPS produksi, rate limit login terdistribusi, audit log keamanan, secret management, dan kebijakan retensi data.

#### 4.2 REST data dan sinkronisasi offline-first

- [x] Sediakan REST katalog produk per outlet dengan validasi schema, pemeriksaan role, dan optimistic revision.
- [x] Hubungkan katalog REST ke Settings untuk muat/tinjau/terapkan atau kirim katalog lokal dengan konfirmasi overwrite dan snapshot lokal.
- [x] Sediakan REST GET/POST order dengan pagination, validasi schema, role, dan idempotency key untuk retry.
- [ ] Tetapkan resource REST dan schema MongoDB untuk produk, pelanggan, bahan, order, shift, dan pengaturan outlet.
- [ ] Rancang ID global, revision, audit log, idempotency order/pembayaran, serta perilaku retry dan konflik.
- [ ] Tambahkan outbox lokal dan sinkronkan transaksi setelah server mengakui perubahan; pertahankan operasi kasir offline.
- [ ] Migrasikan backup lokal sebagai snapshot awal dengan preview, validasi, audit, dan recovery.
- [ ] Uji konflik lintas perangkat, revoke sesi, isolasi outlet, restore, dan kegagalan jaringan dengan data non-produksi.

**Selesai bila:** transaksi tidak hilang/terduplikasi saat reconnect dan model akses data telah ditinjau sebelum dipakai dengan data produksi.

## Bukan target tahap dekat

- Pembayaran gateway/QRIS dinamis: dukungan metode bayar di UI saat ini tidak berarti integrasi provider pembayaran.
- Akuntansi penuh, payroll atau multi-outlet enterprise.
- Sinkronisasi cloud sebelum aturan konflik dan backend ditentukan.

## Urutan kerja yang disarankan

| Urutan | Pekerjaan | Alasan |
| --- | --- | --- |
| 1 | Lengkapi test domain stok/keuangan dan tambahkan test total/migrasi | Mengurangi risiko pada transaksi dan void |
| 2 | Validasi serta versi backup/restore | Melindungi data lokal sebelum perubahan schema |
| 3 | Refaktor status meja dan lifecycle order | Mengurangi duplikasi efek samping |
| 4 | Validasi Android dan hardware | Membuktikan kesiapan rilis pada target nyata |
| 5 | Perbaikan UX dari pilot | Berdasarkan penggunaan aktual |
| 6 | Desain backend/sync | Setelah kebutuhan dan integritas lokal jelas |

## Catatan status

Tandai item selesai hanya setelah perubahan tersedia dan diverifikasi. Catat perubahan yang dirilis di [CHANGELOG.md](CHANGELOG.md), dan detail perintah build ada di [DEPLOYMENT.md](DEPLOYMENT.md).

