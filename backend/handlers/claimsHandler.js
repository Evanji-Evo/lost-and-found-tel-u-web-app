const { sendJson, sendError, readJsonBody } = require('../router');

function sanitizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function buildJoinedClaim(claim, state) {
  const user = state.users[claim.userId] || claim.pengklaimSnapshot || null;
  const item = state.items[claim.itemId] || claim.barangSnapshot || null;

  return {
    id: claim.id,
    userId: claim.userId,
    itemId: claim.itemId,
    keteranganKlaim: claim.keteranganKlaim,
    buktiKepemilikan: claim.buktiKepemilikan || '',
    lokasiKehilangan: claim.lokasiKehilangan || '',
    status: claim.status,
    verifiedAt: claim.verifiedAt || null,
    catatanVerifikasi: claim.catatanVerifikasi || null,
    createdAt: claim.createdAt,
    updatedAt: claim.updatedAt,
    pengklaim: user
      ? {
          id: user.id,
          nama: user.nama,
          nimNip: user.nimNip,
          kontak: user.kontak,
          peran: user.peran || 'Mahasiswa',
        }
      : {
          id: claim.userId,
          nama: 'Pengguna Tidak Ditemukan',
          nimNip: '-',
          kontak: '-',
          peran: '-',
        },
    barang: item
      ? {
          id: item.id,
          namaBarang: item.namaBarang,
          kategori: item.kategori,
          lokasiDitemukan: item.lokasiDitemukan,
          tanggalDitemukan: item.tanggalDitemukan,
          status: item.status,
        }
      : {
          id: claim.itemId,
          namaBarang: 'Barang Tidak Ditemukan',
          kategori: '-',
          lokasiDitemukan: '-',
          tanggalDitemukan: '-',
          status: '-',
        },
  };
}

function getSortedJoinedClaims(state, filters = {}) {
  const statusFilter = sanitizeString(filters.status || '');
  const userIdFilter = sanitizeString(filters.userId || '');

  const joined = Object.values(state.claims)
    .filter((claim) => {
      if (statusFilter && statusFilter !== 'Semua' && claim.status !== statusFilter) {
        return false;
      }
      if (userIdFilter && claim.userId !== userIdFilter) {
        return false;
      }
      return true;
    })
    .map((claim) => buildJoinedClaim(claim, state));

  const priority = {
    'Menunggu Verifikasi': 0,
    'Barang Dikembalikan': 1,
    Dibatalkan: 2,
  };

  joined.sort((a, b) => {
    const pDiff = (priority[a.status] ?? 9) - (priority[b.status] ?? 9);
    if (pDiff !== 0) return pDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return joined;
}

function resolveUser(state, userId, nimNip) {
  if (userId && state.users[userId]) {
    return state.users[userId];
  }
  if (nimNip) {
    return Object.values(state.users).find(
      (u) => u.nimNip.toLowerCase() === nimNip.toLowerCase()
    );
  }
  return null;
}

function listClaims(req, res, store, url) {
  const status = url.searchParams.get('status') || '';
  const userId = url.searchParams.get('userId') || '';
  const data = getSortedJoinedClaims(store.state, { status, userId });

  return sendJson(res, 200, {
    success: true,
    count: data.length,
    data,
  });
}

function getClaimById(req, res, store, params) {
  const claim = store.state.claims[params.id];
  if (!claim) {
    return sendError(res, 404, `Permohonan klaim dengan ID '${params.id}' tidak ditemukan.`);
  }
  return sendJson(res, 200, {
    success: true,
    data: buildJoinedClaim(claim, store.state),
  });
}

async function createClaim(req, res, store) {
  const body = await readJsonBody(req);
  const userId = sanitizeString(body.userId);
  const nimNip = sanitizeString(body.nimNip);
  const itemId = sanitizeString(body.itemId);
  const keteranganKlaim = sanitizeString(body.keteranganKlaim || body.deskripsi);
  const buktiKepemilikan = typeof body.buktiKepemilikan === 'string' ? body.buktiKepemilikan.trim() : '';
  const lokasiKehilangan = sanitizeString(body.lokasiKehilangan);

  if ((!userId && !nimNip) || !itemId || !keteranganKlaim) {
    return sendError(
      res,
      400,
      'Field pengguna (userId atau nimNip), itemId, dan deskripsi kepemilikan wajib diisi.'
    );
  }

  // 1. Verifikasi bahwa pengklaim adalah pengguna terdaftar di sistem
  const user = resolveUser(store.state, userId, nimNip);
  if (!user) {
    return sendError(
      res,
      404,
      'Pengguna tidak terdaftar di sistem. Silakan daftarkan akun mahasiswa/staf terlebih dahulu.'
    );
  }

  // 2. Pastikan barang ada di katalog
  const item = store.state.items[itemId];
  if (!item) {
    return sendError(res, 404, `Barang dengan ID '${itemId}' tidak ditemukan di katalog.`);
  }

  // 3. Cegah klaim jika barang sudah berstatus Barang Dikembalikan
  if (item.status === 'Barang Dikembalikan') {
    return sendError(
      res,
      409,
      `Klaim ditolak: Barang '${item.namaBarang}' (${item.id}) sudah ditemukan pemiliknya dan berstatus Barang Dikembalikan.`
    );
  }

  // 4. Cegah klaim ganda oleh pengguna yang sama atau pengguna lain saat masih ada klaim aktif
  const existingActiveClaim = Object.values(store.state.claims).find(
    (c) => c.itemId === itemId && (c.status === 'Menunggu Verifikasi' || c.status === 'Barang Dikembalikan')
  );

  if (existingActiveClaim) {
    if (existingActiveClaim.userId === user.id) {
      return sendError(
        res,
        409,
        `Klaim ganda ditolak: Anda (${user.nama}) sudah memiliki pengajuan klaim aktif (${existingActiveClaim.id}) untuk barang '${item.namaBarang}'.`
      );
    }
    return sendError(
      res,
      409,
      `Klaim ganda ditolak: Barang '${item.namaBarang}' sudah memiliki pengajuan klaim aktif (${existingActiveClaim.id}) yang sedang menunggu verifikasi.`
    );
  }

  const now = new Date().toISOString();
  const id = store.nextId('claim');
  const newClaim = {
    id,
    userId: user.id,
    itemId: item.id,
    keteranganKlaim,
    buktiKepemilikan,
    lokasiKehilangan,
    status: 'Menunggu Verifikasi',
    verifiedAt: null,
    catatanVerifikasi: null,
    createdAt: now,
    updatedAt: now,
  };

  store.state.claims[id] = newClaim;
  store.save();

  return sendJson(res, 201, {
    success: true,
    message: `Pengajuan klaim ${id} berhasil dikirim dan menunggu verifikasi.`,
    data: buildJoinedClaim(newClaim, store.state),
  });
}

async function updateClaim(req, res, store, params) {
  const existing = store.state.claims[params.id];
  if (!existing) {
    return sendError(res, 404, `Permohonan klaim dengan ID '${params.id}' tidak ditemukan.`);
  }

  if (existing.status !== 'Menunggu Verifikasi') {
    return sendError(
      res,
      409,
      `Klaim '${params.id}' tidak dapat diubah karena berstatus '${existing.status}'.`
    );
  }

  const body = await readJsonBody(req);
  const keteranganKlaim =
    body.keteranganKlaim !== undefined ? sanitizeString(body.keteranganKlaim) : existing.keteranganKlaim;
  const lokasiKehilangan =
    body.lokasiKehilangan !== undefined ? sanitizeString(body.lokasiKehilangan) : existing.lokasiKehilangan;

  if (!keteranganKlaim) {
    return sendError(res, 400, 'Field keteranganKlaim tidak boleh kosong.');
  }

  let nextUserId = existing.userId;
  if (body.userId !== undefined) {
    const requestedUserId = sanitizeString(body.userId);
    if (!store.state.users[requestedUserId]) {
      return sendError(res, 404, `Pengguna dengan ID '${requestedUserId}' tidak ditemukan.`);
    }
    nextUserId = requestedUserId;
  }

  const updated = {
    ...existing,
    userId: nextUserId,
    keteranganKlaim,
    lokasiKehilangan,
    updatedAt: new Date().toISOString(),
  };

  store.state.claims[params.id] = updated;
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: `Pengajuan klaim '${params.id}' berhasil diperbarui.`,
    data: buildJoinedClaim(updated, store.state),
  });
}

async function verifyClaim(req, res, store, params) {
  const claim = store.state.claims[params.id];
  if (!claim) {
    return sendError(res, 404, `Permohonan klaim dengan ID '${params.id}' tidak ditemukan.`);
  }

  if (claim.status !== 'Menunggu Verifikasi') {
    return sendError(
      res,
      409,
      `Klaim '${params.id}' tidak dapat diverifikasi karena berstatus '${claim.status}'.`
    );
  }

  const body = await readJsonBody(req);
  const catatanVerifikasi =
    sanitizeString(body.catatanVerifikasi) ||
    'Kepemilikan pengguna terdaftar dan ciri barang terverifikasi sesuai.';
  const nimNipPemilik = sanitizeString(body.nimNipPemilik);

  // Langkah 1: Verifikasi bahwa pengguna merupakan pemilik barang terdaftar di sistem
  const user = store.state.users[claim.userId];
  if (!user) {
    return sendError(
      res,
      400,
      'Verifikasi gagal: Data pengguna pengklaim tidak terdaftar di sistem Pengguna.'
    );
  }

  if (nimNipPemilik && nimNipPemilik.toLowerCase() !== user.nimNip.toLowerCase()) {
    return sendError(
      res,
      400,
      `Verifikasi gagal: NIM/NIP konfirmasi (${nimNipPemilik}) tidak cocok dengan NIM/NIP pengklaim terdaftar (${user.nimNip}).`
    );
  }

  // Langkah 2: Periksa barang masih belum ditemukan pemiliknya (cegah klaim ganda)
  const item = store.state.items[claim.itemId];
  if (!item) {
    return sendError(res, 404, `Verifikasi gagal: Barang '${claim.itemId}' tidak ditemukan.`);
  }

  if (item.status === 'Barang Dikembalikan') {
    return sendError(
      res,
      409,
      `Verifikasi ditolak (pencegahan klaim ganda): Barang '${item.namaBarang}' sudah berstatus Barang Dikembalikan.`
    );
  }

  const alreadyReturnedClaim = Object.values(store.state.claims).find(
    (c) => c.id !== claim.id && c.itemId === item.id && c.status === 'Barang Dikembalikan'
  );
  if (alreadyReturnedClaim) {
    return sendError(
      res,
      409,
      `Verifikasi ditolak (pencegahan klaim ganda): Barang ini sudah diserahkan pada klaim '${alreadyReturnedClaim.id}'.`
    );
  }

  // Langkah 3: Setujui klaim dan otomatis ubah status barang menjadi 'Barang Dikembalikan'
  const now = new Date().toISOString();
  claim.status = 'Barang Dikembalikan';
  claim.verifiedAt = now;
  claim.catatanVerifikasi = catatanVerifikasi;
  claim.updatedAt = now;

  item.status = 'Barang Dikembalikan';
  item.updatedAt = now;

  store.save();

  return sendJson(res, 200, {
    success: true,
    message: `Klaim ${claim.id} disetujui. Status '${item.namaBarang}' otomatis berubah menjadi Barang Dikembalikan.`,
    data: buildJoinedClaim(claim, store.state),
  });
}

function cancelClaim(req, res, store, params) {
  const claim = store.state.claims[params.id];
  if (!claim) {
    return sendError(res, 404, `Permohonan klaim dengan ID '${params.id}' tidak ditemukan.`);
  }

  if (claim.status === 'Barang Dikembalikan') {
    return sendError(
      res,
      409,
      `Klaim '${params.id}' tidak dapat dibatalkan karena barang sudah berstatus Barang Dikembalikan.`
    );
  }

  if (claim.status === 'Dibatalkan') {
    return sendError(res, 409, `Klaim '${params.id}' sudah dibatalkan sebelumnya.`);
  }

  claim.status = 'Dibatalkan';
  claim.updatedAt = new Date().toISOString();
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: `Permohonan klaim '${params.id}' berhasil dibatalkan.`,
    data: buildJoinedClaim(claim, store.state),
  });
}

function deleteClaim(req, res, store, params) {
  const claim = store.state.claims[params.id];
  if (!claim) {
    return sendError(res, 404, `Permohonan klaim dengan ID '${params.id}' tidak ditemukan.`);
  }

  if (claim.status === 'Barang Dikembalikan') {
    return sendError(
      res,
      409,
      `Klaim '${params.id}' tidak dapat dihapus/dibatalkan karena sudah berstatus Barang Dikembalikan.`
    );
  }

  const snapshot = buildJoinedClaim(claim, store.state);
  delete store.state.claims[params.id];
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: `Permohonan klaim '${params.id}' berhasil dibatalkan dan dihapus.`,
    data: snapshot,
  });
}

module.exports = {
  buildJoinedClaim,
  getSortedJoinedClaims,
  listClaims,
  getClaimById,
  createClaim,
  updateClaim,
  verifyClaim,
  cancelClaim,
  deleteClaim,
};
