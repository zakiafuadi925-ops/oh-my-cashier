# Backend REST API dan autentikasi

Dokumen ini membedakan kemampuan backend yang sudah tersedia dari rancangan untuk akun pengguna dan sinkronisasi data operasional.

## Kondisi saat ini

- `server/index.ts` terhubung ke MongoDB dan menyimpan satu dokumen backup per `storeId` di `omc_store_backups`.
- API yang tersedia hanya `GET` dan `PUT /api/v1/stores/:storeId/backup`, dengan pemeriksaan revision untuk mencegah overwrite bersamaan.
- Transfer dilakukan manual dari Settings. POS tetap membaca dan menulis transaksi ke `localStorage`; belum ada REST resource untuk produk, order, stok, pelanggan, atau shift.
- Server lokal yang bind ke loopback dapat berjalan tanpa token. Saat server dibuka ke jaringan lain, akses dilindungi satu `API_TOKEN` bersama.
- Token bersama tidak mengidentifikasi user, tidak mengatur izin per outlet, dan tidak dapat dicabut untuk satu user saja. Ini bukan autentikasi akun dan tidak cukup untuk layanan multi-user publik.

## Rancangan autentikasi yang disarankan

Gunakan akun individual berbasis email dan kata sandi, dengan pembuatan akun melalui undangan. Jangan menyediakan registrasi publik atau akun default.

1. Owner membuat undangan untuk email dan peran di outlet tertentu. Undangan acak sekali pakai disimpan sebagai hash, memiliki masa berlaku, dan dikirim lewat kanal yang dikonfigurasi.
2. User menerima undangan, menetapkan kata sandi, lalu login. Simpan kata sandi hanya sebagai hash Argon2id dengan salt unik; jangan pernah menyimpan atau mencatat kata sandi mentah.
3. API mengembalikan access token berumur pendek (sekitar 10–15 menit) dan refresh token acak berumur lebih panjang (misalnya 30 hari). Simpan hanya hash refresh token di MongoDB, rotasi setiap refresh, dan cabut sesi di logout/perubahan kredensial.
4. Web menyimpan refresh token dalam cookie `HttpOnly`, `Secure`, `SameSite` melalui origin HTTPS yang sama/reverse proxy; access token hanya di memori. Aplikasi Capacitor menyimpan refresh token memakai secure storage native, bukan `localStorage`.
5. Setiap request API memverifikasi identitas user dan mengecek keanggotaan serta izin pada `storeId` yang diminta. Jangan mempercayai `storeId`, role, atau user id yang dikirim client tanpa pemeriksaan server.
6. Login diberi rate limit, respons gagal tidak membocorkan apakah email terdaftar, dan reset kata sandi memakai token sekali pakai yang kedaluwarsa. Terapkan HTTPS untuk semua endpoint non-loopback.

> Aturan kata sandi mengikuti rekomendasi OWASP untuk hashing adaptif Argon2id. Pengelolaan token, akses endpoint, serta HTTPS mengikuti panduan OWASP REST dan Session Management. Untuk deployment produksi tanpa tim yang memelihara autentikasi, gunakan penyedia OIDC terkelola; backend tetap memetakan `sub` dari identitas terverifikasi ke membership outlet lokal.

### Koleksi MongoDB

| Koleksi | Isi | Indeks utama |
| --- | --- | --- |
| `omc_users` | Email ternormalisasi, `passwordHash`, status, waktu dibuat | Unique `{ emailLower: 1 }` |
| `omc_store_memberships` | `userId`, `storeId`, role dan status | Unique `{ userId: 1, storeId: 1 }` |
| `omc_auth_sessions` | `userId`, `refreshTokenHash`, masa berlaku, rotasi, dicabut | Unique token hash; indeks TTL untuk cleanup |
| `omc_store_invites` | Email tujuan, `storeId`, role, token hash, masa berlaku/pemakaian | Unique token hash; indeks TTL untuk cleanup |

> TTL MongoDB hanya untuk pembersihan dokumen kedaluwarsa; API tetap harus menolak sesi/undangan berdasarkan `expiresAt` pada setiap pemakaian.

### Peran awal

- `owner`: mengelola outlet, user, role, pengaturan, dan semua data.
- `manager`: mengelola katalog, stok, order, shift, dan backup; tidak mengelola owner.
- `cashier`: membuat/membayar order dan membaca katalog; tidak mengubah membership atau pengaturan sensitif.
- `viewer`: hanya membaca data yang secara eksplisit diizinkan.

Mulai dari sedikit peran dengan izin yang diperiksa server. PIN supervisor yang sekarang disimpan lokal tetap merupakan gate UI saja, bukan pengganti akun atau otorisasi API.

## Kontrak endpoint yang dituju

Semua resource outlet berada di bawah `/api/v1/stores/:storeId`. Semua endpoint non-publik memerlukan autentikasi dan otorisasi membership.

| Method | Path | Tujuan |
| --- | --- | --- |
| `POST` | `/api/v1/auth/login` | Verifikasi kredensial dan mulai sesi |
| `POST` | `/api/v1/auth/refresh` | Rotasi refresh token dan mengeluarkan access token baru |
| `POST` | `/api/v1/auth/logout` | Cabut sesi saat ini |
| `GET` | `/api/v1/auth/me` | Identitas user dan membership aktif |
| `POST` | `/api/v1/stores/:storeId/invites` | Undang user; hanya owner/manager sesuai izin |
| `GET` | `/api/v1/stores/:storeId/products` | Baca katalog outlet |
| `GET`, `POST` | `/api/v1/stores/:storeId/orders` | Baca/buat order dengan idempotency key |
| `GET`, `PUT` | `/api/v1/stores/:storeId/inventory` | Baca/perbarui stok dengan versi dokumen |
| `GET`, `POST` | `/api/v1/stores/:storeId/shifts` | Baca/buka/tutup shift sesuai izin |
| `GET`, `PUT` | `/api/v1/stores/:storeId/backup` | Pertahankan transfer backup manual selama migrasi |

> Endpoint ini adalah target desain, bukan daftar API yang saat ini sudah tersedia. Gunakan kode status konsisten: `401` tanpa sesi valid, `403` tanpa izin, `404` untuk resource yang tidak dapat diakses, `409` untuk versi/idempotency yang bentrok, `422` untuk payload valid secara JSON tetapi melanggar aturan domain.

## Tahapan migrasi

1. **Identitas dan akses:** model user, invite-only bootstrap owner, login/logout/refresh, membership, rate limit, audit kejadian keamanan, dan pengujian akses lintas outlet. Ganti shared token untuk penggunaan remote setelah migrasi client selesai.
2. **REST per domain:** tetapkan schema, ID global, validasi, izin dan revision untuk produk, pelanggan, bahan, order, shift, serta pengaturan. Order harus memakai idempotency key agar retry jaringan tidak menggandakan transaksi.
3. **Offline-first sync:** tulis perubahan lokal ke outbox, kirim saat jaringan tersedia, rekonsiliasi server revision dan konflik, lalu tandai item tersinkron hanya setelah acknowledgement. Cache lokal tetap bisa dipakai saat offline.
4. **Migrasi backup:** impor backup lama sebagai snapshot awal dengan preview, validasi, audit log dan rollback. Pertahankan ekspor/restore JSON.
5. **Pilot:** uji multi-user dan multi-perangkat, revoke sesi, konflik pembayaran/order, retry, kehilangan jaringan, restore, dan pemisahan data antar outlet sebelum data produksi.

Jangan mengubah REST endpoint menjadi sinkronisasi otomatis hanya dengan mengunggah seluruh snapshot pada setiap transaksi. Kontrak konflik, idempotency, audit, recovery dan kebijakan retensi harus tersedia lebih dulu.

## Referensi keamanan

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [MongoDB unique indexes dan schema validation](https://www.mongodb.com/docs/manual/tutorial/unique-indexes-schema-validation/)
