# Prosedur Pilot Android

Gunakan prosedur ini sebelum pilot kasir. Semua langkah dilakukan dengan data sintetis pada perangkat khusus uji, bukan perangkat atau data outlet produksi.

## Persiapan

- Catat model perangkat, versi Android, versi APK, kapasitas penyimpanan kosong, dan tanggal uji.
- Catat print service Android dan model printer bila tersedia. Untuk uji share, siapkan aplikasi Files atau tujuan berbagi yang dapat menyimpan file.
- Pastikan file APK dan checksum-nya disimpan di lokasi rilis tim.
- Sediakan data sintetis: nama outlet uji, produk uji, pelanggan fiktif, dan nomor telepon yang tidak aktif.
- Jangan gunakan PIN, kredensial, nomor telepon, atau data transaksi produksi.

## Skenario uji

1. **Pasang dan mulai.** Pasang APK bersih, buka aplikasi, pastikan nama/ikon benar, navigasi dapat digunakan, dan tidak ada layar kosong atau error yang menghentikan kasir.
2. **Layout dan lifecycle.** Periksa layar portrait dan landscape, area status/navigation bar, modal, dan tombol bawah. Tutup lalu buka kembali aplikasi; pastikan data uji yang tersimpan tetap tersedia.
3. **Transaksi lokal.** Buka shift dengan kas awal sintetis, buat satu transaksi tunai dan satu non-tunai, lalu pastikan total, metode pembayaran, stok, dan ringkasan shift sesuai.
4. **Void.** Batalkan satu transaksi uji memakai PIN uji. Pastikan transaksi berstatus batal, stok pulih satu kali, dan angka shift disesuaikan tanpa duplikasi.
5. **Kamera barcode.** Buka scan kamera, uji izin saat pertama diminta, tolak izin lalu coba lagi, dan berikan izin. Pindai barcode EAN/UPC yang cocok dengan produk uji; pastikan produk masuk ke keranjang satu kali. Ulangi dengan barcode yang tidak ada di katalog.
6. **Cetak.** Cetak struk, KOT, pre-bill, label, dan split bill. Pastikan dialog Android terbuka, konten tidak terpotong, dan ukuran media sesuai. Simpan ke PDF bila printer fisik belum tersedia; tandai uji printer fisik sebagai belum dilakukan.
7. **Berbagi backup.** Ekspor backup melalui share sheet, simpan file JSON ke lokasi uji, lalu pastikan nama file dan ukuran file masuk akal. Jangan bagikan ke chat/grup.
8. **Restore.** Pada perangkat uji khusus, pastikan file backup dapat dipilih, preview menampilkan jumlah koleksi yang diharapkan, lalu konfirmasi restore. Periksa produk, pelanggan, order, shift dan pengaturan. Setelah itu, uji file JSON rusak dan pastikan restore ditolak tanpa mengubah data yang sudah berjalan.
9. **Offline.** Setelah data tersimpan dan izin kamera diberikan, aktifkan mode pesawat, tutup dan buka ulang aplikasi, lalu ulangi pencatatan transaksi lokal serta buka riwayat dan pengaturan. Catat kemampuan yang membutuhkan jaringan.
10. **Upgrade.** Pasang APK dengan `versionCode` lebih tinggi di atas instalasi pilot. Pastikan aplikasi dapat dibuka dan data lokal tetap ada. Jangan menguji downgrade.

## Kriteria lulus

- Tidak ada crash atau kehilangan data uji saat membuka ulang, berganti orientasi, offline, atau upgrade.
- Nilai transaksi, stok, shift, dan void cocok dengan catatan uji.
- Backup hasil ekspor dapat dipilih dan dipulihkan; file invalid tidak mengubah data.
- Kamera meminta izin dengan benar dan hanya menambahkan produk yang cocok.
- Dialog cetak terbuka dan halaman dapat dibaca. Kompatibilitas printer fisik dinyatakan lulus hanya setelah cetak nyata pada model printer yang dicatat.
- Hasil tiap langkah dicatat sebagai `Lulus`, `Gagal`, atau `Belum diuji`, beserta detail reproduksi untuk kegagalan.

## Keamanan data dan pemulihan

- Gunakan hanya data sintetis. Simpan backup uji di folder terbatas dan hapus setelah hasil pilot disetujui.
- Ekspor backup sebelum restore, clear storage, uninstall, atau upgrade yang berpotensi mengubah data.
- Jalankan pengujian restore destruktif hanya pada perangkat khusus uji yang dapat di-reset.
- Jangan memakai prosedur ini untuk menyalin backup produksi ke perangkat pribadi atau layanan berbagi publik.

## Rutinitas backup operator

1. Setelah tutup shift dan rekonsiliasi kas, buka **Pengaturan → Ekspor Cadangan Lengkap**.
2. Pilih lokasi penyimpanan yang dikelola outlet dari share sheet. Batasi akses karena file memuat data pelanggan dan pengaturan supervisor.
3. Buka aplikasi Files dan pastikan file JSON terlihat di lokasi tujuan. Toast sukses saja belum membuktikan salinan eksternal tersimpan.
4. Simpan salinan berikutnya dengan tanggal berbeda sesuai jadwal retensi outlet. Jangan menimpa satu-satunya backup yang sudah diverifikasi.
5. Uji restore berkala pada perangkat uji khusus mengikuti skenario di atas; jangan memulihkan backup uji ke perangkat produksi.

## Catatan hasil

| Tanggal | Perangkat / Android | Versi APK | Printer / print service | Hasil | Catatan |
| --- | --- | --- | --- | --- | --- |
|  |  |  |  | Belum diuji |  |
