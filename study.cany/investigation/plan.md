# Plan

1. [done] Abrir spotidown.co em navegador privado (deep mode) — Feito: HTML/CSS/JS capturados via walkthrough (ev_41b3db...)
2. [doing] Analisar o JavaScript da pagina para achar endpoints de API e a fonte de audio — Fluxo entendido (Turnstile -> fetch API -> render; download client-side JSZip/ID3Writer). Falta capturar o endpoint exato: harness Node em decode-harness.js falha em a7() (includes) e precisa terminar os proxies de window/location
3. [doing] Gravar walkthrough: submeter um link Spotify e capturar as requisicoes de rede — 3 execucoes feitas; headless: Turnstile carrega mas callback nao dispara; headed: Turnstile nem carregou; API ainda nao capturada
4. [doing] Capturar o site para rebuild (screenshots, tokens de design, layout) — HTML, CSS completo, tokens e 1 screenshot capturados; falta web_site_capture multi-largura se quiser comparação fina
5. [done] Registrar findings sobre API, UI e comportamento — 4 findings registrados com evidencia
6. [todo] Decidir a arquitetura do clone (stack + backend de audio) — Aguardando saber a fonte de audio do original; alternativa: backend proprio com oEmbed/Web API + preview_url, ou API do spotidown
7. [todo] Construir o clone SpotDown no workspace — Nada construido ainda
8. [todo] Verificar o clone contra o original (funcoes e visual) — Depende do build
