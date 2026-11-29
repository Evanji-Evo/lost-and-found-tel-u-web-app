const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const { JsonStore } = require('../store');

function createTestContext() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-telu-test-'));
  const dataFile = path.join(tempDir, 'db.json');
  const { server } = createServer({ dataFile });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve({
        baseUrl,
        dataFile,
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

async function requestJson(baseUrl, method, urlPath, body) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, data };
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

test('HTTP server melayani front-end HTML, CSS, dan JS', async () => {
  const ctx = await createTestContext();
  try {
    const htmlRes = await fetch(`${ctx.baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);
    const html = await htmlRes.text();
    assert.match(html, /Lost .* Found.*Telkom University/);

    const jsRes = await fetch(`${ctx.baseUrl}/app.js`);
    assert.equal(jsRes.status, 200);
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
