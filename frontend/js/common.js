// Modul bersama untuk seluruh halaman Front-End Lost & Found Telkom University
(function () {
  const APP_CONFIG = Object.freeze({
    appName: 'Lost & Found — Telkom University',
    appVersion: '1.1.0',
    environment: 'development',
    apiBaseUrl: '',
    ssoProviderName: 'SSO Telkom University',
    ssoPortalHost: 'sso.telkomuniversity.ac.id',
    ssoStudentDomain: 'student.telkomuniversity.ac.id',
    ssoStaffDomain: 'telkomuniversity.ac.id',
    showDemoAccounts: true,
    maxBodyBytes: 5 * 1024 * 1024,
    ...(window.__APP_CONFIG__ || {}),
  });

  const API_BASE = APP_CONFIG.apiBaseUrl
    ? APP_CONFIG.apiBaseUrl.replace(/\/+$/, '')
    : window.location.protocol === 'file:'
    ? 'http://127.0.0.1:3000'
    : window.location.origin;

  const SESSION_TOKEN_KEY = 'lf_telu_sso_token';
  const FLASH_ALERT_KEY = 'lf_telu_flash_alert';
  const SIDEBAR_STATE_KEY = 'lf_telu_sidebar_expanded';

  const authState = {
    user: null,
    session: null,
  };

  function getSessionToken() {
    return localStorage.getItem(SESSION_TOKEN_KEY) || '';
  }

  function setSessionToken(token) {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  }

  function clearSessionToken() {
    localStorage.removeItem(SESSION_TOKEN_KEY);
    authState.user = null;
    authState.session = null;
  }

  function setFlashAlert(message, type = 'success') {
    try {
      sessionStorage.setItem(FLASH_ALERT_KEY, JSON.stringify({ message, type }));
    } catch {
      // Ignore storage quota errors
    }
  }

  function consumeFlashAlert() {
    try {
      const raw = sessionStorage.getItem(FLASH_ALERT_KEY);
      if (!raw) return null;
      sessionStorage.removeItem(FLASH_ALERT_KEY);
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function updateConnectionBadge(online) {
    const badge = document.getElementById('apiConnectionBadge');
    if (!badge) return;
    badge.title = online ? 'HTTP API Terhubung' : 'HTTP API Terputus';
    badge.innerHTML = online
      ? '<span class="dot online"></span>'
      : '<span class="dot offline"></span>';
  }

  async function httpRequest(method, path, body = null) {
    const url = `${API_BASE}${path}`;
    const headers = {
      Accept: 'application/json',
    };

    const token = getSessionToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const options = {
      method,
      headers,
      credentials: 'same-origin',
    };

    if (body !== null) {
      headers['Content-Type'] = 'application/json';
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

  function formatDateTimeIndo(dateStr) {
    if (!dateStr) return '-';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function showAlert(message, type = 'success', containerId = 'alertContainer') {
    const container = document.getElementById(containerId);
    if (!container) return;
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

  function renderItemStatusBadge(status) {
    if (status === 'Barang Dikembalikan') {
      return '<span class="status-badge status-returned">✓ Barang Dikembalikan</span>';
    }
    return '<span class="status-badge status-available">• Tersedia</span>';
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

  function getModalElements() {
    return {
      backdrop: document.getElementById('modalBackdrop'),
      title: document.getElementById('modalTitle'),
      body: document.getElementById('modalBody'),
      closeBtn: document.getElementById('modalCloseBtn'),
    };
  }

  function openModal(title, htmlContent) {
    const { backdrop, title: titleEl, body } = getModalElements();
    if (!backdrop || !titleEl || !body) return;
    titleEl.textContent = title;
    body.innerHTML = htmlContent;
    backdrop.classList.remove('hidden');
  }

  function closeModal() {
    const { backdrop, body } = getModalElements();
    if (!backdrop || !body) return;
    backdrop.classList.add('hidden');
    body.innerHTML = '';
  }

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

  function isAdmin(user = authState.user) {
    return Boolean(user && user.privilege === 'administrator');
  }

  function getPrivilegeLabel(user = authState.user) {
    return isAdmin(user) ? 'Administrator' : 'Normal User';
  }

  function applyPrivilegeNavigation() {
    const admin = isAdmin();
    document.querySelectorAll('[data-admin-only="true"]').forEach((el) => {
      el.classList.toggle('hidden', !admin);
    });
  }

  function renderActiveUserPill() {
    const label = document.getElementById('activeUserLabel');
    const profileLink = document.getElementById('topbarProfileLink');
    const user = authState.user;

    if (label) {
      label.textContent = user ? user.ssoUsername || user.nama : '';
    }

    if (profileLink && user) {
      profileLink.title = `Profil Pengguna (${user.nama})`;
      if (user.foto) {
        profileLink.innerHTML = `<img src="${escapeHtml(user.foto)}" alt="${escapeHtml(
          user.nama
        )}" class="topbar-avatar-img" />`;
      }
    }
  }

  async function logoutSso() {
    try {
      await httpRequest('POST', '/api/auth/logout');
    } catch {
      // Tetap lanjut hapus sesi lokal meski server tidak merespons
    }
    clearSessionToken();
    setFlashAlert('Anda berhasil keluar dari aplikasi.', 'info');
    window.location.href = './login.html';
  }

  function openSsoAccountModal() {
    const user = authState.user;
    const session = authState.session;
    if (!user) {
      window.location.href = './login.html';
      return;
    }

    const providerLabel = session?.provider || 'Akun Aplikasi';
    const accountEmail = user.ssoEmail || user.email || '-';

    openModal(
      'Detail Sesi & Akun Aktif',
      `
        <div class="form-grid">
          <div class="sso-account-summary">
            <div class="sso-provider-chip">
              <span class="dot online"></span>
              <span>Login via ${escapeHtml(providerLabel)}</span>
            </div>
            <div class="sso-account-name">${escapeHtml(user.nama)}</div>
            <div class="sso-account-email">${escapeHtml(accountEmail)}</div>
            <div class="sso-account-meta-grid">
              <div>
                <span class="sso-meta-label">Hak Akses</span>
                <span class="sso-meta-value">${escapeHtml(getPrivilegeLabel(user))}</span>
              </div>
              <div>
                <span class="sso-meta-label">Peran</span>
                <span class="sso-meta-value">${escapeHtml(user.peran || 'Mahasiswa')}</span>
              </div>
              <div>
                <span class="sso-meta-label">NIM / NIP</span>
                <span class="sso-meta-value item-code">${escapeHtml(user.nimNip)}</span>
              </div>
              <div>
                <span class="sso-meta-label">Sesi Berakhir</span>
                <span class="sso-meta-value">${escapeHtml(formatDateTimeIndo(session?.expiresAt))}</span>
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <a class="btn btn-secondary" href="./profil-pengguna.html" style="text-decoration:none;">Kelola Profil</a>
            <button type="button" class="btn btn-danger" id="btnLogoutSsoModal">Logout</button>
          </div>
        </div>
      `
    );

    document.getElementById('btnLogoutSsoModal').addEventListener('click', async () => {
      closeModal();
      await logoutSso();
    });
  }

  function redirectToLogin() {
    const currentFile = window.location.pathname.split('/').pop() || 'index.html';
    const basePage = currentFile && currentFile !== 'login.html' ? currentFile : 'index.html';
    const nextTarget = `${basePage}${window.location.search || ''}`;
    window.location.replace(`./login.html?next=${encodeURIComponent(nextTarget)}`);
  }

  async function requireAuth({ requireAdmin = false } = {}) {
    try {
      const res = await httpRequest('GET', '/api/auth/me');
      authState.user = res.data?.user || null;
      authState.session = res.data?.session || null;
      if (!authState.user) {
        clearSessionToken();
        redirectToLogin();
        return null;
      }
      renderActiveUserPill();
      applyPrivilegeNavigation();

      if (requireAdmin && !isAdmin(authState.user)) {
        setFlashAlert(
          'Akses ditolak: Halaman Manage Barang hanya dapat diakses oleh Administrator.',
          'error'
        );
        window.location.replace('./index.html');
        return null;
      }

      return { user: authState.user, session: authState.session };
    } catch (err) {
      if (err.status === 401) {
        clearSessionToken();
        redirectToLogin();
        return null;
      }
      throw err;
    }
  }

  function initAppShell() {
    const appShell = document.getElementById('appShell');
    const hamburgerBtn = document.getElementById('btnHamburger');

    if (appShell && localStorage.getItem(SIDEBAR_STATE_KEY) === 'true') {
      appShell.classList.add('sidebar-expanded');
    }

    if (hamburgerBtn && appShell) {
      hamburgerBtn.addEventListener('click', () => {
        const expanded = appShell.classList.toggle('sidebar-expanded');
        localStorage.setItem(SIDEBAR_STATE_KEY, String(expanded));
      });
    }

    const { backdrop, closeBtn } = getModalElements();
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal();
      });
    }

    const pillBtn = document.getElementById('activeUserPill');
    const accountBtn = document.getElementById('btnSwitchAccount');
    const sidebarLogoutBtn = document.getElementById('btnSidebarLogout');

    if (pillBtn) pillBtn.addEventListener('click', openSsoAccountModal);
    if (accountBtn) accountBtn.addEventListener('click', openSsoAccountModal);
    if (sidebarLogoutBtn) {
      sidebarLogoutBtn.addEventListener('click', () => {
        const provider = authState.session?.provider || 'aplikasi';
        openConfirmModal({
          title: 'Logout Aplikasi',
          message: `Apakah Anda yakin ingin keluar dari sesi (${provider}) saat ini?`,
          confirmLabel: 'Logout',
          onConfirm: logoutSso,
        });
      });
    }

    const flash = consumeFlashAlert();
    if (flash && flash.message) {
      showAlert(flash.message, flash.type || 'success');
    }
  }

  window.LFCommon = {
    APP_CONFIG,
    API_BASE,
    authState,
    getSessionToken,
    setSessionToken,
    clearSessionToken,
    setFlashAlert,
    consumeFlashAlert,
    httpRequest,
    escapeHtml,
    formatDateIndo,
    formatDateTimeIndo,
    showAlert,
    readImageAsDataUrl,
    renderItemThumbnail,
    renderItemStatusBadge,
    renderClaimStatusBadge,
    openModal,
    closeModal,
    openConfirmModal,
    isAdmin,
    getPrivilegeLabel,
    applyPrivilegeNavigation,
    renderActiveUserPill,
    openSsoAccountModal,
    requireAuth,
    logoutSso,
    initAppShell,
  };
})();
