# Como baixar, instalar e usar o SpotDown

Guia passo a passo para colocar o SpotDown rodando do zero no seu computador (Windows, macOS ou Linux).

**Resumo:** você precisa de **Node.js 18 ou mais novo**, **ffmpeg** e uma **conta Spotify Premium**. O servidor não tem nenhuma dependência npm — é só baixar o projeto, instalar esses dois programas e rodar `node server.js`.

---

## 1. Baixar o projeto

### Opção A — com Git (recomendado, facilita atualizar depois)

```bash
git clone https://github.com/FellypePaim/SpotDown.git
cd SpotDown
```

### Opção B — sem Git (baixar ZIP)

1. Abra https://github.com/FellypePaim/SpotDown
2. Clique em **Code → Download ZIP**
3. Extraia o ZIP em uma pasta, por exemplo `C:\SpotDown` (ou `~/SpotDown`)

> O projeto já vem com o executável do SpotiRip para **Windows x64** em
> `tools/spotirip/spotirip-lossless-windows-amd64/spotirip-lossless.exe` (~20 MB).
> Não é preciso instalar mais nada além de Node e ffmpeg.

---

## 2. Instalar o Node.js (18+)

Escolha uma das opções:

- **Windows (winget):**
  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```
- **Windows (instalador):** baixe o LTS em https://nodejs.org e avance até o fim.
- **macOS (Homebrew):**
  ```bash
  brew install node
  ```
- **Linux (apt):**
  ```bash
  sudo apt install nodejs npm
  ```

Feche e abra o terminal de novo e confira:

```bash
node -v
```

Tem que aparecer `v18.x` ou maior (testado com Node 24).

---

## 3. Instalar o ffmpeg

O ffmpeg converte o áudio baixado do Spotify (OGG/FLAC) para **MP3 320 kbps** com as tags e a capa.

- **Windows (winget):**
  ```powershell
  winget install Gyan.FFmpeg
  ```
- **Windows (Scoop):**
  ```powershell
  scoop install ffmpeg
  ```
- **macOS:**
  ```bash
  brew install ffmpeg
  ```
- **Linux (apt):**
  ```bash
  sudo apt install ffmpeg
  ```

Feche e abra o terminal e confira:

```bash
ffmpeg -version
```

Se o comando funcionar, está no `PATH` e o SpotDown acha sozinho.

> **Não quer (ou não pode) colocar no PATH?** Aponte o caminho completo pela variável `SPOTDOWN_FFMPEG`
> (veja a seção [Configuração](#6-configuracao-opcional)).

---

## 4. Ter uma conta Spotify Premium

O SpotDown baixa a **faixa completa** direto do Spotify usando a sua própria conta — por isso ela precisa ser **Premium**. Funciona com conta criada por e-mail, Facebook, Google ou Apple.

A senha nunca é enviada ao SpotDown: o login é feito pelo **código de dispositivo** do Spotify (`spotify.com/pair`) e o site guarda apenas a sessão gerada em `.cache/spotirip/credentials.json`.

> Não há captcha, Turnstile, donate nem plano pago dentro do SpotDown.

---

## 5. Iniciar o servidor

Abra o terminal **dentro da pasta do projeto** e rode:

```bash
node server.js
```

ou, equivalentemente:

```bash
npm start
```

**No Windows também dá para só dar dois cliques em `iniciar.bat`** (na pasta do projeto): ele confere o Node, sobe o servidor e abre o navegador em `http://127.0.0.1:3000` sozinho. A janela preta que abrir é o servidor — deixe-a aberta enquanto usar; para parar, feche a janela ou aperte `Ctrl+C`.

Deve aparecer:

```
SpotDown rodando em http://127.0.0.1:3000
```

Abra **http://127.0.0.1:3000** no navegador (Chrome, Edge, Firefox...).

> **Dica:** também dá para abrir direto com um link do Spotify:
> `http://127.0.0.1:3000/?url=https%3A%2F%2Fopen.spotify.com%2Ftrack%2F...`

Para parar o servidor, volte ao terminal e aperte **Ctrl+C**.

---

## 6. Configuração (opcional)

Tudo funciona sem configurar nada. Se precisar, use variáveis de ambiente:

| Variável | Padrão | Para que serve |
|---|---|---|
| `PORT` | `3000` | Porta em que o site roda |
| `HOST` | `127.0.0.1` | Interface de escuta. Use `0.0.0.0` para acessar de outro aparelho da rede |
| `SPOTDOWN_FFMPEG` | `ffmpeg` | Caminho completo do executável do ffmpeg (se não estiver no `PATH`) |
| `SPOTDOWN_SPOTIRIP` | `tools/spotirip/spotirip-lossless-windows-amd64/spotirip-lossless.exe` | Caminho completo do executável do SpotiRip |

**Exemplos (PowerShell, Windows):**

```powershell
# Rodar em outra porta
$env:PORT = "8080"; node server.js

# Acessar de outro aparelho da mesma rede (tablet, celular...)
$env:HOST = "0.0.0.0"; node server.js

# ffmpeg/SpotiRip fora do caminho padrão
$env:SPOTDOWN_FFMPEG = "C:\ffmpeg\bin\ffmpeg.exe"; node server.js
```

**macOS / Linux (bash):**

```bash
PORT=8080 node server.js
HOST=0.0.0.0 node server.js
```

> Em **macOS ou Linux**, o executável do SpotiRip que vem no projeto é o de Windows.
> Baixe o release do seu sistema em https://github.com/mcbabel/SpotiRip-Lossless
> (ou rode `--self-update` conforme o README deles), descompacte e aponte o caminho com `SPOTDOWN_SPOTIRIP`.

---

## 7. Primeiro uso: login no Spotify

O login é necessário só uma vez (fica salvo até você clicar em **Sair** ou apagar `.cache/`).

1. Clique em **"Entrar com o Spotify"** no topo da página (ou clique em "Baixar" — o modal de login abre sozinho).
2. O modal mostra um **código** (ex.: `ABCD-1234`) e o botão **"Abrir página do Spotify"** (`https://spotify.com/pair?code=...`).
3. Abra o link, entre na sua conta **Premium** e aprove o código.
4. Em alguns segundos o modal fecha sozinho e o seu usuário aparece no topo. Pronto!

> Se o navegador não abrir sozinho, copie o código e acesse https://spotify.com/pair manualmente.

---

## 8. Como usar

1. **Cole um link do Spotify** (faixa, playlist ou álbum) na caixa de busca e clique em buscar.
   - Links aceitos: `open.spotify.com/track|album|playlist/...` (com ou sem `/intl-xx`), `spotify:track:...`, `spotify.link/...`, `spotify.app.link/...`.
2. **Faixa única:** aparece um cartão compacto com nome, artista, duração, o botão **Baixar (X MB)** e o botão de salvar a capa. O MP3 vai para a pasta de downloads do navegador, com **tags (título, artistas, álbum, ano) e capa embutida**, em **320 kbps**.
3. **Playlist ou álbum:** aparece a lista de faixas (nome, artista, duração), com todas marcadas por padrão.
   - Clique na linha ou na caixa para marcar/desmarcar; use **Selecionar todas / Limpar seleção**.
   - O botão **Baixar ZIP** baixa só as faixas selecionadas (ou **"Baixar N selecionadas"**).
   - Com mais de 30 selecionadas aparece **Baixar em etapas: Tudo · 2 partes · 3 partes** — útil para playlists grandes (o Spotify limita rajadas de ~50–60 faixas; baixar em partes evita o erro).
   - A engrenagem abre as **Configurações do ZIP**: template dos nomes (padrão `{number}. {artist} - {name}`; campos disponíveis: `{number} {name} {artist} {album} {releaseDate}`), botão **Restaurar** e a opção de incluir a capa por faixa.
   - O ZIP é montado no próprio navegador, em 3 downloads paralelos, mostrando "X MB de Y MB". Pode **Cancelar** a qualquer momento.
4. **Progresso e cache:** a primeira vez de cada faixa leva ~5–10 s (sessão + download + conversão). Depois ela fica em cache no servidor (`.cache/audio-full/<id>.mp3`) e nos próximos ZIPs/ZIPs parciais vem na hora.

---

## 9. Onde ficam os arquivos

Tudo que é gerado em tempo de execução fica em `.cache/` (ignorado pelo Git):

```
.cache/
├─ audio-full/<id>.mp3     MP3 320k com tags + capa
├─ meta/tracks/<id>.json   metadados das faixas (nome, artistas, álbum, ano, capa)
└─ spotirip/
   ├─ credentials.json     sessão do Spotify (gerada no login)
   └─ account.json         usuário logado / status Premium
```

- **Apagar `.cache/` é seguro** — só perde os MP3 em cache e exige login de novo.
- Os arquivos baixados pelo navegador (MP3/ZIP) ficam na pasta de **Downloads** do seu navegador.

---

## 10. Problemas comuns

| Problema | Causa / solução |
|---|---|
| **"Limite do Spotify"** (erro 429, barra laranja) | O Spotify limita rajadas (~50–60 faixas por sessão). O site espera ~20 s de 429 antes de avisar. Quando aparecer: aguarde alguns segundos e clique em **Baixar** de novo; se continuar, clique em **Sair → Entrar** (aprovar o código de novo) e depois em **Baixar** — as faixas já baixadas vêm do cache. Baixe playlists grandes em 2 ou 3 partes. |
| **Faixa com erro 403** ("re-listed under a new ID") | O Spotify recusou a faixa em todos os formatos. Se for **relistada** (ganhou outro ID), o servidor já tenta automaticamente o ID atual cadastrado em `lib/track-aliases.js` (para uma faixa nova, ache o link atual no Spotify e adicione o par `'ID antigo': 'ID novo'` no arquivo, depois reinicie o servidor). Se for **indisponível no seu país** (`COUNTRY_RESTRICTED`), não há como baixar: o ZIP pula a faixa e continua com as outras. |
| **"ffmpeg não encontrado"** | Instale o ffmpeg e reabra o terminal, ou defina `SPOTDOWN_FFMPEG` com o caminho completo. |
| **"SpotiRip não encontrado"** | Confirme que `tools/spotirip/spotirip-lossless-windows-amd64/spotirip-lossless.exe` existe ou defina `SPOTDOWN_SPOTIRIP` com o caminho do executável do seu sistema. |
| **Sessão expirou / pede login de novo** | Clique em **Entrar com o Spotify** e aprove o novo código. |
| **Conta sem Premium** | O download completo depende do áudio Premium; o SpotiRip devolve erro. |
| **Porta 3000 em uso** | Rode em outra porta: `PORT=8080 node server.js` (PowerShell: `$env:PORT="8080"; node server.js`). |
| **Mudei o código e o site não atualizou** | Aperte **Ctrl+F5** no navegador (os arquivos são servidos sem cache) e reinicie o `node server.js`. |
| **SpotiRip parou de funcionar depois de uma mudança do Spotify** | Atualize o binário: baixe o release mais novo em https://github.com/mcbabel/SpotiRip-Lossless e substitua a pasta em `tools/spotirip/` (ou use o `--self-update` dele). |

---

## 11. Atualizar o projeto (se baixou com Git)

```bash
git pull
```

Depois reinicie o `node server.js` e dê **Ctrl+F5** no navegador. O `.cache/` e a sua sessão continuam intactos.

---

## 12. Estrutura do projeto

```
server.js            servidor HTTP (estáticos, /api/search, /api/audio, /api/cover, /api/auth/*)
lib/spotify.js       parse de links, embed do Spotify, enriquecimento, fallback Deezer, cache
lib/spotify-auth.js  login por código de dispositivo (SpotiRip), sessão salva, status/logout
lib/audio.js         download completo via SpotiRip + ffmpeg (320k, tags, capa) + cache + fallback 403/429
lib/track-aliases.js mapa de faixas relistadas (ID antigo → ID atual)
public/              frontend (index.html, main.css, main.js, páginas do rodapé, vendor/jszip.min.js)
tools/spotirip/      binário do SpotiRip Lossless (Windows x64) + licenças
study.cany/          investigação do site original (documentação)
README.md            visão geral e referência técnica
INSTALACAO.md        este guia
STATE.md / contexto.md  continuidade do desenvolvimento
```

---

## Observações

- O SpotDown é um projeto pessoal de uso próprio, sem vínculo com o Spotify. Use com a sua conta Premium e para uso pessoal.
- O SpotiRip Lossless é um projeto de terceiros (https://github.com/mcbabel/SpotiRip-Lossless); veja as licenças em `tools/spotirip/spotirip-lossless-windows-amd64/`.
- O JSZip usado no navegador está em `public/vendor/jszip.min.js` (licença MIT/GPLv3 do próprio arquivo).
