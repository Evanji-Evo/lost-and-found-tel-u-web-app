# Aplikasi Web Lost and Found — Telkom University

Aplikasi web full-stack **Lost and Found Telkom University** dengan arsitektur **front-end** dan **back-end** terpisah yang berkomunikasi menggunakan **HTTP Protocol** (REST JSON API) dan penyimpanan data berbasis **JSON / dictionary**.

## Fitur Utama
1. **Manajemen Pengguna** — Registrasi akun mahasiswa/staf, melihat profil, memperbarui data, dan menghapus pengguna.
2. **Manajemen Katalog Barang Temuan** — Mencatat barang temuan baru dan filter berdasarkan kategori/status, pembaruan detail barang, dan penghapusan data.
3. **Manajemen Pengajuan Kepemilikan Barang** — Mengajukan, melihat, memperbarui, dan membatalkan permohonan klaim yang disimpan dalam format JSON/dictionary.
4. **Verifikasi Kepemilikan & Pembaruan Status** — Memverifikasi pengklaim terdaftar, mencegah klaim ganda oleh pengguna yang sama maupun pengguna lain , serta mengubah status barang menjadi `Barang Dikembalikan` saat klaim disetujui.
5. **Tampilan Gabungan** — Menggabungkan data klaim dengan detail lengkap pengklaim serta detail barang (`namaBarang`, `lokasiDitemukan`) dalam satu respons HTTP.

## Cara Menjalankan

Pastikan Node.js (v18+ / v24) terpasang, lalu jalankan:

```bash
npm start
```

Buka browser dan akses:
- `http://127.0.0.1:3000`

## Menjalankan Pengujian Otomatis (HTTP Integration Tests)

```bash
npm test
```
