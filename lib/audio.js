'use strict';

// Audio: baixa a faixa COMPLETA direto do Spotify via SpotiRip Lossless
// (usa o novo esquema de chaves PlayPlay; funciona com contas novas criadas
// por Facebook/Google/e-mail). O arquivo baixado (OGG 320 ou FLAC) e convertido
// para MP3 320kbps com tags ID3 + capa (ffmpeg). Cache em .cache/audio-full.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const auth = require('./spotify-auth');
const { ALIASES } = require('./track-aliases');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const ROOT = path.join(__dirname, '..');
const CACHE_DIR = path.join(ROOT, '.cache');
const AUDIO_DIR = path.join(CACHE_DIR, 'audio-full');
const FFMPEG = process.env.SPOTDOWN_FFMPEG || 'ffmpeg';
const SPOTIRIP = auth.SPOTIRIP;

const pending = new Map(); // trackId -> Promise<arquivo mp3>

class AudioError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    if (extra) Object.assign(this, extra);
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function run(cmd, args, opts) {
  opts = opts || {};
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = opts.timeout
      ? setTimeout(() => {
          try { child.kill(); } catch {}
          reject(new Error(`${path.basename(cmd)} excedeu o tempo limite`));
        }, opts.timeout)
      : null;

    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(new Error(`Falha ao executar ${cmd}: ${err.message}`));
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (code === 0) return resolve({ stdout, stderr });
      const tail = (stderr || stdout || `${cmd} saiu com codigo ${code}`).trim().split(/\r?\n/).slice(-5).join(' ');
      reject(new Error(tail));
    });
  });
}

async function fetchBuffer(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status} ao baixar ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

function cleanOutput(s) {
  return String(s || '')
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' | ');
}

function findAudioFile(dir) {
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (/\.(flac|ogg|m4a|mp3|opus)$/i.test(e.name)) return full;
    }
  }
  return null;
}

// Roda o SpotiRip para UMA faixa. Se ele pedir login ("Open this URL to sign
// in") mata o processo e sinaliza que a sessao expirou. Se o Spotify estiver
// limitando (HTTP 429 em /playplay/v1/key), desiste em poucos segundos com
// AudioError 429 em vez de ficar 5 min retentando (o usuario refaz o login e
// tenta de novo na hora).
function runSpotirip(credPath, outDir, trackId, timeoutMs, signal, logPath) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      reject(new AudioError(499, 'Cancelado'));
      return;
    }
    // O audio final e sempre MP3 320k (convertido pelo ffmpeg), entao pedimos
    // direto o OGG Vorbis 320: gasta 1 licenca por faixa em vez de 3+ (best
    // tenta FLAC 24 e FLAC antes, que o Spotify recusa e conta para o limite).
    const args = ['--audio-quality', 'ogg320'];
    if (logPath) args.push('--debug-log', logPath);
    args.push('--credentials', credPath, '-o', outDir, 'https://open.spotify.com/track/' + trackId);
    const child = spawn(SPOTIRIP, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

    let out = '';
    let done = false;
    let killedForLogin = false;
    let logTimer = null;
    let logPos = 0;
    let logBuf = '';
    const clearLogTimer = () => {
      if (logTimer) { clearInterval(logTimer); logTimer = null; }
    };
    const finish = (err, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearLogTimer();
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve(value);
    };
    const onAbort = () => {
      if (done) return;
      try { child.kill(); } catch {}
      finish(new AudioError(499, 'Cancelado'));
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      finish(new AudioError(504, 'O Spotify demorou para baixar a faixa. Tente novamente.'));
    }, timeoutMs);

    // Observa o --debug-log do SpotiRip: varios 429 seguidos na licenca
    // (/playplay/v1/key/...) significam que a conta tomou rate limit.
    // Atencao: o 429 do Spotify costuma ser passageiro (o proprio SpotiRip
    // repete e consegue) e faixas relistadas (403 em todos os formatos) nunca
    // dao 200 — por isso so acusamos limite depois de ~12 s de 429 sem 200.
    if (logPath) {
      let first429At = 0;
      let count429 = 0;
      let saw200 = false;
      const checkLog = () => {
        if (done) return;
        let st;
        try { st = fs.statSync(logPath); } catch { return; }
        if (st.size <= logPos) return;
        try {
          const fd = fs.openSync(logPath, 'r');
          try {
            const len = Math.min(st.size - logPos, 65536);
            const buf = Buffer.alloc(len);
            const n = fs.readSync(fd, buf, 0, len, logPos);
            logPos += n;
            logBuf += buf.slice(0, n).toString('utf8');
          } finally {
            try { fs.closeSync(fd); } catch {}
          }
        } catch { return; }
        let nl;
        while ((nl = logBuf.indexOf('\n')) >= 0) {
          const line = logBuf.slice(0, nl);
          logBuf = logBuf.slice(nl + 1);
          const m = /\/playplay\/v1\/key\/\S+.*status=(\d+)/.exec(line);
          if (!m) continue;
          const code = Number(m[1]);
          if (code === 200) {
            saw200 = true;
            count429 = 0;
            first429At = 0;
          } else if (code === 429) {
            count429++;
            if (!first429At) first429At = Date.now();
            if (!saw200 && count429 >= 3 && Date.now() - first429At >= 20000) {
              try { child.kill(); } catch {}
              finish(new AudioError(429, 'O Spotify limitou os downloads (429). Aguarde alguns segundos e clique em Baixar de novo — se continuar, faca Sair e Entre no Spotify (Sair → Entrar) para liberar na hora: o que ja baixou fica pronto.', { rateLimited: true }));
              return;
            }
          }
        }
      };
      logTimer = setInterval(checkLog, 400);
    }

    const onData = (d) => {
      out = (out + String(d)).slice(-4000);
      if (!killedForLogin && /Open this URL to sign in/i.test(out)) {
        killedForLogin = true;
        try { child.kill(); } catch {}
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => {
      finish(new AudioError(502, 'Falha ao executar o SpotiRip: ' + err.message));
    });
    child.on('close', () => {
      if (done) return;
      finish(null, { login: killedForLogin, out });
    });
  });
}

// Garante o MP3 completo em cache e devolve o caminho do arquivo.
async function ensureMp3(track, opts) {
  const signal = opts && opts.signal;
  if (!track || !track.id) throw new AudioError(400, 'Faixa invalida.');
  ensureDir(AUDIO_DIR);
  const out = path.join(AUDIO_DIR, track.id + '.mp3');
  if (fs.existsSync(out) && fs.statSync(out).size > 2000) return out;
  if (pending.has(track.id)) return pending.get(track.id);

  const p = (async () => {
    if (!auth.hasCredentials()) {
      throw new AudioError(401, 'Entre com sua conta do Spotify para baixar a faixa completa.', { needLogin: true });
    }

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spotdown-full-'));
    try {
      // 1) baixa o audio original do Spotify (SpotiRip) usando uma copia da sessao
      const origCred = fs.readFileSync(auth.CREDENTIALS);
      const credCopy = path.join(tmp, 'credentials.json');
      fs.writeFileSync(credCopy, origCred);

      // Roda o SpotiRip uma vez para um ID, persistindo a sessao se renovada.
      const runTrack = async (trackIdToTry, tag) => {
        const outDir = path.join(tmp, 'out-' + tag);
        const logPath = path.join(tmp, 'spotirip-' + tag + '.log');
        const rr = await runSpotirip(credCopy, outDir, trackIdToTry, 330000, signal, logPath);
        // Se o SpotiRip renovou a sessao, persiste de volta (sem sobrescrever
        // uma sessao alterada por outro download ao mesmo tempo).
        try {
          const newCred = fs.readFileSync(credCopy);
          if (!newCred.equals(origCred)) {
            const cur = fs.readFileSync(auth.CREDENTIALS);
            if (cur.equals(origCred)) fs.writeFileSync(auth.CREDENTIALS, newCred);
          }
        } catch {}
        return { r: rr, outDir };
      };

      let res = await runTrack(track.id, 'main');
      if (res.r.login) {
        throw new AudioError(401, 'Sua sessao do Spotify expirou. Entre novamente.', { needLogin: true });
      }
      let craft = cleanOutput(res.r.out);
      let audioPath = findAudioFile(res.outDir);

      // Faixa relistada com ID novo (o Spotify devolve 403 em todos os
      // formatos para o ID antigo): tenta o ID atual da mesma gravacao.
      const aliasId = ALIASES[track.id];
      if (!audioPath && aliasId) {
        res = await runTrack(aliasId, 'alias');
        if (res.r.login) {
          throw new AudioError(401, 'Sua sessao do Spotify expirou. Entre novamente.', { needLogin: true });
        }
        craft = cleanOutput(res.r.out);
        audioPath = findAudioFile(res.outDir);
      }

      if (!audioPath) {
        if (/sign in|login|expired|unauthor/i.test(craft)) {
          throw new AudioError(401, 'Sua sessao do Spotify expirou. Entre novamente.', { needLogin: true });
        }
        if (/re-listed under a new ID/i.test(craft)) {
          throw new AudioError(422, 'O Spotify recusou esta faixa em todos os formatos (faixa relistada com um ID novo ou indisponivel no seu pais).');
        }
        throw new AudioError(502, 'Nao foi possivel baixar a faixa completa no Spotify. ' + craft.slice(-240));
      }

      // 2) capa
      let coverPath = null;
      const coverUrl = (track.album && track.album.coverUrl) || track.coverUrl;
      if (coverUrl) {
        try {
          const buf = await fetchBuffer(coverUrl);
          if (buf.length > 500) {
            coverPath = path.join(tmp, 'cover.jpg');
            fs.writeFileSync(coverPath, buf);
          }
        } catch {}
      }

      // 3) MP3 320k + tags + capa (ffmpeg) - aceita OGG, FLAC, M4A...
      const year = String((track.album && track.album.releaseDate) || track.releaseDate || '').slice(0, 4);
      const ff = ['-y', '-loglevel', 'error', '-i', audioPath];
      if (coverPath) ff.push('-i', coverPath);
      ff.push('-map', '0:a');
      if (coverPath) ff.push('-map', '1:v', '-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
      ff.push(
        '-c:a', 'libmp3lame', '-b:a', '320k', '-id3v2_version', '3',
        '-metadata', 'title=' + (track.name || ''),
        '-metadata', 'artist=' + ((track.artists || []).join(', ') || '')
      );
      if (track.album && track.album.name) ff.push('-metadata', 'album=' + track.album.name);
      if (year) ff.push('-metadata', 'date=' + year);
      if (coverPath) ff.push('-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)');
      const part = out + '.part.mp3';
      ff.push(part);
      await run(FFMPEG, ff, { timeout: 180000 });
      fs.renameSync(part, out);
      return out;
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    }
  })();

  pending.set(track.id, p);
  try {
    return await p;
  } finally {
    pending.delete(track.id);
  }
}

module.exports = { ensureMp3, AudioError };
