const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { JsonStore } = require('./store');
const { setCorsHeaders, sendJson, sendError, matchPath } = require('./router');
const usersHandler = require('./handlers/usersHandler');
const itemsHandler = require('./handlers/itemsHandler');
const claimsHandler = require('./handlers/claimsHandler');
const dashboardHandler = require('./handlers/dashboardHandler');
const authHandler = require('./handlers/authHandler');

const FRONTEND_DIR = path.resolve(__dirname, '..', 'frontend');

const PAGE_ROUTES = {
  '/': 'index.html',
  '/dashboard': 'index.html',
  '/dashboard.html': 'index.html',
  '/login': 'login.html',
  '/tambah-barang': 'tambah-barang.html',
  '/edit-post': 'edit-post.html',
  '/manage-barang': 'manage-barang.html',
  '/profil-pengguna': 'profil-pengguna.html',
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function serveStaticFile(res, pathname) {
  const mappedPage = PAGE_ROUTES[pathname];
  const relativePath = mappedPage || pathname.replace(/^\/+/, '');
  const resolved = path.resolve(FRONTEND_DIR, relativePath);

  if (!resolved.startsWith(FRONTEND_DIR)) {
    return sendError(res, 403, 'Akses ditolak.');
  }

  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    return sendError(res, 404, 'Halaman atau aset tidak ditemukan.');
  }

  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(resolved);

  setCorsHeaders(res);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': content.length,
  });
  return res.end(content);
}

function createServer({ dataFile } = {}) {
  const store = new JsonStore(dataFile);

  const server = http.createServer(async (req, res) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      // Handle HTTP CORS preflight
      if (method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        return res.end();
      }

      // Health check endpoint
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          success: true,
          service: 'Lost and Found Telkom University HTTP API',
          timestamp: new Date().toISOString(),
        });
      }

      // Authentication endpoints (Reguler & Opsi SSO Telkom University)
      if (pathname === '/api/auth/login') {
        if (method === 'POST') return await authHandler.loginLocal(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/auth/login.`);
      }

      if (pathname === '/api/auth/register') {
        if (method === 'POST') return await authHandler.registerLocal(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/auth/register.`);
      }

      if (pathname === '/api/auth/sso/login') {
        if (method === 'POST') return await authHandler.loginSso(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/auth/sso/login.`);
      }

      if (pathname === '/api/auth/sso/register') {
        if (method === 'POST') return await authHandler.registerSso(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/auth/sso/register.`);
      }

      if (pathname === '/api/auth/me' || pathname === '/api/auth/session') {
        if (method === 'GET') return authHandler.getCurrentSession(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada ${pathname}.`);
      }

      if (pathname === '/api/auth/logout') {
        if (method === 'POST') return authHandler.logoutSso(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/auth/logout.`);
      }

      // Dashboard combined endpoint
      if (method === 'GET' && pathname === '/api/dashboard') {
        return dashboardHandler.getDashboard(req, res, store, url);
      }

      // Pengguna (Users) CRUD endpoints
      if (pathname === '/api/users') {
        if (method === 'GET') return usersHandler.listUsers(req, res, store, url);
        if (method === 'POST') return await usersHandler.createUser(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/users.`);
      }

      let params = matchPath('/api/users/:id', pathname);
      if (params) {
        if (method === 'GET') return usersHandler.getUserById(req, res, store, params);
        if (method === 'PUT' || method === 'PATCH') {
          return await usersHandler.updateUser(req, res, store, params);
        }
        if (method === 'DELETE') return usersHandler.deleteUser(req, res, store, params);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/users/:id.`);
      }

      // Barang Hilang (Items) CRUD endpoints
      if (pathname === '/api/items') {
        if (method === 'GET') return itemsHandler.listItems(req, res, store, url);
        if (method === 'POST') return await itemsHandler.createItem(req, res, store);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/items.`);
      }

      params = matchPath('/api/items/:id', pathname);
      if (params) {
        if (method === 'GET') return itemsHandler.getItemById(req, res, store, params);
        if (method === 'PUT' || method === 'PATCH') {
          return await itemsHandler.updateItem(req, res, store, params);
        }
        if (method === 'DELETE') return itemsHandler.deleteItem(req, res, store, params);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/items/:id.`);
      }

      // Pengajuan Klaim & Verifikasi (Claims) endpoints
      if (pathname === '/api/claims' || pathname === '/api/claims/joined') {
        if (method === 'GET') return claimsHandler.listClaims(req, res, store, url);
        if (method === 'POST' && pathname === '/api/claims') {
          return await claimsHandler.createClaim(req, res, store);
        }
        return sendError(res, 405, `Method ${method} tidak didukung pada ${pathname}.`);
      }

      params = matchPath('/api/claims/:id/verify', pathname);
      if (params) {
        if (method === 'POST' || method === 'PATCH') {
          return await claimsHandler.verifyClaim(req, res, store, params);
        }
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/claims/:id/verify.`);
      }

      params = matchPath('/api/claims/:id/cancel', pathname);
      if (params) {
        if (method === 'POST' || method === 'PATCH') {
          return claimsHandler.cancelClaim(req, res, store, params);
        }
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/claims/:id/cancel.`);
      }

      params = matchPath('/api/claims/:id', pathname);
      if (params) {
        if (method === 'GET') return claimsHandler.getClaimById(req, res, store, params);
        if (method === 'PUT' || method === 'PATCH') {
          return await claimsHandler.updateClaim(req, res, store, params);
        }
        if (method === 'DELETE') return claimsHandler.deleteClaim(req, res, store, params);
        return sendError(res, 405, `Method ${method} tidak didukung pada /api/claims/:id.`);
      }

      // Unknown API route
      if (pathname.startsWith('/api/')) {
        return sendError(res, 404, `Endpoint HTTP '${method} ${pathname}' tidak ditemukan.`);
      }

      // Serve front-end static files
      if (method === 'GET') {
        return serveStaticFile(res, pathname);
      }

      return sendError(res, 405, `Method ${method} tidak diizinkan.`);
    } catch (err) {
      const status = err.statusCode || 500;
      return sendError(res, status, err.message || 'Terjadi kesalahan internal pada server.');
    }
  });

  return { server, store };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '127.0.0.1';
  const { server } = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`Lost & Found Telkom University HTTP server berjalan di http://${HOST}:${PORT}`);
  });
}

module.exports = { createServer };
