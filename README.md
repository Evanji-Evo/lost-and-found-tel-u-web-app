## A. Lost and Found — Telkom University

Aplikasi web *full-stack* **Lost and Found Telkom University** yang membantu mahasiswa dan staf melaporkan, mencari, mengklaim, serta memverifikasi kepemilikan barang hilang dan temuan di lingkungan kampus secara terpusat dan terstruktur.

---

## B. Fitur Utama

- **Autentikasi Pengguna & Opsi SSO Telkom University:** Login dan registrasi menggunakan akun aplikasi (NIM/NIP atau email) serta opsi masuk melalui akun resmi **SSO Telkom University** (`@student.telkomuniversity.ac.id` dan `@telkomuniversity.ac.id`).
- **Hak Akses Pengguna (RBAC):** Pemisahan hak akses antara **Normal User** (akses Dashboard, Tambah Barang, Edit Post sendiri, dan Profil Pengguna) dan **Administrator** (seluruh akses Normal User ditambah halaman eksklusif **Manage Barang**).
- **Dashboard & Pengajuan Klaim:** Ringkasan statistik barang temuan, pencarian dan filter kategori/status secara cepat, pengajuan kepemilikan dengan pencegahan klaim ganda, serta verifikasi otomatis status pengembalian.
- **Manajemen Post & Barang (CRUD):** Tambah laporan barang beserta foto, edit postingan milik sendiri melalui halaman **Edit Post**, serta pengelolaan penuh oleh Administrator (edit post, ubah status, dan hapus barang) di halaman **Manage Barang**.
- **Front-End Multi-Halaman & Responsif:** Terbagi per halaman (`login.html`, `index.html`, `tambah-barang.html`, `edit-post.html`, `manage-barang.html`, `profil-pengguna.html`) dengan tampilan optimal di desktop, tablet, maupun ponsel.

---

## C. Teknologi yang Digunakan

**Frontend:**
- HTML5 Multi-Halaman & CSS3
- Vanilla JavaScript (ES6+) dengan injeksi konfigurasi *runtime* (`/config.js`)

**Backend & Database:**
- [Node.js](https://nodejs.org) (`node:http`, `node:crypto`, `node:test`) sebagai REST JSON HTTP Server
- Penyimpanan berbasis JSON / Dictionary (`backend/data/db.json`)

**Arsitektur & Tools:**
- Git & npm Workspaces (`package.json`, `package-lock.json`)
- Environment Configuration (`.env.example` & `backend/config.js`) mengadopsi prinsip **Twelve-Factor App** (*Codebase*, *Dependencies*, dan *Development Configuration*)

---

## D. Cara Menjalankan di Lokal (Local Setup)

Ikuti langkah-langkah berikut untuk menjalankan proyek ini di komputer Anda.

### Prasyarat
Pastikan Anda sudah menginstal:
- [Node.js](https://nodejs.org) (versi 20.12 atau terbaru)
- npm (versi 10 atau terbaru)

### Langkah Instalasi

1. **Clone repositori ini**
   ```bash
   git clone https://github.com/Evanji-Evo/lost-and-found-tel-u-web-app.git
   cd lost-and-found-tel-u-web-app
   ```

2. **Instal dependensi**
   ```bash
   npm install
   ```

3. **Konfigurasi Environment Variables**
   Salin file `.env.example` menjadi `.env` dan sesuaikan nilai yang diperlukan:
   ```bash
   cp .env.example .env
   ```
   Contoh isi file `.env`:
   ```env
   NODE_ENV=development
   HOST=127.0.0.1
   PORT=3000
   DATA_FILE=backend/data/db.json
   SSO_STUDENT_DOMAIN=student.telkomuniversity.ac.id
   SSO_STAFF_DOMAIN=telkomuniversity.ac.id
   SHOW_DEMO_ACCOUNTS=true
   ```

4. **Jalankan server pengembangan (Development Server)**
   ```bash
   npm run dev
   ```
   *(Opsional)* Jalankan pengujian otomatis untuk memverifikasi seluruh endpoint:
   ```bash
   npm test
   ```

5. Buka browser dan akses `http://127.0.0.1:3000`.

---
