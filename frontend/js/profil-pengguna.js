// Halaman Profil Pengguna (frontend/profil-pengguna.html)
(function () {
  const {
    APP_CONFIG,
    authState,
    httpRequest,
    escapeHtml,
    showAlert,
    openModal,
    closeModal,
    openConfirmModal,
    isAdmin,
    getPrivilegeLabel,
    renderActiveUserPill,
    requireAuth,
    logoutSso,
    initAppShell,
  } = window.LFCommon;

  const state = {
    users: [],
    search: '',
  };

  function renderSessionBanner() {
    const user = authState.user;
    if (!user) return;
    const providerEl = document.getElementById('sessionProviderLabel');
    const nameEl = document.getElementById('sessionUserName');
    const metaEl = document.getElementById('sessionUserMeta');
    const provider = authState.session?.provider || 'Akun Aplikasi';
    const accountEmail = user.ssoEmail || user.email || '-';
    if (providerEl) {
      providerEl.textContent = `Login via ${provider} • ${getPrivilegeLabel(user)}`;
    }
    nameEl.textContent = `${user.nama} (${user.peran || 'Mahasiswa'})`;
    metaEl.innerHTML = `<span class="item-code">${escapeHtml(accountEmail)}</span> • NIM/NIP: <span class="item-code">${escapeHtml(
      user.nimNip
    )}</span> • Kontak: ${escapeHtml(user.kontak)}`;
  }

  async function loadUsers() {
    const res = await httpRequest('GET', '/api/users');
    state.users = res.data || [];

    // Sinkronkan data user sesi aktif jika diperbarui
    if (authState.user) {
      const freshCurrent = state.users.find((u) => u.id === authState.user.id);
      if (freshCurrent) {
        authState.user = freshCurrent;
        renderActiveUserPill();
        renderSessionBanner();
      }
    }

    renderUsersTable();
  }

  function renderUsersTable() {
    const tbody = document.getElementById('usersTableBody');
    const q = state.search.trim().toLowerCase();
    const filtered = state.users.filter((u) => {
      if (!q) return true;
      return (
        u.nama.toLowerCase().includes(q) ||
        u.nimNip.toLowerCase().includes(q) ||
        u.kontak.toLowerCase().includes(q) ||
        (u.ssoEmail || '').toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="empty-row">Tidak ada data pengguna yang cocok.</td></tr>';
      return;
    }

    const loggedInUserId = authState.user?.id || '';

    tbody.innerHTML = filtered
      .map((user) => {
        const isCurrent = user.id === loggedInUserId;
        return `
          <tr>
            <td><span class="cell-sub">${escapeHtml(user.id)}</span></td>
            <td><span class="item-code">${escapeHtml(user.nimNip)}</span></td>
            <td>
              <div class="cell-primary">${escapeHtml(user.nama)}</div>
              <div class="cell-sub">${escapeHtml(user.ssoEmail || user.email || '-')}</div>
              ${isCurrent ? '<div class="pending-note" style="color:#15803d;">● Sedang Login</div>' : ''}
            </td>
            <td>
              <span class="category-badge">${escapeHtml(user.peran || 'Mahasiswa')}</span>
              <span class="privilege-badge ${
                user.privilege === 'administrator' ? 'privilege-admin' : 'privilege-user'
              }">${escapeHtml(getPrivilegeLabel(user))}</span>
            </td>
            <td>${escapeHtml(user.kontak)}</td>
            <td class="col-actions">
              <div class="action-group">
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

  function openUserModal(existingUser = null) {
    const isEdit = Boolean(existingUser);
    const canManagePrivilege = isAdmin();
    const currentPrivilege = existingUser?.privilege === 'administrator' ? 'administrator' : 'user';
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
          ${
            canManagePrivilege
              ? `
            <div class="form-field">
              <label for="uPrivilege">Hak Akses (Privilege) *</label>
              <select class="form-control" id="uPrivilege" required>
                <option value="user" ${currentPrivilege === 'user' ? 'selected' : ''}>Normal User (Dashboard, Tambah Barang, Edit Post Sendiri, Profil)</option>
                <option value="administrator" ${currentPrivilege === 'administrator' ? 'selected' : ''}>Administrator (Semua Akses + Manage Barang)</option>
              </select>
            </div>
          `
              : ''
          }
          <div class="form-field">
            <label for="uNama">Nama Lengkap *</label>
            <input class="form-control" id="uNama" required value="${escapeHtml(
              existingUser?.nama || ''
            )}" placeholder="Contoh: Budi Santoso" />
          </div>
          <div class="form-field">
            <label for="uSsoEmail">Email SSO Telkom University</label>
            <input class="form-control" id="uSsoEmail" type="email" value="${escapeHtml(
              existingUser?.ssoEmail || ''
            )}" placeholder="nama@${escapeHtml(APP_CONFIG.ssoStudentDomain)} / @${escapeHtml(
        APP_CONFIG.ssoStaffDomain
      )}" />
          </div>
          <div class="form-row-2">
            <div class="form-field">
              <label for="uKontak">Nomor Telepon / Kontak *</label>
              <input class="form-control" id="uKontak" required value="${escapeHtml(
                existingUser?.kontak || ''
              )}" placeholder="Contoh: 0812-3456-7890" />
            </div>
            <div class="form-field">
              <label for="uPassword">${isEdit ? 'Password SSO Baru (Opsional)' : 'Password SSO (Opsional)'}</label>
              <input class="form-control" id="uPassword" type="password" minlength="6" placeholder="${
                isEdit ? 'Kosongkan jika tetap' : 'Minimal 6 karakter'
              }" />
            </div>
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

      const privilegeEl = document.getElementById('uPrivilege');
      if (privilegeEl) payload.privilege = privilegeEl.value;

      const ssoEmail = document.getElementById('uSsoEmail').value.trim();
      if (ssoEmail) payload.ssoEmail = ssoEmail;

      const password = document.getElementById('uPassword').value;
      if (password) payload.password = password;

      try {
        const res = isEdit
          ? await httpRequest('PUT', `/api/users/${encodeURIComponent(existingUser.id)}`, payload)
          : await httpRequest('POST', '/api/users', payload);
        closeModal();
        showAlert(res.message, 'success');
        await loadUsers();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
  }

  document.getElementById('btnAddUser').addEventListener('click', () => openUserModal(null));
  document.getElementById('btnEditMyProfile').addEventListener('click', () => {
    if (authState.user) openUserModal(authState.user);
  });
  document.getElementById('btnLogoutFromProfile').addEventListener('click', () => {
    openConfirmModal({
      title: 'Logout SSO Telkom University',
      message: 'Apakah Anda yakin ingin keluar dari sesi SSO Telkom University?',
      confirmLabel: 'Logout',
      onConfirm: logoutSso,
    });
  });

  document.getElementById('userSearchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderUsersTable();
  });

  document.querySelector('.main-content').addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;

    const action = actionBtn.getAttribute('data-action');
    const id = actionBtn.getAttribute('data-id');
    const user = state.users.find((u) => u.id === id);
    if (!user) return;

    if (action === 'edit-user') {
      openUserModal(user);
    } else if (action === 'delete-user') {
      const deletingSelf = authState.user && authState.user.id === user.id;
      openConfirmModal({
        title: `Hapus Pengguna (${user.id})`,
        message: deletingSelf
          ? `Anda akan menghapus akun SSO yang sedang digunakan (${user.nama}). Sesi login akan otomatis berakhir. Lanjutkan?`
          : `Yakin ingin menghapus akun '${user.nama}' (NIM/NIP: ${user.nimNip})?`,
        confirmLabel: 'Hapus Pengguna',
        onConfirm: async () => {
          const res = await httpRequest('DELETE', `/api/users/${encodeURIComponent(user.id)}`);
          if (deletingSelf) {
            await logoutSso();
            return;
          }
          showAlert(res.message, 'info');
          await loadUsers();
        },
      });
    }
  });

  // Bootstrapping Halaman Profil Pengguna
  (async function init() {
    initAppShell();
    try {
      const session = await requireAuth();
      if (!session) return;
      renderSessionBanner();
      await loadUsers();
    } catch (err) {
      showAlert(
        `${err.message}. Pastikan back-end HTTP server berjalan (npm start).`,
        'error'
      );
    }
  })();
})();
