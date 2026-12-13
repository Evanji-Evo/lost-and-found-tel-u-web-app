#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { ROOT_DIR, DEFAULT_ENV_FILE, loadConfig, getPublicFrontendConfig } = require('../backend/config');

const action = process.argv[2] || 'check';
const exampleFile = path.join(ROOT_DIR, '.env.example');

if (action === 'init') {
  if (fs.existsSync(DEFAULT_ENV_FILE)) {
    console.log(`.env sudah ada di ${DEFAULT_ENV_FILE} (tidak ditimpa).`);
    process.exit(0);
  }
  fs.copyFileSync(exampleFile, DEFAULT_ENV_FILE);
  console.log(`File konfigurasi lokal berhasil dibuat dari .env.example -> ${DEFAULT_ENV_FILE}`);
  process.exit(0);
}

if (action === 'check') {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 20 || (major === 20 && minor < 12)) {
    console.error(`Node.js >= 20.12.0 diperlukan (terdeteksi v${process.versions.node}).`);
    process.exit(1);
  }

  const requiredFiles = [
    'package.json',
    'package-lock.json',
    'backend/package.json',
    'frontend/package.json',
    '.env.example',
    '.gitignore',
  ];

  for (const rel of requiredFiles) {
    const abs = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(abs)) {
      console.error(`File wajib Twelve-Factor tidak ditemukan: ${rel}`);
      process.exit(1);
    }
  }

  const config = loadConfig();
  const publicConfig = getPublicFrontendConfig(config);
  console.log('Twelve-Factor Configuration Check: OK');
  console.log(
    JSON.stringify(
      {
        nodeVersion: process.versions.node,
        envFileLoaded: fs.existsSync(DEFAULT_ENV_FILE),
        host: config.host,
        port: config.port,
        dataFile: path.relative(ROOT_DIR, config.dataFile),
        corsAllowedOrigins: config.corsAllowedOrigins.raw,
        sessionCookieName: config.sessionCookieName,
        sessionCookieSecure: config.sessionCookieSecure,
        sessionTtlHours: config.sessionTtlHours,
        sessionRememberDays: config.sessionRememberDays,
        logLevel: config.logLevel,
        publicFrontendConfig: publicConfig,
      },
      null,
      2
    )
  );
  process.exit(0);
}

console.error(`Perintah tidak dikenal: '${action}'. Gunakan 'init' atau 'check'.`);
process.exit(1);
