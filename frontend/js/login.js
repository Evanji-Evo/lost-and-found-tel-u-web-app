// Halaman Login Aplikasi dengan Opsi SSO Telkom University (frontend/login.html)
(function () {
  const {
    APP_CONFIG,
    httpRequest,
    setSessionToken,
    setFlashAlert,
    consumeFlashAlert,
    showAlert,
  } = window.LFCommon;

  const loginTabPanel = document.getElementById('loginTabPanel');
  const registerTabPanel = document.getElementById('registerTabPanel');
  const tabLoginBtn = document.getElementById('tabLoginBtn');
  const tabRegisterBtn = document.getElementById('tabRegisterBtn');

  const localLoginForm = document.getElementById('localLoginForm');
  const localRegisterForm = document.getElementById('localRegisterForm');

  const ssoModalBackdrop = document.getElementById('ssoModalBackdrop');
  const ssoModalCloseBtn = document.getElementById('ssoModalCloseBtn');
  const ssoPortalLoginForm = document.getElementById('ssoPortalLoginForm');
  const ssoAlertContainer = document.getElementById('ssoAlertContainer');

  function getRedirectTarget() {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next') || 'index.html';
    const [pagePart, queryPart] = next.split('?');
    const allowed = [
      'index.html',
      'tambah-barang.html',
      'edit-post.html',
      'manage-barang.html',
      'profil-pengguna.html',
    ];
    if (!allowed.includes(pagePart)) return './index.html';
    return queryPart ? `./${pagePart}?${queryPart}` : `./${pagePart}`;
  }

  function switchTab(tab) {
    const isLogin = tab === 'login';
    tabLoginBtn.classList.toggle('active', isLogin);
    tabLoginBtn.setAttribute('aria-selected', String(isLogin));
    tabRegisterBtn.classList.toggle('active', !isLogin);
    tabRegisterBtn.setAttribute('aria-selected', String(!isLogin));

    loginTabPanel.classList.toggle('hidden', !isLogin);
    registerTabPanel.classList.toggle('hidden', isLogin);
  }

  tabLoginBtn.addEventListener('click', () => switchTab('login'));
  tabRegisterBtn.addEventListener('click', () => switchTab('register'));

  // Toggle tampilkan/sembunyikan password (login reguler & portal SSO)
  function bindPasswordToggle(inputId, btnId) {
    const input = document.getElementById(inputId);
    const btn = document.getElementById(btnId);
    if (!input || !btn) return;
    btn.addEventListener('click', () => {
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.textContent = isHidden ? 'Sembunyikan' : 'Lihat';
    });
  }

  bindPasswordToggle('loginPassword', 'btnToggleLoginPassword');
  bindPasswordToggle('ssoPassword', 'btnToggleSsoPassword');

  // Isi cepat akun contoh login reguler (Normal User & Administrator)
  document.getElementById('btnFillLocalDemo').addEventListener('click', () => {
    document.getElementById('loginIdentifier').value = '1301220042';
    document.getElementById('loginPassword').value = 'telu1234';
    document.getElementById('loginIdentifier').focus();
  });

  document.getElementById('btnFillAdminDemo').addEventListener('click', () => {
    document.getElementById('loginIdentifier').value = '1102210089';
    document.getElementById('loginPassword').value = 'telu1234';
    document.getElementById('loginIdentifier').focus();
  });

  // Modal Opsi SSO Telkom University
  function openSsoModal() {
    ssoAlertContainer.innerHTML = '';
    ssoModalBackdrop.classList.remove('hidden');
    document.getElementById('ssoIdentifier').focus();
  }

  function closeSsoModal() {
    ssoModalBackdrop.classList.add('hidden');
  }

  document.getElementById('btnOpenSsoLogin').addEventListener('click', openSsoModal);
  document.getElementById('btnOpenSsoFromRegister').addEventListener('click', openSsoModal);
  ssoModalCloseBtn.addEventListener('click', closeSsoModal);
  ssoModalBackdrop.addEventListener('click', (e) => {
    if (e.target === ssoModalBackdrop) closeSsoModal();
  });

  // Klik cepat akun demo SSO di dalam modal portal SSO
  document.querySelectorAll('[data-sso-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('ssoIdentifier').value = btn.getAttribute('data-sso-demo') || '';
      document.getElementById('ssoPassword').value = 'telu1234';
      document.getElementById('ssoIdentifier').focus();
    });
  });

  // Submit Login Reguler (Akun Aplikasi)
  localLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btnLoginSubmit');
    const identifier = document.getElementById('loginIdentifier').value.trim();
    const password = document.getElementById('loginPassword').value;
    const rememberMe = document.getElementById('loginRememberMe').checked;

    submitBtn.disabled = true;
    try {
      const res = await httpRequest('POST', '/api/auth/login', {
        identifier,
        password,
        rememberMe,
      });

      setSessionToken(res.data?.token || '');
      setFlashAlert(res.message || 'Berhasil masuk ke aplikasi.', 'success');
      window.location.href = getRedirectTarget();
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Submit Daftar Akun Reguler
  localRegisterForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btnRegisterSubmit');
    const payload = {
      peran: document.getElementById('regPeran').value,
      nimNip: document.getElementById('regNimNip').value.trim(),
      nama: document.getElementById('regNama').value.trim(),
      kontak: document.getElementById('regKontak').value.trim(),
      email: document.getElementById('regEmail').value.trim(),
      password: document.getElementById('regPassword').value,
    };

    submitBtn.disabled = true;
    try {
      const res = await httpRequest('POST', '/api/auth/register', payload);
      setSessionToken(res.data?.token || '');
      setFlashAlert(res.message || 'Akun berhasil didaftarkan.', 'success');
      window.location.href = getRedirectTarget();
    } catch (err) {
      showAlert(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Submit Login via Opsi SSO Telkom University
  ssoPortalLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btnSsoPortalSubmit');
    const identifier = document.getElementById('ssoIdentifier').value.trim();
    const password = document.getElementById('ssoPassword').value;
    const rememberMe = document.getElementById('ssoRememberMe').checked;

    submitBtn.disabled = true;
    try {
      const res = await httpRequest('POST', '/api/auth/sso/login', {
        identifier,
        password,
        rememberMe,
      });

      setSessionToken(res.data?.token || '');
      setFlashAlert(
        res.message || 'Berhasil masuk menggunakan SSO Telkom University.',
        'success'
      );
      window.location.href = getRedirectTarget();
    } catch (err) {
      showAlert(err.message, 'error', 'ssoAlertContainer');
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Terapkan konfigurasi runtime environment (Twelve-Factor Factor III) ke UI Login
  function applyRuntimeConfigToUi() {
    const brandSsoDomains = document.getElementById('brandSsoDomains');
    if (brandSsoDomains) {
      brandSsoDomains.textContent = `@${APP_CONFIG.ssoStudentDomain} / @${APP_CONFIG.ssoStaffDomain}`;
    }

    const portalHostLabel = document.getElementById('ssoPortalHostLabel');
    if (portalHostLabel) {
      portalHostLabel.textContent = APP_CONFIG.ssoPortalHost;
    }

    const localDemoHint = document.getElementById('localDemoHint');
    const ssoDemoBox = document.getElementById('ssoDemoBox');
    if (!APP_CONFIG.showDemoAccounts) {
      if (localDemoHint) localDemoHint.classList.add('hidden');
      if (ssoDemoBox) ssoDemoBox.classList.add('hidden');
    }
  }

  // Bootstrapping halaman login
  (async function initLoginPage() {
    applyRuntimeConfigToUi();

    const flash = consumeFlashAlert();
    if (flash && flash.message) {
      showAlert(flash.message, flash.type || 'info');
    }

    try {
      const res = await httpRequest('GET', '/api/auth/me');
      if (res.data?.authenticated) {
        window.location.replace(getRedirectTarget());
      }
    } catch {
      // Belum login — tampilkan form login
    }
  })();
})();
