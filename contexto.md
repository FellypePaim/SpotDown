# Contexto — SpotDown

## Visão geral
Clone do **spotidown.co** (Spotify → MP3/ZIP) chamado **SpotDown**, em `C:\Users\Pioi\Documents\Projetos\SpotDown`.
Estado atual: baixa a **faixa completa** direto do Spotify com login do usuário (SpotiRip Lossless), converte para MP3 320kbps com tags + capa; playlists/álbuns viram ZIP no cliente. Ver `README.md`, `STATE.md` e `PROJECT_MAP.md` (mapa técnico: rotas, fluxo e arquivos críticos).

## Como rodar
`node server.js` → `http://127.0.0.1:3000` (no Windows: duplo clique em `iniciar.bat` — sobe o servidor e abre o navegador). Requer Node 18+, ffmpeg no PATH, conta Spotify Premium logada pelo modal do site (código `https://spotify.com/pair?code=XXXX`).

## Arquitetura
- `server.js` — HTTP puro sem deps: estáticos (`no-cache` p/ html/js/css), `/api/search?url=`, `/api/audio/:id` (Range/CORS; `401 needLogin` sem sessão), `/api/cover?url=`, `/api/auth/status`, `/api/auth/logout` (POST), `/api/auth/oauth/start` (POST), `/api/auth/oauth/status` (GET).
- `lib/spotify.js` — parse de link (open.spotify.com, spotify.link, spotify:), embed `__NEXT_DATA__`, enriquecimento por faixa, `deezerLookup` (álbum + preview), cache `.cache/meta/tracks/`. `audio.url = /api/audio/<id>?v=full1`, `size = duration*40`.
- `lib/spotify-auth.js` — login por código de dispositivo do SpotiRip: `startOAuth()` spawna `spotirip-lossless.exe --credentials <tmp> -o <tmpout> <faixa-sonda>` e faz parse de `Open this URL to sign in: <url>`, `Code: <code>`, `Signed in as <user>`; ao terminar copia credencial p/ `.cache/spotirip/credentials.json` e grava `account.json`. Sessão atual: conta Premium (usuário salvo apenas em `account.json`).
- `lib/audio.js` — `ensureMp3(track)`: copia credencial p/ tmp, roda SpotiRip com **`--audio-quality ogg320`** (1 licença por faixa) e `--debug-log <tmp>/spotirip-main.log` (matei se pedir login → `AudioError 401 needLogin`; observa o log: 3+ `status=429` em `/playplay/v1/key` sem `200` em **≥20 s** → mata e `AudioError 429 {rateLimited}`; persiste credencial de volta se mudou), encontra o arquivo baixado (`.ogg`), **se falhar sem áudio e houver alias em `lib/track-aliases.js` (faixa relistada, 403 em todos os formatos) tenta o ID atual no out-alias**, baixa capa, ffmpeg → MP3 320k com ID3 (`title`, `artist`, `album`, `date`) + capa (`attached_pic`), cache `.cache/audio-full/<id>.mp3`. Falha sem alias → `AudioError 422` ("relistada com ID novo ou indisponível no seu país").
- `lib/track-aliases.js` — mapa manual ID antigo → ID atual (13 entradas: 3 da ELETRONEJO 2027 + 10 da SERTANEJO RAIZ MODERNIZADO).
- `lib/spotify-auth.js` — login finaliza **assim que** `credentials` temporária existe (JSON válido com `username`+`data`) e "Signed in as" apareceu (checa a cada 250 ms; mata a faixa-sonda sem esperar o download dela).
- `public/main.js` — busca, painel da playlist/álbum (`buildPlaylistView`: cabeçalho + lista vertical de faixas sem capas com checkbox, nome, artista e duração + "Selecionar todas/Limpar seleção" + contador; `splitParts` para o seletor "Baixar em etapas: Tudo/2/3 partes" aplicado às **selecionadas**, padrão 2 acima de 45; ZIP só com as selecionadas, nome `- Parte N.zip` / `- selecionadas.zip`), faixa única em cartão compacto (`buildTrackPanel`, sem capa), modal de login por código (`openLoginDialog`), `ensureLoggedIn`, XHR com progresso, ZIP `ZIP_CONCURRENCY = 3` (linhas `.track-row` têm a API de painel: reset/setActive/setProgress/setDone/setError/status), diálogo de template do ZIP (localStorage), retry de 401/login e de erro rápido (502/rede).
- `tools/spotirip/spotirip-lossless-windows-amd64/spotirip-lossless.exe` — binário v2026.12.26.1 (SpotiRip Lossless, Go/PlayPlay).

## Achados (2026) sobre o Spotify
- Embed give preview 15–30s; faixas `COUNTRY_RESTRICTED` sem `audioPreview` (fallback Deezer era usado na fase "só preview").
- Zotify/librespot-python: login OAuth OK, mas Web API de metadados deu 429 em lote e, pior, `Audio key error, code: 1` — Spotify passou a negar chaves AES do librespot para contas que não tocaram em eSDK v1 recentemente (librespot#1649, go-librespot#279). Solução: SpotiRip Lossless (PlayPlay).
- Soloist (oficial): toca em tempo real no dispositivo (ruim p/ baixar) e exige API key + build expira em 90 dias.
- **Rate limit (HTTP 429 em `/playplay/v1/key/...`)**: limite do Spotify por rajada/sessão (~50–60 faixas com 1 licença por faixa). O 429 costuma ser passageiro (retries do SpotiRip conseguem); com `--audio-quality best` eram 3+ licenças/faixa (FLAC 24 e FLAC recusados antes do OGG 320) — trocado para `ogg320`. O servidor só desiste após ~20 s de 429 sem `200`. **Refazer o login** ("Sair" → "Entrar") gera dispositivo novo e normalmente libera na hora (comprovado 30/12 20:45:51, device `761ba6e1...`; sem refazer login pode levar vários minutos). Backoff do SpotiRip em 429: ~1s→2s→3s→…→20s (pode levar 70 s+ se pedir formato errado). Abort do request mata o SpotiRip.

## Publicação (GitHub)
- Repo público: https://github.com/FellypePaim/SpotDown (branch `main`; remoto `origin`). `.gitignore` ignora `.cache/` (sessão/MP3 ficam só locais); SpotiRip exe e JSZip versionados.
- `INSTALACAO.md` = guia de instalação/uso para iniciantes (Node 18+, ffmpeg, conta Premium, `node server.js`, login, uso, variáveis, troubleshooting). `README.md` = visão geral + referência técnica.
- Para atualizar: `git add -A; git commit -m "..."; git push` (gh CLI autenticado como FellypePaim; config local do repo já definida).

## Convenções
- Responder em pt-BR.
- Ao final de entregas relevantes, atualizar `STATE.md` e este `contexto.md`.
