'use strict';

// Metadados do Spotify sem autenticacao:
//  - lista de faixas / nome / capa: pagina publica de embed (__NEXT_DATA__)
//  - artistas estruturados, capa 640px, ano: embed de cada faixa
//  - nome do album (em playlists): busca publica do Deezer (enriquecimento)

const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const CACHE_DIR = path.join(__dirname, '..', '.cache');
const TRACKS_DIR = path.join(CACHE_DIR, 'meta', 'tracks');

const mem = new Map(); // trackId -> Promise<meta>

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function normalizeText(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickVisualCover(visual) {
  const imgs = (visual && visual.image) || [];
  let best = null;
  for (const im of imgs) {
    if (!im || !im.url) continue;
    if (!best || (im.maxWidth || 0) > (best.maxWidth || 0)) best = im;
  }
  return best ? best.url : null;
}

function coverFromEntity(entity) {
  const fromCoverArt = entity && entity.coverArt && entity.coverArt.sources && entity.coverArt.sources[0] && entity.coverArt.sources[0].url;
  return fromCoverArt || pickVisualCover(entity && entity.visualIdentity) || null;
}

async function fetchSpotify(url, asJson) {
  return fetch(url, {
    headers: {
      'user-agent': UA,
      'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
      accept: asJson ? 'application/json' : 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
  });
}

// Aceita: https://open.spotify.com/<tipo>/<id> (com ou sem /intl-xx),
// /embed/<tipo>/<id>, spotify:<tipo>:<id> e links do proprio texto.
function parseSpotifyUrl(input) {
  const s = String(input || '').trim();
  const uri = s.match(/^spotify:(track|album|playlist):([A-Za-z0-9]+)$/i);
  if (uri) return { type: uri[1].toLowerCase(), id: uri[2] };

  let u;
  try { u = new URL(s); } catch { return null; }
  if (!/(^|\.)spotify\.com$/i.test(u.hostname)) return null;

  const parts = u.pathname.split('/').filter(Boolean);
  while (parts.length && (/^intl-/.test(parts[0]) || parts[0] === 'embed')) parts.shift();
  const type = (parts[0] || '').toLowerCase();
  const id = parts[1] || '';
  if (!['track', 'album', 'playlist'].includes(type) || !/^[A-Za-z0-9]+$/.test(id)) return null;
  return { type, id };
}

async function resolveLink(input) {
  const s = String(input || '').trim();
  if (!s) throw new HttpError(400, 'Informe um link do Spotify.');

  const direct = parseSpotifyUrl(s);
  if (direct) return direct;

  // links do proprio texto (ex.: alguem colou "Ouça: https://open.spotify.com/track/...")
  const m2 = s.match(/open\.spotify\.com\/[^\s]+/i);
  if (m2) {
    const p = parseSpotifyUrl('https://' + m2[0]);
    if (p) return p;
  }

  // links curtos: spotify.link/XXXX e spotify.app.link/XXXX
  const m = s.match(/(?:https?:\/\/)?(spotify\.link|spotify\.app\.link)\/([^\s?#]+)/i);
  if (m) {
    let shortUrl = m[0];
    if (!/^https?:\/\//i.test(shortUrl)) shortUrl = 'https://' + shortUrl;
    let finalUrl = shortUrl;
    try {
      const res = await fetchSpotify(shortUrl);
      finalUrl = res.url || shortUrl;
      try { if (res.body && res.body.cancel) await res.body.cancel(); } catch {}
    } catch {}
    const p = parseSpotifyUrl(finalUrl);
    if (p) return p;
    throw new HttpError(400, 'Nao foi possivel resolver o link curto do Spotify.');
  }

  throw new HttpError(400, 'Link invalido. Use um link open.spotify.com, spotify.link ou spotify.app.link.');
}

async function fetchEmbed(type, id) {
  const res = await fetchSpotify(`https://open.spotify.com/embed/${type}/${id}`);
  if (!res.ok) throw new HttpError(502, `O Spotify respondeu ${res.status} ao buscar o ${type}.`);
  const html = await res.text();
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  let entity = null;
  if (m) {
    try { entity = JSON.parse(m[1]).props.pageProps.state.data.entity; } catch {}
  }
  if (!entity) throw new HttpError(404, 'Nao encontrei esse conteudo no Spotify (link invalido, privado ou removido).');
  return entity;
}

async function fetchTrackEmbed(trackId) {
  const res = await fetchSpotify(`https://open.spotify.com/embed/track/${trackId}`);
  if (!res.ok) throw new Error('embed ' + res.status);
  const html = await res.text();
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('sem dados');
  const ent = JSON.parse(m[1]).props.pageProps.state.data.entity;
  if (!ent || ent.type !== 'track') throw new Error('sem entidade');
  return {
    id: ent.id || trackId,
    name: ent.title || ent.name || '',
    artists: (ent.artists || []).map((a) => a.name).filter(Boolean),
    duration: ent.duration || 0,
    releaseDate: (ent.releaseDate && ent.releaseDate.isoString) || null,
    coverUrl: pickVisualCover(ent.visualIdentity) || null,
    previewUrl: (ent.audioPreview && ent.audioPreview.url) || null,
  };
}

// Busca publica do Deezer (sem chave): nome do album e preview de 30s.
// Tenta primeiro a consulta exata; se nao achar (comum em titulos com "feat."
// ou sufixo de remix), tenta artista + titulo limpo. Confere o titulo.
async function deezerLookup(trackName, artists) {
  if (!trackName) return null;
  const artist = (artists && artists[0]) || '';
  const cleanName = String(trackName)
    .replace(/\s*[([][^)\]]*[)\]]/g, ' ')
    .replace(/\s+-\s+.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const queries = [
    `track:"${String(trackName).replace(/"/g, ' ')}" artist:"${String(artist).replace(/"/g, ' ')}"`,
    `${artist} ${cleanName || trackName}`.trim(),
  ];
  const seen = new Set();
  for (const q of queries) {
    let j;
    try {
      const res = await fetch('https://api.deezer.com/search?q=' + encodeURIComponent(q) + '&limit=3', {
        headers: { 'user-agent': UA },
      });
      if (!res.ok) continue;
      j = await res.json().catch(() => null);
    } catch {
      continue;
    }
    for (const d of (j && j.data) || []) {
      if (!d || seen.has(d.id)) continue;
      seen.add(d.id);
      const a = normalizeText(d.title || '');
      const b = normalizeText(trackName);
      const c = normalizeText(cleanName);
      const matchesFull = a && b && (a === b || a.includes(b) || b.includes(a));
      const matchesClean = a && c && (a === c || a.includes(c));
      if (!matchesFull && !matchesClean) continue;
      return {
        albumName: d.album && d.album.title ? d.album.title : null,
        previewUrl: d.preview ? d.preview : null,
      };
    }
  }
  return null;
}

function readTrackCache(id) {
  try {
    const f = path.join(TRACKS_DIR, id + '.json');
    if (fs.existsSync(f)) {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      // Entradas antigas (sem previewUrl) sao re-buscadas para ganhar o preview.
      // previewResolved marca que o fallback do Deezer ja foi tentado (mesmo sem sucesso).
      if (j && j.id && j.name && j.album && typeof j.album.name === 'string' && (j.previewUrl || j.previewResolved === true)) return j;
    }
  } catch {}
  return null;
}

async function enrichTrack(trackId, hint) {
  hint = hint || {};
  if (mem.has(trackId)) return mem.get(trackId);

  const cached = readTrackCache(trackId);
  // Cache definitivo quando ja temos o album resolvido (ou quando o contexto
  // e um album, cujo nome e a propria fonte oficial).
  if (cached && (cached.album.name || !hint.albumName)) return cached;

  const p = (async () => {
    let emb = null;
    try { emb = await fetchTrackEmbed(trackId); } catch {}

    const name = (emb && emb.name) || hint.name || trackId;
    let artists = emb && emb.artists && emb.artists.length ? emb.artists : Array.isArray(hint.artists) ? hint.artists : [];
    artists = artists.map((a) => String(a).trim()).filter(Boolean);

    const duration = (emb && emb.duration) || hint.duration || 0;
    const releaseDate = (emb && emb.releaseDate) || hint.releaseDate || null;
    const coverUrl = (emb && emb.coverUrl) || hint.coverUrl || null;
    let previewUrl = (emb && emb.previewUrl) || null;

    let albumName = hint.albumName || '';
    if (!albumName || !previewUrl) {
      const dz = await deezerLookup(name, artists).catch(() => null);
      if (!albumName) albumName = (dz && dz.albumName) || '';
      if (!previewUrl) previewUrl = (dz && dz.previewUrl) || '';
    }

    const meta = {
      id: trackId,
      name,
      artists,
      duration,
      releaseDate,
      coverUrl,
      previewUrl: previewUrl || '',
      previewResolved: true,
      album: {
        name: albumName,
        releaseDate: releaseDate || hint.releaseDate || null,
        coverUrl: hint.albumCoverUrl || coverUrl,
      },
    };

    ensureDir(TRACKS_DIR);
    try { fs.writeFileSync(path.join(TRACKS_DIR, trackId + '.json'), JSON.stringify(meta)); } catch {}
    return meta;
  })();

  mem.set(trackId, p);
  try {
    return await p;
  } catch (e) {
    mem.delete(trackId);
    throw e;
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

function toPublicTrack(meta) {
  return {
    id: meta.id,
    name: meta.name,
    artists: meta.artists || [],
    duration: meta.duration || 0,
    album: {
      name: (meta.album && meta.album.name) || '',
      releaseDate: (meta.album && meta.album.releaseDate) || meta.releaseDate || null,
      coverUrl: (meta.album && meta.album.coverUrl) || meta.coverUrl || '',
    },
    audio: {
      // ?v=full1 evita o navegador usar previews antigos que ficaram no cache
      url: '/api/audio/' + encodeURIComponent(meta.id) + '?v=full1',
      // mesma estimativa do original: duracao(ms) * 40 = bytes a 320kbps
      size: Math.max(0, Math.round((meta.duration || 0) * 40)),
    },
  };
}

async function search(input) {
  const { type, id } = await resolveLink(input);
  const entity = await fetchEmbed(type, id);
  const entityType = String(entity.type || type).toLowerCase();

  if (entityType === 'track') {
    const meta = await enrichTrack(entity.id || id, {
      name: entity.title || entity.name || '',
      artists: (entity.artists || []).map((a) => a.name).filter(Boolean),
      duration: entity.duration || 0,
      releaseDate: (entity.releaseDate && entity.releaseDate.isoString) || null,
      coverUrl: pickVisualCover(entity.visualIdentity) || null,
    });
    return { type: 'track', id: meta.id, name: meta.name, coverUrl: meta.coverUrl || '', totalCount: 1, tracks: [toPublicTrack(meta)] };
  }

  const isAlbum = entityType === 'album';
  const albumName = isAlbum ? entity.name || entity.title || '' : undefined;
  const albumCover = coverFromEntity(entity);
  const items = Array.isArray(entity.trackList) ? entity.trackList : [];
  if (!items.length) throw new HttpError(404, 'Nenhuma faixa encontrada nesse link.');

  const tracks = await mapLimit(items, 6, async (it) => {
    const tid = String(it.uri || '').split(':').pop();
    const subtitle = it.subtitle ? String(it.subtitle).split(/\s*,\s*/).filter(Boolean) : [];
    const meta = await enrichTrack(tid, {
      name: it.title || it.name || '',
      artists: subtitle,
      duration: it.duration || 0,
      albumName,
      coverUrl: isAlbum ? albumCover : null,
    });
    if (isAlbum) {
      // Num album, o nome do album e o da entidade (fonte oficial).
      meta.album = {
        name: entity.name || entity.title || '',
        releaseDate: meta.album.releaseDate || meta.releaseDate || null,
        coverUrl: meta.album.coverUrl || meta.coverUrl || albumCover || '',
      };
      try { fs.writeFileSync(path.join(TRACKS_DIR, tid + '.json'), JSON.stringify(meta)); } catch {}
    }
    return toPublicTrack(meta);
  });

  return {
    type: isAlbum ? 'album' : 'playlist',
    id: entity.id || id,
    name: entity.name || entity.title || (isAlbum ? 'Album' : 'Playlist'),
    coverUrl: albumCover || '',
    totalCount: tracks.length,
    tracks,
  };
}

module.exports = { search, HttpError, parseSpotifyUrl, normalizeText };
