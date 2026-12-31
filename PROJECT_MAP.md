# PROJECT_MAP — SpotDown

Mapa técnico gerado pelo protocolo `/map` (skill `project-brain`) em 31/12/2026, a partir do `contexto.md`, da árvore de diretórios e dos símbolos do Serena (`get_symbols_overview` / `search_for_pattern`).
Negócio/visão geral: `contexto.md` · Continuidade: `STATE.md` · Instalação: `INSTALACAO.md` · Referência: `README.md`.

## Stack e comandos
- **Backend:** Node.js 18+ (testado v24), HTTP puro sem dependências npm (`package.json` sem `dependencies`).
- **Frontend:** HTML/CSS/JS estáticos + **JSZip** local (`public/vendor/jszip.min.js`); ZIP montado no navegador.
- **Mídia:** **SpotiRip Lossless** (Go/PlayPlay, binário Windows x64 em `tools/spotirip/`) baixa o áudio do Spotify; **ffmpeg** no PATH converte para MP3 320k.
- **Rodar:** `node server.js` (ou `npm start`) → `http://127.0.0.1:3000`; no Windows, duplo clique em `iniciar.bat` (sobe o servidor e abre o navegador).
- **Publicar:** `git add -A; git commit -m "..."; git push` — repo público `https://github.com/FellypePaim/SpotDown` (branch `main`).

## Árvore de diretórios
```
SpotDown/
├─ server.js                 HTTP puro: estáticos (no-cache) + roteador /api/* (linhas ~204–232)
├─ package.json              metadados npm; script start (sem deps)
├─ iniciar.bat               atalho Windows: cd, checa node/ffmpeg, node server.js, abre navegador
├─ lib/
│  ├─ spotify.js             parse de link, embed Spotify, busca/enriquecimento, Deezer, cache de metadados
│  ├─ spotify-auth.js        login por código (device-code) do SpotiRip; sessão e account em JSON
│  ├─ audio.js               ensureMp3: SpotiRip ogg320 → ffmpeg MP3 320k (tags+capa), 429, fallback alias
│  └─ track-aliases.js       mapa ALIASES: ID antigo → ID atual (faixas relistadas no Spotify)
├─ public/
│  ├─ index.html             página única: auth-bar, busca, resultado, loader (carrega jszip + main.js)
│  ├─ main.css               tema escuro/verde: layout, cards, lista de faixas, diálogos, status
│  ├─ main.js                SPA (IIFE): busca, login modal, seleção, ZIP em partes/concorrência, template
│  ├─ vendor/jszip.min.js    JSZip (cliente)
│  ├─ favicon.svg            ícone
│  └─ contato.html, privacidade.html, termos.html, aviso-legal.html   páginas do rodapé
├─ tools/spotirip/spotirip-lossless-windows-amd64/
│  ├─ spotirip-lossless.exe  binário v2026.12.26.1 (PlayPlay) — único executável do projeto
│  └─ README.md, docs/, licenses/, assets/, LICENSE, NOTICE, THIRD_PARTY.md
├─ study.cany/               investigação do site original (Craft Anything: evidence/, investigation/, journal/)
├─ .cache/                   runtime ignorado no Git (sessão + cache; apagar força novo login)
│  ├─ audio-full/<id>.mp3    MP3 320k com tags ID3 + capa embutida (chave = ID da faixa na playlist)
│  ├─ meta/tracks/<id>.json  metadados normalizados por faixa
│  └─ spotirip/              credentials.json (sessão ativa), account.json, credentials.old-429.json
├─ README.md / INSTALACAO.md referência técnica / guia passo a passo do usuário
├─ STATE.md / contexto.md    continuidade e decisões (project-brain)
└─ PROJECT_MAP.md / .gitignore
```

## Fluxo principal
1. **Busca:** frontend → `GET /api/search?url=...` → `lib/spotify.js` (`search`): `parseSpotifyUrl` + `resolveLink` + `fetchEmbed` + `enrichTrack` (embed por faixa, capa 640px, Deezer para álbum) → cache `.cache/meta/tracks`.
2. **Render:** faixa única = `buildTrackPanel` (cartão compacto); playlist/álbum = `buildPlaylistView` (lista vertical sem capas, checkbox, seleção, `splitParts` p/ 2–3 partes, template de nome).
3. **Download:** XHR `GET /api/audio/:id?v=full1` → `server.js:handleAudio` → `lib/audio.js:ensureMp3` (dedupe por `pending`; cache em `.cache/audio-full/<id>.mp3`).
4. **ZIP:** `onZipDownload` no cliente baixa só as selecionadas (até 3 em paralelo, retry 1× em 502/rede, para tudo em 429) e monta com JSZip na ordem original; `Cancelar` aborta os XHR (servidor mata o SpotiRip via `AbortController`).

## Rotas HTTP (`server.js`)
| Método e rota | Handler / módulo | Descrição |
|---|---|---|
| `GET /` + estáticos | `serveFile` | Arquivos de `public/` com `no-cache` (html/js/css); `HEAD` suportado |
| `GET /api/search?url=<link>` | `handleSearch` → `spotify.search` | Resolve o link: `{type, id, name, totalCount, tracks[]}`; 404 p/ link inválido |
| `GET /api/audio/:trackId?v=full1` | `handleAudio` → `audio.ensureMp3` | MP3 320k completo (Range/HEAD/OPTIONS/CORS). Erros: 401 `needLogin`, 422 (relistada/país), 429 `rateLimited`, 502, 504, 499 (abort) |
| `GET /api/cover?url=<url>` | `handleCover` | Proxy de capa; allowlist `COVER_HOSTS` (`*.scdn.co`, `image-cdn-*.spotifycdn.com`) |
| `GET /api/auth/status` | `handleAuthStatus` → `auth.status` | `{loggedIn, username, premium}` |
| `POST /api/auth/logout` | `handleAuthLogout` → `auth.logout` | Apaga sessão salva (`credentials.json`/`account.json`) |
| `POST /api/auth/oauth/start` | `handleOAuthStart` → `auth.startOAuth` | Inicia login por código; devolve `{url, code}` |
| `GET /api/auth/oauth/status` | `auth.oauthStatus` | `waiting` / `done` / `error` + `loggedIn`/`username` |
| `* /api/*` (desconhecido) | `fail(..., 404)` | JSON de erro |

## Estado persistido (sem banco de dados)
- Tudo em arquivos JSON/MP3 sob `.cache/` (tabela acima); `lib/spotify.js` também usa `mem` (Map em memória) para cache de resolução de links.
- Sessão do Spotify: `.cache/spotirip/credentials.json` (blob `{username, data, device_id}`, escrito pelo SpotiRip) + `account.json` (`{username, premium}`).

## Integrações externas
- **Spotify (embed público):** `https://open.spotify.com/embed/{track|playlist|album}/<id>` → `__NEXT_DATA__` (nome, artistas, duração, capa, ano); links `spotify.link`/`spotify.app.link` resolvidos por redirect; URIs `spotify:<tipo>:<id>`.
- **Deezer (API pública):** `https://api.deezer.com/search?q=...` — nome do álbum em playlists/fallback (`deezerLookup`).
- **SpotiRip Lossless (CLI):** `spotirip-lossless.exe --audio-quality ogg320 --debug-log <log> --credentials <cópia> -o <tmp> https://open.spotify.com/track/<id>`. Saída: `Open this URL to sign in: ...` / `Code: ...` (login), `Signed in as ...`, `Audio completed: <ogg>`, erro 403 replay/relistada, `--debug-log` com `POST /playplay/v1/key/... status=200|403|429`.
- **ffmpeg:** `-i <ogg> [-i <capa>] -map 0:a -map 1:v -c:a libmp3lame -b:a 320k -id3v2_version 3 -metadata title/artist/album/date` + `attached_pic`.
- **GitHub:** https://github.com/FellypePaim/SpotDown (público, `main`).

## Arquivos críticos — onde mexer
| Alteração | Arquivo / símbolos |
|---|---|
| Nova rota, estático, porta/host, proxy de capa | `server.js`: `handle*`, bloco de rotas (~204–232), `PORT`/`HOST`, `COVER_HOSTS` |
| Link, embed, busca, metadados, Deezer, cache de meta | `lib/spotify.js`: `parseSpotifyUrl`, `resolveLink`, `fetchEmbed`, `fetchTrackEmbed`, `enrichTrack`, `deezerLookup`, `toPublicTrack`, `mapLimit` |
| Login/código/sessão/logout | `lib/spotify-auth.js`: `startOAuth`, `loginCredReady`, `finalizeSignIn`, `oauthStatus`, `logout`, `status` |
| Download/429/aliases/conversão MP3 | `lib/audio.js`: `runSpotirip` (watcher 429 ≥20 s), `ensureMp3` (`runTrack` main/alias, ffmpeg), `AudioError`; `lib/track-aliases.js`: `ALIASES` |
| Lista/seleção/etapas/ZIP/template/modal login/faixa única | `public/main.js`: `buildPlaylistView`, `buildTrackRow`, `buildTrackPanel`, `splitParts`, `onZipDownload`, `xhrDownload`, `openLoginDialog`, `openZipSettings`, `ZIP_CONCURRENCY` |
| Estilo/tema | `public/main.css` (classes `.panel`, `.track-*`, `.status.quota`, `.dialog`, `.zip-*`) |
| Textos/estrutura da página e rodapé | `public/index.html`, `public/*.html` |
| Documentação / continuidade | `README.md`, `INSTALACAO.md`, `STATE.md`, `contexto.md` |

## Variáveis de ambiente
| Variável | Padrão | Onde | Para quê |
|---|---|---|---|
| `PORT` | `3000` | `server.js` | Porta HTTP |
| `HOST` | `127.0.0.1` | `server.js` | Interface (`0.0.0.0` expõe na rede) |
| `SPOTDOWN_FFMPEG` | `ffmpeg` | `lib/audio.js` (`FFMPEG`) | Caminho do executável do ffmpeg |
| `SPOTDOWN_SPOTIRIP` | `tools/spotirip/.../spotirip-lossless.exe` | `lib/spotify-auth.js` (`SPOTIRIP`; `audio.js` usa `auth.SPOTIRIP`) | Caminho do executável do SpotiRip |

## Regras e armadilhas
- **Sem Turnstile, sem donate/premium próprio**; branding SpotDown; áudio = faixa completa com a conta **Spotify Premium** do usuário (login por código em `https://spotify.com/pair?code=XXXX`).
- **`--audio-quality ogg320` é intencional:** 1 licença por faixa (o modo `best` pedia FLAC 24 + FLAC antes do OGG → 3+ licenças). O MP3 final é sempre 320k via ffmpeg.
- **Rate limit 429 (`/playplay/v1/key`):** passageiro (o SpotiRip repete e consegue); `runSpotirip` só desiste após **20 s** de 429 sem `200`. ~50–60 faixas por sessão; refazer login (Sair → Entrar) gera dispositivo novo e normalmente libera na hora. O login conclui assim que a credencial aparece (sem esperar a faixa-sonda).
- **Faixas relistadas (403 em todos os formatos):** `ensureMp3` tenta o ID atual em `lib/track-aliases.js`; o MP3 mantém ID/tags/capa originais. Sem alias ou `COUNTRY_RESTRICTED` (indisponível no país) → `AudioError 422`; o ZIP pula a faixa e continua.
- **`.cache/` fora do Git** (`.gitignore`): contém sessão do Spotify e MP3s; apagar exige login de novo.
- **Processos:** há outro `node server.js` de outro projeto na máquina — para reiniciar o SpotDown, matar apenas o dono da porta 3000.
