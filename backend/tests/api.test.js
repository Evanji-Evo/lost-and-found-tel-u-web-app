const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const { JsonStore } = require('../store');
const { loadConfig, ROOT_DIR } = require('../config');

function createTestContext(serverOptions = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-telu-test-'));
  const dataFile = path.join(tempDir, 'db.json');
  const { server, config } = createServer({
    dataFile,
    envFile: null,
    ...serverOptions,
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve({
        baseUrl,
        dataFile,
        config,
        cleanup: () =>
          new Promise((done) => {
            server.close(() => {
              fs.rmSync(tempDir, { recursive: true, force: true });
              done();
            });
          }),
      });
    });
  });
}

async function requestJson(baseUrl, method, urlPath, body, extraHeaders = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...extraHeaders,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, data, headers: res.headers };
}

test('Fitur 1: Manajemen Pengguna (CRUD via HTTP) & validasi duplikat NIM/NIP', async () => {
  const ctx = await createTestContext();
  try {
    // List seeded users
    const listRes = await requestJson(ctx.baseUrl, 'GET', '/api/users');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.count, 3);

    // Create user
    const createRes = await requestJson(ctx.baseUrl, 'POST', '/api/users', {
      nimNip: '1301229999',
      nama: 'Nadia Putri',
      peran: 'Mahasiswa',
      kontak: '0813-1111-2222',
    });
    assert.equal(createRes.status, 201);
    const createdId = createRes.data.data.id;

    // Duplicate NIM/NIP rejected with 409
    const dupRes = await requestJson(ctx.baseUrl, 'POST', '/api/users', {
      nimNip: '1301229999',
      nama: 'Duplikat',
      kontak: '0813-0000-0000',
    });
    assert.equal(dupRes.status, 409);

    // Read single user
    const getRes = await requestJson(ctx.baseUrl, 'GET', `/api/users/${createdId}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.data.nama, 'Nadia Putri');

    // Update user
    const putRes = await requestJson(ctx.baseUrl, 'PUT', `/api/users/${createdId}`, {
      nama: 'Nadia Putri Rahayu',
      kontak: '0813-9999-8888',
    });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.data.data.nama, 'Nadia Putri Rahayu');

    // Delete user
    const delRes = await requestJson(ctx.baseUrl, 'DELETE', `/api/users/${createdId}`);
    assert.equal(delRes.status, 200);

    const afterDel = await requestJson(ctx.baseUrl, 'GET', `/api/users/${createdId}`);
    assert.equal(afterDel.status, 404);
  } finally {
    await ctx.cleanup();
  }
});

test('Fitur 2: Manajemen Katalog Barang Temuan (CRUD & Filter Query HTTP)', async () => {
  const ctx = await createTestContext();
  try {
    const createRes = await requestJson(ctx.baseUrl, 'POST', '/api/items', {
      namaBarang: 'Powerbank Anker 20000mAh',
      kategori: 'Elektronik',
      lokasiDitemukan: 'Kantin Asrama Putra',
      tanggalDitemukan: '2026-11-23',
      deskripsi: 'Warna hitam matte',
    });
    assert.equal(createRes.status, 201);
    const itemId = createRes.data.data.id;
    assert.equal(createRes.data.data.status, 'Tersedia');

    // Filter via HTTP query params
    const searchRes = await requestJson(
      ctx.baseUrl,
      'GET',
      '/api/items?search=Anker&kategori=Elektronik&status=Tersedia'
    );
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.count, 1);
    assert.equal(searchRes.data.data[0].id, itemId);

    // Update item
    const putRes = await requestJson(ctx.baseUrl, 'PUT', `/api/items/${itemId}`, {
      lokasiDitemukan: 'Gedung Bangkit Lt. 1',
    });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.data.data.lokasiDitemukan, 'Gedung Bangkit Lt. 1');

    // Delete item
    const delRes = await requestJson(ctx.baseUrl, 'DELETE', `/api/items/${itemId}`);
    assert.equal(delRes.status, 200);
  } finally {
    await ctx.cleanup();
  }
});

test('Fitur 3, 4 & 5: Klaim, Pencegahan Klaim Ganda, Verifikasi Otomatis, Joined API, & Persistensi JSON', async () => {
  const ctx = await createTestContext();
  try {
    // Unregistered user cannot claim
    const invalidUserClaim = await requestJson(ctx.baseUrl, 'POST', '/api/claims', {
      userId: 'USR-999',
      itemId: 'BRG-002',
      keteranganKlaim: 'Dompet saya',
    });
    assert.equal(invalidUserClaim.status, 404);

    // Submit valid claim by USR-001 for BRG-002
    const claimRes = await requestJson(ctx.baseUrl, 'POST', '/api/claims', {
      userId: 'USR-001',
      itemId: 'BRG-002',
      keteranganKlaim: 'KTM atas nama Budi Santoso NIM 1301220042',
      lokasiKehilangan: 'GKU Lt. 2',
    });
    assert.equal(claimRes.status, 201);
    const claimId = claimRes.data.data.id;
    assert.equal(claimRes.data.data.status, 'Menunggu Verifikasi');

    // Double claim by SAME user rejected (409)
    const dupSameUser = await requestJson(ctx.baseUrl, 'POST', '/api/claims', {
      userId: 'USR-001',
      itemId: 'BRG-002',
      keteranganKlaim: 'Klaim ulang',
    });
    assert.equal(dupSameUser.status, 409);

    // Double claim by OTHER user rejected (409)
    const dupOtherUser = await requestJson(ctx.baseUrl, 'POST', '/api/claims', {
      userId: 'USR-002',
      itemId: 'BRG-002',
      keteranganKlaim: 'Dompet saya juga',
    });
    assert.equal(dupOtherUser.status, 409);

    // Update pending claim
    const updateClaimRes = await requestJson(ctx.baseUrl, 'PUT', `/api/claims/${claimId}`, {
      keteranganKlaim: 'KTM atas nama Budi Santoso NIM 1301220042 dan kartu Flazz biru',
    });
    assert.equal(updateClaimRes.status, 200);
    assert.match(updateClaimRes.data.data.keteranganKlaim, /Flazz biru/);

    // Verify with mismatched NIM/NIP fails (400)
    const badVerify = await requestJson(ctx.baseUrl, 'POST', `/api/claims/${claimId}/verify`, {
      nimNipPemilik: '0000000000',
    });
    assert.equal(badVerify.status, 400);

    // Verify with matching registered user succeeds & auto-updates item status
    const goodVerify = await requestJson(ctx.baseUrl, 'POST', `/api/claims/${claimId}/verify`, {
      nimNipPemilik: '1301220042',
      catatanVerifikasi: 'KTM cocok dengan identitas pemilik',
    });
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.data.data.status, 'Barang Dikembalikan');
    assert.equal(goodVerify.data.data.barang.status, 'Barang Dikembalikan');

    // Verify item status is automatically updated in GET /api/items/:id
    const itemAfterVerify = await requestJson(ctx.baseUrl, 'GET', '/api/items/BRG-002');
    assert.equal(itemAfterVerify.status, 200);
    assert.equal(itemAfterVerify.data.data.status, 'Barang Dikembalikan');

    // Claiming an already returned item is rejected (409)
    const postReturnClaim = await requestJson(ctx.baseUrl, 'POST', '/api/claims', {
      userId: 'USR-002',
      itemId: 'BRG-002',
      keteranganKlaim: 'Masih mencoba klaim',
    });
    assert.equal(postReturnClaim.status, 409);

    // Cancel pending claim KLM-101 frees up BRG-001
    const cancelRes = await requestJson(ctx.baseUrl, 'DELETE', '/api/claims/KLM-101');
    assert.equal(cancelRes.status, 200);

    const reclaimAfterCancel = await requestJson(ctx.baseUrl, 'POST', '/api/claims', {
      userId: 'USR-001',
      itemId: 'BRG-001',
      keteranganKlaim: 'Laptop ASUS milik saya',
    });
    assert.equal(reclaimAfterCancel.status, 201);

    // Joined API combines Pengguna + Barang Hilang + Barang Dikembalikan
    const joinedRes = await requestJson(ctx.baseUrl, 'GET', '/api/claims/joined');
    assert.equal(joinedRes.status, 200);
    const verifiedRecord = joinedRes.data.data.find((c) => c.id === claimId);
    assert.ok(verifiedRecord);
    assert.equal(verifiedRecord.pengklaim.nama, 'Budi Santoso');
    assert.equal(verifiedRecord.pengklaim.nimNip, '1301220042');
    assert.equal(verifiedRecord.pengklaim.kontak, '0812-3456-7890');
    assert.equal(verifiedRecord.barang.namaBarang, 'KTM & Dompet Kulit Hitam');
    assert.equal(verifiedRecord.barang.lokasiDitemukan, 'GKU');

    // Verify JSON persistence on disk
    const reloadedStore = new JsonStore(ctx.dataFile);
    assert.equal(reloadedStore.state.items['BRG-002'].status, 'Barang Dikembalikan');
    assert.equal(reloadedStore.state.claims[claimId].status, 'Barang Dikembalikan');
  } finally {
    await ctx.cleanup();
  }
});

test('HTTP server melayani front-end multi-halaman HTML, CSS, dan modul JS', async () => {
  const ctx = await createTestContext();
  try {
    const pagePaths = [
      '/',
      '/login',
      '/login.html',
      '/tambah-barang',
      '/tambah-barang.html',
      '/edit-post',
      '/edit-post.html',
      '/manage-barang',
      '/manage-barang.html',
      '/profil-pengguna',
      '/profil-pengguna.html',
    ];

    for (const p of pagePaths) {
      const htmlRes = await fetch(`${ctx.baseUrl}${p}`);
      assert.equal(htmlRes.status, 200, `Halaman ${p} harus mengembalikan HTTP 200`);
      assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);
      const html = await htmlRes.text();
      assert.match(html, /Telkom University/);
    }

    const assetPaths = [
      '/styles.css',
      '/js/common.js',
      '/js/login.js',
      '/js/dashboard.js',
      '/js/tambah-barang.js',
      '/js/edit-post.js',
      '/js/manage-barang.js',
      '/js/profil-pengguna.js',
    ];

    for (const asset of assetPaths) {
      const assetRes = await fetch(`${ctx.baseUrl}${asset}`);
      assert.equal(assetRes.status, 200, `Aset ${asset} harus mengembalikan HTTP 200`);
    }
  } finally {
    await ctx.cleanup();
  }
});

test('Fitur Login SSO Telkom University (validasi domain, sesi token & cookie, aktivasi, logout)', async () => {
  const ctx = await createTestContext();
  try {
    // Belum login -> /api/auth/me mengembalikan 401
    const unauthRes = await requestJson(ctx.baseUrl, 'GET', '/api/auth/me');
    assert.equal(unauthRes.status, 401);

    // Tolak email non-Telkom University
    const nonTeluRes = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/login', {
      identifier: 'budi@gmail.com',
      password: 'telu1234',
    });
    assert.equal(nonTeluRes.status, 400);

    // Tolak password salah
    const wrongPassRes = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/login', {
      identifier: 'budisantoso@student.telkomuniversity.ac.id',
      password: 'passwordsalah',
    });
    assert.equal(wrongPassRes.status, 401);

    // Login berhasil dengan akun SSO Mahasiswa
    const loginRes = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/login', {
      identifier: 'budisantoso@student.telkomuniversity.ac.id',
      password: 'telu1234',
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.success, true);
    assert.ok(loginRes.data.data.token);
    assert.equal(loginRes.data.data.user.ssoEmail, 'budisantoso@student.telkomuniversity.ac.id');
    assert.equal(loginRes.data.data.user.passwordHash, undefined);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.match(setCookie, /lf_telu_session=/);

    const token = loginRes.data.data.token;

    // Cek sesi via Bearer token
    const meBearer = await requestJson(ctx.baseUrl, 'GET', '/api/auth/me', undefined, {
      Authorization: `Bearer ${token}`,
    });
    assert.equal(meBearer.status, 200);
    assert.equal(meBearer.data.data.authenticated, true);
    assert.equal(meBearer.data.data.user.nimNip, '1301220042');

    // Cek sesi via Cookie
    const cookiePair = setCookie.split(';')[0];
    const meCookie = await requestJson(ctx.baseUrl, 'GET', '/api/auth/me', undefined, {
      Cookie: cookiePair,
    });
    assert.equal(meCookie.status, 200);
    assert.equal(meCookie.data.data.user.id, 'USR-001');

    // Logout mencabut token sesi
    const logoutRes = await requestJson(ctx.baseUrl, 'POST', '/api/auth/logout', undefined, {
      Authorization: `Bearer ${token}`,
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await requestJson(ctx.baseUrl, 'GET', '/api/auth/me', undefined, {
      Authorization: `Bearer ${token}`,
    });
    assert.equal(afterLogout.status, 401);

    // Aktivasi/registrasi akun SSO Staf baru
    const badDomainReg = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/register', {
      ssoEmail: 'dosen@yahoo.com',
      nimNip: '1988010101',
      nama: 'Dosen Baru',
      peran: 'Staf',
      kontak: '0811-2233-4455',
      password: 'secret123',
    });
    assert.equal(badDomainReg.status, 400);

    const regRes = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/register', {
      ssoEmail: 'andi.wijaya@telkomuniversity.ac.id',
      nimNip: '1988010101',
      nama: 'Andi Wijaya',
      peran: 'Staf',
      kontak: '0811-2233-4455',
      password: 'secret123',
    });
    assert.equal(regRes.status, 201);
    assert.ok(regRes.data.data.token);
    assert.equal(regRes.data.data.user.peran, 'Staf');
    assert.equal(regRes.data.data.user.passwordHash, undefined);

    // Login ulang dengan akun SSO yang baru diaktivasi
    const reLogin = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/login', {
      identifier: 'andi.wijaya@telkomuniversity.ac.id',
      password: 'secret123',
    });
    assert.equal(reLogin.status, 200);
    assert.equal(reLogin.data.data.user.nama, 'Andi Wijaya');
    assert.equal(reLogin.data.data.session.provider, 'SSO Telkom University');
    assert.equal(reLogin.data.data.session.authMethod, 'sso_telu');
  } finally {
    await ctx.cleanup();
  }
});

test('Fitur Login Reguler (Akun Aplikasi) & pemisahan dengan opsi SSO Telkom University', async () => {
  const ctx = await createTestContext();
  try {
    // Daftar akun aplikasi reguler dengan email umum (non-Tel-U)
    const regLocal = await requestJson(ctx.baseUrl, 'POST', '/api/auth/register', {
      nimNip: '1301228888',
      nama: 'Dimas Pratama',
      peran: 'Mahasiswa',
      email: 'dimas.pratama@gmail.com',
      kontak: '0819-8888-7777',
      password: 'password123',
    });
    assert.equal(regLocal.status, 201);
    assert.equal(regLocal.data.data.session.provider, 'Akun Aplikasi');
    assert.equal(regLocal.data.data.session.authMethod, 'local');
    assert.equal(regLocal.data.data.user.passwordHash, undefined);

    // Login reguler memakai NIM/NIP berhasil
    const loginByNim = await requestJson(ctx.baseUrl, 'POST', '/api/auth/login', {
      identifier: '1301228888',
      password: 'password123',
    });
    assert.equal(loginByNim.status, 200);
    assert.equal(loginByNim.data.data.user.nama, 'Dimas Pratama');
    assert.equal(loginByNim.data.data.session.provider, 'Akun Aplikasi');

    // Login reguler memakai email umum berhasil
    const loginByEmail = await requestJson(ctx.baseUrl, 'POST', '/api/auth/login', {
      identifier: 'dimas.pratama@gmail.com',
      password: 'password123',
    });
    assert.equal(loginByEmail.status, 200);
    assert.ok(loginByEmail.data.data.token);

    // Akun non-SSO ditolak jika mencoba login lewat opsi SSO Telkom University
    const trySsoWithGmail = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/login', {
      identifier: 'dimas.pratama@gmail.com',
      password: 'password123',
    });
    assert.equal(trySsoWithGmail.status, 400);

    // Cek /api/auth/me untuk sesi akun aplikasi
    const meLocal = await requestJson(ctx.baseUrl, 'GET', '/api/auth/me', undefined, {
      Authorization: `Bearer ${loginByEmail.data.data.token}`,
    });
    assert.equal(meLocal.status, 200);
    assert.equal(meLocal.data.data.session.provider, 'Akun Aplikasi');
    assert.equal(meLocal.data.data.user.nimNip, '1301228888');
  } finally {
    await ctx.cleanup();
  }
});

test('Flow Tambah Barang (judul+foto+deskripsi), Ajukan Kepemilikan, dan Manage Barang (Ubah Status sinkron)', async () => {
  const ctx = await createTestContext();
  try {
    // Tambah Barang dengan judul, foto data URL, dan deskripsi
    const addRes = await requestJson(ctx.baseUrl, 'POST', '/api/items', {
      judul: 'Botol Minum Corkcicle Putih',
      foto: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      deskripsi: 'Tertinggal di ruang kelas TULT',
    });
    assert.equal(addRes.status, 201);
    const addedId = addRes.data.data.id;
    assert.equal(addRes.data.data.namaBarang, 'Botol Minum Corkcicle Putih');
    assert.ok(addRes.data.data.foto.startsWith('data:image/png;base64,'));

    // Ajukan Kepemilikan tanpa buktiKepemilikan (opsional) + deskripsi
    const claimRes = await requestJson(ctx.baseUrl, 'POST', '/api/claims', {
      userId: 'USR-001',
      itemId: addedId,
      deskripsi: 'Ada stiker Tel-U di bagian bawah botol',
    });
    assert.equal(claimRes.status, 201);
    const newClaimId = claimRes.data.data.id;

    // Manage Barang (Admin Ubah Status menjadi Barang Dikembalikan) -> otomatis sinkron klaim
    const statusRes = await requestJson(ctx.baseUrl, 'PUT', `/api/items/${addedId}`, {
      status: 'Barang Dikembalikan',
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.data.status, 'Barang Dikembalikan');

    const claimAfterSync = await requestJson(ctx.baseUrl, 'GET', `/api/claims/${newClaimId}`);
    assert.equal(claimAfterSync.status, 200);
    assert.equal(claimAfterSync.data.data.status, 'Barang Dikembalikan');
  } finally {
    await ctx.cleanup();
  }
});

test('Fitur Edit Post: pengguna bisa mengedit postingannya sendiri dan ditolak mengedit postingan orang lain', async () => {
  const ctx = await createTestContext();
  try {
    // Login sebagai Budi (USR-001)
    const budiLogin = await requestJson(ctx.baseUrl, 'POST', '/api/auth/login', {
      identifier: '1301220042',
      password: 'telu1234',
    });
    assert.equal(budiLogin.status, 200);
    const budiHeaders = { Authorization: `Bearer ${budiLogin.data.data.token}` };

    // Login sebagai Siti (USR-002)
    const sitiLogin = await requestJson(ctx.baseUrl, 'POST', '/api/auth/login', {
      identifier: '1301223108',
      password: 'telu1234',
    });
    assert.equal(sitiLogin.status, 200);
    const sitiHeaders = { Authorization: `Bearer ${sitiLogin.data.data.token}` };

    // Budi membuat postingan baru -> otomatis tercatat createdByUserId = USR-001
    const createRes = await requestJson(
      ctx.baseUrl,
      'POST',
      '/api/items',
      {
        namaBarang: 'Kunci Motor Honda Typo',
        kategori: 'Aksesoris',
        lokasiDitemukan: 'Parkiran TULT',
        deskripsi: 'Gantungan warna biru',
      },
      budiHeaders
    );
    assert.equal(createRes.status, 201);
    const postId = createRes.data.data.id;
    assert.equal(createRes.data.data.createdByUserId, 'USR-001');
    assert.equal(createRes.data.data.pelapor.nama, 'Budi Santoso');

    // GET /api/items?mine=true hanya mengembalikan postingan milik Budi
    const budiPostsRes = await requestJson(ctx.baseUrl, 'GET', '/api/items?mine=true', undefined, budiHeaders);
    assert.equal(budiPostsRes.status, 200);
    assert.ok(budiPostsRes.data.data.some((p) => p.id === postId));
    assert.ok(budiPostsRes.data.data.every((p) => p.createdByUserId === 'USR-001'));

    // Budi mengedit postingannya sendiri -> 200 OK
    const editOwnRes = await requestJson(
      ctx.baseUrl,
      'PUT',
      `/api/items/${postId}`,
      {
        namaBarang: 'Kunci Motor Honda Beat',
        kategori: 'Aksesoris',
        lokasiDitemukan: 'Parkiran TULT Lt. Dasar',
        tanggalDitemukan: '2026-12-10',
        deskripsi: 'Gantungan warna biru bertuliskan Tel-U',
      },
      budiHeaders
    );
    assert.equal(editOwnRes.status, 200);
    assert.equal(editOwnRes.data.data.namaBarang, 'Kunci Motor Honda Beat');
    assert.equal(editOwnRes.data.data.lokasiDitemukan, 'Parkiran TULT Lt. Dasar');

    // Siti mencoba mengedit postingan milik Budi -> ditolak 403 Forbidden
    const editOthersRes = await requestJson(
      ctx.baseUrl,
      'PUT',
      `/api/items/${postId}`,
      {
        namaBarang: 'Coba Ubah Post Orang Lain',
      },
      sitiHeaders
    );
    assert.equal(editOthersRes.status, 403);

    // Pastikan data postingan Budi tetap utuh
    const verifyRes = await requestJson(ctx.baseUrl, 'GET', `/api/items/${postId}`);
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.data.namaBarang, 'Kunci Motor Honda Beat');
  } finally {
    await ctx.cleanup();
  }
});

test('Hak Akses (Privilege): Administrator vs Normal User untuk Manage Barang (edit, ubah status, hapus)', async () => {
  const ctx = await createTestContext();
  try {
    // Login sebagai Normal User (USR-001 Budi)
    const userLogin = await requestJson(ctx.baseUrl, 'POST', '/api/auth/login', {
      identifier: '1301220042',
      password: 'telu1234',
    });
    assert.equal(userLogin.status, 200);
    assert.equal(userLogin.data.data.user.privilege, 'user');
    const userHeaders = { Authorization: `Bearer ${userLogin.data.data.token}` };

    // Login sebagai Administrator (USR-003 Rizky)
    const adminLogin = await requestJson(ctx.baseUrl, 'POST', '/api/auth/sso/login', {
      identifier: 'rizkyhidayat@telkomuniversity.ac.id',
      password: 'telu1234',
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.data.user.privilege, 'administrator');
    const adminHeaders = { Authorization: `Bearer ${adminLogin.data.data.token}` };

    // Normal User membuat post sendiri
    const createdPost = await requestJson(
      ctx.baseUrl,
      'POST',
      '/api/items',
      {
        namaBarang: 'Payung Lipat Hitam',
        kategori: 'Lainnya',
        lokasiDitemukan: 'Gedung Bangkit',
        deskripsi: 'Payung lipat otomatis',
      },
      userHeaders
    );
    assert.equal(createdPost.status, 201);
    const postId = createdPost.data.data.id;

    // Normal User TIDAK BOLEH mengubah status post (403)
    const userStatusRes = await requestJson(
      ctx.baseUrl,
      'PUT',
      `/api/items/${postId}`,
      { status: 'Barang Dikembalikan' },
      userHeaders
    );
    assert.equal(userStatusRes.status, 403);

    // Normal User TIDAK BOLEH menghapus post (403)
    const userDeleteRes = await requestJson(
      ctx.baseUrl,
      'DELETE',
      `/api/items/${postId}`,
      undefined,
      userHeaders
    );
    assert.equal(userDeleteRes.status, 403);

    // Normal User TIDAK BOLEH menaikkan hak akses menjadi administrator (403)
    const userEscalateRes = await requestJson(
      ctx.baseUrl,
      'PUT',
      '/api/users/USR-001',
      { privilege: 'administrator' },
      userHeaders
    );
    assert.equal(userEscalateRes.status, 403);

    // Administrator BOLEH mengedit post milik Normal User (200)
    const adminEditRes = await requestJson(
      ctx.baseUrl,
      'PUT',
      `/api/items/${postId}`,
      {
        namaBarang: 'Payung Lipat Hitam (Terkonfirmasi Admin)',
        lokasiDitemukan: 'Gedung Bangkit Lt. 1',
      },
      adminHeaders
    );
    assert.equal(adminEditRes.status, 200);
    assert.equal(adminEditRes.data.data.namaBarang, 'Payung Lipat Hitam (Terkonfirmasi Admin)');

    // Administrator BOLEH mengubah status post (200)
    const adminStatusRes = await requestJson(
      ctx.baseUrl,
      'PUT',
      `/api/items/${postId}`,
      { status: 'Barang Dikembalikan' },
      adminHeaders
    );
    assert.equal(adminStatusRes.status, 200);
    assert.equal(adminStatusRes.data.data.status, 'Barang Dikembalikan');

    // Administrator BOLEH menghapus post (200)
    const adminDeleteRes = await requestJson(
      ctx.baseUrl,
      'DELETE',
      `/api/items/${postId}`,
      undefined,
      adminHeaders
    );
    assert.equal(adminDeleteRes.status, 200);

    const checkDeleted = await requestJson(ctx.baseUrl, 'GET', `/api/items/${postId}`);
    assert.equal(checkDeleted.status, 404);
  } finally {
    await ctx.cleanup();
  }
});

test('Twelve-Factor App (Codebase, Dependencies, & Development Configuration) pada Front-End dan Back-End', async () => {
  // 1. Codebase & Dependencies: verifikasi keberadaan file manifest, lockfile, dan template env
  const requiredProjectFiles = [
    '.gitignore',
    '.editorconfig',
    '.nvmrc',
    '.env.example',
    'package.json',
    'package-lock.json',
    'backend/package.json',
    'frontend/package.json',
    'frontend/config.js',
  ];
  for (const relPath of requiredProjectFiles) {
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, relPath)),
      `File Twelve-Factor wajib '${relPath}' harus tersedia`
    );
  }

  const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.deepEqual(rootPkg.workspaces, ['backend', 'frontend']);
  assert.ok(rootPkg.engines && rootPkg.engines.node);

  // 2. Development Configuration: prioritas OS env > .env > default & validasi nilai
  const tempEnvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-telu-env-'));
  const tempEnvFile = path.join(tempEnvDir, '.env');
  try {
    fs.writeFileSync(
      tempEnvFile,
      [
        'NODE_ENV=staging',
        'PORT=4100',
        'APP_NAME="From Dotenv"',
        'SSO_STUDENT_DOMAIN=student.custom.ac.id',
      ].join('\n'),
      'utf8'
    );

    const cfgFromFile = loadConfig({ env: {}, envFile: tempEnvFile });
    assert.equal(cfgFromFile.nodeEnv, 'staging');
    assert.equal(cfgFromFile.port, 4100);
    assert.equal(cfgFromFile.appName, 'From Dotenv');
    assert.equal(cfgFromFile.ssoStudentDomain, 'student.custom.ac.id');

    // OS environment variable harus mengalahkan .env
    const cfgOsOverride = loadConfig({
      env: { NODE_ENV: 'production', PORT: '8080' },
      envFile: tempEnvFile,
    });
    assert.equal(cfgOsOverride.nodeEnv, 'production');
    assert.equal(cfgOsOverride.port, 8080);
    assert.equal(cfgOsOverride.sessionCookieSecure, true);
    assert.equal(cfgOsOverride.showDemoAccounts, false);

    // Validasi menolak nilai konfigurasi tidak valid
    assert.throws(() => loadConfig({ env: { PORT: '99999' }, envFile: null }));
  } finally {
    fs.rmSync(tempEnvDir, { recursive: true, force: true });
  }

  // 3. Runtime Config Front-End (/config.js & /api/config), CORS, Cookie Secure, dan proteksi manifest
  const ctx = await createTestContext({
    env: {
      NODE_ENV: 'production',
      APP_NAME: 'Lost & Found Production',
      CORS_ALLOWED_ORIGINS: 'https://portal.telkomuniversity.ac.id',
      SESSION_COOKIE_NAME: 'custom_lf_sid',
      SESSION_COOKIE_SECURE: 'true',
      MAX_BODY_BYTES: '2048',
      PUBLIC_API_BASE_URL: 'https://api.lostandfound.telkomuniversity.ac.id',
      DEFAULT_SEED_PASSWORD: 'super-secret-prod-pass',
    },
  });

  try {
    // Manifest & dotfile tidak boleh diekspos lewat static server
    const pkgHttp = await fetch(`${ctx.baseUrl}/package.json`);
    assert.equal(pkgHttp.status, 403);
    const dotfileHttp = await fetch(`${ctx.baseUrl}/.env`);
    assert.equal(dotfileHttp.status, 403);

    // GET /api/config mengekspos konfigurasi publik & tidak membocorkan rahasia
    const apiCfg = await requestJson(ctx.baseUrl, 'GET', '/api/config', undefined, {
      Origin: 'https://portal.telkomuniversity.ac.id',
    });
    assert.equal(apiCfg.status, 200);
    assert.equal(apiCfg.data.data.environment, 'production');
    assert.equal(apiCfg.data.data.appName, 'Lost & Found Production');
    assert.equal(apiCfg.data.data.apiBaseUrl, 'https://api.lostandfound.telkomuniversity.ac.id');
    assert.equal(apiCfg.data.data.showDemoAccounts, false);
    assert.equal(apiCfg.data.data.defaultSeedPassword, undefined);
    assert.equal(
      apiCfg.headers.get('access-control-allow-origin'),
      'https://portal.telkomuniversity.ac.id'
    );

    // GET /config.js menyajikan runtime JS config untuk front-end tanpa cache & tanpa rahasia
    const configJsRes = await fetch(`${ctx.baseUrl}/config.js`);
    assert.equal(configJsRes.status, 200);
    assert.match(configJsRes.headers.get('content-type') || '', /javascript/);
    assert.equal(configJsRes.headers.get('cache-control'), 'no-store');
    const configJsBody = await configJsRes.text();
    assert.match(configJsBody, /window\.__APP_CONFIG__/);
    assert.match(configJsBody, /Lost & Found Production/);
    assert.doesNotMatch(configJsBody, /super-secret-prod-pass/);

    // Cookie memakai nama custom & flag Secure di production
    const prodLogin = await requestJson(ctx.baseUrl, 'POST', '/api/auth/login', {
      identifier: '1301220042',
      password: 'super-secret-prod-pass',
    });
    assert.equal(prodLogin.status, 200);
    const prodCookie = prodLogin.headers.get('set-cookie') || '';
    assert.match(prodCookie, /custom_lf_sid=/);
    assert.match(prodCookie, /Secure/);

    // MAX_BODY_BYTES=2048 menolak payload yang melampaui batas (413)
    const oversized = await requestJson(ctx.baseUrl, 'POST', '/api/items', {
      namaBarang: 'Test Oversized',
      deskripsi: 'x'.repeat(3000),
    });
    assert.equal(oversized.status, 413);
  } finally {
    await ctx.cleanup();
  }
});
