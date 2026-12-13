const { sendJson, sendError, readJsonBody } = require('../router');
const { getDefaultConfig } = require('../config');
const {
  VALID_PRIVILEGES,
  normalizePrivilege,
  isAdministrator,
  extractSessionToken,
  hashPassword,
  isAllowedTeluEmail,
  buildDefaultSsoEmail,
  extractSsoUsername,
  sanitizeUser,
} = require('../authUtils');

function sanitizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function getConfig(req) {
  return (req && req.appConfig) || getDefaultConfig();
}

function getAuthenticatedUser(req, store) {
  const token = extractSessionToken(req, getConfig(req));
  if (!token) return null;
  const session = (store.state.sessions || {})[token];
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
  return store.state.users[session.userId] || null;
}

function generateUniqueSsoEmail(store, nama, nimNip, peran, config) {
  let candidate = buildDefaultSsoEmail(nama, nimNip, peran, config);
  const exists = (email) =>
    Object.values(store.state.users).some((u) => (u.ssoEmail || '').toLowerCase() === email);

  if (!exists(candidate)) return candidate;
  const [local, domain] = candidate.split('@');
  const suffix = nimNip.replace(/[^a-z0-9]/gi, '').slice(-4) || Date.now().toString().slice(-4);
  candidate = `${local}${suffix}@${domain}`;
  return candidate;
}

function listUsers(req, res, store, url) {
  const search = sanitizeString(url.searchParams.get('search') || '').toLowerCase();
  const users = Object.values(store.state.users)
    .filter((user) => {
      if (!search) return true;
      return (
        user.nama.toLowerCase().includes(search) ||
        user.nimNip.toLowerCase().includes(search) ||
        user.kontak.toLowerCase().includes(search) ||
        (user.peran || '').toLowerCase().includes(search) ||
        (user.ssoEmail || '').toLowerCase().includes(search)
      );
    })
    .map(sanitizeUser);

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
    data: sanitizeUser(user),
  });
}

async function createUser(req, res, store) {
  const config = getConfig(req);
  const body = await readJsonBody(req);
  const sessionUser = getAuthenticatedUser(req, store);
  const nimNip = sanitizeString(body.nimNip);
  const nama = sanitizeString(body.nama);
  const kontak = sanitizeString(body.kontak);
  const peran = sanitizeString(body.peran) || 'Mahasiswa';
  const rawPrivilege = sanitizeString(body.privilege).toLowerCase();
  const rawSsoEmail = sanitizeString(body.ssoEmail).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!nimNip || !nama || !kontak) {
    return sendError(res, 400, 'Field nimNip, nama, dan kontak wajib diisi.');
  }

  if (!['Mahasiswa', 'Staf'].includes(peran)) {
    return sendError(res, 400, "Field peran harus bernilai 'Mahasiswa' atau 'Staf'.");
  }

  if (rawPrivilege && !VALID_PRIVILEGES.includes(rawPrivilege)) {
    return sendError(res, 400, "Field privilege harus bernilai 'administrator' atau 'user'.");
  }

  const privilege = rawPrivilege || (sessionUser && !isAdministrator(sessionUser) ? 'user' : normalizePrivilege(null, peran));

  if (sessionUser && !isAdministrator(sessionUser) && privilege === 'administrator') {
    return sendError(res, 403, 'Akses ditolak: Hanya Administrator yang dapat membuat akun Administrator.');
  }

  if (password && password.length < 6) {
    return sendError(res, 400, 'Password SSO minimal terdiri dari 6 karakter.');
  }

  const duplicate = Object.values(store.state.users).find(
    (u) => u.nimNip.toLowerCase() === nimNip.toLowerCase()
  );
  if (duplicate) {
    return sendError(res, 409, `NIM/NIP '${nimNip}' sudah terdaftar atas nama ${duplicate.nama}.`);
  }

  let ssoEmail;
  if (rawSsoEmail) {
    if (!isAllowedTeluEmail(rawSsoEmail, config)) {
      return sendError(
        res,
        400,
        `Email SSO harus menggunakan domain @${config.ssoStudentDomain} atau @${config.ssoStaffDomain}.`
      );
    }
    const dupEmail = Object.values(store.state.users).find(
      (u) => (u.ssoEmail || '').toLowerCase() === rawSsoEmail
    );
    if (dupEmail) {
      return sendError(res, 409, `Email SSO '${rawSsoEmail}' sudah terdaftar.`);
    }
    ssoEmail = rawSsoEmail;
  } else {
    ssoEmail = generateUniqueSsoEmail(store, nama, nimNip, peran, config);
  }

  const now = new Date().toISOString();
  const id = store.nextId('user');
  const newUser = {
    id,
    nimNip,
    nama,
    peran,
    privilege,
    kontak,
    ssoEmail,
    ssoUsername: extractSsoUsername(ssoEmail),
    passwordHash: hashPassword(password || config.defaultSeedPassword),
    createdAt: now,
    updatedAt: now,
  };

  store.state.users[id] = newUser;
  store.save();

  return sendJson(res, 201, {
    success: true,
    message: 'Pengguna berhasil didaftarkan.',
    data: sanitizeUser(newUser),
  });
}

async function updateUser(req, res, store, params) {
  const config = getConfig(req);
  const existing = store.state.users[params.id];
  if (!existing) {
    return sendError(res, 404, `Pengguna dengan ID '${params.id}' tidak ditemukan.`);
  }

  const body = await readJsonBody(req);
  const sessionUser = getAuthenticatedUser(req, store);
  const nimNip = body.nimNip !== undefined ? sanitizeString(body.nimNip) : existing.nimNip;
  const nama = body.nama !== undefined ? sanitizeString(body.nama) : existing.nama;
  const kontak = body.kontak !== undefined ? sanitizeString(body.kontak) : existing.kontak;
  const peran = body.peran !== undefined ? sanitizeString(body.peran) : existing.peran || 'Mahasiswa';
  const existingPrivilege = normalizePrivilege(existing.privilege, existing.peran);
  const rawPrivilege = body.privilege !== undefined ? sanitizeString(body.privilege).toLowerCase() : '';
  const nextSsoEmail =
    body.ssoEmail !== undefined ? sanitizeString(body.ssoEmail).toLowerCase() : existing.ssoEmail;
  const newPassword = typeof body.password === 'string' ? body.password : '';

  if (!nimNip || !nama || !kontak) {
    return sendError(res, 400, 'Field nimNip, nama, dan kontak tidak boleh kosong.');
  }

  if (!['Mahasiswa', 'Staf'].includes(peran)) {
    return sendError(res, 400, "Field peran harus bernilai 'Mahasiswa' atau 'Staf'.");
  }

  if (body.privilege !== undefined && !VALID_PRIVILEGES.includes(rawPrivilege)) {
    return sendError(res, 400, "Field privilege harus bernilai 'administrator' atau 'user'.");
  }

  const nextPrivilege = body.privilege !== undefined ? rawPrivilege : existingPrivilege;
  if (sessionUser && !isAdministrator(sessionUser) && nextPrivilege !== existingPrivilege) {
    return sendError(res, 403, 'Akses ditolak: Hanya Administrator yang dapat mengubah hak akses akun.');
  }

  if (nextSsoEmail && !isAllowedTeluEmail(nextSsoEmail, config)) {
    return sendError(
      res,
      400,
      `Email SSO harus menggunakan domain @${config.ssoStudentDomain} atau @${config.ssoStaffDomain}.`
    );
  }

  if (newPassword && newPassword.length < 6) {
    return sendError(res, 400, 'Password SSO minimal terdiri dari 6 karakter.');
  }

  const duplicate = Object.values(store.state.users).find(
    (u) => u.id !== params.id && u.nimNip.toLowerCase() === nimNip.toLowerCase()
  );
  if (duplicate) {
    return sendError(res, 409, `NIM/NIP '${nimNip}' sudah digunakan oleh pengguna lain.`);
  }

  if (nextSsoEmail) {
    const dupEmail = Object.values(store.state.users).find(
      (u) => u.id !== params.id && (u.ssoEmail || '').toLowerCase() === nextSsoEmail
    );
    if (dupEmail) {
      return sendError(res, 409, `Email SSO '${nextSsoEmail}' sudah digunakan oleh pengguna lain.`);
    }
  }

  const updated = {
    ...existing,
    nimNip,
    nama,
    peran,
    privilege: nextPrivilege,
    kontak,
    ssoEmail: nextSsoEmail || existing.ssoEmail,
    ssoUsername: extractSsoUsername(nextSsoEmail || existing.ssoEmail),
    passwordHash: newPassword ? hashPassword(newPassword) : existing.passwordHash,
    updatedAt: new Date().toISOString(),
  };

  store.state.users[params.id] = updated;
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: 'Profil pengguna berhasil diperbarui.',
    data: sanitizeUser(updated),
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

  // Clean up any active SSO sessions belonging to deleted user
  for (const [token, session] of Object.entries(store.state.sessions || {})) {
    if (session && session.userId === params.id) {
      delete store.state.sessions[token];
    }
  }

  delete store.state.users[params.id];
  store.save();

  return sendJson(res, 200, {
    success: true,
    message: `Pengguna '${existing.nama}' (${existing.nimNip}) berhasil dihapus.`,
    data: sanitizeUser(existing),
  });
}

module.exports = {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
};
