// Halaman Manage Barang (frontend/manage-barang.html)
(function () {
  const {
    authState,
    httpRequest,
    escapeHtml,
    formatDateIndo,
    showAlert,
    renderItemThumbnail,
    renderItemStatusBadge,
    openModal,
    closeModal,
    openConfirmModal,
    requireAuth,
    initAppShell,
  } = window.LFCommon;

  const state = {
    allItems: [],
    filters: {
      search: '',
      status: 'Semua',
    },
  };

  async function loadItems() {
    const res = await httpRequest('GET', '/api/items');
    state.allItems = res.data || [];
    renderManageTable();
  }

  function renderManageTable() {
    const tbody = document.getElementById('manageTableBody');
    const meta = document.getElementById('manageCountMeta');
    const q = state.filters.search.trim().toLowerCase();
    const statusFilter = state.filters.status;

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
      .map((item) => {
        const isOwner = Boolean(authState.user && item.createdByUserId === authState.user.id);
        const authorLabel = item.pelapor ? ` • Pelapor: ${escapeHtml(item.pelapor.nama)}` : '';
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
                <div class="cell-sub">ID: ${escapeHtml(item.id)} • ${escapeHtml(item.kategori)}${authorLabel}</div>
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
              <a class="btn btn-sm btn-secondary" href="./edit-post.html?id=${encodeURIComponent(
                item.id
              )}&from=manage" style="text-decoration:none;">Edit Post</a>
              <button class="btn btn-sm btn-primary" data-action="change-status" data-id="${escapeHtml(
                item.id
              )}" type="button">Ubah Status</button>
              <button class="btn btn-sm btn-danger" data-action="delete-from-list" data-id="${escapeHtml(
                item.id
              )}" type="button">Hapus Dari List</button>
            </div>
          </td>
        </tr>
      `;
      })
      .join('');
  }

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
        await loadItems();
      } catch (err) {
        closeModal();
        showAlert(err.message, 'error');
      }
    });
  }

  document.getElementById('manageSearch').addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    renderManageTable();
  });

  document.getElementById('manageStatusFilter').addEventListener('change', (e) => {
    state.filters.status = e.target.value;
    renderManageTable();
  });

  document.querySelector('.main-content').addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;

    const action = actionBtn.getAttribute('data-action');
    const id = actionBtn.getAttribute('data-id');
    const item = state.allItems.find((i) => i.id === id);
    if (!item) return;

    if (action === 'change-status') {
      openChangeStatusModal(item);
    } else if (action === 'delete-from-list') {
      openConfirmModal({
        title: `Hapus Dari List (${item.id})`,
        message: `Konfirmasi penghapusan barang '${item.namaBarang}' dari list barang?`,
        confirmLabel: 'Konfirmasi',
        onConfirm: async () => {
          const res = await httpRequest('DELETE', `/api/items/${encodeURIComponent(item.id)}`);
          showAlert(res.message, 'success');
          await loadItems();
        },
      });
    }
  });

  // Bootstrapping Halaman Manage Barang (Khusus Administrator)
  (async function init() {
    initAppShell();
    try {
      const session = await requireAuth({ requireAdmin: true });
      if (!session) return;
      await loadItems();
    } catch (err) {
      showAlert(
        `${err.message}. Pastikan back-end HTTP server berjalan (npm start).`,
        'error'
      );
    }
  })();
})();
