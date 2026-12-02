# Backend REST API dan autentikasi

Dokumen ini membedakan kemampuan backend yang sudah tersedia dari rancangan untuk akun pengguna dan sinkronisasi data operasional.

## Kondisi saat ini

- `server/index.ts` terhubung ke MongoDB dan menyimpan satu dokumen backup per `storeId` di `omc_store_backups`.
- API menyediakan `GET`/`PUT /api/v1/stores/:storeId/products`, `GET`/`POST /api/v1/stores/:storeId/orders`, dan `GET`/`PUT /api/v1/stores/:storeId/backup`.
- Order REST memakai idempotency key dan menyimpan transaksi di MongoDB. POS belum mengirim order otomatis; operasi kasir tetap beroperasi dari `localStorage`. Backup dan katalog tetap transfer manual melalui Settings.
- Login user sekarang tersedia untuk akun owner pertama yang dibuat melalui `BOOTSTRAP_OWNER_*` pada startup awal.
- Login menerbitkan bearer session acak 12 jam; hanya SHA-256 token digest yang disimpan di MongoDB. Logout mencabut sesi. Client menyimpan token di memori saja; reload aplikasi memerlukan login ulang.
- Saat halaman Settings dibuka kembali selama aplikasi masih hidup, client memvalidasi sesi lewat `GET /api/v1/auth/me` dan memperbarui daftar outlet/role dari server. Sesi yang telah kedaluwarsa atau dicabut dibersihkan dari memori client.
- Backup GET/PUT memeriksa membership outlet di server. Hanya role `owner` dan `manager` yang boleh membaca atau menulis snapshot karena snapshot berisi seluruh data outlet.
- Produk GET menerima semua role outlet aktif. Produk PUT hanya menerima owner/manager, memvalidasi setiap item dengan schema produk aplikasi, menolak ID duplikat, dan membatasi satu katalog ke 10.000 produk. Settings hanya menerapkan katalog ke state/localStorage setelah konfirmasi dan membuat snapshot lokal sebelumnya.
- User invite, perubahan/reset password, refresh token, API stok/pelanggan/shift, sinkronisasi otomatis, dan integrasi order ke POS belum tersedia. API remote tetap harus ditempatkan di balik HTTPS.

## Rancangan autentikasi yang disarankan

Gunakan akun individual berbasis email dan kata sandi. Untuk bootstrap pertama, konfigurasi owner melalui environment server. Undangan user lain adalah langkah lanjutan; jangan menyediakan registrasi publik atau akun default.

1. Owner pertama dibuat dari `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD`, dan `BOOTSTRAP_OWNER_STORE_ID`. Bootstrap hanya berjalan saat belum ada user; jangan mengirim secret ini ke frontend dan hapus password bootstrap setelah akun dibuat.
2. Kata sandi di-hash dengan `scrypt` Node.js dan salt unik. Login memiliki rate limit per IP/email dan respons salah tidak membedakan email yang tidak ada dari password yang salah.
3. Backend menerbitkan bearer session acak 12 jam dan menyimpan digest token di MongoDB. Client menaruh token di memori aplikasi; reload memerlukan login ulang. Logout mencabut token server-side.
4. Setiap request outlet mengecek membership aktif dan role pada server. Jangan percaya `storeId`, role, atau user id yang dikirim client tanpa pemeriksaan server.
5. Sebelum produksi, tambahkan undangan user, reset kredensial, pengelolaan sesi, rate limiting terdistribusi dan audit log. Terapkan HTTPS untuk semua endpoint non-loopback.

> `scrypt` dipakai sebagai primitive bawaan Node.js; jangan mengganti parameter tanpa evaluasi biaya dan kapasitas server. Pengelolaan token, akses endpoint, serta HTTPS mengikuti panduan OWASP REST dan Session Management. Untuk deployment produksi tanpa tim yang memelihara autentikasi, pertimbangkan penyedia OIDC terkelola.

### Koleksi MongoDB

| Koleksi | Isi | Indeks utama |
| --- | --- | --- |
| `omc_users` | Email ternormalisasi, `passwordHash`, status, waktu dibuat | Unique `{ emailLower: 1 }` |
| `omc_store_memberships` | `userId`, `storeId`, role dan status | Unique `{ userId: 1, storeId: 1 }` |
| `omc_auth_sessions` | `userId`, `tokenHash`, masa berlaku, waktu pencabutan | Unique token hash; indeks TTL untuk cleanup |
| `omc_store_products` | Katalog produk dan revision per outlet | Unique `{ storeId: 1 }` |
| `omc_store_orders` | Order outlet dengan fingerprint payload dan idempotency key | Unique `{ storeId: 1, idempotencyKey: 1 }`; unique order ID per outlet; index tanggal/ID untuk pagination |
| `omc_store_backups` | Snapshot backup manual dan revision per outlet | Unique `{ storeId: 1 }` |
| `omc_store_invites` | Target user lanjutan: email, `storeId`, role, token hash, masa berlaku/pemakaian | Unique token hash; indeks TTL untuk cleanup |

> TTL MongoDB hanya untuk pembersihan dokumen kedaluwarsa; API tetap harus menolak sesi/undangan berdasarkan `expiresAt` pada setiap pemakaian.

### Peran awal

- `owner`: mengelola outlet, user, role, pengaturan, dan semua data.
- `manager`: mengelola katalog, stok, order, shift, dan backup; tidak mengelola owner.
- `cashier`: membuat/membayar order dan membaca katalog; tidak mengubah membership atau pengaturan sensitif.
- `viewer`: hanya membaca data yang secara eksplisit diizinkan.

Mulai dari sedikit peran dengan izin yang diperiksa server. PIN supervisor yang sekarang disimpan lokal tetap merupakan gate UI saja, bukan pengganti akun atau otorisasi API.

## Kontrak endpoint yang dituju

Semua resource outlet berada di bawah `/api/v1/stores/:storeId`. Semua endpoint non-publik memerlukan autentikasi dan otorisasi membership.

| Status | Method | Path | Tujuan |
| --- | --- | --- | --- |
| Tersedia | `POST` | `/api/v1/auth/login` | Verifikasi kredensial dan mulai sesi |
| Rencana | `POST` | `/api/v1/auth/refresh` | Rotasi refresh token dan mengeluarkan access token baru |
| Tersedia | `POST` | `/api/v1/auth/logout` | Cabut sesi saat ini |
| Tersedia | `GET` | `/api/v1/auth/me` | Identitas user dan membership aktif |
| Rencana | `POST` | `/api/v1/stores/:storeId/invites` | Undang user; hanya owner/manager sesuai izin |
| Tersedia | `GET`, `PUT` | `/api/v1/stores/:storeId/products` | Baca atau ganti katalog outlet dengan revision |
| Tersedia | `GET`, `POST` | `/api/v1/stores/:storeId/orders` | Baca order berhalaman atau buat order idempotent |
| Rencana | `GET`, `PUT` | `/api/v1/stores/:storeId/inventory` | Baca/perbarui stok dengan versi dokumen |
| Rencana | `GET`, `POST` | `/api/v1/stores/:storeId/shifts` | Baca/buka/tutup shift sesuai izin |
| Tersedia | `GET`, `PUT` | `/api/v1/stores/:storeId/backup` | Transfer backup manual, hanya owner/manager |

Endpoint yang tersedia diimplementasikan di `server/index.ts`. Untuk endpoint baru, gunakan kode status konsisten: `401` tanpa sesi valid, `403` tanpa izin, `404` untuk resource yang tidak dapat diakses, `409` untuk versi/idempotency yang bentrok, `422` untuk payload valid secara JSON tetapi melanggar aturan domain.

### Kontrak katalog produk

- `GET /api/v1/stores/:storeId/products` mengembalikan `{ storeId, revision, updatedAt, products }`. Outlet yang belum memiliki katalog mendapat revision `0` dan array kosong.
- `PUT /api/v1/stores/:storeId/products` menerima `{ expectedRevision, products }` dan mengganti seluruh katalog secara atomik. Kirim revision dari GET; konflik mengembalikan `409`. Tiap produk harus mengikuti `ProductSchema` dan memiliki `id` unik di katalog.
- Settings dapat memuat katalog untuk ditinjau, menerapkannya ke perangkat dengan konfirmasi, atau mengirim seluruh katalog lokal setelah revision dibaca. Pengiriman katalog yang sudah ada di server memerlukan konfirmasi overwrite. Sinkronisasi tidak berjalan otomatis; POS memakai data lokal sampai pengguna menerapkan katalog server.

### Kontrak order

- `GET /api/v1/stores/:storeId/orders?limit=50&before=<cursor>` mengembalikan maksimal 100 order per halaman, terbaru lebih dulu. `nextCursor` bernilai null jika tidak ada halaman berikutnya. Semua role outlet aktif dapat membaca.
- `POST /api/v1/stores/:storeId/orders` hanya dapat dipanggil owner, manager, atau cashier; wajib menyertakan header `Idempotency-Key` sepanjang 8–128 karakter aman dan body `{ order }` yang lolos `OrderSchema`.
- Key yang sama dan fingerprint order sama mengembalikan order tersimpan (`200`, `replayed: true`). Key yang sama dengan payload berbeda atau ID order yang sudah dipakai mengembalikan `409`. Order baru mengembalikan `201`. Tanggal order disimpan dalam format ISO UTC.
- Endpoint baru menyimpan order; belum mengubah stok, shift, pelanggan, pembayaran, atau state UI lokal. POS tidak boleh menganggap order remote tersinkron sebelum integrasi outbox/domain-effects selesai.

## Tahapan migrasi

1. **Identitas dan akses:** bootstrap owner, login/logout, session revocation, membership, dan pemeriksaan role backup tersedia. Lanjutkan dengan undangan, reset password, pengelolaan sesi, rate limiting terdistribusi, audit keamanan, serta uji akses lintas outlet.
2. **REST per domain:** katalog produk dan pembuatan/pembacaan order tersedia dengan schema dan pemeriksaan akses; lanjutkan pelanggan, bahan, shift, pengaturan, serta aturan domain/revision yang sesuai.
3. **Offline-first sync:** tulis perubahan lokal ke outbox, kirim saat jaringan tersedia, rekonsiliasi server revision dan konflik, lalu tandai item tersinkron hanya setelah acknowledgement. Cache lokal tetap bisa dipakai saat offline.
4. **Migrasi backup:** impor backup lama sebagai snapshot awal dengan preview, validasi, audit log dan rollback. Pertahankan ekspor/restore JSON.
5. **Pilot:** uji multi-user dan multi-perangkat, revoke sesi, konflik pembayaran/order, retry, kehilangan jaringan, restore, dan pemisahan data antar outlet sebelum data produksi.

Jangan mengubah REST endpoint menjadi sinkronisasi otomatis hanya dengan mengunggah seluruh snapshot pada setiap transaksi. Kontrak konflik, idempotency, audit, recovery dan kebijakan retensi harus tersedia lebih dulu.

## Referensi keamanan

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [MongoDB unique indexes dan schema validation](https://www.mongodb.com/docs/manual/tutorial/unique-indexes-schema-validation/)
