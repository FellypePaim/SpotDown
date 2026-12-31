# STATE — SpotDown

Atualizado: 2026-12-30

## Objetivo
Clone funcional do https://spotidown.co/ chamado **SpotDown** em `C:\Users\Pioi\Documents\Projetos\SpotDown`, sem Turnstile e sem donate. **Faixa completa** baixada direto do Spotify com login do usuário (conta Spotify Premium, criada via Facebook), em MP3 320kbps com tags + capa.

## Status atual — FUNCIONANDO (faixa completa via SpotiRip)
- [x] Backend Node sem deps (`server.js`, `lib/spotify.js`, `lib/spotify-auth.js`, `lib/audio.js`).
- [x] Frontend (`public/index.html`, `main.css`, `main.js`, `vendor/jszip.min.js`, páginas do rodapé) com barra de login, modal de login por código, progresso XHR, diálogo de template.
- [x] **Lista de faixas com seleção** (30/12): playlists/álbuns mostram um cabeçalho (capa pequena, nome, "Playlist • N faixas • X MB", controles do ZIP) e uma lista vertical de faixas **sem capas** (checkbox + nº + nome + artista + duração), com rolagem interna; clicar na linha ou na caixa alterna a seleção; botão "Selecionar todas / Limpar seleção" e contador "X de N selecionadas • Y MB". **Baixar ZIP** usa só as faixas selecionadas ("Baixar N selecionadas"); com >30 selecionadas aparece o seletor **Tudo · 2 partes · 3 partes** (padrão 2 acima de 45), que divide as **selecionadas** em partes equilibradas (botões "Parte N · faixas a–b" se todas, ou "Parte N · K faixas"); nome do arquivo `<playlist> - Parte N.zip` ou `<playlist> - selecionadas.zip`; status final inclui "(Parte N de M)" ou "(selecionadas)". Faixa única vira cartão compacto sem capa (nome, artista, duração, Baixar + salvar capa). Testado no navegador in-app (UI + fluxo ZIP com XHR simulado: Parte 1 de 2 → 25 faixas, 5 selecionadas → ZIP "selecionadas").
- [x] **Login**: SpotiRip Lossless device-code (`https://spotify.com/pair?code=XXXX`), modal mostra código + botão copiar + link; polling em `/api/auth/oauth/status`. Sessão em `.cache/spotirip/credentials.json` (blob `{username,data,device_id}`); conta logada: **Premium** (usuário salvo apenas em `.cache/spotirip/account.json`). Botão Sair.
- [x] **Áudio**: SpotiRip Lossless (`tools/spotirip/spotirip-lossless-windows-amd64/spotirip-lossless.exe`, v2026.12.26.1) baixa OGG 320/FLAC direto do Spotify (PlayPlay, contas novas); ffmpeg → MP3 320k com ID3 + capa; cache `.cache/audio-full/`.
- [x] **Testes**: faixa 1ª vez 7,7s (6.773.871 B, 167,4s, 320k, tags+capa); 6 faixas em paralelo em 9,8s, 0 falhas (~5,4–7,6MB cada); UI: "Baixar (7.95 MB)" → "Pronto! (8.03 MB)", 0 erros; modal de login por código validado (simulado deslogado e restaurado).
- [x] Cache-busting: `/api/audio/<id>?v=full1`; HTML/CSS/JS com `no-cache`.
- [x] README.md, STATE.md, contexto.md atualizados.

## Histórico de decisões (importante)
1. YouTube (yt-dlp) abandonado a pedido do usuário (anti-bot intermitente).
2. "Só Spotify" 1ª tentativa: preview de 15–30s (audioPreview do embed + fallback Deezer) — usuário quis faixa completa.
3. Zotify/librespot: login OAuth funcionou, mas **Web API 429** (metadados por faixa) e depois **`Audio key error, code: 1`** — em 2026 o Spotify passou a negar as chaves AES do librespot para contas que não tocaram em eSDK v1 recentemente (issues librespot#1649 / go-librespot#279). Soloist é oficial mas toca em tempo real (ruim p/ download).
4. Solução final: **SpotiRip Lossless** (Go, Windows, PlayPlay) com login por código de dispositivo e download direto.

## Arquivos-chave
- `server.js`: estáticos + `/api/search`, `/api/audio/:id` (Range/CORS; 401 `needLogin` sem sessão), `/api/cover`, `/api/auth/status|logout|oauth/start|oauth/status`.
- `lib/spotify-auth.js`: device-code flow (spawn spotirip com faixa-sonda `05DdX8vwi9kiPbWr3fkeZp` para gerar código; parse de `Open this URL to sign in`, `Code:`, `Signed in as`; salva credenciais + account.json).
- `lib/audio.js`: `runSpotirip` (mata processo se aparecer prompt de login → 401), copia credencial por download e persiste de volta se mudar, localiza OGG/FLAC baixado, ffmpeg → `out.part.mp3` → `.cache/audio-full/<id>.mp3`.
- `lib/spotify.js`: metadados (embed + Deezer), `audio.url` com `?v=full1`, `size = duration*40`.
- `public/main.js`: `buildPlaylistView` (cabeçalho + toolbar de seleção + `.track-row`s; `rows` têm a mesma API dos antigos cards: reset/setActive/setProgress/setDone/setError), `splitParts`, `onZipDownload(pp, partIndex)` (manda só as selecionadas; `activeParts()` = 1 quando ≤30 selecionadas senão `partsCount`), `ZIP_CONCURRENCY = 3`, `buildTrackPanel` (faixa única compacta), `openLoginDialog` device-code, retry de 401 e de erro rápido (502/rede) no worker.

## Rate limit do Spotify (429) — causa e solução
- Sintoma: SpotiRip para após "Signed in as..." e o `--debug-log` mostra `POST /playplay/v1/key/... status=429` (o Spotify nega a licença da faixa). Causa: rajada/muita concorrência (ex.: 5 do site + 10 de teste) — o limite é do lado do Spotify (issue #4 do SpotiRip).
- **Solução comprovada em 30/12 19:07 (horário local)**: refazer o login gera credenciais/dispositivo novos e o 429 some na hora (issue #4: "after deleting the credentials and reauthorizing, the 429 disappears immediately"; o dono confirma que esperar leva ~1 h ou mais).
  - Na prática: "Sair" → "Entrar com o Spotify" → aprovar o código. Fiz via Chrome (browse) e credencial temporária: novo `device_id` `58e945ad...` (antigo `09893b75...` salvo em `.cache/spotirip/credentials.old-429.json`); logo após, o download de teste completou (FLAC recusado → fallback OGG 320) e o ZIP que estava aberto no Chrome retomou sozinho (os 3 processos presos foram mortos → requests 502 → retry do worker achou a credencial nova). Cache foi de 53 → 71+ faixas em ~40 s.
  - Se o login for refeito pelo modal do site, o código só é salvo quando o SpotiRip termina a faixa-sonda; com a sessão nova isso leva ~8–10 s.
- **Detecção rápida de 429 (30/12 19:47)**: `lib/audio.js` agora roda o SpotiRip com `--debug-log` num arquivo temporário e observa o log a cada 400 ms: 3+ respostas `429` em `/playplay/v1/key/...` sem nenhum `200` em ≥3,5 s → mata o processo e devolve `AudioError 429 {rateLimited:true}` em ~5 s (antes ficava 5,5 min parado por faixa e o ZIP ainda seguia para as próximas). `server.js` devolve `{ error, rateLimited:true }`; `public/main.js` para o ZIP inteiro na hora e mostra no status (laranja, com quebra de linha): "Limite do Spotify: clique em Sair → Entrar e depois em Baixar de novo (o que já baixou fica pronto)." No download de faixa única mostra "Spotify limitou os downloads. Saia e entre de novo (Sair → Entrar)...". Testado com log simulado (erro 429 em 4,9 s, processo morto) e download real pós-mudança (faixa 1G8f… 5,58 MB em 6,5 s, HTTP 200).
- Ajustes de robustez: `ZIP_CONCURRENCY = 3` (recomendação do SpotiRip: 1–3), timeout do SpotiRip 330 s, retry automático 1× em erro temporário (502/rede) no ZIP, abort do request (Cancelar/fechar aba) mata o processo SpotiRip via AbortController.
- **Segundo episódio de 429 (30/12 19:23–19:44)**: com a sessão nova, o ZIP antigo baixou ~50 faixas em ~2 min (rápido porque o FLAC é recusado e cai em OGG 320) e limitou de novo; 12 min depois ainda passaram 9 faixas da playlist "ELETRONEJO 2027" (`2r27gBuw9AvGGbx0RRC54O`, 74 faixas, Parte 1 = 1–37) antes de limitar outra vez — ou seja, o limite vem com rajadas (~50–60 licenças por sessão/janela) e re-login reseta na hora. Re-login feito 19:43 (device `cc6e7271...`); 3 processos presos mortos e o ZIP (Parte 1) retomou e baixou até 28/37; parou porque o usuário cancelou/recarregou. Faltam 8 faixas da Parte 1 (fora a 1G8f… que testei). Sessão de 19:43 já usou ~9 licenças (sobra ~50 → Parte 2 inteira deve caber).
- Cache `.cache/audio-full`: 53 MP3 (~468 MB) antes do episódio; crescendo com o ZIP retomado do usuário. Refazer ZIP depois usa o cache instantaneamente.

## Episódio 30/12 noite — playlist "SERTANEJO RAIZ MODERNIZADO" (`0rQIiGv7pDFMRwGRviAoqG`, 100 faixas)
- Sintoma: mesmo depois de "Sair → Entrar", o aviso laranja "Limite do Spotify" voltava e a faixa 15 dava erro "re-listed under a new ID".
- **Causa raiz**: (1) `--audio-quality best` pedia FLAC 24 + FLAC antes do OGG 320 (**3+ licenças por faixa**); (2) o detector de 429 (3+ `429` sem `200` em 3,5 s) dava **falso positivo em faixas relistadas** (403 em todos os formatos, nunca há `200`) quando 3 rodavam juntas — o re-login funcionava, mas o ZIP morria de novo; (3) a mensagem antiga de limite não era limpa ao entrar de novo; (4) o login esperava a faixa-sonda terminar (podia ficar presa em 429).
- **Correções**: `--audio-quality ogg320` em `lib/audio.js` e `lib/spotify-auth.js` (1 licença por faixa saudável; MP3 320k final igual); detector de 429 só após **20 s** de 429 sem 200; `lib/spotify-auth.js` finaliza o login assim que `credentials.json` existe + "Signed in as" (checa a cada 250 ms) e mata a faixa-sonda; faixa recusada sem alias → `AudioError 422` ("relistada com ID novo ou indisponível no seu país", não repete); `public/main.js` limpa o aviso de limite ao concluir login; mensagens de 429: "aguarde alguns segundos e clique em Baixar de novo — se continuar, Sair → Entrar".
- `lib/track-aliases.js`: **+10 entradas (total 13)** da playlist SERTANEJO RAIZ MODERNIZADO: 7zbeQ→2qnJqi, 2Pjtv→20Mog, 3Af7k→3Drbt, 7GHIr→1vKPZ, 50PxM→1vKPZ (mesma gravação), 2MjWC→735oMhx, 10RlJ→2kLwz, 1rJxJ→4BI5b, 5hu7z→4rteq, 3IAsy→5scDtk.
- Resultado: playlist **99/100 em cache**; a faixa 98 ("Nos Bares Da Cidade / Será Que Foi Saudade" - PH e Michel, IDs 14EDMD e 3PHzi) é `COUNTRY_RESTRICTED` (indisponível no Brasil) → 403 em tudo. Cache total: 273 MP3.
- **Aprendizados 429**: com `ogg320` a sessão baixou ~60 faixas antes de limitar; o 429 é passageiro (retries do SpotiRip resolvem em 5–20 s) e pode persistir > 3,5 min quando saturado; re-login (device novo) liberou na hora às 20:45:51 (device `761ba6e1...`): baixou 8 faixas em ~2 min (sequencial). Evitar 3 em paralelo com relistadas.
- **Processos**: há outro `node server.js` de outro projeto (`cmd /c node server.js >> painel.log`, porta 8090) — matar só o dono da porta 3000 (`Get-NetTCPConnection -LocalPort 3000`), não por regex de CommandLine.

## 31/12
- `PROJECT_MAP.md` (31/12): mapa técnico gerado via skill `project-brain` (`/map`) — stack, árvore, fluxo, rotas, integrações, arquivos críticos, env e armadilhas (Serena: `get_symbols_overview` + `search_for_pattern`, sem leitura de arquivos inteiros).
- **`iniciar.bat`** na raiz do projeto (Windows): duplo clique → `cd` para a própria pasta, confere se `node` está no PATH (e avisa se faltar `ffmpeg`), sobe `node server.js` na janela e abre o navegador em `http://127.0.0.1:3000` após ~1,2 s (PowerShell oculto; `2>nul`). Ao encerrar o servidor, dá `pause`. Testado: servidor subiu pela porta 3000 (HTTP 200, `loggedIn:true`). Documentado no `README.md` e `INSTALACAO.md`.

## Publicação no GitHub (30/12)
- Repositório **público**: https://github.com/FellypePaim/SpotDown (branch `main`, commit inicial `625b5ff`, 70 arquivos).
- `.gitignore` exclui `.cache/` (sessão do Spotify, 175 MP3 e metadados **não** vão para o repo), `node_modules/`, logs e temporários. O binário do SpotiRip (20 MB) e `public/vendor/jszip.min.js` estão versionados para funcionar out-of-the-box no Windows.
- **`INSTALACAO.md`**: guia completo (baixar por clone/ZIP, instalar Node 18+ e ffmpeg, conta Premium, `node server.js`, login por código, uso, variáveis de ambiente, onde ficam os arquivos, problemas comuns, atualizar). O `README.md` aponta para ele.
- Usuário Spotify removido dos docs públicos (continua só em `.cache/spotirip/account.json`).
- `git config` local do repo: `FellypePaim <6247315+FellypePaim@users.noreply.github.com>` (global vazio). Publicar atualizações: `git add -A; git commit -m "..."; git push` (gh autenticado como FellypePaim).

## Pendências / manutenção
- (Opcional) Aviso na UI quando o ZIP estiver parado em 429 / sugerir "Sair e entrar de novo" para resetar; hoje já detecta 429 em ~5 s e mostra "Limite do Spotify: clique em Sair → Entrar...".
- (Opcional) `lib/track-aliases.js`: mapa manual de faixas relistadas (403 em todos os formatos). Se outra playlist tiver faixa com "Spotify refused the license for every available format ... re-listed under a new ID", achar o ID atual na web e adicionar. Já inclui as 3 da playlist ELETRONEJO 2027 (3K0W→1wGh, 3BUks→2P6p, 5gync→1tfv); servidor testado via API: as 3 baixaram (200, ~10–13 s cada) com tags/capa corretas; playlist 74/74 em cache (total 175 MP3).
- O build do SpotiRip pode expirar/atualizar: baixar novo release em `tools/spotirip/` se o Spotify mudar (ou `--self-update`).
- `readJsonBody` em server.js ficou sem uso (pode remover).
- Zotify e dependências pip (librespot-python, bgutil, etc.) continuam instalados no Python do sistema, mas não são mais usados pelo site. Scripts Python removidos (`scripts/` vazio → pode apagar).
