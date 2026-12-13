const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_DATA_FILE, getDefaultConfig } = require('./config');
const {
  normalizePrivilege,
  hashPassword,
  buildDefaultSsoEmail,
  extractSsoUsername,
} = require('./authUtils');

/**
 * Initial seed data matching the Telkom University Lost & Found dashboard specification.
 * Uses dictionary/map structures keyed by entity ID and serialized to JSON.
 */
function createSeedState(config = getDefaultConfig()) {
  const seedPassword = config.defaultSeedPassword;
  const studentDomain = config.ssoStudentDomain;
  const staffDomain = config.ssoStaffDomain;

  return {
    counters: {
      user: 3,
      item: 4,
      claim: 101,
    },
    sessions: {},
    users: {
      'USR-001': {
        id: 'USR-001',
        nimNip: '1301220042',
        nama: 'Budi Santoso',
        peran: 'Mahasiswa',
        privilege: 'user',
        kontak: '0812-3456-7890',
        ssoEmail: `budisantoso@${studentDomain}`,
        ssoUsername: 'budisantoso',
        passwordHash: hashPassword(seedPassword),
        createdAt: '2026-11-18T08:00:00.000Z',
        updatedAt: '2026-11-18T08:00:00.000Z',
      },
      'USR-002': {
        id: 'USR-002',
        nimNip: '1301223108',
        nama: 'Siti Rahma',
        peran: 'Mahasiswa',
        privilege: 'user',
        kontak: '0857-9910-2231',
        ssoEmail: `sitirahma@${studentDomain}`,
        ssoUsername: 'sitirahma',
        passwordHash: hashPassword(seedPassword),
        createdAt: '2026-11-19T09:15:00.000Z',
        updatedAt: '2026-11-19T09:15:00.000Z',
      },
      'USR-003': {
        id: 'USR-003',
        nimNip: '1102210089',
        nama: 'Rizky Hidayat',
        peran: 'Staf',
        privilege: 'administrator',
        kontak: '0821-4401-8890',
        ssoEmail: `rizkyhidayat@${staffDomain}`,
        ssoUsername: 'rizkyhidayat',
        passwordHash: hashPassword(seedPassword),
        createdAt: '2026-11-19T10:30:00.000Z',
        updatedAt: '2026-11-19T10:30:00.000Z',
      },
    },
    items: {
      'BRG-001': {
        id: 'BRG-001',
        namaBarang: 'Laptop ASUS Vivobook 14',
        kategori: 'Elektronik',
        lokasiDitemukan: 'Gedung TULT Lt. 3',
        tanggalDitemukan: '2026-11-20',
        deskripsi: 'Warna silver, terdapat stiker Tel-U di bagian pojok kanan penutup.',
        status: 'Tersedia',
        createdByUserId: 'USR-001',
        createdAt: '2026-11-20T10:00:00.000Z',
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
      'BRG-002': {
        id: 'BRG-002',
        namaBarang: 'KTM & Dompet Kulit Hitam',
        kategori: 'Dokumen/KTM',
        lokasiDitemukan: 'GKU',
        tanggalDitemukan: '2026-11-21',
        deskripsi: 'Dompet kulit hitam berisi KTM dan kartu e-money.',
        status: 'Tersedia',
        createdByUserId: 'USR-001',
        createdAt: '2026-11-21T11:20:00.000Z',
        updatedAt: '2026-11-21T11:20:00.000Z',
      },
      'BRG-003': {
        id: 'BRG-003',
        namaBarang: 'TWS Sony WF-1000XM4',
        kategori: 'Elektronik',
        lokasiDitemukan: 'Perpustakaan Open Library',
        tanggalDitemukan: '2026-11-22',
        deskripsi: 'Charging case warna hitam ditemukan di meja baca lantai 2.',
        status: 'Tersedia',
        createdByUserId: 'USR-002',
        createdAt: '2026-11-22T14:45:00.000Z',
        updatedAt: '2026-11-22T14:45:00.000Z',
      },
      'BRG-004': {
        id: 'BRG-004',
        namaBarang: 'Jam Tangan Casio Digital',
        kategori: 'Aksesoris',
        lokasiDitemukan: 'Pos Keamanan Gerbang 1',
        tanggalDitemukan: '2026-11-19',
        deskripsi: 'Tali resin hitam, layar digital berfungsi normal.',
        status: 'Barang Dikembalikan',
        createdByUserId: 'USR-003',
        createdAt: '2026-11-19T08:30:00.000Z',
        updatedAt: '2026-11-20T09:00:00.000Z',
      },
    },
    claims: {
      'KLM-101': {
        id: 'KLM-101',
        userId: 'USR-002',
        itemId: 'BRG-001',
        keteranganKlaim: 'Laptop ASUS Vivobook 14 warna silver dengan stiker Tel-U dan wallpaper gedung rektorat.',
        lokasiKehilangan: 'Ruang Kelas TULT Lt. 3',
        status: 'Menunggu Verifikasi',
        verifiedAt: null,
        catatanVerifikasi: null,
        createdAt: '2026-11-21T08:15:00.000Z',
        updatedAt: '2026-11-21T08:15:00.000Z',
      },
      'KLM-100': {
        id: 'KLM-100',
        userId: 'USR-003',
        itemId: 'BRG-004',
        keteranganKlaim: 'Jam tangan Casio F-91W tali hitam, ada goresan kecil di bagian pengait.',
        lokasiKehilangan: 'Parkiran Gerbang 1',
        status: 'Barang Dikembalikan',
        verifiedAt: '2026-11-20T09:00:00.000Z',
        catatanVerifikasi: 'Identitas NIP staf dan ciri barang terverifikasi sesuai.',
        createdAt: '2026-11-19T13:00:00.000Z',
        updatedAt: '2026-11-20T09:00:00.000Z',
      },
    },
  };
}

/**
 * Dictionary-backed JSON Store for Pengguna, Barang Hilang, and Barang Dikembalikan.
 */
class JsonStore {
  constructor(filePath = null, config = getDefaultConfig()) {
    this.config = config;
    this.filePath = filePath || config.dataFile || DEFAULT_DATA_FILE;
    this.state = this.load();
  }

  load() {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (!fs.existsSync(this.filePath)) {
      const seed = createSeedState(this.config);
      fs.writeFileSync(this.filePath, JSON.stringify(seed, null, 2), 'utf8');
      return seed;
    }

    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      const users = parsed.users || {};
      let migrated = false;

      for (const user of Object.values(users)) {
        if (!user.privilege) {
          user.privilege = normalizePrivilege(null, user.peran);
          migrated = true;
        }
        if (!user.ssoEmail) {
          user.ssoEmail = buildDefaultSsoEmail(user.nama, user.nimNip, user.peran, this.config);
          migrated = true;
        }
        if (!user.ssoUsername) {
          user.ssoUsername = extractSsoUsername(user.ssoEmail);
          migrated = true;
        }
        if (!user.passwordHash) {
          user.passwordHash = hashPassword(this.config.defaultSeedPassword);
          migrated = true;
        }
      }

      const items = parsed.items || {};
      const defaultItemOwners = {
        'BRG-001': 'USR-001',
        'BRG-002': 'USR-001',
        'BRG-003': 'USR-002',
        'BRG-004': 'USR-003',
      };
      for (const [itemId, item] of Object.entries(items)) {
        if (item && item.createdByUserId === undefined) {
          item.createdByUserId = defaultItemOwners[itemId] || null;
          migrated = true;
        }
      }

      const loadedState = {
        counters: parsed.counters || { user: 0, item: 0, claim: 99 },
        sessions: parsed.sessions || {},
        users,
        items,
        claims: parsed.claims || {},
      };

      if (migrated || !parsed.sessions) {
        fs.writeFileSync(this.filePath, JSON.stringify(loadedState, null, 2), 'utf8');
      }

      return loadedState;
    } catch {
      const seed = createSeedState(this.config);
      fs.writeFileSync(this.filePath, JSON.stringify(seed, null, 2), 'utf8');
      return seed;
    }
  }

  save() {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  resetToSeed() {
    this.state = createSeedState(this.config);
    this.save();
    return this.state;
  }

  nextId(kind) {
    this.state.counters[kind] = (this.state.counters[kind] || 0) + 1;
    const num = this.state.counters[kind];
    if (kind === 'user') return `USR-${String(num).padStart(3, '0')}`;
    if (kind === 'item') return `BRG-${String(num).padStart(3, '0')}`;
    if (kind === 'claim') return `KLM-${num}`;
    return `${kind.toUpperCase()}-${num}`;
  }
}

module.exports = {
  JsonStore,
  createSeedState,
  DEFAULT_DATA_FILE,
};
