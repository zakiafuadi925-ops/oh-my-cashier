# Oh My Cashier!

Oh My Cashier (OMC) adalah aplikasi POS F&B berbasis React dan TypeScript, dengan penyimpanan lokal untuk operasi offline pada satu perangkat. Aplikasi dapat dijalankan melalui Vite dan disiapkan untuk Android menggunakan Capacitor.

## Teknologi

- React 18, TypeScript 5, Vite 6
- Tailwind CSS 3
- Capacitor 8 (Android)
- Node.js, Express 5, MongoDB Node.js Driver untuk API backend
- Zod untuk validasi struktur penyimpanan
- `localStorage` browser sebagai penyimpanan utama

## Menjalankan aplikasi

```bash
npm install
npm run dev
```

Buka alamat yang ditampilkan oleh Vite (konfigurasi proyek memakai port `3000`).
Untuk menjalankan API backend lokal, siapkan `MONGODB_URI` di `.env` berdasarkan [.env.example](.env.example), lalu jalankan `npm run server` di terminal lain.

Perintah yang tersedia:

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Menjalankan server pengembangan |
| `npm run build` | Memeriksa tipe frontend dan backend, lalu membangun web ke `dist/` |
| `npm run lint` | Memeriksa tipe frontend dan backend |
| `npm test` | Menjalankan test domain menggunakan Node.js test runner |
| `npm run server` | Menjalankan API MongoDB pada `127.0.0.1:3100` |
| `npm run preview` | Menyajikan hasil build secara lokal |
| `npm run cap:sync` | Menyinkronkan proyek Capacitor yang sudah ada |
| `npm run cap:build` | Build web lalu sinkronisasi Capacitor |
| `npm run cap:android` | Membuka proyek Android di Android Studio |

## Struktur kode

```text
src/
  App.tsx                  state aplikasi dan koordinasi alur lintas fitur
  types.ts                 model data domain
  mockData.ts              data awal/demo
  lib/storage.ts           penyimpanan localStorage dan skema Zod
  utils/                   format, lisensi, audio, backup dan penyimpanan mobile
  components/              UI POS, transaksi, produk, inventaris, shift, laporan,
                           dapur, meja, pengaturan, dan autentikasi supervisor
public/                    aset statis
```

## Panduan pengembangan

Panduan proyek:

- [ARCHITECTURE.md](ARCHITECTURE.md): komponen, alur data dan batas sistem.
- [DEVELOPMENT.md](DEVELOPMENT.md): kontrak storage, panduan perubahan fitur dan prioritas teknis.
- [CONTRIBUTING.md](CONTRIBUTING.md): alur kontribusi dan verifikasi.
- [DEPLOYMENT.md](DEPLOYMENT.md): build web dan Android serta checklist rilis.
- [BACKEND_API.md](BACKEND_API.md): endpoint backend yang tersedia, autentikasi user, dan tahapan REST/sinkronisasi.
- [CHANGELOG.md](CHANGELOG.md): catatan perubahan.
- [AGENT.md](AGENT.md): instruksi untuk agen pengembangan.

[DESIGN.md](DESIGN.md) menjelaskan arah desain, sedangkan [ROADMAP.md](ROADMAP.md) mencatat status dan rencana produk.

## Android

Konfigurasi Capacitor menggunakan `dist/` sebagai `webDir` dan application ID `com.ohmycashier.pos`. Perintah `cap:sync` memerlukan direktori platform Android yang sudah ditambahkan. Untuk setup pertama, jalankan `npx cap add android`, lalu `npm run cap:build` dan `npm run cap:android`.

## Batasan penting

UI tetap memakai `localStorage` untuk transaksi aktif. Pengaturan menyediakan login owner/manager dan transfer backup manual ke/dari API MongoDB per outlet; sinkronisasi transaksi otomatis belum tersedia. Lihat [DEPLOYMENT.md](DEPLOYMENT.md) untuk konfigurasi bootstrap akun dan API.
