const { sendJson, sendError, readJsonBody } = require('../router');

function sanitizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function listUsers(req, res, store, url) {
  const search = sanitizeString(url.searchParams.get('search') || '').toLowerCase();
  const users = Object.values(store.state.users).filter((user) => {
    if (!search) return true;
    return (
      user.nama.toLowerCase().includes(search) ||
      user.nimNip.toLowerCase().includes(search) ||
      user.kontak.toLowerCase().includes(search) ||
      (user.peran || '').toLowerCase().includes(search)
    );
  });

  sendJson(res, 200, {
    success: true,
    count: users.length,
    data: users,
  });
}

function getUserById(req, res, store, params) {
  const user = store.state.users[params.id];
  if (!user) {
    return sendError(res, 404, `Pengguna dengan ID '${params.id}' tidak ditemukan.`);
  }
  return sendJson(res, 200, {
    success: true,
    data: user,
  });
}

async function createUser(req, res, store) {
  const body = await readJsonBody(req);
  const nimNip = sanitizeString(body.nimNip);
  const nama = sanitizeString(body.nama);
  const kontak = sanitizeString(body.kontak);
  const peran = sanitizeString(body.peran) || 'Mahasiswa';

  if (!nimNip || !nama || !kontak) {
    return sendError(res, 400, 'Field nimNip, nama, dan kontak wajib diisi.');
  }

  if (!['Mahasiswa', 'Staf'].includes(peran)) {
    return sendError(res, 400, "Field peran harus bernilai 'Mahasiswa' atau 'Staf'.");
  }

  const duplicate = Object.values(store.state.users).find(
    (u) => u.nimNip.toLowerCase() === nimNip.toLowerCase()
  );
  if (duplicate) {
    return sendError(res, 409, `NIM/NIP '${nimNip}' sudah terdaftar atas nama ${duplicate.nama}.`);
  }

  const now = new Date().toISOString();
  const id = store.nextId('user');
  const newUser = {
    id,
    nimNip,
    nama,
    peran,
    kontak,
    createdAt: now,
    updatedAt: now,
  };

  store.state.users[id] = newUser;
  store.save();

  return sendJson(res, 201, {
    success: true,
    message: 'Pengguna berhasil didaftarkan.',
    data: newUser,
  });
}

async function updateUser(req, res, store, params) {
  const existing = store.state.users[params.id];
  if (!existing) {
    return sendError(res, 404, `Pengguna dengan ID '${params.id}' tidak ditemukan.`);
  }

  const body = await readJsonBody(req);
  const nimNip = body.nimNip !== undefined ? sanitizeString(body.nimNip) : existing.nimNip;
  const nama = body.nama !== undefined ? sanitizeString(body.nama) : existing.nama;
  const kontak = body.kontak !== undefined ? sanitizeString(body.kontak) : existing.kontak;
  const peran = body.peran !== undefined ? sanitizeString(body.peran) : existing.peran || 'Mahasiswa';

  if (!nimNip || !nama || !kontak) {
    return sendError(res, 400, 'Field nimNip, nama, dan kontak tidak boleh kosong.');
  }

  if (!['Mahasiswa', 'Staf'].includes(peran)) {
    return sendError(res, 400, "Field peran harus bernilai 'Mahasiswa' atau 'Staf'.");
  }

  const duplicate = Object.values(store.state.users).find(
    (u) => u.id !== params.id && u.nimNip.toLowerCase() === nimNip.toLowerCase()
  );
  if (duplicate) {
    return sendError(res, 409, `NIM/NIP '${nimNip}' sudah digunakan oleh pengguna lain.`);
  }

  const updated = {
    ...existing,
    nimNip,
    nama,
    peran,
    kontak,
    updatedAt: new Date().toISOString(),
  };

  store.state.users[params.id] = updated;
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: 'Profil pengguna berhasil diperbarui.',
    data: updated,
  });
}

function deleteUser(req, res, store, params) {
  const existing = store.state.users[params.id];
  if (!existing) {
    return sendError(res, 404, `Pengguna dengan ID '${params.id}' tidak ditemukan.`);
  }

  // Clean up pending claims and preserve snapshot on returned claims so joined views stay intact
  for (const [claimId, claim] of Object.entries(store.state.claims)) {
    if (claim.userId !== params.id) continue;
    if (claim.status === 'Menunggu Verifikasi') {
      delete store.state.claims[claimId];
    } else {
      claim.pengklaimSnapshot = {
        id: existing.id,
        nama: existing.nama,
        nimNip: existing.nimNip,
        kontak: existing.kontak,
        peran: existing.peran,
      };
    }
  }

  delete store.state.users[params.id];
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: `Pengguna '${existing.nama}' (${existing.nimNip}) berhasil dihapus.`,
    data: existing,
  });
}

module.exports = {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
};
