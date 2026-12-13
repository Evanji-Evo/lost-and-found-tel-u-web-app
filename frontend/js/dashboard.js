// Halaman Dashboard (frontend/index.html)
(function () {
  const {
    authState,
    httpRequest,
    escapeHtml,
    formatDateIndo,
    showAlert,
    readImageAsDataUrl,
    renderItemThumbnail,
    renderItemStatusBadge,
    renderClaimStatusBadge,
    openModal,
    closeModal,
    openConfirmModal,
    requireAuth,
    initAppShell,
  } = window.LFCommon;

  const state = {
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
    filters: {
      search: '',
      kategori: 'Semua',
      status: 'Semua',
    },
  };

  async function loadDashboardData() {
    const res = await httpRequest('GET', '/api/dashboard');
    const data = res.data || {};
    state.summary = data.summary || state.summary;
    state.allItems = data.items || [];
    state.claims = data.claims || [];
    state.users = data.users || [];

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

  function renderAll() {
    renderKpis();
    renderCatalogTable();
    renderClaimsTable();
  }

  function renderKpis() {
    document.getElementById('kpiTotal').textContent = state.summary.totalBarangTemuan;
    document.getElementById('kpiAvailable').textContent = state.summary.tersedia;
    document.getElementById('kpiPending').textContent = state.summary.menungguVerifikasi;
    document.getElementById('kpiReturned').textContent = state.summary.barangDikembalikan;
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
        const isOwner = Boolean(authState.user && item.createdByUserId === authState.user.id);
        const editBtn = isOwner
          ? `<a class="btn btn-sm btn-secondary" href="./edit-post.html?id=${encodeURIComponent(
              item.id
            )}" style="text-decoration:none;">Edit Post</a>`
          : '';
        const claimBtn = isReturned
          ? '<button class="btn btn-sm btn-disabled" type="button" disabled>Sudah Diklaim</button>'
          : `<button class="btn btn-sm btn-primary" data-action="claim-item" data-id="${escapeHtml(
              item.id
            )}" type="button">Ajukan Kepemilikan</button>`;
        const authorSuffix = item.pelapor ? ` • Oleh: ${escapeHtml(item.pelapor.nama)}` : '';

        return `
          <tr>
            <td>
              <div class="item-thumb-row">
                ${renderItemThumbnail(item)}
                <div>
                  <div class="cell-primary">
                    ${escapeHtml(item.namaBarang)}
                    ${isOwner ? '<span class="own-post-badge">Post Anda</span>' : ''}
                  </div>
                  <div class="cell-sub">ID: ${escapeHtml(item.id)}${authorSuffix}</div>
                </div>
              </div>
            </td>
            <td><span class="category-badge">${escapeHtml(item.kategori)}</span></td>
            <td>${escapeHtml(item.lokasiDitemukan)}</td>
            <td>${escapeHtml(formatDateIndo(item.tanggalDitemukan))}</td>
            <td>${renderItemStatusBadge(item.status)}</td>
            <td class="col-actions"><div class="action-group">${editBtn}${claimBtn}</div></td>
          </tr>
        `;
      })
      .join('');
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

  function openClaimModal({ item = null, existingClaim = null } = {}) {
    const isEdit = Boolean(existingClaim);
    const activeUser = authState.user;

    if (!isEdit && state.users.length === 0) {
      showAlert('Belum ada pengguna terdaftar. Silakan daftarkan akun terlebih dahulu.', 'error');
      return;
    }

    const targetItem =
      item || (existingClaim ? state.allItems.find((i) => i.id === existingClaim.itemId) : null);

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

  // Event Listeners Filter & Search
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

  // Delegated Action Clicks
  document.querySelector('.main-content').addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;

    const action = actionBtn.getAttribute('data-action');
    const id = actionBtn.getAttribute('data-id');

    if (action === 'claim-item') {
      const item = state.allItems.find((i) => i.id === id);
      if (item) openClaimModal({ item });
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
    }
  });

  // Bootstrapping Halaman Dashboard
  (async function init() {
    initAppShell();
    try {
      const session = await requireAuth();
      if (!session) return;
      await loadDashboardData();
    } catch (err) {
      showAlert(
        `${err.message}. Pastikan back-end HTTP server berjalan (npm start).`,
        'error'
      );
    }
  })();
})();
