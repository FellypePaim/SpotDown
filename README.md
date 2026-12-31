# SpotDown

Clone funcional do [spotidown.co](https://spotidown.co/): cole um link do Spotify (faixa, playlist ou álbum), busque as faixas e baixe a **faixa completa** em MP3 320kbps ou um ZIP com todas.

- **Sem captcha / Cloudflare Turnstile**
- **Sem donate / premium do site**: o download é liberado com a sua própria conta Spotify Premium
- Branding próprio (SpotDown)

## Como rodar

Requisitos: **Node.js 18+**, **ffmpeg** no `PATH` e uma **conta Spotify Premium**.

```powershell
git clone https://github.com/FellypePaim/SpotDown.git
cd SpotDown
node server.js
```

Ou, no Windows, dê **dois cliques em `iniciar.bat`** (ele abre o servidor e o navegador em `http://127.0.0.1:3000`).

Abra `http://127.0.0.1:3000`. Também dá para abrir com um link direto: `http://127.0.0.1:3000/?url=https%3A%2F%2Fopen.spotify.com%2Ftrack%2F...`

> **Novo por aqui?** O passo a passo completo (baixar, instalar Node/ffmpeg, configurar, login e solução de problemas) está em **[INSTALACAO.md](INSTALACAO.md)**.

### Variáveis de ambiente

| Variável | Padrão | Para quê |
|---|---|---|
| `PORT` | `3000` | Porta do servidor |
| `HOST` | `127.0.0.1` | Interface de escuta (use `0.0.0.0` para expor na rede) |
| `SPOTDOWN_FFMPEG` | `ffmpeg` | Caminho do executável do ffmpeg |
| `SPOTDOWN_SPOTIRIP` | `tools/spotirip/spotirip-lossless-windows-amd64/spotirip-lossless.exe` | Caminho do executável do SpotiRip |

## Login do Spotify (uma vez)

O download da faixa completa exige login (o site guarda só a sessão gerada; a senha nunca é salva):

1. Clique em **"Entrar com o Spotify"** (ou em "Baixar" — o modal abre sozinho).
2. O modal mostra um **código** e o botão **"Abrir página do Spotify"** (`https://spotify.com/pair?code=XXXX`).
3. Entre na sua conta (funciona com conta criada por **e-mail, Facebook, Google ou Apple**) e aprove o código.
4. A sessão fica salva em `.cache/spotirip/credentials.json` e o modal fecha sozinho. Botão **"Sair"** apaga a sessão.

## Como funciona

- **Busca / metadados**: páginas públicas de embed do Spotify (`open.spotify.com/embed/<tipo>/<id>` → `__NEXT_DATA__`), com um embed por faixa para artistas, capa 640px e ano. Para playlists, o nome do álbum vem da API pública do Deezer. Cache em `.cache/meta/tracks/`.
- **Áudio (faixa completa)**: [SpotiRip Lossless](https://github.com/mcbabel/SpotiRip-Lossless) (binário Windows em `tools/spotirip/`) baixa o áudio original direto do Spotify usando o novo esquema de chaves **PlayPlay** (necessário para contas atuais — o librespot/Zotify clássico leva `audio key error 1`). O SpotiRip é chamado por faixa com `--audio-quality ogg320`: pede **direto o OGG Vorbis 320 kbps**, gastando **1 licença por faixa** (o modo `best` tentava FLAC 24-bit e FLAC antes, que o Spotify recusa e contam para o rate limit), com uma cópia da sessão para cada download; se a sessão for renovada, o arquivo principal é atualizado.
- **Conversão**: o arquivo baixado (OGG Vorbis 320 kbps) passa pelo ffmpeg → **MP3 320kbps** com tags ID3 (**título, artistas, álbum, ano**) e **capa embutida**. Cache em `.cache/audio-full/<id>.mp3`.
- **ZIP e progresso**: no painel da playlist/álbum as faixas aparecem em uma lista vertical (nome, artista e duração, sem capas) com **caixa de seleção por faixa**; por padrão todas vêm marcadas e dá para marcar/desmarcar clicando na linha ou na caixa, além de "Selecionar todas / Limpar seleção". O botão **Baixar ZIP** baixa só as faixas selecionadas (ou "Baixar N selecionadas"); se as selecionadas passarem de 30, aparece o seletor **Baixar em etapas: Tudo · 2 partes · 3 partes** (padrão 2 acima de 45), que divide as faixas selecionadas em partes equilibradas e gera um ZIP por parte (`<playlist> - Parte N.zip`), mantendo o índice original no template `{number}`. A montagem é feita no cliente com JSZip, com **3 faixas baixadas em paralelo** (`ZIP_CONCURRENCY` em `public/main.js` — o SpotiRip recomenda 1–3 simultâneas para não tomar rate limit do Spotify), na ordem original; faixas com erro temporário (timeout/5xx) são tentadas de novo 1 vez; nomes seguem o template configurável na engrenagem (`{number} {name} {artist} {album} {releaseDate}`, padrão `{number}. {artist} - {name}`, com Restaurar). Uma faixa isolada mostra um cartão compacto (nome, artista, duração) com "Baixar (X MB)" e o botão de salvar a capa.
- **Cache**: apagar `.cache/` é seguro (só perde metadados/MP3 em cache e exige login de novo).

### Endpoints

| Rota | Descrição |
|---|---|
| `GET /api/search?url=<link>` | Resolve o link e devolve `{type, id, name, totalCount, tracks:[{id, name, artists, duration, album:{name, releaseDate, coverUrl}, audio:{url, size}}]}` |
| `GET /api/audio/:trackId?v=full1` | MP3 320kbps completo com tags + capa (`Range` suportado). Sem login → `401 {needLogin:true}` |
| `GET /api/cover?url=<url>` | Proxy de capa (allowlist `*.scdn.co`, `*.spotifycdn.com`) |
| `GET /api/auth/status` | `{loggedIn, username, premium}` |
| `POST /api/auth/oauth/start` | Inicia o login por código (devolve `{url, code}`) |
| `GET /api/auth/oauth/status` | Estado do login: `waiting` / `done` / `error` |
| `POST /api/auth/logout` | Apaga a sessão salva |

Links aceitos: `open.spotify.com/track|album|playlist/...` (com ou sem `/intl-xx`), `spotify:track:...`, `spotify.link/...`, `spotify.app.link/...`.

## Limitações conhecidas

- Exige conta **Spotify Premium** (o SpotiRip usa o áudio premium; quando o FLAC não está disponível, usa OGG Vorbis 320).
- O tamanho mostrado nos botões é a estimativa `duração(ms) × 40` (≈ 320kbps); o progresso real usa o `Content-Length`.
- O embed do Spotify limita playlists longas (cerca de 100 faixas).
- 1ª vez de cada faixa leva ~5–10s (sessão + download + conversão do MP3); com 3 em paralelo, uma playlist de 50–100 faixas leva alguns minutos; depois fica em cache no servidor e no navegador (o navegador lembra das já baixadas, e o servidor serve as em cache na hora).
- **Rate limit do Spotify (429)**: o Spotify limita rajadas (~50–60 faixas por sessão/dispositivo, com 1 licença por faixa no modo `ogg320`). O 429 costuma ser **passageiro** (o SpotiRip repete e consegue) — o servidor lê o `--debug-log` e só interrompe o ZIP se os 429 persistirem por **~20 s** sem nenhum `200`; nesse caso avisa na barra laranja: **aguarde alguns segundos e clique em Baixar de novo — se continuar, faça Sair → Entrar** com o código. Refazer o login gera credenciais/dispositivo novos e costuma liberar na hora (sem refazer login, pode levar alguns minutos). As faixas já baixadas vêm do cache na hora. Baixe playlists grandes em partes (ou selecione menos faixas). Cancelar o ZIP (ou fechar a aba) mata os processos do SpotiRip no servidor. No login, a sessão é salva assim que o código é aprovado (sem esperar a faixa-sonda terminar).
- **Faixas relistadas (HTTP 403 em todos os formatos)**: às vezes o Spotify remove e relista uma faixa com ID novo — o ID antigo devolve 403 em `/playplay/v1/key` para todos os formatos ("Spotify refused ... the track may have been re-listed under a new ID"). `lib/audio.js` tenta automaticamente o ID atual da mesma gravação quando existe em `lib/track-aliases.js` (o MP3 é salvo com o ID/tags/capa da faixa original). O mapa já tem 13 entradas (3 da "ELETRONEJO 2027" e 10 da "SERTANEJO RAIZ MODERNIZADO"); para outras, ache o novo ID na web e adicione ao mapa. Se a faixa for **indisponível no seu país** (`COUNTRY_RESTRICTED`, aparece como `isPlayable:false` no embed), o Spotify também recusa todos os formatos — não há ID novo que resolva; o ZIP pula a faixa e continua com as outras.
- Contas sem Premium recebem erro do SpotiRip no download.
- O build do SpotiRip pode exigir atualização se o Spotify mudar o protocolo (`--self-update` do próprio SpotiRip ou baixar novo release em `tools/spotirip/`).

## Estrutura

```
server.js            servidor HTTP (estáticos, /api/search, /api/audio, /api/cover, /api/auth/*)
lib/spotify.js       parse de links, embed do Spotify, enriquecimento, fallback Deezer, cache
lib/spotify-auth.js  login por código de dispositivo (SpotiRip), sessão salva, status/logout
lib/audio.js         download completo via SpotiRip + ffmpeg (320k, tags, capa) + cache
public/index.html    página principal (login, busca, cards, ZIP)
public/main.css      tema/estilo
public/main.js       busca, login modal, progresso XHR, lista de faixas com seleção, ZIP em partes/paralelo (JSZip), template
public/vendor/       jszip.min.js
public/*.html        contato, privacidade, termos, aviso legal
tools/spotirip/      binário do SpotiRip Lossless (Windows x64)
study.cany/          investigação do site original (Craft Anything)
README.md            visão geral e referência técnica
INSTALACAO.md        passo a passo de instalação e uso
STATE.md / contexto.md  continuidade do projeto
```
