const { sendJson, sendError, readJsonBody } = require('../router');
const { extractSessionToken, isAdministrator } = require('../authUtils');

const VALID_ITEM_STATUSES = ['Tersedia', 'Barang Dikembalikan'];

function sanitizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function getAuthenticatedUser(req, store) {
  const token = extractSessionToken(req, req && req.appConfig);
  if (!token) return null;
  const session = (store.state.sessions || {})[token];
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
  return store.state.users[session.userId] || null;
}

function enrichItem(item, claimsMap, usersMap = {}) {
  const claims = Object.values(claimsMap);
  const pendingClaim = claims.find(
    (c) => c.itemId === item.id && c.status === 'Menunggu Verifikasi'
  );
  const returnedClaim = claims.find(
    (c) => c.itemId === item.id && c.status === 'Barang Dikembalikan'
  );

  const author = item.createdByUserId ? usersMap[item.createdByUserId] || null : null;

  return {
    ...item,
    createdByUserId: item.createdByUserId || null,
    pelapor: author
      ? {
          id: author.id,
          nama: author.nama,
          nimNip: author.nimNip,
          peran: author.peran || 'Mahasiswa',
        }
      : null,
    hasPendingClaim: Boolean(pendingClaim),
    activeClaimId: pendingClaim ? pendingClaim.id : returnedClaim ? returnedClaim.id : null,
  };
}

function listItems(req, res, store, url) {
  const search = sanitizeString(url.searchParams.get('search') || '').toLowerCase();
  const kategori = sanitizeString(url.searchParams.get('kategori') || '');
  const status = sanitizeString(url.searchParams.get('status') || '');
  const createdByFilter = sanitizeString(url.searchParams.get('createdByUserId') || '');
  const mineOnly = url.searchParams.get('mine') === 'true';
  const sessionUser = mineOnly ? getAuthenticatedUser(req, store) : null;

  const allItems = Object.values(store.state.items);
  const filtered = allItems
    .filter((item) => {
      if (mineOnly) {
        if (!sessionUser || item.createdByUserId !== sessionUser.id) return false;
      }
      if (createdByFilter && item.createdByUserId !== createdByFilter) {
        return false;
      }
      if (search) {
        const hay = `${item.id} ${item.namaBarang} ${item.lokasiDitemukan} ${item.kategori} ${item.deskripsi || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (kategori && kategori !== 'Semua' && item.kategori !== kategori) {
        return false;
      }
      if (status && status !== 'Semua') {
        if (status === 'Menunggu Verifikasi') {
          const hasPending = Object.values(store.state.claims).some(
            (c) => c.itemId === item.id && c.status === 'Menunggu Verifikasi'
          );
          if (!hasPending) return false;
        } else if (item.status !== status) {
          return false;
        }
      }
      return true;
    })
    .map((item) => enrichItem(item, store.state.claims, store.state.users));

  sendJson(res, 200, {
    success: true,
    total: allItems.length,
    count: filtered.length,
    data: filtered,
  });
}

function getItemById(req, res, store, params) {
  const item = store.state.items[params.id];
  if (!item) {
    return sendError(res, 404, `Barang dengan ID '${params.id}' tidak ditemukan.`);
  }
  return sendJson(res, 200, {
    success: true,
    data: enrichItem(item, store.state.claims, store.state.users),
  });
}

async function createItem(req, res, store) {
  const body = await readJsonBody(req);
  const sessionUser = getAuthenticatedUser(req, store);
  const namaBarang = sanitizeString(body.namaBarang || body.judul);
  const kategori = sanitizeString(body.kategori) || 'Lainnya';
  const lokasiDitemukan = sanitizeString(body.lokasiDitemukan) || 'Kampus Telkom University';
  const tanggalDitemukan = sanitizeString(body.tanggalDitemukan) || new Date().toISOString().slice(0, 10);
  const deskripsi = sanitizeString(body.deskripsi);
  const foto = typeof body.foto === 'string' ? body.foto.trim() : '';
  const status = sanitizeString(body.status) || 'Tersedia';
  const createdByUserId = sessionUser ? sessionUser.id : sanitizeString(body.createdByUserId) || null;

  if (!namaBarang) {
    return sendError(res, 400, 'Judul / nama barang wajib diisi.');
  }

  if (!VALID_ITEM_STATUSES.includes(status)) {
    return sendError(
      res,
      400,
      `Status barang tidak valid. Gunakan: ${VALID_ITEM_STATUSES.join(' atau ')}.`
    );
  }

  const now = new Date().toISOString();
  const id = store.nextId('item');
  const newItem = {
    id,
    namaBarang,
    kategori,
    lokasiDitemukan,
    tanggalDitemukan,
    deskripsi,
    foto,
    status,
    createdByUserId,
    createdAt: now,
    updatedAt: now,
  };

  store.state.items[id] = newItem;
  store.save();

  return sendJson(res, 201, {
    success: true,
    message: 'Barang berhasil ditambahkan ke list.',
    data: enrichItem(newItem, store.state.claims, store.state.users),
  });
}

async function updateItem(req, res, store, params) {
  const existing = store.state.items[params.id];
  if (!existing) {
    return sendError(res, 404, `Barang dengan ID '${params.id}' tidak ditemukan.`);
  }

  const body = await readJsonBody(req);
  const sessionUser = getAuthenticatedUser(req, store);

  const isContentEdit =
    body.namaBarang !== undefined ||
    body.judul !== undefined ||
    body.kategori !== undefined ||
    body.lokasiDitemukan !== undefined ||
    body.tanggalDitemukan !== undefined ||
    body.deskripsi !== undefined ||
    body.foto !== undefined;

  const status = body.status !== undefined ? sanitizeString(body.status) : existing.status;
  const statusChanged = body.status !== undefined && status !== existing.status;

  // Kontrol hak akses (RBAC):
  // - Administrator dapat mengedit postingan siapa saja dan mengubah status barang
  // - Normal user hanya dapat mengedit konten postingan miliknya sendiri & tidak boleh mengubah status barang
  if (sessionUser && !isAdministrator(sessionUser)) {
    if (statusChanged) {
      return sendError(
        res,
        403,
        'Akses ditolak: Hanya Administrator yang dapat mengubah status barang.'
      );
    }
    if (isContentEdit && existing.createdByUserId !== sessionUser.id) {
      return sendError(
        res,
        403,
        'Akses ditolak: Anda hanya dapat mengedit postingan milik Anda sendiri.'
      );
    }
  }

  const namaBarang =
    body.namaBarang !== undefined || body.judul !== undefined
      ? sanitizeString(body.namaBarang ?? body.judul)
      : existing.namaBarang;
  const kategori = body.kategori !== undefined ? sanitizeString(body.kategori) : existing.kategori;
  const lokasiDitemukan =
    body.lokasiDitemukan !== undefined ? sanitizeString(body.lokasiDitemukan) : existing.lokasiDitemukan;
  const tanggalDitemukan =
    body.tanggalDitemukan !== undefined ? sanitizeString(body.tanggalDitemukan) : existing.tanggalDitemukan;
  const deskripsi = body.deskripsi !== undefined ? sanitizeString(body.deskripsi) : existing.deskripsi || '';
  const foto = body.foto !== undefined ? (typeof body.foto === 'string' ? body.foto.trim() : '') : existing.foto || '';

  if (!namaBarang || !kategori || !lokasiDitemukan || !tanggalDitemukan) {
    return sendError(
      res,
      400,
      'Field namaBarang, kategori, lokasiDitemukan, dan tanggalDitemukan tidak boleh kosong.'
    );
  }

  if (!VALID_ITEM_STATUSES.includes(status)) {
    return sendError(
      res,
      400,
      `Status barang tidak valid. Gunakan: ${VALID_ITEM_STATUSES.join(' atau ')}.`
    );
  }

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    namaBarang,
    kategori,
    lokasiDitemukan,
    tanggalDitemukan,
    deskripsi,
    foto,
    status,
    updatedAt: now,
  };

  store.state.items[params.id] = updated;

  // Sinkronkan status klaim yang masih menunggu verifikasi saat admin mengubah status barang
  if (status === 'Barang Dikembalikan') {
    for (const claim of Object.values(store.state.claims)) {
      if (claim.itemId === params.id && claim.status === 'Menunggu Verifikasi') {
        claim.status = 'Barang Dikembalikan';
        claim.verifiedAt = now;
        claim.catatanVerifikasi = 'Dikonfirmasi melalui Manage Barang (Administrator).';
        claim.updatedAt = now;
      }
    }
  }

  store.save();

  const message =
    isContentEdit && !statusChanged
      ? `Postingan '${updated.namaBarang}' (${updated.id}) berhasil diperbarui.`
      : `Status barang '${updated.namaBarang}' berhasil diubah menjadi ${updated.status}.`;

  return sendJson(res, 200, {
    success: true,
    message,
    data: enrichItem(updated, store.state.claims, store.state.users),
  });
}

function deleteItem(req, res, store, params) {
  const existing = store.state.items[params.id];
  if (!existing) {
    return sendError(res, 404, `Barang dengan ID '${params.id}' tidak ditemukan.`);
  }

  const sessionUser = getAuthenticatedUser(req, store);
  if (sessionUser && !isAdministrator(sessionUser)) {
    return sendError(
      res,
      403,
      'Akses ditolak: Hanya Administrator yang dapat menghapus barang dari daftar.'
    );
  }

  for (const [claimId, claim] of Object.entries(store.state.claims)) {
    if (claim.itemId !== params.id) continue;
    if (claim.status === 'Menunggu Verifikasi') {
      delete store.state.claims[claimId];
    } else {
      claim.barangSnapshot = {
        id: existing.id,
        namaBarang: existing.namaBarang,
        kategori: existing.kategori,
        lokasiDitemukan: existing.lokasiDitemukan,
        tanggalDitemukan: existing.tanggalDitemukan,
        status: existing.status,
      };
    }
  }

  delete store.state.items[params.id];
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: `Barang '${existing.namaBarang}' (${existing.id}) berhasil dihapus dari katalog.`,
    data: existing,
  });
}

module.exports = {
  listItems,
  getItemById,
  createItem,
  updateItem,
  deleteItem,
  enrichItem,
};
