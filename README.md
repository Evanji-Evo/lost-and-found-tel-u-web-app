# Aplikasi Web Lost and Found — Telkom University

Aplikasi web full-stack **Lost and Found Telkom University** dengan arsitektur **front-end** dan **back-end** terpisah yang berkomunikasi menggunakan **HTTP Protocol** (REST JSON API) dan penyimpanan data berbasis **JSON / dictionary**.

## Fitur Utama
1. **Manajemen Pengguna (`Pengguna`)** — Registrasi akun mahasiswa/staf (`NIM/NIP`, `nama`, `peran`, `kontak`), melihat profil, memperbarui data, dan menghapus pengguna (`GET/POST/PUT/DELETE /api/users`).
2. **Manajemen Katalog Barang Temuan (`Barang Hilang`)** — Mencatat barang temuan baru, pencarian & filter berdasarkan kategori/status, pembaruan detail barang, dan penghapusan data (`GET/POST/PUT/DELETE /api/items`).
3. **Manajemen Pengajuan Kepemilikan Barang (`Barang Dikembalikan`)** — Mengajukan, melihat, memperbarui, dan membatalkan permohonan klaim yang disimpan dalam format JSON/dictionary (`GET/POST/PUT/DELETE /api/claims`).
4. **Verifikasi Kepemilikan & Pembaruan Status Otomatis** — Memverifikasi pengklaim terdaftar, mencegah klaim ganda oleh pengguna yang sama maupun pengguna lain (`409 Conflict`), serta otomatis mengubah status barang menjadi `Barang Dikembalikan` saat klaim disetujui (`POST /api/claims/:id/verify`).
5. **Tampilan Gabungan (Joined API)** — Menggabungkan data klaim dengan detail lengkap pengklaim (`nama`, `NIM/NIP`, `kontak`) serta detail barang (`namaBarang`, `lokasiDitemukan`) dalam satu respons HTTP (`GET /api/claims/joined` & `GET /api/dashboard`).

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
