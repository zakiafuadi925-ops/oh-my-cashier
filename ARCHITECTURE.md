# Arsitektur Oh My Cashier

Dokumen ini menjelaskan arsitektur yang terlihat pada implementasi saat ini. Gambaran modul lebih rinci dan panduan perubahan ada di [DEVELOPMENT.md](DEVELOPMENT.md).

## Gambaran sistem

OMC adalah aplikasi React single-page. Vite membangun bundle web statis, sementara Capacitor menyediakan jalur pembungkusan Android. API backend opsional menyimpan katalog produk dan backup outlet di MongoDB; backup mendukung transfer manual, sementara transaksi aktif tetap dikelola di storage lokal.

```mermaid
flowchart LR
  UI[Komponen fitur React] --> APP[App.tsx: navigasi dan state]
  APP --> DOMAIN[src/domain: aturan stok dan keuangan]
  APP --> STORAGE[src/lib/storage.ts]
  STORAGE --> LS[(localStorage)]
  APP --> BACKUP[src/utils/mobileStorage.ts]
  BACKUP --> LS
  CLIENT[API client / operator] --> API[Express API server]
  API --> MONGO[(MongoDB)]
  WEB[Vite build] --> DIST[dist/]
  DIST --> CAP[Capacitor Android]
```

## Lapisan aplikasi

### Shell dan state: `src/App.tsx`

Mengatur tab aktif, memuat state awal dari storage, menyimpan perubahan, dan menghubungkan komponen fitur melalui props/callback. Handler lintas fitur mencakup transaksi, stok, shift, pelanggan, meja, status dapur serta backup/restore. Belum ada router URL atau state-management library terpisah.

### Komponen fitur: `src/components/`

UI dipisah berdasarkan alur POS, pembayaran, produk, inventaris, riwayat, shift, laporan, meja, dapur, pengaturan dan autentikasi supervisor. Komponen menerima state/aksi dari shell; state lokal komponen digunakan untuk interaksi UI sementara seperti modal, filter dan form.

### Domain: `src/domain/`

Fungsi perhitungan yang tidak memerlukan React diletakkan di sini. `stock.ts` menerapkan/membalikkan dampak stok dari order. `finance.ts` mencatat pembayaran pada metrik shift, membalikkan pembayaran tunai, menangani ringkasan split payment dan memperbarui loyalti pelanggan.

### Kontrak data: `src/types.ts` dan `src/lib/storage.ts`

`types.ts` mendefinisikan model TypeScript. `storage.ts` mendefinisikan schema Zod dan helper pemuatan/penyimpanan runtime. Perubahan bentuk data perlu ditinjau pada keduanya beserta fallback dan backup.

### Data awal dan utilitas

- `src/mockData.ts`: data fallback/demo.
- `src/utils/mobileStorage.ts`: backup JSON, snapshot lokal, validasi file serta jalur ekspor/berbagi.
- `src/utils/license.ts`: informasi lisensi lokal.
- `src/utils/format.ts`, `audio.ts`: format tampilan dan feedback audio.

## Penyimpanan dan alur hidup data

Data bisnis utama tersimpan di `localStorage` browser/perangkat dengan key berprefiks `omc_`. Storage juga mencari beberapa key lama (`ohmycashier_*`, `kasgo_*`) untuk migrasi. Tidak ada sinkronisasi otomatis antarbrowser atau antarperangkat.

Saat aplikasi dimulai, `App.tsx` memuat koleksi bisnis menggunakan `safeLoad`; perubahan state disimpan melalui `safeSave`. Keranjang aktif dan tema memiliki key tersendiri. Backup/restore JSON adalah mekanisme pemindahan/pemulihan data, bukan sinkronisasi.

## Alur transaksi utama

1. POS membangun item pesanan dan menghitung harga di konteks UI.
2. Penyelesaian transaksi menambahkan order dan mengubah stok produk serta bahan resep melalui fungsi domain.
3. Jika shift terbuka, helper domain memperbarui angka kas/non-tunai. Order pelanggan juga memperbarui poin dan ringkasan pelanggan.
4. Pembatalan mengubah status order, memulihkan stok, dan membalikkan angka pembayaran tunai sesuai aturan yang ada.
5. Pesanan meja dan split bill memiliki alur status tersendiri; status dapur dan status pembayaran perlu diperlakukan terpisah.

Detail invarian dan edge case ada di [DEVELOPMENT.md](DEVELOPMENT.md).

## Platform

- **Web:** Vite menghasilkan aset statis di `dist/`.
- **Android:** `capacitor.config.ts` menetapkan app ID `com.ohmycashier.pos`, nama aplikasi, `webDir` dan pengaturan splash screen. Folder platform Android dapat dibuat/disinkronkan melalui Capacitor dan toolchain Android.
- **Backend opsional:** `server/index.ts` menjalankan Express API yang membaca `MONGODB_URI` dari environment server. API menyediakan katalog produk, order idempotent, dan backup per outlet. Settings menyediakan sinkronisasi katalog manual dan transfer backup; POS tetap beroperasi dari `localStorage` dan belum mengirim order ke API.
- **Perangkat:** penyimpanan tetap lokal. Capacitor ML Kit menangani scan barcode kamera native, Capacitor Share/Filesystem menangani berbagi backup native, dan Capacitor Printer membuka Android Print Framework untuk struk/KOT/label. Tujuan cetak tergantung print service yang terpasang; pengiriman langsung Bluetooth ESC/POS/TSPL belum tersedia. Semua alur perangkat perlu diverifikasi pada targetnya.

## Batasan desain saat ini

- State utama dan orkestrasi masih terkonsentrasi di `App.tsx`.
- `localStorage` bersifat sinkron, per-origin/perangkat dan berkuota; bukan basis data multi-user.
- Backend menyediakan bootstrap owner, login/logout, membership outlet dan pemeriksaan role untuk transfer backup manual. API domain transaksi dan sinkronisasi otomatis belum tersedia.
- Schema runtime membantu validasi, tetapi jalur gagal-validasi saat ini dapat meneruskan data mentah; lihat analisis di [DEVELOPMENT.md](DEVELOPMENT.md).

