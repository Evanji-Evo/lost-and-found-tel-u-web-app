const crypto = require('node:crypto');
const { getDefaultConfig } = require('./config');

const VALID_PRIVILEGES = ['administrator', 'user'];

function resolveConfig(config) {
  return config || getDefaultConfig();
}

function normalizePrivilege(value, peran = 'Mahasiswa') {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (lower === 'administrator' || lower === 'admin') return 'administrator';
  if (lower === 'user' || lower === 'normal' || lower === 'normal user') return 'user';
  return peran === 'Staf' ? 'administrator' : 'user';
}

function isAdministrator(user) {
  return Boolean(user && normalizePrivilege(user.privilege, user.peran) === 'administrator');
}

function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plainPassword), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derivedHex = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  const originalBuf = Buffer.from(originalHex, 'hex');
  const derivedBuf = Buffer.from(derivedHex, 'hex');
  if (originalBuf.length !== derivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(originalBuf, derivedBuf);
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

function isAllowedTeluEmail(email, config) {
  if (typeof email !== 'string') return false;
  const cfg = resolveConfig(config);
  const normalized = email.trim().toLowerCase();
  const match = normalized.match(/^([a-z0-9._-]+)@([a-z0-9.-]+)$/);
  if (!match) return false;
  return cfg.allowedSsoDomains.includes(match[2]);
}

function inferRoleFromEmail(email, config) {
  const cfg = resolveConfig(config);
  const lower = String(email || '').trim().toLowerCase();
  if (lower.endsWith(`@${cfg.ssoStaffDomain}`)) return 'Staf';
  return 'Mahasiswa';
}

function defaultDomainForRole(peran, config) {
  const cfg = resolveConfig(config);
  return peran === 'Staf' ? cfg.ssoStaffDomain : cfg.ssoStudentDomain;
}

function slugifyUsername(nama, fallback = 'user') {
  const cleaned = String(nama || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
  return cleaned || String(fallback).toLowerCase().replace(/[^a-z0-9]+/g, '') || 'user';
}

function buildDefaultSsoEmail(nama, nimNip, peran = 'Mahasiswa', config) {
  const username = slugifyUsername(nama, nimNip);
  return `${username}@${defaultDomainForRole(peran, config)}`;
}

function extractSsoUsername(ssoEmail) {
  const normalized = String(ssoEmail || '').trim().toLowerCase();
  const atIndex = normalized.indexOf('@');
  return atIndex > 0 ? normalized.slice(0, atIndex) : normalized;
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safeUser } = user;
  return {
    ...safeUser,
    privilege: normalizePrivilege(safeUser.privilege, safeUser.peran),
  };
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function extractSessionToken(req, config) {
  const cfg = resolveConfig(config || (req && req.appConfig));
  const authHeader = req.headers?.authorization || '';
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.headers?.cookie);
  return cookies[cfg.sessionCookieName] || '';
}

module.exports = {
  VALID_PRIVILEGES,
  normalizePrivilege,
  isAdministrator,
  hashPassword,
  verifyPassword,
  generateSessionToken,
  isValidEmail,
  isAllowedTeluEmail,
  inferRoleFromEmail,
  defaultDomainForRole,
  slugifyUsername,
  buildDefaultSsoEmail,
  extractSsoUsername,
  sanitizeUser,
  parseCookies,
  extractSessionToken,
};
