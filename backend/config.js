const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_ENV_FILE = path.join(ROOT_DIR, '.env');
const DEFAULT_DATA_FILE = path.join(__dirname, 'data', 'db.json');

let rootPackageVersion = '1.0.0';
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  if (pkg && pkg.version) rootPackageVersion = String(pkg.version);
} catch {
  // Gunakan fallback versi default
}

/**
 * Parser file `.env` sederhana tanpa dependensi eksternal.
 * Mendukung komentar `#`, nilai bertanda kutip tunggal/ganda, serta nilai kosong.
 */
function parseEnvContent(content) {
  const result = {};
  if (typeof content !== 'string') return result;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const withoutExport = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = withoutExport.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = withoutExport.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value
          .replaceAll('\\n', '\n')
          .replaceAll('\\r', '\r')
          .replaceAll('\\t', '\t')
          .replaceAll('\\"', '"');
      }
    } else {
      const commentIdx = value.indexOf(' #');
      if (commentIdx !== -1) {
        value = value.slice(0, commentIdx).trim();
      }
    }

    result[key] = value;
  }

  return result;
}

function readEnvFile(envFilePath) {
  if (!envFilePath || !fs.existsSync(envFilePath)) {
    return {};
  }
  try {
    return parseEnvContent(fs.readFileSync(envFilePath, 'utf8'));
  } catch {
    return {};
  }
}

function parseBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function parseNumber(value, fallback, { name, min = 0, max = Number.MAX_SAFE_INTEGER, integer = false } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || (integer && !Number.isInteger(num)) || num < min || num > max) {
    throw new Error(`Konfigurasi '${name}' tidak valid: '${value}' (harus angka antara ${min} dan ${max}).`);
  }
  return num;
}

function parseCorsOrigins(rawValue) {
  const trimmed = String(rawValue || '*').trim();
  if (!trimmed || trimmed === '*') {
    return { raw: '*', allowAll: true, list: ['*'] };
  }
  const list = trimmed
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return {
    raw: list.join(','),
    allowAll: list.includes('*'),
    list,
  };
}

function resolveDataFile(rawDataFile) {
  if (!rawDataFile) return DEFAULT_DATA_FILE;
  return path.isAbsolute(rawDataFile) ? rawDataFile : path.resolve(ROOT_DIR, rawDataFile);
}

/**
 * Memuat konfigurasi aplikasi sesuai prinsip Twelve-Factor App (Factor III: Config).
 * Urutan prioritas:
 * 1. Programmatic `overrides` (pengujian / konfigurasi instansiasi)
 * 2. OS / Process Environment Variables (`process.env`)
 * 3. File lokal `.env` (jika tersedia, untuk development)
 * 4. Nilai default aman untuk development
 */
function loadConfig({ env = process.env, envFile = DEFAULT_ENV_FILE, overrides = {} } = {}) {
  const fileVars = envFile ? readEnvFile(envFile) : {};

  const getRaw = (key, fallback = '') => {
    if (overrides && overrides[key] !== undefined) return overrides[key];
    if (env && env[key] !== undefined && env[key] !== '') return env[key];
    if (fileVars[key] !== undefined && fileVars[key] !== '') return fileVars[key];
    return fallback;
  };

  const nodeEnv = String(getRaw('NODE_ENV', 'development')).trim().toLowerCase() || 'development';
  const isProduction = nodeEnv === 'production';
  const isDevelopment = nodeEnv === 'development';
  const isTest = nodeEnv === 'test';

  const host = String(getRaw('HOST', '127.0.0.1')).trim();
  const port = parseNumber(getRaw('PORT', 3000), 3000, {
    name: 'PORT',
    min: 0,
    max: 65535,
    integer: true,
  });

  const maxBodyBytes = parseNumber(getRaw('MAX_BODY_BYTES', 5 * 1024 * 1024), 5 * 1024 * 1024, {
    name: 'MAX_BODY_BYTES',
    min: 1024,
    max: 50 * 1024 * 1024,
    integer: true,
  });

  const sessionTtlHours = parseNumber(getRaw('SESSION_TTL_HOURS', 24), 24, {
    name: 'SESSION_TTL_HOURS',
    min: 0.1,
    max: 24 * 365,
  });

  const sessionRememberDays = parseNumber(getRaw('SESSION_REMEMBER_DAYS', 7), 7, {
    name: 'SESSION_REMEMBER_DAYS',
    min: 1,
    max: 365,
  });

  const ssoStudentDomain = String(getRaw('SSO_STUDENT_DOMAIN', 'student.telkomuniversity.ac.id'))
    .trim()
    .toLowerCase();
  const ssoStaffDomain = String(getRaw('SSO_STAFF_DOMAIN', 'telkomuniversity.ac.id'))
    .trim()
    .toLowerCase();

  if (!ssoStudentDomain || !ssoStaffDomain) {
    throw new Error('Konfigurasi SSO_STUDENT_DOMAIN dan SSO_STAFF_DOMAIN tidak boleh kosong.');
  }

  const sessionCookieName = String(getRaw('SESSION_COOKIE_NAME', 'lf_telu_session')).trim();
  if (!/^[A-Za-z0-9_-]+$/.test(sessionCookieName)) {
    throw new Error(`Konfigurasi SESSION_COOKIE_NAME tidak valid: '${sessionCookieName}'.`);
  }

  const dataFile = resolveDataFile(overrides.dataFile || getRaw('DATA_FILE', ''));
  const cors = parseCorsOrigins(getRaw('CORS_ALLOWED_ORIGINS', '*'));

  const config = {
    rootDir: ROOT_DIR,
    nodeEnv,
    isProduction,
    isDevelopment,
    isTest,
    appName: String(getRaw('APP_NAME', 'Lost & Found — Telkom University')).trim(),
    appVersion: rootPackageVersion,
    host,
    port,
    dataFile,
    corsAllowedOrigins: cors,
    maxBodyBytes,
    sessionCookieName,
    sessionCookieSecure: parseBoolean(getRaw('SESSION_COOKIE_SECURE', ''), isProduction),
    sessionTtlHours,
    sessionRememberDays,
    ssoProviderName: String(getRaw('SSO_PROVIDER_NAME', 'SSO Telkom University')).trim(),
    ssoPortalHost: String(getRaw('SSO_PORTAL_HOST', 'sso.telkomuniversity.ac.id')).trim(),
    ssoStudentDomain,
    ssoStaffDomain,
    allowedSsoDomains: Object.freeze([ssoStudentDomain, ssoStaffDomain]),
    defaultSeedPassword: String(getRaw('DEFAULT_SEED_PASSWORD', 'telu1234')),
    showDemoAccounts: parseBoolean(getRaw('SHOW_DEMO_ACCOUNTS', ''), !isProduction),
    publicApiBaseUrl: String(getRaw('PUBLIC_API_BASE_URL', '')).trim().replace(/\/+$/, ''),
    logLevel: String(getRaw('LOG_LEVEL', isProduction ? 'info' : 'debug')).trim().toLowerCase(),
  };

  return Object.freeze(config);
}

/**
 * Mengembalikan subset konfigurasi publik (NON-RAHASIA) yang aman dikirim ke front-end.
 */
function getPublicFrontendConfig(config) {
  return Object.freeze({
    appName: config.appName,
    appVersion: config.appVersion,
    environment: config.nodeEnv,
    apiBaseUrl: config.publicApiBaseUrl,
    ssoProviderName: config.ssoProviderName,
    ssoPortalHost: config.ssoPortalHost,
    ssoStudentDomain: config.ssoStudentDomain,
    ssoStaffDomain: config.ssoStaffDomain,
    showDemoAccounts: config.showDemoAccounts,
    maxBodyBytes: config.maxBodyBytes,
  });
}

let cachedDefaultConfig = null;
function getDefaultConfig() {
  if (!cachedDefaultConfig) {
    cachedDefaultConfig = loadConfig();
  }
  return cachedDefaultConfig;
}

module.exports = {
  ROOT_DIR,
  DEFAULT_ENV_FILE,
  DEFAULT_DATA_FILE,
  parseEnvContent,
  readEnvFile,
  loadConfig,
  getPublicFrontendConfig,
  getDefaultConfig,
};
