// Halaman Edit Post (frontend/edit-post.html)
(function () {
  const {
    authState,
    httpRequest,
    escapeHtml,
    formatDateIndo,
    showAlert,
    setFlashAlert,
    readImageAsDataUrl,
    renderItemThumbnail,
    renderItemStatusBadge,
    isAdmin,
    requireAuth,
    initAppShell,
  } = window.LFCommon;

  const state = {
    myPosts: [],
    selectedPostId: '',
    photoDataUrl: '',
    isAdminOverrideEdit: false,
  };

  function getFromManage() {
    const params = new URLSearchParams(window.location.search);
    return params.get('from') === 'manage' && isAdmin();
  }

  const myPostsListEl = document.getElementById('myPostsList');
  const myPostsCountMetaEl = document.getElementById('myPostsCountMeta');
  const editPostCardEl = document.getElementById('editPostCard');
  const editPostMetaEl = document.getElementById('editPostMeta');
  const editPostInfoBoxEl = document.getElementById('editPostInfoBox');

  const photoInput = document.getElementById('editItemPhoto');
  const previewWrap = document.getElementById('editItemPhotoPreviewWrap');
  const previewImg = document.getElementById('editItemPhotoPreview');

  function getRequestedPostId() {
    const params = new URLSearchParams(window.location.search);
    return (params.get('id') || '').trim();
  }

  function updatePhotoPreview(dataUrl) {
    state.photoDataUrl = dataUrl || '';
    if (state.photoDataUrl) {
      previewImg.src = state.photoDataUrl;
      previewWrap.classList.remove('hidden');
    } else {
      previewImg.src = '';
      previewWrap.classList.add('hidden');
    }
  }

  function renderMyPostsList() {
    const count = state.myPosts.length;
    myPostsCountMetaEl.textContent =
      count === 0
        ? 'Anda belum memiliki postingan barang'
        : `Anda memiliki ${count} postingan barang`;

    if (count === 0) {
      myPostsListEl.innerHTML = `
        <div class="my-posts-empty">
          <p>Anda belum membuat postingan barang temuan/hilang.</p>
          <a class="btn btn-primary btn-sm" href="./tambah-barang.html" style="text-decoration:none;">
            + Tambah Barang Sekarang
          </a>
        </div>
      `;
      return;
    }

    myPostsListEl.innerHTML = state.myPosts
      .map((item) => {
        const isSelected = item.id === state.selectedPostId;
        return `
          <button
            type="button"
            class="my-post-item ${isSelected ? 'selected' : ''}"
            data-select-post="${escapeHtml(item.id)}"
          >
            <div class="item-thumb-row">
              ${renderItemThumbnail(item)}
              <div class="my-post-text">
                <div class="cell-primary">${escapeHtml(item.namaBarang)}</div>
                <div class="cell-sub">
                  ${escapeHtml(item.id)} • ${escapeHtml(item.kategori)} • ${escapeHtml(
          item.lokasiDitemukan
        )} • ${escapeHtml(formatDateIndo(item.tanggalDitemukan))}
                </div>
              </div>
            </div>
            <div class="my-post-right">
              ${renderItemStatusBadge(item.status)}
              <span class="my-post-action-tag">${isSelected ? 'Sedang Diedit' : 'Pilih Edit'}</span>
            </div>
          </button>
        `;
      })
      .join('');
  }

  function populateEditForm(item, { adminOverride = false } = {}) {
    if (!item) {
      state.selectedPostId = '';
      state.isAdminOverrideEdit = false;
      editPostCardEl.classList.add('hidden');
      renderMyPostsList();
      return;
    }

    state.selectedPostId = item.id;
    state.isAdminOverrideEdit = adminOverride;
    document.getElementById('editItemId').value = item.id;
    document.getElementById('editItemTitle').value = item.namaBarang || '';
    document.getElementById('editItemCategory').value = item.kategori || 'Lainnya';
    document.getElementById('editItemLocation').value = item.lokasiDitemukan || '';
    document.getElementById('editItemDate').value = (item.tanggalDitemukan || '').slice(0, 10);
    document.getElementById('editItemDescription').value = item.deskripsi || '';
    photoInput.value = '';
    updatePhotoPreview(item.foto || '');

    const ownerName = item.pelapor?.nama || authState.user?.nama || '-';
    editPostMetaEl.textContent = adminOverride
      ? `Mode Administrator • Kode Barang: ${item.id}`
      : `Kode Barang: ${item.id}`;
    editPostInfoBoxEl.innerHTML = adminOverride
      ? `
        <strong>Mode Administrator:</strong> Mengedit postingan <span class="item-code">${escapeHtml(item.id)}</span>
        milik <strong>${escapeHtml(ownerName)}</strong> • Status: <strong>${escapeHtml(item.status)}</strong>
      `
      : `
        <strong>Postingan Anda:</strong> <span class="item-code">${escapeHtml(item.id)}</span>
        • Status: <strong>${escapeHtml(item.status)}</strong>
        • Pelapor: <strong>${escapeHtml(ownerName)}</strong>
      `;

    const cancelLink = document.getElementById('btnCancelEditPost');
    if (cancelLink) {
      cancelLink.href = getFromManage() ? './manage-barang.html' : './index.html';
      cancelLink.textContent = getFromManage() ? 'Kembali ke Manage Barang' : 'Batal';
    }

    editPostCardEl.classList.remove('hidden');
    renderMyPostsList();

    // Sinkronkan query parameter ?id=... tanpa reload halaman
    const url = new URL(window.location.href);
    url.searchParams.set('id', item.id);
    window.history.replaceState({}, '', url.toString());
  }

  async function loadMyPostsAndInitialSelection() {
    const res = await httpRequest('GET', '/api/items?mine=true');
    state.myPosts = res.data || [];

    const requestedId = getRequestedPostId();
    if (requestedId) {
      const ownMatch = state.myPosts.find((item) => item.id === requestedId);
      if (ownMatch) {
        populateEditForm(ownMatch, { adminOverride: false });
        return;
      }

      // Periksa apakah item ada — Administrator boleh mengedit post milik pengguna lain
      try {
        const itemRes = await httpRequest('GET', `/api/items/${encodeURIComponent(requestedId)}`);
        if (isAdmin() && itemRes.data) {
          populateEditForm(itemRes.data, { adminOverride: true });
          return;
        }
        showAlert(
          `Akses ditolak: Postingan '${requestedId}' bukan milik Anda. Anda hanya dapat mengedit postingan milik Anda sendiri.`,
          'error'
        );
      } catch (err) {
        showAlert(err.message || `Postingan '${requestedId}' tidak ditemukan.`, 'error');
      }

      editPostCardEl.classList.add('hidden');
      renderMyPostsList();
      return;
    }

    // Jika dibuka tanpa ?id dan pengguna punya postingan, pilih yang pertama secara otomatis
    if (state.myPosts.length > 0) {
      populateEditForm(state.myPosts[0], { adminOverride: false });
    } else {
      editPostCardEl.classList.add('hidden');
      renderMyPostsList();
    }
  }

  // Pilih postingan dari daftar Postingan Saya
  myPostsListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-select-post]');
    if (!btn) return;
    const postId = btn.getAttribute('data-select-post');
    const post = state.myPosts.find((item) => item.id === postId);
    if (post) {
      populateEditForm(post);
      editPostCardEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // Upload & hapus foto baru
  photoInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      updatePhotoPreview(dataUrl);
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  document.getElementById('btnClearEditPhoto').addEventListener('click', () => {
    photoInput.value = '';
    updatePhotoPreview('');
  });

  // Submit perubahan postingan
  document.getElementById('editPostForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const itemId = document.getElementById('editItemId').value.trim();
    if (!itemId) return;

    const submitBtn = document.getElementById('btnSubmitEditPost');
    const payload = {
      namaBarang: document.getElementById('editItemTitle').value.trim(),
      kategori: document.getElementById('editItemCategory').value,
      lokasiDitemukan: document.getElementById('editItemLocation').value.trim(),
      tanggalDitemukan: document.getElementById('editItemDate').value.trim(),
      deskripsi: document.getElementById('editItemDescription').value.trim(),
      foto: state.photoDataUrl,
    };

    submitBtn.disabled = true;
    try {
      const res = await httpRequest('PUT', `/api/items/${encodeURIComponent(itemId)}`, payload);
      setFlashAlert(res.message || 'Postingan berhasil diperbarui.', 'success');
      window.location.href = getFromManage() ? './manage-barang.html' : './index.html';
    } catch (err) {
      showAlert(err.message, 'error');
      submitBtn.disabled = false;
    }
  });

  // Bootstrapping Halaman Edit Post
  (async function init() {
    initAppShell();
    try {
      const session = await requireAuth();
      if (!session) return;
      await loadMyPostsAndInitialSelection();
    } catch (err) {
      showAlert(
        `${err.message}. Pastikan back-end HTTP server berjalan (npm start).`,
        'error'
      );
    }
  })();
})();
