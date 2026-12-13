// Fallback konfigurasi runtime front-end saat dibuka tanpa server Node.js.
// Saat dilayani melalui server back-end (npm start / npm run dev), endpoint GET /config.js
// otomatis menginjeksikan konfigurasi langsung dari environment variables (Twelve-Factor Factor III).
(function () {
  if (typeof window === 'undefined' || window.__APP_CONFIG__) return;

  const env = window.__ENV__ || {};
  window.__APP_CONFIG__ = Object.freeze({
    appName: env.APP_NAME || 'Lost & Found — Telkom University',
    appVersion: env.APP_VERSION || '1.1.0',
    environment: env.NODE_ENV || 'development',
    apiBaseUrl: env.PUBLIC_API_BASE_URL || '',
    ssoProviderName: env.SSO_PROVIDER_NAME || 'SSO Telkom University',
    ssoPortalHost: env.SSO_PORTAL_HOST || 'sso.telkomuniversity.ac.id',
    ssoStudentDomain: env.SSO_STUDENT_DOMAIN || 'student.telkomuniversity.ac.id',
    ssoStaffDomain: env.SSO_STAFF_DOMAIN || 'telkomuniversity.ac.id',
    showDemoAccounts: env.SHOW_DEMO_ACCOUNTS !== undefined ? Boolean(env.SHOW_DEMO_ACCOUNTS) : true,
    maxBodyBytes: Number(env.MAX_BODY_BYTES) || 5 * 1024 * 1024,
  });
})();
