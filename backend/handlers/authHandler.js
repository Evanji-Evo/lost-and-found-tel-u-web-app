const { sendJson, sendError, readJsonBody } = require('../router');
const {
  SESSION_COOKIE_NAME,
  hashPassword,
  verifyPassword,
  generateSessionToken,
  isValidEmail,
  isAllowedTeluEmail,
  inferRoleFromEmail,
  defaultDomainForRole,
  extractSsoUsername,
  sanitizeUser,
  extractSessionToken,
} = require('../authUtils');

function sanitizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function buildSessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

function pruneExpiredSessions(store) {
  const now = Date.now();
  let changed = false;
  for (const [token, session] of Object.entries(store.state.sessions || {})) {
    if (!session || new Date(session.expiresAt).getTime() <= now) {
      delete store.state.sessions[token];
      changed = true;
    }
  }
  return changed;
}

function createSessionForUser(store, user, { rememberMe = false, provider = 'Akun Aplikasi', authMethod = 'local' } = {}) {
  pruneExpiredSessions(store);
  const ttlSeconds = rememberMe ? 7 * 24 * 60 * 60 : 24 * 60 * 60;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const token = generateSessionToken();

  const session = {
    token,
    userId: user.id,
    email: user.email || user.ssoEmail || '',
    ssoEmail: user.ssoEmail || '',
    provider,
    authMethod,
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };

  store.state.sessions[token] = session;
  store.save();

  return { token, session, ttlSeconds };
}

function formatSessionResponse(session, user) {
  return {
    provider: session.provider || 'Akun Aplikasi',
    authMethod: session.authMethod || 'local',
    email: user.email || user.ssoEmail || '',
    ssoEmail: user.ssoEmail || '',
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
  };
}

/**
 * Login Reguler (Akun Aplikasi) — menerima NIM/NIP, Email, atau Username + Password
 */
async function loginLocal(req, res, store) {
  const body = await readJsonBody(req);
  const identifier = sanitizeString(body.identifier || body.email || body.nimNip || body.username);
  const password = typeof body.password === 'string' ? body.password : '';
  const rememberMe = Boolean(body.rememberMe);

  if (!identifier || !password) {
    return sendError(res, 400, 'NIM/NIP atau email dan password wajib diisi.');
  }

  const normalized = identifier.toLowerCase();
  const user = Object.values(store.state.users).find((u) => {
    const nimMatch = (u.nimNip || '').toLowerCase() === normalized;
    const emailMatch = (u.email || '').toLowerCase() === normalized;
    const ssoEmailMatch = (u.ssoEmail || '').toLowerCase() === normalized;
    const usernameMatch = (u.ssoUsername || '').toLowerCase() === normalized;
    return nimMatch || emailMatch || ssoEmailMatch || usernameMatch;
  });

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return sendError(res, 401, 'Login gagal: NIM/NIP/Email atau password tidak cocok.');
  }

  const { token, session, ttlSeconds } = createSessionForUser(store, user, {
    rememberMe,
    provider: 'Akun Aplikasi',
    authMethod: 'local',
  });

  return sendJson(
    res,
    200,
    {
      success: true,
      message: `Berhasil masuk sebagai ${user.nama}.`,
      data: {
        token,
        user: sanitizeUser(user),
        session: formatSessionResponse(session, user),
      },
    },
    {
      'Set-Cookie': buildSessionCookie(token, ttlSeconds),
    }
  );
}

/**
 * Registrasi Akun Aplikasi Reguler — mendukung email umum maupun email SSO Tel-U
 */
async function registerLocal(req, res, store) {
  const body = await readJsonBody(req);
  const nimNip = sanitizeString(body.nimNip);
  const nama = sanitizeString(body.nama);
  const kontak = sanitizeString(body.kontak);
  const peran = sanitizeString(body.peran) || 'Mahasiswa';
  const rawEmail = sanitizeString(body.email || body.ssoEmail).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!nimNip || !nama || !kontak || !password) {
    return sendError(res, 400, 'NIM/NIP, nama lengkap, kontak, dan password wajib diisi.');
  }

  if (!['Mahasiswa', 'Staf'].includes(peran)) {
    return sendError(res, 400, "Field peran harus bernilai 'Mahasiswa' atau 'Staf'.");
  }

  if (password.length < 6) {
    return sendError(res, 400, 'Password minimal terdiri dari 6 karakter.');
  }

  if (rawEmail && !isValidEmail(rawEmail)) {
    return sendError(res, 400, 'Format email tidak valid.');
  }

  const dupNim = Object.values(store.state.users).find(
    (u) => u.nimNip.toLowerCase() === nimNip.toLowerCase()
  );
  if (dupNim) {
    return sendError(res, 409, `NIM/NIP '${nimNip}' sudah terdaftar atas nama ${dupNim.nama}.`);
  }

  if (rawEmail) {
    const dupEmail = Object.values(store.state.users).find(
      (u) =>
        (u.email || '').toLowerCase() === rawEmail ||
        (u.ssoEmail || '').toLowerCase() === rawEmail
    );
    if (dupEmail) {
      return sendError(res, 409, `Email '${rawEmail}' sudah terdaftar.`);
    }
  }

  const isTeluSso = rawEmail && isAllowedTeluEmail(rawEmail);
  const now = new Date().toISOString();
  const id = store.nextId('user');
  const newUser = {
    id,
    nimNip,
    nama,
    peran,
    privilege: 'user',
    kontak,
    email: rawEmail || '',
    ssoEmail: isTeluSso ? rawEmail : '',
    ssoUsername: isTeluSso ? extractSsoUsername(rawEmail) : '',
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };

  store.state.users[id] = newUser;
  const { token, session, ttlSeconds } = createSessionForUser(store, newUser, {
    rememberMe: false,
    provider: 'Akun Aplikasi',
    authMethod: 'local',
  });

  return sendJson(
    res,
    201,
    {
      success: true,
      message: `Akun ${nama} berhasil didaftarkan dan Anda telah login.`,
      data: {
        token,
        user: sanitizeUser(newUser),
        session: formatSessionResponse(session, newUser),
      },
    },
    {
      'Set-Cookie': buildSessionCookie(token, ttlSeconds),
    }
  );
}

/**
 * Opsi Login SSO Telkom University — khusus akun resmi Tel-U SSO
 */
async function loginSso(req, res, store) {
  const body = await readJsonBody(req);
  const identifier = sanitizeString(body.identifier || body.ssoEmail || body.email || body.username);
  const password = typeof body.password === 'string' ? body.password : '';
  const rememberMe = Boolean(body.rememberMe);

  if (!identifier || !password) {
    return sendError(res, 400, 'Email/Username SSO Telkom University dan password wajib diisi.');
  }

  const normalizedIdentifier = identifier.toLowerCase();
  if (normalizedIdentifier.includes('@') && !isAllowedTeluEmail(normalizedIdentifier)) {
    return sendError(
      res,
      400,
      'Domain email tidak valid untuk SSO. Gunakan akun SSO Telkom University (@student.telkomuniversity.ac.id atau @telkomuniversity.ac.id).'
    );
  }

  const user = Object.values(store.state.users).find((u) => {
    if (!u.ssoEmail || !isAllowedTeluEmail(u.ssoEmail)) return false;
    const emailMatch = u.ssoEmail.toLowerCase() === normalizedIdentifier;
    const usernameMatch = (u.ssoUsername || '').toLowerCase() === normalizedIdentifier;
    return emailMatch || usernameMatch;
  });

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return sendError(
      res,
      401,
      'Autentikasi SSO Telkom University gagal: Email/Username SSO atau password tidak cocok.'
    );
  }

  const { token, session, ttlSeconds } = createSessionForUser(store, user, {
    rememberMe,
    provider: 'SSO Telkom University',
    authMethod: 'sso_telu',
  });

  return sendJson(
    res,
    200,
    {
      success: true,
      message: `Berhasil masuk melalui SSO Telkom University sebagai ${user.nama}.`,
      data: {
        token,
        user: sanitizeUser(user),
        session: formatSessionResponse(session, user),
      },
    },
    {
      'Set-Cookie': buildSessionCookie(token, ttlSeconds),
    }
  );
}

/**
 * Aktivasi / Registrasi Akun SSO Telkom University
 */
async function registerSso(req, res, store) {
  const body = await readJsonBody(req);
  const rawEmail = sanitizeString(body.ssoEmail || body.email || body.username).toLowerCase();
  const nimNip = sanitizeString(body.nimNip);
  const nama = sanitizeString(body.nama);
  const kontak = sanitizeString(body.kontak);
  const password = typeof body.password === 'string' ? body.password : '';
  const requestedPeran = sanitizeString(body.peran);

  if (!rawEmail || !nimNip || !nama || !kontak || !password) {
    return sendError(
      res,
      400,
      'Email SSO Tel-U, NIM/NIP, nama lengkap, nomor kontak, dan password wajib diisi.'
    );
  }

  if (password.length < 6) {
    return sendError(res, 400, 'Password minimal terdiri dari 6 karakter.');
  }

  let peran = requestedPeran;
  let ssoEmail = rawEmail;

  if (rawEmail.includes('@')) {
    if (!isAllowedTeluEmail(rawEmail)) {
      return sendError(
        res,
        400,
        'Gunakan email SSO Telkom University (@student.telkomuniversity.ac.id untuk Mahasiswa atau @telkomuniversity.ac.id untuk Staf).'
      );
    }
    const inferredRole = inferRoleFromEmail(rawEmail);
    if (!peran) {
      peran = inferredRole;
    }
  } else {
    if (!/^[a-z0-9._-]{3,32}$/.test(rawEmail)) {
      return sendError(
        res,
        400,
        'Username SSO hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung (3-32 karakter).'
      );
    }
    peran = peran || 'Mahasiswa';
    ssoEmail = `${rawEmail}@${defaultDomainForRole(peran)}`;
  }

  if (!['Mahasiswa', 'Staf'].includes(peran)) {
    return sendError(res, 400, "Field peran harus bernilai 'Mahasiswa' atau 'Staf'.");
  }

  const dupNim = Object.values(store.state.users).find(
    (u) => u.nimNip.toLowerCase() === nimNip.toLowerCase()
  );
  if (dupNim) {
    return sendError(res, 409, `NIM/NIP '${nimNip}' sudah terdaftar atas nama ${dupNim.nama}.`);
  }

  const dupEmail = Object.values(store.state.users).find(
    (u) =>
      (u.ssoEmail || '').toLowerCase() === ssoEmail ||
      (u.email || '').toLowerCase() === ssoEmail
  );
  if (dupEmail) {
    return sendError(res, 409, `Akun SSO '${ssoEmail}' sudah terdaftar.`);
  }

  const now = new Date().toISOString();
  const id = store.nextId('user');
  const newUser = {
    id,
    nimNip,
    nama,
    peran,
    privilege: 'user',
    kontak,
    email: ssoEmail,
    ssoEmail,
    ssoUsername: extractSsoUsername(ssoEmail),
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
  };

  store.state.users[id] = newUser;
  const { token, session, ttlSeconds } = createSessionForUser(store, newUser, {
    rememberMe: false,
    provider: 'SSO Telkom University',
    authMethod: 'sso_telu',
  });

  return sendJson(
    res,
    201,
    {
      success: true,
      message: `Akun SSO ${ssoEmail} berhasil diaktivasi dan Anda telah login.`,
      data: {
        token,
        user: sanitizeUser(newUser),
        session: formatSessionResponse(session, newUser),
      },
    },
    {
      'Set-Cookie': buildSessionCookie(token, ttlSeconds),
    }
  );
}

function getCurrentSession(req, res, store) {
  const token = extractSessionToken(req);
  if (!token) {
    return sendError(res, 401, 'Belum login. Silakan masuk terlebih dahulu.');
  }

  const session = (store.state.sessions || {})[token];
  if (!session) {
    return sendError(res, 401, 'Sesi login tidak valid atau sudah logout. Silakan login kembali.');
  }

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    delete store.state.sessions[token];
    store.save();
    return sendError(res, 401, 'Sesi login telah berakhir. Silakan login kembali.');
  }

  const user = store.state.users[session.userId];
  if (!user) {
    delete store.state.sessions[token];
    store.save();
    return sendError(res, 401, 'Akun pengguna untuk sesi ini tidak ditemukan.');
  }

  return sendJson(res, 200, {
    success: true,
    data: {
      authenticated: true,
      user: sanitizeUser(user),
      session: formatSessionResponse(session, user),
    },
  });
}

function logoutSso(req, res, store) {
  const token = extractSessionToken(req);
  if (token && store.state.sessions && store.state.sessions[token]) {
    delete store.state.sessions[token];
    store.save();
  }

  return sendJson(
    res,
    200,
    {
      success: true,
      message: 'Anda telah keluar dari aplikasi.',
    },
    {
      'Set-Cookie': clearSessionCookie(),
    }
  );
}

module.exports = {
  loginLocal,
  registerLocal,
  loginSso,
  registerSso,
  getCurrentSession,
  logoutSso,
};
