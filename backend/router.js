const { getDefaultConfig } = require('./config');

function resolveConfig(reqOrRes) {
  return (reqOrRes && reqOrRes.appConfig) || getDefaultConfig();
}

function setCorsHeaders(res, req = res && res.appReq) {
  const config = resolveConfig(res);
  const cors = config.corsAllowedOrigins;

  if (cors.allowAll) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else {
    const requestOrigin = req && req.headers ? req.headers.origin : '';
    if (requestOrigin && cors.list.includes(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    } else if (cors.list.length > 0) {
      res.setHeader('Access-Control-Allow-Origin', cors.list[0]);
      res.setHeader('Vary', 'Origin');
    }
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  setCorsHeaders(res);
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, statusCode, message, details = undefined) {
  const payload = {
    success: false,
    error: message,
  };
  if (details !== undefined) {
    payload.details = details;
  }
  sendJson(res, statusCode, payload);
}

function readJsonBody(req) {
  const config = resolveConfig(req);
  const maxBodyBytes = config.maxBodyBytes;

  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    let settled = false;
    const chunks = [];

    const failTooLarge = () => {
      if (settled) return;
      settled = true;
      const maxMb = (maxBodyBytes / (1024 * 1024)).toFixed(2).replace(/\.00$/, '');
      const err = new Error(`Payload HTTP terlalu besar (maksimal ${maxMb} MB).`);
      err.statusCode = 413;
      req.resume();
      reject(err);
    };

    const contentLength = Number(req.headers && req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
      failTooLarge();
      return;
    }

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBodyBytes) {
        failTooLarge();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('Body request harus berupa objek JSON.');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Format JSON pada request body tidak valid.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function matchPath(pattern, pathname) {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) {
    return null;
  }
  const params = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    const p = patternParts[i];
    const actual = decodeURIComponent(pathParts[i]);
    if (p.startsWith(':')) {
      params[p.slice(1)] = actual;
    } else if (p !== actual) {
      return null;
    }
  }
  return params;
}

module.exports = {
  setCorsHeaders,
  sendJson,
  sendError,
  readJsonBody,
  matchPath,
};
