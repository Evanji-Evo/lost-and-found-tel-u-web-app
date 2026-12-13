# Aplikasi Web Lost and Found — Telkom University

Aplikasi web full-stack **Lost and Found Telkom University** dengan arsitektur **front-end** multi-halaman dan **back-end** HTTP REST JSON API yang menerapkan tiga prinsip awal **Twelve-Factor App Methodology** (*Codebase*, *Dependencies*, dan *Development Configuration*).

## Fitur Utama
1. **Login Reguler & Opsi SSO Telkom University** — Autentikasi menggunakan akun aplikasi (NIM/NIP atau email) maupun opsi **SSO Telkom University** (`@student.telkomuniversity.ac.id` & `@telkomuniversity.ac.id`) berbasis token sesi & cookie `HttpOnly`.
2. **Hak Akses (Privilege RBAC)** — Memisahkan akun **Normal User** (akses Dashboard, Tambah Barang, Edit Post sendiri, Profil Pengguna) dan **Administrator** (seluruh akses Normal User + eksklusif **Manage Barang** untuk edit post siapa saja, ubah status, dan hapus barang).
3. **Manajemen Katalog Barang & Edit Post** — Mencatat barang temuan baru beserta foto, filter kategori/status, serta halaman khusus **Edit Post** agar pelapor dapat memperbaiki postingannya sendiri.
4. **Pengajuan & Verifikasi Kepemilikan** — Pencegahan klaim ganda, verifikasi NIM/NIP pemilik terdaftar, dan pembaruan status barang otomatis menjadi `Barang Dikembalikan`.
5. **Front-End Multi-Halaman** — Terpisah menjadi `login.html`, `index.html` (Dashboard), `tambah-barang.html`, `edit-post.html`, `manage-barang.html`, dan `profil-pengguna.html`.

---

## Penerapan 3 Prinsip Twelve-Factor App

### a. Codebase (*One codebase tracked in revision control, many deploys*)
- Satu repository Git tunggal melacak seluruh kode **back-end** (`backend/`) dan **front-end** (`frontend/`) tanpa percabangan kode khusus per environment.
- Kebersihan version control dijaga melalui [`.gitignore`](.gitignore) (mengecualikan file `.env*`, `node_modules/`, log, dan artefak lokal) serta [`.editorconfig`](.editorconfig).
- Codebase yang sama dapat di-deploy ke `development`, `staging`, maupun `production` hanya dengan mengubah environment variables.

### b. Dependencies (*Explicitly declare and isolate dependencies*)
- Deklarasi dependensi dan runtime eksplisit menggunakan **npm workspaces**:
  - Root manifest: [`package.json`](package.json) (`workspaces: ["backend", "frontend"]`, `engines.node >= 20.12.0`, `dependencies`, `devDependencies`).
  - Workspace manifest terpisah: [`backend/package.json`](backend/package.json) dan [`frontend/package.json`](frontend/package.json).
  - Lockfile deterministik: [`package-lock.json`](package-lock.json) untuk isolasi dan reproduksibilitas instalasi (`npm ci`).
  - Versi runtime Node.js dipin pada [`.nvmrc`](.nvmrc).

### c. Development Configuration (*Store config in the environment*)
- Seluruh konfigurasi yang berubah antar-deploy (port, host, lokasi database JSON, CORS, batas ukuran payload, nama/keamanan cookie sesi, TTL sesi, domain SSO, flag demo) disimpan di environment variables dan dimuat terpusat melalui [`backend/config.js`](backend/config.js).
- Urutan prioritas konfigurasi: **OS Environment Variables > file `.env` lokal > nilai default aman**.
- Template konfigurasi tersedia di [`.env.example`](.env.example), sementara file `.env` lokal diabaikan Git.
- **Front-End Runtime Configuration**: Server menyuntikkan konfigurasi publik non-rahasia secara dinamis lewat `GET /config.js` (`window.__APP_CONFIG__`, `Cache-Control: no-store`) dan `GET /api/config` (dengan fallback lokal [`frontend/config.js`](frontend/config.js)). Pada `NODE_ENV=production`, kredensial demo otomatis disembunyikan dan cookie `Secure` otomatis aktif.

---

## Cara Menjalankan

### 1. Inisialisasi & Validasi Konfigurasi Lokal
```bash
npm run config:init   # Menyalin .env.example menjadi .env (opsional)
npm run config:check  # Memvalidasi runtime, manifest, dan konfigurasi aktif
```

### 2. Menjalankan Aplikasi
```bash
npm run dev           # Mode development (dengan auto-reload)
npm start             # Menjalankan server sesuai environment / .env aktif
NODE_ENV=production PORT=8080 npm run start:prod  # Contoh deploy production
```

Buka browser dan akses `http://127.0.0.1:3000` (atau sesuai `HOST`/`PORT` pada konfigurasi Anda).

### 3. Pengujian & Pengecekan Kode
```bash
npm test              # Menjalankan seluruh HTTP & Twelve-Factor integration tests
npm run check         # Memeriksa sintaks seluruh modul back-end & front-end
```
