// Konfigurasi base URL back-end untuk komunikasi HTTP protocol
const API_BASE =
  window.location.protocol === 'file:' ||
  (window.location.port && window.location.port !== '3000')
    ? 'http://127.0.0.1:3000'
    : window.location.origin;

const PAGE_TITLES = {
  dashboard: 'Dashboard',
  'add-item': 'Tambah Barang',
  'manage-items': 'Manage Barang',
  users: 'Profil Pengguna',
};

const state = {
  activeView: 'dashboard',
  activeUserId: localStorage.getItem('lf_telu_active_user_id') || 'USR-001',
  summary: {
    totalBarangTemuan: 0,
    tersedia: 0,
    menungguVerifikasi: 0,
    barangDikembalikan: 0,
    totalKlaim: 0,
  },
  allItems: [],
  items: [],
  itemsTotalCount: 0,
  claims: [],
  users: [],
  addItemPhotoDataUrl: '',
  filters: {
    search: '',
    kategori: 'Semua',
    status: 'Semua',
    manageSearch: '',
    manageStatus: 'Semua',
    userSearch: '',
  },
};

// =========================================================================
// HTTP Client (Menggunakan Fetch API di atas HTTP Protocol)
// =========================================================================
async function httpRequest(method, path, body = null) {
  const url = `${API_BASE}${path}`;
  const options = {
    method,
    headers: {
      Accept: 'application/json',
    },
  };

  if (body !== null) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  let payload = {};
  try {
    response = await fetch(url, options);
    const text = await response.text();
    payload = text ? JSON.parse(text) : {};
  } catch (networkErr) {
    updateConnectionBadge(false);
    throw new Error(`Koneksi HTTP gagal ke ${url}: ${networkErr.message}`);
  }

  updateConnectionBadge(true);

  if (!response.ok) {
    const err = new Error(payload.error || `HTTP ${response.status}`);
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

function updateConnectionBadge(online) {
  const badge = document.getElementById('apiConnectionBadge');
  if (!badge) return;
  badge.title = online ? 'HTTP API Terhubung' : 'HTTP API Terputus';
  badge.innerHTML = online
    ? '<span class="dot online"></span>'
    : '<span class="dot offline"></span>';
}

// =========================================================================
// Utilities
// =========================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDateIndo(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function showAlert(message, type = 'success') {
  const container = document.getElementById('alertContainer');
  const el = document.createElement('div');
  el.className = `alert alert-${type}`;
  el.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button type="button" class="alert-close" aria-label="Tutup">&times;</button>
  `;
  el.querySelector('.alert-close').addEventListener('click', () => el.remove());
  container.prepend(el);

  setTimeout(() => {
    if (el.isConnected) el.remove();
  }, 6000);
}

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      // Resize gambar besar via canvas agar tetap ringan dikirim lewat HTTP JSON
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width <= maxDim && height <= maxDim) {
          resolve(result);
          return;
        }
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function renderItemThumbnail(item) {
  if (item.foto) {
    return `<img src="${escapeHtml(item.foto)}" alt="${escapeHtml(item.namaBarang)}" class="item-thumb" />`;
  }
  return `
    <div class="item-thumb-placeholder" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
    </div>
  `;
}

function getActiveUser() {
  return state.users.find((u) => u.id === state.activeUserId) || state.users[0] || null;
}

function setActiveUser(userId) {
  state.activeUserId = userId;
  localStorage.setItem('lf_telu_active_user_id', userId);
  renderActiveUserPill();
}

function switchView(viewName) {
  state.activeView = viewName;

  document.querySelectorAll('.sidebar-icon-btn').forEach((el) => {
    el.classList.toggle('active', el.getAttribute('data-view') === viewName);
  });

  document.querySelectorAll('.view-section').forEach((sec) => sec.classList.remove('active'));
  const targetSection = document.getElementById(`view-${viewName}`);
  if (targetSection) targetSection.classList.add('active');

  const titleEl = document.getElementById('topbarPageTitle');
  if (titleEl) {
    titleEl.textContent = PAGE_TITLES[viewName] || 'Dashboard';
  }
}

// =========================================================================
// Data Loading via HTTP Endpoints
// =========================================================================
async function loadDashboardData() {
  const res = await httpRequest('GET', '/api/dashboard');
  const data = res.data || {};
  state.summary = data.summary || state.summary;
  state.allItems = data.items || [];
  state.claims = data.claims || [];
  state.users = data.users || [];

  if (!state.users.some((u) => u.id === state.activeUserId) && state.users.length > 0) {
    state.activeUserId = state.users[0].id;
    localStorage.setItem('lf_telu_active_user_id', state.activeUserId);
  }

  await fetchFilteredItems();
  renderAll();
}

async function fetchFilteredItems() {
  const params = new URLSearchParams();
  if (state.filters.search.trim()) params.set('search', state.filters.search.trim());
  if (state.filters.kategori !== 'Semua') params.set('kategori', state.filters.kategori);
  if (state.filters.status !== 'Semua') params.set('status', state.filters.status);

  const query = params.toString();
  const path = query ? `/api/items?${query}` : '/api/items';
  const res = await httpRequest('GET', path);
  state.items = res.data || [];
  state.itemsTotalCount = res.total ?? state.items.length;
}

// =========================================================================
// Rendering
// =========================================================================
function renderAll() {
  renderActiveUserPill();
  renderKpis();
  renderCatalogTable();
  renderClaimsTable();
  renderManageTable();
  renderUsersTable();
}

function renderActiveUserPill() {
  const user = getActiveUser();
  const label = document.getElementById('activeUserLabel');
  if (!user) {
    label.textContent = 'GUEST';
    return;
  }
  const role = (user.peran || 'Mahasiswa').toUpperCase();
  label.textContent = `${user.nama} ▸ ${role}`;
}

function renderKpis() {
  document.getElementById('kpiTotal').textContent = state.summary.totalBarangTemuan;
  document.getElementById('kpiAvailable').textContent = state.summary.tersedia;
  document.getElementById('kpiPending').textContent = state.summary.menungguVerifikasi;
  document.getElementById('kpiReturned').textContent = state.summary.barangDikembalikan;
}

function renderItemStatusBadge(status) {
  if (status === 'Barang Dikembalikan') {
    return '<span class="status-badge status-returned">✓ Barang Dikembalikan</span>';
  }
  return '<span class="status-badge status-available">• Tersedia</span>';
}

function renderCatalogTable() {
  const tbody = document.getElementById('catalogTableBody');
  const meta = document.getElementById('catalogCountMeta');
  const total = state.itemsTotalCount ?? state.summary.totalBarangTemuan;
  meta.textContent = `Menampilkan ${state.items.length} dari ${total} barang`;

  if (state.items.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="empty-row">Tidak ada barang yang sesuai dengan pencarian/filter.</td></tr>';
    return;
  }

  tbody.innerHTML = state.items
    .map((item) => {
      const isReturned = item.status === 'Barang Dikembalikan';
      const actionBtn = isReturned
        ? '<button class="btn btn-sm btn-disabled" type="button" disabled>Sudah Diklaim</button>'
        : `<button class="btn btn-sm btn-primary" data-action="claim-item" data-id="${escapeHtml(
            item.id
          )}" type="button">Ajukan Kepemilikan</button>`;

      return `
        <tr>
          <td>
            <div class="item-thumb-row">
              ${renderItemThumbnail(item)}
              <div>
                <div class="cell-primary">${escapeHtml(item.namaBarang)}</div>
                <div class="cell-sub">ID: ${escapeHtml(item.id)}</div>
              </div>
            </div>
          </td>
          <td><span class="category-badge">${escapeHtml(item.kategori)}</span></td>
          <td>${escapeHtml(item.lokasiDitemukan)}</td>
          <td>${escapeHtml(formatDateIndo(item.tanggalDitemukan))}</td>
          <td>${renderItemStatusBadge(item.status)}</td>
          <td class="col-actions">${actionBtn}</td>
        </tr>
      `;
    })
    .join('');
}

function renderClaimStatusBadge(status) {
  if (status === 'Barang Dikembalikan') {
    return '<span class="status-badge status-returned">✓ Barang Dikembalikan</span>';
  }
  if (status === 'Dibatalkan') {
    return '<span class="status-badge status-cancelled">✕ Dibatalkan</span>';
  }
  return '<span class="status-badge status-pending">Menunggu Verifikasi</span>';
}

function renderClaimsTable() {
  const tbody = document.getElementById('claimsTableBody');
  const meta = document.getElementById('claimsCountMeta');
  meta.textContent = `Total Klaim: ${state.claims.length}`;

  if (state.claims.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-row">Belum ada pengajuan kepemilikan.</td></tr>';
    return;
  }

  tbody.innerHTML = state.claims
    .map((claim) => {
      const actions =
        claim.status === 'Menunggu Verifikasi'
          ? `
            <div class="action-group">
              <button class="btn btn-sm btn-primary" data-action="verify-claim" data-id="${escapeHtml(
                claim.id
              )}" type="button">Verifikasi Klaim</button>
              <button class="btn-icon" data-action="edit-claim" data-id="${escapeHtml(
                claim.id
              )}" type="button" title="Perbarui klaim">✎</button>
              <button class="btn btn-sm btn-secondary" data-action="cancel-claim" data-id="${escapeHtml(
                claim.id
              )}" type="button">Batalkan Klaim</button>
            </div>
          `
          : claim.status === 'Barang Dikembalikan'
          ? '<span class="verified-label">Terverifikasi Otomatis</span>'
          : '<span class="cell-sub-sans">Dibatalkan</span>';

      return `
        <tr>
          <td><span class="cell-primary item-code">${escapeHtml(claim.id)}</span></td>
          <td>
            <div class="cell-primary">${escapeHtml(claim.pengklaim.nama)}</div>
            <div class="cell-sub">NIM/NIP: ${escapeHtml(claim.pengklaim.nimNip)} • Telp: ${escapeHtml(
        claim.pengklaim.kontak
      )}</div>
          </td>
          <td>
            <div class="cell-primary">${escapeHtml(claim.barang.namaBarang)}</div>
            <div class="cell-sub-sans">Lokasi: ${escapeHtml(claim.barang.lokasiDitemukan)}</div>
          </td>
          <td>${renderClaimStatusBadge(claim.status)}</td>
          <td class="col-actions">${actions}</td>
        </tr>
      `;
    })
    .join('');
}

function renderManageTable() {
  const tbody = document.getElementById('manageTableBody');
  const meta = document.getElementById('manageCountMeta');
  const q = state.filters.manageSearch.trim().toLowerCase();
  const statusFilter = state.filters.manageStatus;

  const filtered = state.allItems.filter((item) => {
    if (statusFilter !== 'Semua' && item.status !== statusFilter) return false;
    if (!q) return true;
    const hay = `${item.id} ${item.namaBarang} ${item.lokasiDitemukan} ${item.deskripsi || ''}`.toLowerCase();
    return hay.includes(q);
  });

  meta.textContent = `Menampilkan ${filtered.length} dari ${state.allItems.length} barang`;

  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="empty-row">Tidak ada barang ditemukan di Manage Barang.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map(
      (item) => `
      <tr>
        <td>
          <div class="item-thumb-row">
            ${renderItemThumbnail(item)}
            <div>
              <div class="cell-primary">${escapeHtml(item.namaBarang)}</div>
              <div class="cell-sub">ID: ${escapeHtml(item.id)} • ${escapeHtml(item.kategori)}</div>
            </div>
          </div>
        </td>
        <td>
          <div class="cell-sub-sans">${escapeHtml(item.deskripsi || '-')}</div>
          <div class="cell-sub-sans" style="color: var(--text-muted);">Lokasi: ${escapeHtml(
            item.lokasiDitemukan
          )}</div>
        </td>
        <td>${escapeHtml(formatDateIndo(item.tanggalDitemukan))}</td>
        <td>${renderItemStatusBadge(item.status)}</td>
        <td class="col-actions">
          <div class="action-group">
            <button class="btn btn-sm btn-primary" data-action="change-status" data-id="${escapeHtml(
              item.id
            )}" type="button">Ubah Status</button>
            <button class="btn btn-sm btn-danger" data-action="delete-from-list" data-id="${escapeHtml(
              item.id
            )}" type="button">Hapus Dari List</button>
          </div>
        </td>
      </tr>
    `
    )
    .join('');
}

function renderUsersTable() {
  const tbody = document.getElementById('usersTableBody');
  const q = state.filters.userSearch.trim().toLowerCase();
  const filtered = state.users.filter((u) => {
    if (!q) return true;
    return (
      u.nama.toLowerCase().includes(q) ||
      u.nimNip.toLowerCase().includes(q) ||
      u.kontak.toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="empty-row">Tidak ada data pengguna yang cocok.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((user) => {
      const isActive = user.id === state.activeUserId;
      return `
        <tr>
          <td><span class="cell-sub">${escapeHtml(user.id)}</span></td>
          <td><span class="item-code">${escapeHtml(user.nimNip)}</span></td>
          <td>
            <div class="cell-primary">${escapeHtml(user.nama)}</div>
            ${isActive ? '<div class="pending-note" style="color:#15803d;">● Akun Aktif</div>' : ''}
          </td>
          <td><span class="category-badge">${escapeHtml(user.peran || 'Mahasiswa')}</span></td>
          <td>${escapeHtml(user.kontak)}</td>
          <td class="col-actions">
            <div class="action-group">
              ${
                isActive
                  ? '<button class="btn btn-sm btn-disabled" type="button" disabled>Sedang Aktif</button>'
                  : `<button class="btn btn-sm btn-secondary" data-action="activate-user" data-id="${escapeHtml(
                      user.id
                    )}" type="button">Gunakan Akun</button>`
              }
              <button class="btn-icon" data-action="edit-user" data-id="${escapeHtml(
                user.id
              )}" type="button" title="Perbarui profil">✎</button>
              <button class="btn-icon delete" data-action="delete-user" data-id="${escapeHtml(
                user.id
              )}" type="button" title="Hapus pengguna">🗑</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// =========================================================================
// Modal Helpers & Forms
// =========================================================================
const modalBackdrop = document.getElementById('modalBackdrop');
const modalTitle = document.getElementById('modalTitle');
const modalBody = document.getElementById('modalBody');

function openModal(title, htmlContent) {
  modalTitle.textContent = title;
  modalBody.innerHTML = htmlContent;
  modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  modalBody.innerHTML = '';
}

document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});

// Flow 1: Modal Ajukan Kepemilikan (bukti kepemilikan opsional + deskripsi -> Ajukan)
function openClaimModal({ item = null, existingClaim = null } = {}) {
  const isEdit = Boolean(existingClaim);
  const activeUser = getActiveUser();

  if (!isEdit && state.users.length === 0) {
    showAlert('Belum ada pengguna terdaftar. Silakan daftarkan akun terlebih dahulu.', 'error');
    return;
  }

  const targetItem = item || (existingClaim ? state.allItems.find((i) => i.id === existingClaim.itemId) : null);

  openModal(
    isEdit ? `Perbarui Klaim (${existingClaim.id})` : 'Ajukan Kepemilikan Barang',
    `
      <form id="claimForm" class="form-grid">
        <div class="info-box">
          <strong>Barang:</strong> ${escapeHtml(targetItem?.namaBarang || existingClaim?.barang?.namaBarang || '-')}
          <span class="item-code">(${escapeHtml(targetItem?.id || existingClaim?.itemId || '-')})</span>
        </div>

        <div class="form-field">
          <label for="cUserId">Pengklaim Terdaftar (NIM/NIP) *</label>
          <select class="form-control" id="cUserId" required>
            ${state.users
              .map((u) => {
                const selected = isEdit ? existingClaim.userId === u.id : activeUser?.id === u.id;
                return `<option value="${escapeHtml(u.id)}" ${selected ? 'selected' : ''}>${escapeHtml(
                  u.nama
                )} (${escapeHtml(u.nimNip)} - ${escapeHtml(u.peran || 'Mahasiswa')})</option>`;
              })
              .join('')}
          </select>
        </div>

        ${
          !isEdit
            ? `
            <div class="form-field">
              <label for="cBuktiFile">Bukti Kepemilikan (Opsional — foto/dokumen pendukung)</label>
              <input class="form-control" id="cBuktiFile" type="file" accept="image/*" />
            </div>
          `
            : ''
        }

        <div class="form-field">
          <label for="cKeterangan">Deskripsi Kepemilikan *</label>
          <textarea class="form-control" id="cKeterangan" required placeholder="Jelaskan ciri khusus barang, isi, wallpaper, atau bukti kepemilikan...">${escapeHtml(
            existingClaim?.keteranganKlaim || ''
          )}</textarea>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="btnCancelModal">Batal</button>
          <button type="submit" class="btn btn-primary">${
            isEdit ? 'Simpan Perubahan' : 'Ajukan'
          }</button>
        </div>
      </form>
    `
  );

  document.getElementById('btnCancelModal').addEventListener('click', closeModal);
  document.getElementById('claimForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = document.getElementById('cUserId').value;
    const keteranganKlaim = document.getElementById('cKeterangan').value.trim();

    try {
      let res;
      if (isEdit) {
        res = await httpRequest('PUT', `/api/claims/${encodeURIComponent(existingClaim.id)}`, {
          userId,
          keteranganKlaim,
        });
      } else {
        const buktiInput = document.getElementById('cBuktiFile');
        const buktiFile = buktiInput?.files?.[0];
        const buktiKepemilikan = buktiFile ? await readImageAsDataUrl(buktiFile) : '';
        res = await httpRequest('POST', '/api/claims', {
          userId,
          itemId: targetItem.id,
          buktiKepemilikan,
          keteranganKlaim,
        });
      }
      closeModal();
      showAlert(res.message || 'Pengajuan kepemilikan berhasil dikirim.', 'success');
      await loadDashboardData();
    } catch (err) {
      closeModal();
      showAlert(err.message, 'error');
    }
  });
}

// Flow 3: Modal Ubah Status Barang (Administrator -> Ubah Status -> Konfirmasi)
function openChangeStatusModal(item) {
  openModal(
    `Ubah Status Barang (${item.id})`,
    `
      <form id="changeStatusForm" class="form-grid">
        <div class="info-box">
          <div><strong>Barang:</strong> ${escapeHtml(item.namaBarang)}</div>
          <div><strong>Status Saat Ini:</strong> ${escapeHtml(item.status)}</div>
        </div>
        <div class="form-field">
          <label for="mStatusSelect">Pilih Status Baru *</label>
          <select class="form-control" id="mStatusSelect" required>
            <option value="Tersedia" ${item.status === 'Tersedia' ? 'selected' : ''}>Tersedia (Belum Dikembalikan)</option>
            <option value="Barang Dikembalikan" ${item.status === 'Barang Dikembalikan' ? 'selected' : ''}>Barang Dikembalikan (Terkonfirmasi)</option>
          </select>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="btnCancelModal">Batal</button>
          <button type="submit" class="btn btn-primary">Konfirmasi</button>
        </div>
      </form>
    `
  );

  document.getElementById('btnCancelModal').addEventListener('click', closeModal);
  document.getElementById('changeStatusForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const newStatus = document.getElementById('mStatusSelect').value;
    try {
      const res = await httpRequest('PUT', `/api/items/${encodeURIComponent(item.id)}`, {
        status: newStatus,
      });
      closeModal();
      showAlert(res.message, 'success');
      await loadDashboardData();
    } catch (err) {
      closeModal();
      showAlert(err.message, 'error');
    }
  });
}

// Modal Verifikasi Kepemilikan Klaim (dari tabel Klaim di Dashboard)
function openVerifyModal(claim) {
  openModal(
    `Verifikasi Kepemilikan (${claim.id})`,
    `
      <form id="verifyForm" class="form-grid">
        <div class="info-box">
          <div><strong>Pengklaim:</strong> ${escapeHtml(claim.pengklaim.nama)} (NIM/NIP: ${escapeHtml(
      claim.pengklaim.nimNip
    )})</div>
          <div><strong>Kontak:</strong> ${escapeHtml(claim.pengklaim.kontak)}</div>
          <div><strong>Barang:</strong> ${escapeHtml(claim.barang.namaBarang)} (<span class="item-code">${escapeHtml(
      claim.barang.id
    )}</span>)</div>
          <div style="margin-top:6px;"><strong>Deskripsi Pengklaim:</strong> ${escapeHtml(
            claim.keteranganKlaim
          )}</div>
          ${
            claim.buktiKepemilikan
              ? `<div style="margin-top:8px;"><strong>Bukti Foto:</strong><br/><img src="${escapeHtml(
                  claim.buktiKepemilikan
                )}" alt="Bukti kepemilikan" class="photo-preview-img" style="margin-top:4px;" /></div>`
              : ''
          }
        </div>

        <div class="form-field">
          <label for="vNimConfirm">Konfirmasi NIM/NIP Pemilik Terdaftar *</label>
          <input class="form-control" id="vNimConfirm" required value="${escapeHtml(
            claim.pengklaim.nimNip
          )}" />
        </div>

        <div class="form-field">
          <label for="vCatatan">Catatan Verifikasi Petugas</label>
          <textarea class="form-control" id="vCatatan">Identitas NIM/NIP dan ciri fisik barang telah diperiksa dan dinyatakan sesuai.</textarea>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="btnCancelModal">Batal</button>
          <button type="submit" class="btn btn-primary">Konfirmasi &amp; Ubah Status</button>
        </div>
      </form>
    `
  );

  document.getElementById('btnCancelModal').addEventListener('click', closeModal);
  document.getElementById('verifyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await httpRequest(
        'POST',
        `/api/claims/${encodeURIComponent(claim.id)}/verify`,
        {
          nimNipPemilik: document.getElementById('vNimConfirm').value.trim(),
          catatanVerifikasi: document.getElementById('vCatatan').value.trim(),
        }
      );
      closeModal();
      showAlert(res.message, 'success');
      await loadDashboardData();
    } catch (err) {
      closeModal();
      showAlert(err.message, 'error');
    }
  });
}

// Modal Daftar / Edit Pengguna
function openUserModal(existingUser = null) {
  const isEdit = Boolean(existingUser);
  openModal(
    isEdit ? `Perbarui Profil Pengguna (${existingUser.id})` : 'Daftarkan Akun Mahasiswa / Staf',
    `
      <form id="userForm" class="form-grid">
        <div class="form-row-2">
          <div class="form-field">
            <label for="uNimNip">NIM / NIP *</label>
            <input class="form-control" id="uNimNip" required value="${escapeHtml(
              existingUser?.nimNip || ''
            )}" placeholder="Contoh: 1301220042" />
          </div>
          <div class="form-field">
            <label for="uPeran">Peran *</label>
            <select class="form-control" id="uPeran" required>
              <option value="Mahasiswa" ${
                existingUser?.peran !== 'Staf' ? 'selected' : ''
              }>Mahasiswa</option>
              <option value="Staf" ${existingUser?.peran === 'Staf' ? 'selected' : ''}>Staf</option>
            </select>
          </div>
        </div>
        <div class="form-field">
          <label for="uNama">Nama Lengkap *</label>
          <input class="form-control" id="uNama" required value="${escapeHtml(
            existingUser?.nama || ''
          )}" placeholder="Contoh: Budi Santoso" />
        </div>
        <div class="form-field">
          <label for="uKontak">Nomor Telepon / Kontak *</label>
          <input class="form-control" id="uKontak" required value="${escapeHtml(
            existingUser?.kontak || ''
          )}" placeholder="Contoh: 0812-3456-7890" />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="btnCancelModal">Batal</button>
          <button type="submit" class="btn btn-primary">${
            isEdit ? 'Simpan Perubahan' : 'Daftarkan Akun'
          }</button>
        </div>
      </form>
    `
  );

  document.getElementById('btnCancelModal').addEventListener('click', closeModal);
  document.getElementById('userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      nimNip: document.getElementById('uNimNip').value.trim(),
      peran: document.getElementById('uPeran').value,
      nama: document.getElementById('uNama').value.trim(),
      kontak: document.getElementById('uKontak').value.trim(),
    };

    try {
      const res = isEdit
        ? await httpRequest('PUT', `/api/users/${encodeURIComponent(existingUser.id)}`, payload)
        : await httpRequest('POST', '/api/users', payload);
      closeModal();
      if (!isEdit && res.data?.id) {
        setActiveUser(res.data.id);
      }
      showAlert(res.message, 'success');
      await loadDashboardData();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });
}

// Modal Ganti Akun / Login Mahasiswa & Staf
function openSwitchAccountModal() {
  openModal(
    'Pilih Akun Aktif / Login Tel-U',
    `
      <div class="form-grid">
        <div class="info-box">Pilih salah satu akun Mahasiswa/Staf terdaftar atau daftarkan akun baru.</div>
        <div class="account-list">
          ${state.users
            .map(
              (u) => `
              <button type="button" class="account-option ${
                u.id === state.activeUserId ? 'current' : ''
              }" data-pick-user="${escapeHtml(u.id)}">
                <div>
                  <div class="cell-primary">${escapeHtml(u.nama)}</div>
                  <div class="cell-sub">${escapeHtml(u.peran || 'Mahasiswa')} • NIM/NIP: ${escapeHtml(
                u.nimNip
              )} • ${escapeHtml(u.kontak)}</div>
                </div>
                <span class="category-badge">${
                  u.id === state.activeUserId ? 'Aktif' : 'Pilih'
                }</span>
              </button>
            `
            )
            .join('')}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="btnRegisterFromSwitch">+ Daftar Akun Baru</button>
          <button type="button" class="btn btn-primary" id="btnCloseSwitch">Tutup</button>
        </div>
      </div>
    `
  );

  modalBody.querySelectorAll('[data-pick-user]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.getAttribute('data-pick-user');
      setActiveUser(uid);
      const user = getActiveUser();
      closeModal();
      showAlert(`Login aktif berganti ke ${user.nama} (${user.nimNip}).`, 'info');
      renderAll();
    });
  });

  document.getElementById('btnRegisterFromSwitch').addEventListener('click', () => {
    openUserModal(null);
  });
  document.getElementById('btnCloseSwitch').addEventListener('click', closeModal);
}

// Modal Konfirmasi (Hapus Dari List / Batalkan Klaim / Hapus Pengguna)
function openConfirmModal({ title, message, confirmLabel, onConfirm }) {
  openModal(
    title,
    `
      <div class="form-grid">
        <p style="margin:0;color:var(--text-primary);">${escapeHtml(message)}</p>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="btnCancelModal">Batal</button>
          <button type="button" class="btn btn-danger" id="btnConfirmAction">${escapeHtml(
            confirmLabel
          )}</button>
        </div>
      </div>
    `
  );

  document.getElementById('btnCancelModal').addEventListener('click', closeModal);
  document.getElementById('btnConfirmAction').addEventListener('click', async () => {
    try {
      await onConfirm();
      closeModal();
    } catch (err) {
      closeModal();
      showAlert(err.message, 'error');
    }
  });
}

// =========================================================================
// Event Listeners
// =========================================================================
// Toggle sidebar labels via hamburger
document.getElementById('btnHamburger').addEventListener('click', () => {
  document.getElementById('appShell').classList.toggle('sidebar-expanded');
});

// Bar Navigasi
document.getElementById('navMenu').addEventListener('click', (e) => {
  const btn = e.target.closest('.sidebar-icon-btn');
  if (!btn) return;
  const view = btn.getAttribute('data-view');
  if (view) switchView(view);
});

document.getElementById('btnGoToAddItem').addEventListener('click', () => switchView('add-item'));
document.getElementById('btnCancelAddItem').addEventListener('click', () => switchView('dashboard'));
document.getElementById('btnAddUser').addEventListener('click', () => openUserModal(null));
document.getElementById('activeUserPill').addEventListener('click', openSwitchAccountModal);
document.getElementById('btnSwitchAccount').addEventListener('click', openSwitchAccountModal);

// Flow 2: Page Tambah Barang (judul + foto + deskripsi -> Ajukan)
document.getElementById('addItemPhoto').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  const previewWrap = document.getElementById('addItemPhotoPreviewWrap');
  const previewImg = document.getElementById('addItemPhotoPreview');
  if (!file) {
    state.addItemPhotoDataUrl = '';
    previewWrap.classList.add('hidden');
    previewImg.src = '';
    return;
  }
  try {
    const dataUrl = await readImageAsDataUrl(file);
    state.addItemPhotoDataUrl = dataUrl;
    previewImg.src = dataUrl;
    previewWrap.classList.remove('hidden');
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('btnClearAddPhoto').addEventListener('click', () => {
  state.addItemPhotoDataUrl = '';
  document.getElementById('addItemPhoto').value = '';
  document.getElementById('addItemPhotoPreview').src = '';
  document.getElementById('addItemPhotoPreviewWrap').classList.add('hidden');
});

document.getElementById('addItemPageForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    namaBarang: document.getElementById('addItemTitle').value.trim(),
    kategori: document.getElementById('addItemCategory').value,
    lokasiDitemukan:
      document.getElementById('addItemLocation').value.trim() || 'Kampus Telkom University',
    deskripsi: document.getElementById('addItemDescription').value.trim(),
    foto: state.addItemPhotoDataUrl,
  };

  try {
    const res = await httpRequest('POST', '/api/items', payload);
    e.target.reset();
    state.addItemPhotoDataUrl = '';
    document.getElementById('addItemPhotoPreview').src = '';
    document.getElementById('addItemPhotoPreviewWrap').classList.add('hidden');
    showAlert(res.message || 'Barang berhasil ditambahkan ke list.', 'success');
    await loadDashboardData();
    switchView('dashboard');
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Filter & Search pada Dashboard
let searchDebounce = null;
document.getElementById('filterSearch').addEventListener('input', (e) => {
  state.filters.search = e.target.value;
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(async () => {
    try {
      await fetchFilteredItems();
      renderCatalogTable();
    } catch (err) {
      showAlert(err.message, 'error');
    }
  }, 200);
});

document.getElementById('filterCategory').addEventListener('change', async (e) => {
  state.filters.kategori = e.target.value;
  try {
    await fetchFilteredItems();
    renderCatalogTable();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

document.getElementById('filterStatus').addEventListener('change', async (e) => {
  state.filters.status = e.target.value;
  try {
    await fetchFilteredItems();
    renderCatalogTable();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

// Filter & Search pada Manage Barang
document.getElementById('manageSearch').addEventListener('input', (e) => {
  state.filters.manageSearch = e.target.value;
  renderManageTable();
});

document.getElementById('manageStatusFilter').addEventListener('change', (e) => {
  state.filters.manageStatus = e.target.value;
  renderManageTable();
});

document.getElementById('userSearchInput').addEventListener('input', (e) => {
  state.filters.userSearch = e.target.value;
  renderUsersTable();
});

// Delegated Action Clicks on Tables
document.querySelector('.main-content').addEventListener('click', (e) => {
  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;

  const action = actionBtn.getAttribute('data-action');
  const id = actionBtn.getAttribute('data-id');

  if (action === 'claim-item') {
    const item = state.allItems.find((i) => i.id === id);
    if (item) openClaimModal({ item });
  } else if (action === 'change-status') {
    const item = state.allItems.find((i) => i.id === id);
    if (item) openChangeStatusModal(item);
  } else if (action === 'delete-from-list') {
    const item = state.allItems.find((i) => i.id === id);
    if (!item) return;
    openConfirmModal({
      title: `Hapus Dari List (${item.id})`,
      message: `Konfirmasi penghapusan barang '${item.namaBarang}' dari list barang?`,
      confirmLabel: 'Konfirmasi',
      onConfirm: async () => {
        const res = await httpRequest('DELETE', `/api/items/${encodeURIComponent(item.id)}`);
        showAlert(res.message, 'success');
        await loadDashboardData();
      },
    });
  } else if (action === 'verify-claim') {
    const claim = state.claims.find((c) => c.id === id);
    if (claim) openVerifyModal(claim);
  } else if (action === 'edit-claim') {
    const claim = state.claims.find((c) => c.id === id);
    if (claim) openClaimModal({ existingClaim: claim });
  } else if (action === 'cancel-claim') {
    const claim = state.claims.find((c) => c.id === id);
    if (!claim) return;
    openConfirmModal({
      title: `Batalkan Klaim (${claim.id})`,
      message: `Batalkan pengajuan klaim '${claim.id}' atas nama ${claim.pengklaim.nama} untuk barang '${claim.barang.namaBarang}'?`,
      confirmLabel: 'Batalkan Klaim',
      onConfirm: async () => {
        const res = await httpRequest('DELETE', `/api/claims/${encodeURIComponent(claim.id)}`);
        showAlert(res.message, 'info');
        await loadDashboardData();
      },
    });
  } else if (action === 'activate-user') {
    setActiveUser(id);
    const u = getActiveUser();
    showAlert(`Akun aktif diganti menjadi ${u.nama} (${u.nimNip}).`, 'info');
    renderAll();
  } else if (action === 'edit-user') {
    const user = state.users.find((u) => u.id === id);
    if (user) openUserModal(user);
  } else if (action === 'delete-user') {
    const user = state.users.find((u) => u.id === id);
    if (!user) return;
    openConfirmModal({
      title: `Hapus Pengguna (${user.id})`,
      message: `Yakin ingin menghapus akun '${user.nama}' (NIM/NIP: ${user.nimNip})?`,
      confirmLabel: 'Hapus Pengguna',
      onConfirm: async () => {
        const res = await httpRequest('DELETE', `/api/users/${encodeURIComponent(user.id)}`);
        showAlert(res.message, 'info');
        await loadDashboardData();
      },
    });
  }
});

// Bootstrapping aplikasi
(async function init() {
  try {
    await loadDashboardData();
  } catch (err) {
    showAlert(
      `${err.message}. Pastikan back-end HTTP server berjalan (npm start).`,
      'error'
    );
  }
})();
