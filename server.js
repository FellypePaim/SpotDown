'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const spotify = require('./lib/spotify');
const audio = require('./lib/audio');
const auth = require('./lib/spotify-auth');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const TRACKS_DIR = path.join(__dirname, '.cache', 'meta', 'tracks');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const COVER_HOSTS = new Set([
  'i.scdn.co',
  'image-cdn-ak.spotifycdn.com',
  'image-cdn-fa.spotifycdn.com',
  'mosaic.scdn.co',
  'charts-images.scdn.co',
]);

function sendJson(res, status, obj, extra) {
  if (res.headersSent) return;
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, Object.assign({
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
  }, extra || {}));
  res.end(body);
}

function fail(res, status, message, extra) {
  sendJson(res, status, Object.assign({ error: message }, extra || {}));
}

function readJsonBody(req, limit) {
  limit = limit || 16384;
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size <= limit) chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function readTrack(id) {
  try {
    const f = path.join(TRACKS_DIR, id + '.json');
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {}
  return null;
}

async function handleSearch(res, url) {
  const link = url.searchParams.get('url') || '';
  try {
    const data = await spotify.search(link);
    sendJson(res, 200, data, { 'cache-control': 'public, max-age=300' });
  } catch (e) {
    fail(res, e.status || 502, e.message || 'Erro ao buscar no Spotify.');
  }
}

async function handleAudio(req, res, id) {
  const track = readTrack(id);
  if (!track) return fail(res, 404, 'Faixa nao encontrada. Faca a busca primeiro.');
  if (!auth.hasCredentials()) {
    return fail(res, 401, 'Entre com sua conta do Spotify para baixar a faixa completa.', { needLogin: true });
  }
  // Se o navegador cancelar (ex.: botao Cancelar do ZIP), mata o SpotiRip.
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  try {
    const file = await audio.ensureMp3(track, { signal: controller.signal });
    serveFile(req, res, file, 'audio/mpeg', { cors: true, cache: 'public, max-age=31536000, immutable' });
  } catch (e) {
    if (e && e.status === 499) return;
    fail(res, e.status || 502, e.message || 'Erro ao preparar o MP3.', { needLogin: !!e.needLogin, rateLimited: !!e.rateLimited });
  }
}

async function handleAuthStatus(res) {
  sendJson(res, 200, auth.status());
}

async function handleAuthLogout(res) {
  sendJson(res, 200, auth.logout());
}

async function handleOAuthStart(res) {
  try {
    const r = await auth.startOAuth();
    sendJson(res, 200, r);
  } catch (e) {
    fail(res, e.status || 502, e.message || 'Nao foi possivel iniciar o login no Spotify.');
  }
}

async function handleCover(req, res, url) {
  const target = url.searchParams.get('url') || '';
  let u;
  try { u = new URL(target); } catch { return fail(res, 400, 'URL invalida.'); }
  if (u.protocol !== 'https:' || !COVER_HOSTS.has(u.hostname)) return fail(res, 400, 'Host de capa nao permitido.');
  try {
    const r = await fetch(u.href, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) return fail(res, r.status === 404 ? 404 : 502, 'Capa indisponivel.');
    const buf = Buffer.from(await r.arrayBuffer());
    res.writeHead(200, {
      'content-type': r.headers.get('content-type') || 'image/jpeg',
      'content-length': buf.length,
      'cache-control': 'public, max-age=604800',
      'access-control-allow-origin': '*',
    });
    res.end(buf);
  } catch {
    fail(res, 502, 'Erro ao buscar a capa.');
  }
}

function serveFile(req, res, file, contentType, opts) {
  opts = opts || {};
  let stat;
  try { stat = fs.statSync(file); } catch { return fail(res, 404, 'Arquivo nao encontrado.'); }

  const headers = {
    'content-type': contentType || MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'accept-ranges': 'bytes',
    'cache-control': opts.cache || 'no-cache',
  };
  if (opts.cors) {
    headers['access-control-allow-origin'] = '*';
    headers['access-control-allow-headers'] = '*';
  }

  let start = 0;
  let end = stat.size - 1;
  let status = 200;
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] || m[2])) {
      if (m[1] === '') {
        const n = parseInt(m[2], 10);
        start = Math.max(0, stat.size - n);
      } else {
        start = parseInt(m[1], 10);
      }
      if (m[1] && m[2]) end = Math.min(parseInt(m[2], 10), stat.size - 1);
      if (isNaN(start) || isNaN(end) || start > end || start >= stat.size) {
        res.writeHead(416, { 'content-range': `bytes */${stat.size}` });
        return res.end();
      }
      status = 206;
      headers['content-range'] = `bytes ${start}-${end}/${stat.size}`;
    }
  }
  headers['content-length'] = end - start + 1;
  res.writeHead(status, headers);
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => { try { res.destroy(); } catch {} });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = url.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'GET,HEAD,POST,OPTIONS',
      });
      return res.end();
    }

    if (p === '/api/auth/status' && req.method === 'GET') { await handleAuthStatus(res); return; }
    if (p === '/api/auth/logout' && req.method === 'POST') { await handleAuthLogout(res); return; }
    if (p === '/api/auth/oauth/start' && req.method === 'POST') { await handleOAuthStart(res); return; }
    if (p === '/api/auth/oauth/status' && req.method === 'GET') { sendJson(res, 200, auth.oauthStatus()); return; }

    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Metodo nao permitido.');

    if (p === '/api/search') { await handleSearch(res, url); return; }
    if (p.startsWith('/api/audio/')) {
      const id = decodeURIComponent(p.slice('/api/audio/'.length)).replace(/[^A-Za-z0-9]/g, '');
      if (!id) return fail(res, 400, 'Faixa invalida.');
      await handleAudio(req, res, id);
      return;
    }
    if (p === '/api/cover') { await handleCover(req, res, url); return; }

    // arquivos estaticos
    const rel = p === '/' ? '/index.html' : p;
    let file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(rel)));
    if (!file.startsWith(PUBLIC_DIR)) return fail(res, 400, 'Caminho invalido.');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      // rotas amigaveis: /termos -> /termos.html
      if (!path.extname(rel)) {
        const alt = path.join(PUBLIC_DIR, rel + '.html');
        if (fs.existsSync(alt)) file = alt;
      }
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (p.startsWith('/api/')) return fail(res, 404, 'Rota nao encontrada.');
      return serveFile(req, res, path.join(PUBLIC_DIR, 'index.html'), 'text/html; charset=utf-8', { cache: 'no-cache' });
    }
    return serveFile(req, res, file, undefined, {
      cache: /\.(html|js|css)$/i.test(file) ? 'no-cache' : 'public, max-age=3600',
    });
  } catch (e) {
    console.error('[erro]', e);
    try { fail(res, 500, 'Erro interno.'); } catch {}
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SpotDown rodando em http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});
