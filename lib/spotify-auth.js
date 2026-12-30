'use strict';

// Login do Spotify (necessario para baixar a faixa completa via SpotiRip).
// Fluxo de codigo de dispositivo do SpotiRip Lossless: o programa mostra uma
// URL (spotify.com/pair?code=XXXX) e um codigo; o usuario aprova no navegador
// (funciona com conta criada por Facebook/Google/Apple) e a sessao fica salva
// em .cache/spotirip/credentials.json.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SPOTIRIP_DIR = path.join(ROOT, '.cache', 'spotirip');
const CREDENTIALS = path.join(SPOTIRIP_DIR, 'credentials.json');
const ACCOUNT = path.join(SPOTIRIP_DIR, 'account.json');
const SPOTIRIP = process.env.SPOTDOWN_SPOTIRIP || path.join(ROOT, 'tools', 'spotirip', 'spotirip-lossless-windows-amd64', 'spotirip-lossless.exe');
// Faixa usada so para disparar o login (o SpotiRip so mostra o codigo quando
// vai baixar algo). O arquivo baixado no login e descartado.
const LOGIN_TRACK = '05DdX8vwi9kiPbWr3fkeZp';

class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readAccount() {
  try {
    return JSON.parse(fs.readFileSync(ACCOUNT, 'utf8')) || {};
  } catch {
    return {};
  }
}

function hasCredentials() {
  try {
    return fs.existsSync(CREDENTIALS) && fs.statSync(CREDENTIALS).size > 20;
  } catch {
    return false;
  }
}

function status() {
  if (!hasCredentials()) return { loggedIn: false, username: '', premium: false };
  const acc = readAccount();
  let username = acc.username || '';
  if (!username) {
    try { username = JSON.parse(fs.readFileSync(CREDENTIALS, 'utf8')).username || ''; } catch {}
  }
  return { loggedIn: true, username, premium: acc.premium !== false };
}

const signIn = {
  state: 'idle', // idle | waiting | done | error
  url: '',
  code: '',
  error: '',
  child: null,
  tmpDir: '',
  credTmp: '',
  output: '',
  username: '',
  finished: false,
  timer: null,
  checkTimer: null,
};

function clearTimer() {
  if (signIn.timer) clearTimeout(signIn.timer);
  signIn.timer = null;
  if (signIn.checkTimer) clearInterval(signIn.checkTimer);
  signIn.checkTimer = null;
}

// O SpotiRip grava a credencial assim que o codigo e aprovado (antes de
// terminar a faixa-sonda). Assim que ela estiver valida e o "Signed in as"
// tiver aparecido, o login ja pode ser concluido — sem esperar a faixa-sonda
// (que pode ficar presa em retentativas se o Spotify estiver limitando).
function loginCredReady() {
  try {
    if (!/Signed in as/.test(signIn.output)) return false;
    if (!fs.existsSync(signIn.credTmp) || fs.statSync(signIn.credTmp).size <= 20) return false;
    const cred = JSON.parse(fs.readFileSync(signIn.credTmp, 'utf8'));
    return !!(cred && cred.username && cred.data);
  } catch {
    return false;
  }
}

function finalizeSignIn(ok, errMsg) {
  if (signIn.finished) return;
  signIn.finished = true;
  clearTimer();
  const child = signIn.child;
  signIn.child = null;
  if (child) { try { child.kill(); } catch {} }

  try {
    const credOk = fs.existsSync(signIn.credTmp) && fs.statSync(signIn.credTmp).size > 20;
    if (ok && credOk) {
      ensureDir(SPOTIRIP_DIR);
      fs.copyFileSync(signIn.credTmp, CREDENTIALS);
      let username = signIn.username;
      if (!username) {
        try { username = JSON.parse(fs.readFileSync(signIn.credTmp, 'utf8')).username || ''; } catch {}
      }
      fs.writeFileSync(ACCOUNT, JSON.stringify({ username, premium: true }));
      signIn.state = 'done';
      signIn.error = '';
    } else {
      signIn.state = 'error';
      signIn.error = errMsg || 'Nao foi possivel concluir o login no Spotify.';
    }
  } catch (e) {
    signIn.state = 'error';
    signIn.error = 'Falha ao salvar a sessao do Spotify: ' + e.message;
  }

  const tmp = signIn.tmpDir;
  if (tmp) setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} }, 800);
}

async function startOAuth() {
  if (hasCredentials()) return Object.assign({ loggedIn: true }, status());
  if (signIn.state === 'waiting' && signIn.url) return { loggedIn: false, url: signIn.url, code: signIn.code };

  if (signIn.child) { try { signIn.child.kill(); } catch {} }
  if (signIn.tmpDir) { try { fs.rmSync(signIn.tmpDir, { recursive: true, force: true }); } catch {} }
  clearTimer();
  ensureDir(SPOTIRIP_DIR);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spotdown-login-'));
  signIn.tmpDir = tmpDir;
  signIn.credTmp = path.join(tmpDir, 'credentials.json');
  const outDir = path.join(tmpDir, 'out');
  signIn.state = 'waiting';
  signIn.url = '';
  signIn.code = '';
  signIn.error = '';
  signIn.output = '';
  signIn.username = '';
  signIn.finished = false;

  let child;
  try {
    child = spawn(SPOTIRIP, [
      '--audio-quality', 'ogg320',
      '--credentials', signIn.credTmp,
      '-o', outDir,
      'https://open.spotify.com/track/' + LOGIN_TRACK,
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    signIn.state = 'error';
    signIn.error = 'Nao foi possivel executar o SpotiRip: ' + e.message;
    return { loggedIn: false, error: signIn.error };
  }
  signIn.child = child;

  const onData = (d) => {
    const text = String(d);
    signIn.output = (signIn.output + text).slice(-3000);
    const mUrl = signIn.output.match(/Open this URL to sign in:\s*(\S+)/);
    if (mUrl) signIn.url = mUrl[1];
    const mCode = signIn.output.match(/Code:\s*(\S+)/);
    if (mCode) signIn.code = mCode[1];
    const mUser = signIn.output.match(/Signed in as\s+(\S+)/);
    if (mUser) signIn.username = mUser[1];
    if (!signIn.finished && signIn.state === 'waiting' && loginCredReady()) finalizeSignIn(true, '');
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  signIn.checkTimer = setInterval(() => {
    if (!signIn.finished && signIn.state === 'waiting' && loginCredReady()) finalizeSignIn(true, '');
  }, 250);
  if (signIn.checkTimer.unref) signIn.checkTimer.unref();
  child.on('error', (err) => { signIn.output = (signIn.output + ' ' + err.message).slice(-3000); });
  child.on('close', () => {
    if (signIn.child === child) signIn.child = null;
    if (signIn.finished) return;
    const credOk = fs.existsSync(signIn.credTmp) && fs.statSync(signIn.credTmp).size > 20;
    const ok = credOk && /Signed in as/.test(signIn.output);
    const clean = signIn.output.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\s+/g, ' ').trim();
    finalizeSignIn(ok, ok ? '' : ('O login no Spotify nao foi concluido. ' + clean.slice(-200)));
  });

  signIn.timer = setTimeout(() => {
    if (signIn.state === 'waiting' && !signIn.finished) {
      finalizeSignIn(false, 'Tempo esgotado aguardando a aprovacao no Spotify. Tente de novo.');
    }
  }, 10 * 60 * 1000);
  if (signIn.timer.unref) signIn.timer.unref();

  // Espera a URL/codigo aparecerem (normalmente < 2s).
  const started = Date.now();
  while (Date.now() - started < 15000) {
    if (signIn.url) return { loggedIn: false, url: signIn.url, code: signIn.code };
    if (signIn.finished || signIn.state === 'error') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (signIn.url) return { loggedIn: false, url: signIn.url, code: signIn.code };
  if (signIn.state === 'waiting') {
    const detail = signIn.output.replace(/\s+/g, ' ').trim().slice(-200);
    return { loggedIn: false, error: 'O SpotiRip nao respondeu a tempo.' + (detail ? ' ' + detail : '') };
  }
  return { loggedIn: false, error: signIn.error || 'Nao foi possivel iniciar o login.' };
}

function oauthStatus() {
  if (signIn.state === 'waiting' && !signIn.finished) {
    return { state: 'waiting', loggedIn: false, username: '', premium: false, url: signIn.url, code: signIn.code, error: '' };
  }
  if (signIn.state === 'error' && !hasCredentials()) {
    return { state: 'error', loggedIn: false, username: '', premium: false, url: signIn.url, code: signIn.code, error: signIn.error };
  }
  if (hasCredentials()) {
    return Object.assign({ state: 'done', url: '', code: '', error: '' }, status());
  }
  return { state: signIn.state, loggedIn: false, username: '', premium: false, url: signIn.url || '', code: signIn.code || '', error: signIn.error || '' };
}

function logout() {
  clearTimer();
  if (signIn.child) { try { signIn.child.kill(); } catch {} signIn.child = null; }
  if (signIn.tmpDir) { try { fs.rmSync(signIn.tmpDir, { recursive: true, force: true }); } catch {} }
  signIn.state = 'idle';
  signIn.url = '';
  signIn.code = '';
  signIn.error = '';
  signIn.username = '';
  signIn.finished = false;
  for (const f of [CREDENTIALS, ACCOUNT]) {
    try { fs.unlinkSync(f); } catch {}
  }
  return { loggedIn: false };
}

module.exports = {
  AuthError,
  CREDENTIALS,
  SPOTIRIP,
  SPOTIRIP_DIR,
  status,
  logout,
  hasCredentials,
  startOAuth,
  oauthStatus,
};
