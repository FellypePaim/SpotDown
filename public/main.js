(function () {
	'use strict';

	var DEFAULT_TEMPLATE = '{number}. {artist} - {name}';
	var LS_TEMPLATE = 'spotdown_zip_template';

	var ICON_GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
	var ICON_IMAGE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
	var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
	var ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';

	var input = document.querySelector('.link');
	var searchBtn = document.querySelector('.search-btn');
	var loader = document.querySelector('.loader');
	var loaderStatus = document.querySelector('.loader .status');
	var resultEl = document.getElementById('result');
	var authBar = document.getElementById('auth-bar');

	var state = {
		data: null,
		panels: [],
		busy: false,
		zipRunning: false,
		zipCancel: null,
		auth: { loggedIn: false, username: '', premium: false }
	};

	/* ---------- utilidades ---------- */

	function esc(s) {
		return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
			return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
		});
	}

	function fmtBytes(n) {
		n = Number(n) || 0;
		if (n >= 1e9) return (n / 1e9).toFixed(2) + ' GB';
		if (n >= 1e6) return (n / 1e6).toFixed(2) + ' MB';
		if (n >= 1e3) return (n / 1e3).toFixed(2) + ' KB';
		return Math.round(n) + ' B';
	}

	function fmtDuration(ms) {
		var total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
		var m = Math.floor(total / 60);
		var s = total % 60;
		return m + ':' + String(s).padStart(2, '0');
	}

	function sanitizeFileName(name) {
		var s = String(name || '')
			.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
			.replace(/\s+/g, ' ')
			.replace(/^[\s.]+|[\s.]+$/g, '');
		return s || 'faixa';
	}

	function getTemplate() {
		try { return localStorage.getItem(LS_TEMPLATE) || DEFAULT_TEMPLATE; } catch (e) { return DEFAULT_TEMPLATE; }
	}

	function setTemplate(v) {
		try { localStorage.setItem(LS_TEMPLATE, v); } catch (e) {}
	}

	function coverUrlOf(track) {
		return (track && track.album && track.album.coverUrl) || '';
	}

	function releaseDateOf(track) {
		return (track && track.album && track.album.releaseDate) || '';
	}

	function yearOf(track) {
		var d = releaseDateOf(track);
		return d ? String(d).slice(0, 4) : '';
	}

	function buildZipBaseName(track, index, template) {
		var tpl = template || getTemplate();
		var firstArtist = (track.artists && track.artists[0]) || 'Artista';
		var album = (track.album && track.album.name) || '';
		var rel = releaseDateOf(track) || '';
		var out = String(tpl)
			.replace(/\{number\}/gi, String(index + 1))
			.replace(/\{name\}/gi, track.name || '')
			.replace(/\{artist\}/gi, firstArtist)
			.replace(/\{album\}/gi, album)
			.replace(/\{releaseDate\}/gi, rel);
		return sanitizeFileName(out);
	}

	function downloadBlob(blob, filename) {
		var url = URL.createObjectURL(blob);
		var a = document.createElement('a');
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
	}

	function showLoader(text) {
		loader.classList.remove('hidden', 'error');
		loaderStatus.textContent = text || 'Carregando...';
	}

	function hideLoader() {
		loader.classList.add('hidden');
		loader.classList.remove('error');
	}

	function shake(el) {
		el.classList.remove('shake');
		void el.offsetWidth;
		el.classList.add('shake');
	}

	function looksLikeSpotify(value) {
		return /(open\.spotify\.com\/\S+|spotify\.link\/\S+|spotify\.app\.link\/\S+)/i.test(String(value || ''));
	}

	/* ---------- download via XHR com progresso ---------- */

	function xhrDownload(url, onProgress) {
		var xhr = new XMLHttpRequest();
		xhr.open('GET', url, true);
		xhr.responseType = 'blob';
		var aborted = false;

		var promise = new Promise(function (resolve, reject) {
			xhr.onprogress = function (e) {
				if (onProgress) onProgress(e.loaded, e.lengthComputable ? e.total : 0);
			};
			xhr.onload = function () {
				if (xhr.status >= 200 && xhr.status < 300) {
					resolve(xhr.response);
					return;
				}
				var status = xhr.status;
				var msg = 'Erro ' + status;
				var blob = xhr.response;
				function failWith(text) {
					var rateLimited = status === 429;
					try {
						var j = JSON.parse(text);
						if (j && j.error) msg = j.error;
						if (j && j.rateLimited) rateLimited = true;
					} catch (e) {}
					var err = new Error(msg);
					err.status = status;
					if (status === 401) err.needLogin = true;
					if (rateLimited) err.rateLimited = true;
					reject(err);
				}
				if (blob && blob.text) {
					blob.text().then(failWith).catch(function () { failWith(''); });
				} else {
					failWith('');
				}
			};
			xhr.onerror = function () { reject(new Error('Falha de rede')); };
			xhr.onabort = function () {
				aborted = true;
				var err = new Error('Cancelado');
				err.aborted = true;
				reject(err);
			};
			xhr.send();
		});

		return {
			promise: promise,
			abort: function () { try { xhr.abort(); } catch (e) {} },
			wasAborted: function () { return aborted; }
		};
	}

	/* ---------- painel de faixa ---------- */

	function buildTrackPanel(track, index, total) {
		var el = document.createElement('div');
		el.className = 'panel track-panel';
		var artists = (track.artists || []).join(', ');
		var size = (track.audio && track.audio.size) || 0;
		var label = 'Baixar (' + fmtBytes(size) + ')';

		el.innerHTML =
			'<div class="panel-title" title="' + esc(track.name) + '">' + esc(track.name) + '</div>' +
			'<div class="panel-artists" title="' + esc(artists) + '">' + esc(artists || 'Artista desconhecido') + '</div>' +
			'<div class="panel-meta"><span class="dur">' + esc(fmtDuration(track.duration)) + '</span></div>' +
			'<div class="panel-footer">' +
				'<div class="status" aria-live="polite"></div>' +
				'<div class="progress"><div class="bar"></div></div>' +
				'<div class="row">' +
					'<button class="main-btn dl-btn" type="button">' + esc(label) + '</button>' +
					'<button class="icon-btn cover-btn" type="button" title="Baixar capa" aria-label="Baixar capa">' + ICON_IMAGE + '</button>' +
				'</div>' +
			'</div>';

		var panel = {
			el: el,
			track: track,
			index: index,
			els: {
				status: el.querySelector('.status'),
				bar: el.querySelector('.bar'),
				dlBtn: el.querySelector('.dl-btn'),
				coverBtn: el.querySelector('.cover-btn')
			},
			setActive: function (on) { el.classList.toggle('active', !!on); },
			setDone: function (on) { el.classList.toggle('done', !!on); },
			setError: function (on) { el.classList.toggle('error', !!on); },
			setStatus: function (text) { panel.els.status.textContent = text; },
			setBar: function (pct) { panel.els.bar.style.width = Math.max(0, Math.min(100, pct)) + '%'; },
			setProgress: function (loaded, total) {
				var pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
				panel.setBar(pct);
				panel.setStatus(fmtBytes(Math.min(loaded, total || loaded)) + ' / ' + fmtBytes(total || loaded) + ' (' + pct + '%)');
			},
			reset: function () {
				el.classList.remove('active', 'done', 'error');
				panel.setBar(0);
				panel.els.status.textContent = '';
				panel.els.dlBtn.disabled = false;
				panel.els.dlBtn.textContent = label;
			}
		};

		panel.els.dlBtn.addEventListener('click', function () { onSingleDownload(panel); });
		panel.els.coverBtn.addEventListener('click', function () { onCoverDownload(panel); });
		return panel;
	}

	function fetchTrack(track, panel, hooks) {
		hooks = hooks || {};
		if (panel) {
			panel.reset();
			panel.setActive(true);
			panel.setStatus('Preparando no servidor...');
		}
		var audioUrl = (track.audio && track.audio.url) || ('/api/audio/' + encodeURIComponent(track.id));
		var req = xhrDownload(audioUrl, function (loaded, total) {
			if (panel) {
				if (total > 0) panel.setProgress(loaded, total);
				else {
					panel.setStatus(fmtBytes(loaded) + ' baixados...');
					panel.setBar(0);
				}
			}
			if (hooks.onProgress) hooks.onProgress(loaded, total);
		});
		if (hooks.registerAbort) hooks.registerAbort(req.abort);
		return req.promise;
	}

	async function onSingleDownload(panel) {
		if (state.zipRunning) return;
		var btn = panel.els.dlBtn;
		if (!(await ensureLoggedIn())) return;
		btn.disabled = true;
		try {
			var blob = null;
			for (var attempt = 0; attempt < 2; attempt++) {
				try {
					blob = await fetchTrack(panel.track, panel);
					break;
				} catch (e) {
					if (e && e.needLogin && attempt === 0) {
						state.auth.loggedIn = false;
						renderAuthBar();
						var ok = await openLoginDialog((e && e.message) || 'Sua sessão do Spotify expirou. Entre novamente.');
						if (!ok) {
							panel.setActive(false);
							panel.setStatus('Entre no Spotify para baixar.');
							return;
						}
						continue;
					}
					throw e;
				}
			}
			panel.setActive(false);
			panel.setDone(true);
			panel.setStatus('Pronto! (' + fmtBytes(blob.size) + ')');
			downloadBlob(blob, sanitizeFileName(panel.track.name) + '.mp3');
		} catch (e) {
			panel.setActive(false);
			if (e && e.aborted) {
				panel.setStatus('Cancelado');
			} else if (e && e.rateLimited) {
				panel.setError(true);
				panel.setStatus('O Spotify limitou os downloads (429). Aguarde alguns segundos e clique em Baixar de novo — se continuar, faça Sair → Entrar no Spotify.');
			} else {
				panel.setError(true);
				panel.setStatus('Erro: ' + ((e && e.message) || 'desconhecido'));
			}
		} finally {
			btn.disabled = false;
		}
	}

	async function onCoverDownload(panel) {
		var url = coverUrlOf(panel.track);
		if (!url) {
			panel.setStatus('Esta faixa não tem capa.');
			return;
		}
		var btn = panel.els.coverBtn;
		btn.disabled = true;
		try {
			var res = await fetch('/api/cover?url=' + encodeURIComponent(url));
			if (!res.ok) throw new Error('capa indisponível');
			var blob = await res.blob();
			downloadBlob(blob, sanitizeFileName(panel.track.name) + ' - capa.jpg');
			if (!panel.el.classList.contains('active')) panel.setStatus('Capa salva!');
		} catch (e) {
			panel.setStatus('Erro ao salvar a capa: ' + ((e && e.message) || ''));
		} finally {
			btn.disabled = false;
		}
	}

	/* ---------- painel da playlist / album ---------- */

	// A partir de quantas faixas selecionadas mostrar o seletor de etapas; e
	// acima de quantas ja sugerir 2 partes por padrao (evita o limite de
	// licencas do Spotify).
	var STAGE_MIN_TRACKS = 30;
	var STAGE_DEFAULT_SPLIT = 45;

	// Divide [0, count) em n partes o mais equilibradas possivel (0-based, inclusivo).
	function splitParts(count, n) {
		var base = Math.floor(count / n);
		var rem = count % n;
		var out = [];
		var start = 0;
		for (var i = 0; i < n; i++) {
			var size = base + (i < rem ? 1 : 0);
			if (size <= 0) continue;
			out.push({ start: start, end: start + size - 1 });
			start += size;
		}
		return out;
	}

	function trackRowHtml(track, index) {
		var artists = (track.artists || []).join(', ');
		return '<div class="track-row selected" data-index="' + index + '">' +
			'<button class="track-check" type="button" role="checkbox" aria-checked="true" aria-label="Selecionar ' + esc(track.name) + '">' + ICON_CHECK + '</button>' +
			'<span class="track-num">' + (index + 1) + '</span>' +
			'<div class="track-info">' +
				'<div class="track-name" title="' + esc(track.name) + '">' + esc(track.name) + '</div>' +
				'<div class="track-artist" title="' + esc(artists) + '">' + esc(artists || 'Artista desconhecido') + '</div>' +
			'</div>' +
			'<span class="track-dur">' + esc(fmtDuration(track.duration)) + '</span>' +
			'<span class="track-state" aria-hidden="true"></span>' +
			'<div class="track-progress"><div class="bar"></div></div>' +
		'</div>';
	}

	// Cada linha da lista tem a mesma API de "painel de faixa" usada pelo
	// fetchTrack/onZipDownload (reset, setActive, setProgress, setDone...).
	function buildTrackRow(el, track, index) {
		var stateEl = el.querySelector('.track-state');
		var bar = el.querySelector('.bar');
		var check = el.querySelector('.track-check');
		var row = {
			el: el,
			track: track,
			index: index,
			setSelected: function (on) {
				el.classList.toggle('selected', !!on);
				check.setAttribute('aria-checked', on ? 'true' : 'false');
			},
			reset: function () {
				el.classList.remove('active', 'done', 'error');
				bar.style.width = '0%';
				stateEl.innerHTML = '';
				el.removeAttribute('title');
			},
			setActive: function (on) {
				el.classList.toggle('active', !!on);
				if (on) stateEl.innerHTML = '<span class="spinner"></span>';
				else if (!el.classList.contains('done') && !el.classList.contains('error')) stateEl.innerHTML = '';
			},
			setDone: function (on) {
				el.classList.toggle('done', !!on);
				if (on) stateEl.innerHTML = ICON_CHECK;
			},
			setError: function (on) {
				el.classList.toggle('error', !!on);
				if (on) stateEl.innerHTML = '!';
			},
			setStatus: function (text) {
				if (text) el.title = text;
				else el.removeAttribute('title');
			},
			setBar: function (pct) { bar.style.width = Math.max(0, Math.min(100, pct)) + '%'; },
			setProgress: function (loaded, total) {
				var pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
				row.setBar(pct);
				row.setStatus(fmtBytes(Math.min(loaded, total || loaded)) + ' / ' + fmtBytes(total || loaded) + ' (' + pct + '%)');
			}
		};
		return row;
	}

	function buildPlaylistView(data, totalBytes) {
		var count = data.tracks.length;
		var kind = data.type === 'album' ? 'Álbum' : 'Playlist';
		var countText = count + (count === 1 ? ' faixa' : ' faixas');
		var showStages = count > STAGE_MIN_TRACKS;

		var el = document.createElement('div');
		el.className = 'playlist-view';

		var head = document.createElement('div');
		head.className = 'panel playlist-panel';
		head.innerHTML =
			'<div class="playlist-heading">' +
				(data.coverUrl ? '<img class="playlist-cover" src="' + esc(data.coverUrl) + '" alt="">' : '') +
				'<div class="playlist-heading-text">' +
					'<div class="panel-title" title="' + esc(data.name) + '">' + esc(data.name) + '</div>' +
					'<div class="playlist-meta">' + esc(kind + ' • ' + countText + ' • ' + fmtBytes(totalBytes)) + '</div>' +
				'</div>' +
			'</div>' +
			'<div class="panel-footer">' +
				(showStages ?
					'<div class="stage-picker">' +
						'<span class="stage-label">Baixar em etapas:</span>' +
						'<div class="stage-btns" role="group" aria-label="Dividir o download em partes">' +
							'<button type="button" class="stage-opt" data-parts="1">Tudo</button>' +
							'<button type="button" class="stage-opt" data-parts="2">2 partes</button>' +
							'<button type="button" class="stage-opt" data-parts="3">3 partes</button>' +
						'</div>' +
					'</div>' : '') +
				'<div class="status quota" aria-live="polite"></div>' +
				'<div class="progress"><div class="bar"></div></div>' +
				'<div class="row">' +
					'<button class="cancel-btn hollow" type="button" disabled>Cancelar</button>' +
					'<button class="icon-btn gear-btn" type="button" title="Configurações do ZIP" aria-label="Configurações do ZIP">' + ICON_GEAR + '</button>' +
					'<span class="zip-slot"></span>' +
				'</div>' +
				'<div class="zip-parts hidden"></div>' +
			'</div>';

		var listWrap = document.createElement('div');
		listWrap.className = 'track-list-wrap';
		listWrap.innerHTML =
			'<div class="list-toolbar">' +
				'<div class="list-title">Faixas</div>' +
				'<div class="list-actions">' +
					'<span class="sel-info" aria-live="polite"></span>' +
					'<button class="mini-btn sel-all-btn" type="button"></button>' +
				'</div>' +
			'</div>' +
			'<div class="track-list" role="group" aria-label="Faixas">' +
				data.tracks.map(trackRowHtml).join('') +
			'</div>';

		el.appendChild(head);
		el.appendChild(listWrap);

		var listEl = listWrap.querySelector('.track-list');
		var selInfo = listWrap.querySelector('.sel-info');
		var selAllBtn = listWrap.querySelector('.sel-all-btn');
		var rows = Array.prototype.map.call(listEl.children, function (rowEl, i) {
			return buildTrackRow(rowEl, data.tracks[i], i);
		});

		var panel = {
			el: el,
			data: data,
			rows: rows,
			selected: rows.map(function () { return true; }),
			totalBytes: totalBytes,
			runTotal: 0,
			busy: false,
			partsCount: showStages && count > STAGE_DEFAULT_SPLIT ? 2 : 1,
			els: {
				head: head,
				status: head.querySelector('.status'),
				bar: head.querySelector('.bar'),
				slot: head.querySelector('.zip-slot'),
				partsBox: head.querySelector('.zip-parts'),
				cancelBtn: head.querySelector('.cancel-btn'),
				gearBtn: head.querySelector('.gear-btn'),
				stagePicker: head.querySelector('.stage-picker')
			},
			selectedIndices: function () {
				var out = [];
				for (var i = 0; i < count; i++) if (panel.selected[i]) out.push(i);
				return out;
			},
			selectedBytes: function () {
				var sum = 0;
				for (var i = 0; i < count; i++) if (panel.selected[i]) sum += (data.tracks[i].audio && data.tracks[i].audio.size) || 0;
				return sum;
			},
			// O seletor de partes so vale para muitas faixas selecionadas.
			activeParts: function () {
				var n = panel.selectedIndices().length;
				if (n <= STAGE_MIN_TRACKS) return 1;
				return Math.max(1, panel.partsCount || 1);
			},
			setProgress: function (doneBytes) {
				var total = panel.runTotal || panel.selectedBytes() || totalBytes;
				var pct = total > 0 ? Math.min(100, Math.round((doneBytes / total) * 100)) : 0;
				panel.els.bar.style.width = pct + '%';
				panel.els.status.classList.remove('wrap');
				panel.els.status.textContent = fmtBytes(Math.min(doneBytes, total)) + ' de ' + fmtBytes(total);
			},
			setStatus: function (text, wrap) {
				panel.els.status.textContent = text;
				panel.els.status.classList.toggle('wrap', !!wrap);
			},
			setBusy: function (busy) {
				panel.busy = !!busy;
				Array.prototype.forEach.call(head.querySelectorAll('.zip-btn'), function (b) { b.disabled = !!busy; });
				Array.prototype.forEach.call(head.querySelectorAll('.stage-opt'), function (b) { b.disabled = !!busy; });
				selAllBtn.disabled = !!busy;
				Array.prototype.forEach.call(listEl.querySelectorAll('.track-check'), function (b) { b.disabled = !!busy; });
				panel.els.cancelBtn.disabled = !busy;
			},
			updateSelectionUi: function () {
				var sel = panel.selectedIndices();
				var selBytes = panel.selectedBytes();
				selInfo.textContent = sel.length
					? (sel.length + ' de ' + count + ' selecionadas • ' + fmtBytes(selBytes))
					: 'Nenhuma faixa selecionada';
				selAllBtn.textContent = sel.length === count ? 'Limpar seleção' : 'Selecionar todas';
				panel.renderZipActions();
			},
			renderZipActions: function () {
				var sel = panel.selectedIndices();
				var selCount = sel.length;
				var selBytes = panel.selectedBytes();
				var partsN = panel.activeParts();
				var allSel = selCount === count;
				if (panel.els.stagePicker) panel.els.stagePicker.classList.toggle('hidden', selCount <= STAGE_MIN_TRACKS);
				Array.prototype.forEach.call(head.querySelectorAll('.stage-opt'), function (b) {
					b.classList.toggle('active', Number(b.getAttribute('data-parts')) === panel.partsCount);
				});
				if (!selCount) {
					panel.els.partsBox.classList.add('hidden');
					panel.els.partsBox.innerHTML = '';
					panel.els.slot.innerHTML = '<button class="main-btn zip-btn" type="button" disabled>Selecione faixas para baixar</button>';
				} else if (partsN <= 1) {
					panel.els.partsBox.classList.add('hidden');
					panel.els.partsBox.innerHTML = '';
					var label = allSel
						? ('Baixar ZIP (' + fmtBytes(selBytes) + ')')
						: ('Baixar ' + selCount + ' selecionadas (' + fmtBytes(selBytes) + ')');
					panel.els.slot.innerHTML = '<button class="main-btn zip-btn" type="button">' + esc(label) + '</button>';
					panel.els.slot.querySelector('.zip-btn').addEventListener('click', function () { onZipDownload(panel, -1); });
				} else {
					panel.els.slot.innerHTML = '';
					var parts = splitParts(selCount, partsN);
					panel.els.partsBox.innerHTML = parts.map(function (p, idx) {
						var bytes = 0;
						for (var k = p.start; k <= p.end; k++) {
							var tr = data.tracks[sel[k]];
							bytes += (tr.audio && tr.audio.size) || 0;
						}
						var rangeText = allSel
							? ('faixas ' + (sel[p.start] + 1) + '–' + (sel[p.end] + 1))
							: ((p.end - p.start + 1) + ' faixas');
						return '<button class="main-btn zip-btn" type="button" data-part="' + idx + '">Parte ' + (idx + 1) + ' · ' + rangeText + ' (' + esc(fmtBytes(bytes)) + ')</button>';
					}).join('');
					panel.els.partsBox.classList.remove('hidden');
					Array.prototype.forEach.call(panel.els.partsBox.querySelectorAll('.zip-btn'), function (b) {
						b.addEventListener('click', function () { onZipDownload(panel, Number(b.getAttribute('data-part'))); });
					});
				}
				// Fora de um download, o status mostra o total selecionado.
				if (!state.zipRunning) {
					panel.runTotal = 0;
					panel.els.bar.style.width = '0%';
					panel.els.status.classList.remove('wrap');
					panel.els.status.textContent = selCount
						? (fmtBytes(0) + ' de ' + fmtBytes(selBytes))
						: 'Nenhuma faixa selecionada';
				}
			}
		};

		function toggle(index) {
			panel.selected[index] = !panel.selected[index];
			rows[index].setSelected(panel.selected[index]);
			panel.updateSelectionUi();
		}

		rows.forEach(function (row) {
			row.el.addEventListener('click', function () {
				if (panel.busy) return;
				toggle(row.index);
			});
			row.el.querySelector('.track-check').addEventListener('click', function (e) {
				e.stopPropagation();
				if (panel.busy) return;
				toggle(row.index);
			});
		});
		selAllBtn.addEventListener('click', function () {
			if (panel.busy) return;
			var selectAll = panel.selectedIndices().length !== count;
			for (var i = 0; i < count; i++) {
				panel.selected[i] = selectAll;
				rows[i].setSelected(selectAll);
			}
			panel.updateSelectionUi();
		});
		Array.prototype.forEach.call(head.querySelectorAll('.stage-opt'), function (b) {
			b.addEventListener('click', function () {
				if (state.zipRunning) return;
				panel.partsCount = Number(b.getAttribute('data-parts'));
				panel.renderZipActions();
			});
		});
		panel.els.cancelBtn.addEventListener('click', cancelZip);
		panel.els.gearBtn.addEventListener('click', openZipSettings);
		panel.updateSelectionUi();
		return panel;
	}

	function cancelZip() {
		if (state.zipRunning && state.zipCancel) state.zipCancel();
	}

	// Quantas faixas o ZIP baixa ao mesmo tempo. O SpotiRip recomenda 1-3
	// downloads simultaneos por conta: acima disso o Spotify limita as
	// licencas (as faixas ficam "preparando" por varios minutos).
	var ZIP_CONCURRENCY = 3;

	async function onZipDownload(pp, partIndex) {
		if (state.zipRunning) return;
		partIndex = typeof partIndex === 'number' ? partIndex : -1;
		var data = state.data;
		if (!data) return;
		if (!(await ensureLoggedIn())) return;

		// Monta a lista de itens a baixar: so as faixas selecionadas (ou uma
		// parte delas, no seletor de etapas), guardando o indice original de
		// cada faixa para o template {number}.
		var allTracks = data.tracks;
		var sel = pp.selectedIndices();
		if (!sel.length) return;
		var items = [];
		var partLabel = '';
		var partsN = pp.activeParts();
		if (partIndex >= 0 && partsN > 1) {
			var parts = splitParts(sel.length, partsN);
			var range = parts[partIndex];
			if (!range) return;
			for (var k = range.start; k <= range.end; k++) {
				var idx = sel[k];
				items.push({ track: allTracks[idx], index: idx, panel: pp.rows[idx] || null });
			}
			partLabel = 'Parte ' + (partIndex + 1) + ' de ' + partsN;
		} else {
			sel.forEach(function (idx) {
				items.push({ track: allTracks[idx], index: idx, panel: pp.rows[idx] || null });
			});
			if (sel.length < allTracks.length) partLabel = 'selecionadas';
		}
		var count = items.length;
		var runTotal = items.reduce(function (s, it) { return s + ((it.track.audio && it.track.audio.size) || 0); }, 0);

		state.zipRunning = true;
		state.zipCancel = null;
		pp.els.head.classList.remove('error');
		pp.els.head.classList.add('active', 'done');
		pp.runTotal = runTotal;
		pp.setProgress(0);
		pp.setBusy(true);

		var zip = new JSZip();
		var doneBytes = 0;
		var cancelled = false;
		var rateLimited = false;
		var activeAborts = [];
		var usedNames = {};
		var tpl = getTemplate();
		var results = new Array(count);
		var loadedByIndex = new Array(count).fill(0);
		var next = 0;

		function refreshProgress() {
			var inflight = 0;
			for (var k = 0; k < count; k++) {
				if (loadedByIndex[k] > 0) {
					var est = (items[k].track.audio && items[k].track.audio.size) || loadedByIndex[k];
					inflight += Math.min(loadedByIndex[k], est);
				}
			}
			pp.setProgress(doneBytes + inflight);
		}

		state.zipCancel = function () {
			cancelled = true;
			activeAborts.slice().forEach(function (fn) { try { fn(); } catch (e) {} });
		};

		async function worker() {
			for (;;) {
				if (cancelled || rateLimited) return;
				var i = next++;
				if (i >= count) return;
				var track = items[i].track;
				var tp = items[i].panel;
				for (var attempt = 0; attempt < 2; attempt++) {
					loadedByIndex[i] = 0;
					try {
						var blob = await fetchTrack(track, tp, {
							registerAbort: function (fn) { activeAborts.push(fn); },
							onProgress: function (loaded) {
								if (cancelled) return;
								loadedByIndex[i] = loaded;
								refreshProgress();
							}
						});
						loadedByIndex[i] = 0;
						results[i] = blob;
						doneBytes += blob.size;
						refreshProgress();
						if (tp) {
							tp.setActive(false);
							tp.setDone(true);
							tp.setError(false);
							tp.setStatus('Pronto! (' + fmtBytes(blob.size) + ')');
						}
						break;
					} catch (e) {
						loadedByIndex[i] = 0;
						refreshProgress();
						// limite do Spotify (429): para o ZIP inteiro na hora;
						// refazer o login (Sair -> Entrar) libera e o cache ajuda
						if (e && e.rateLimited && !cancelled) {
							rateLimited = true;
							if (tp) {
								tp.setActive(false);
								tp.setError(true);
								tp.setStatus(e.message || 'O Spotify limitou os downloads.');
							}
							return;
						}
						if (e && e.needLogin && attempt === 0 && !cancelled) {
							state.auth.loggedIn = false;
							renderAuthBar();
							var okLogin = await ensureLoggedIn((e && e.message) || 'Sua sessão do Spotify expirou. Entre novamente.');
							if (okLogin) continue;
						}
						// erro rapido de servidor/rede: tenta a faixa de novo uma vez
						// (timeout 504 nao repete para nao dobrar a espera)
						if (attempt === 0 && !cancelled && e && !e.aborted && !e.needLogin && (e.status === 502 || !e.status)) {
							await new Promise(function (r) { setTimeout(r, 2000); });
							continue;
						}
						if (tp) {
							tp.setActive(false);
							if (e && e.aborted) tp.setStatus('Cancelado');
							else {
								tp.setError(true);
								tp.setStatus('Erro: ' + ((e && e.message) || 'desconhecido'));
							}
						}
						break;
					}
				}
			}
		}

		try {
			var workers = [];
			for (var w = 0; w < Math.min(ZIP_CONCURRENCY, count); w++) workers.push(worker());
			await Promise.all(workers);

			if (cancelled) {
				items.forEach(function (it) { if (it.panel) it.panel.setActive(false); });
				pp.els.head.classList.remove('active', 'done');
				pp.setStatus('Cancelado');
				return;
			}

			if (rateLimited) {
				items.forEach(function (it) { if (it.panel) it.panel.setActive(false); });
				pp.els.head.classList.remove('done');
				pp.setStatus('Limite do Spotify: aguarde alguns segundos e clique em Baixar de novo — se continuar, faça Sair → Entrar (o que já baixou fica pronto).', true);
				return;
			}

			pp.setStatus('Compactando ZIP' + (partLabel ? ' (' + partLabel + ')' : '') + '...');
			for (var j = 0; j < count; j++) {
				var blobJ = results[j];
				if (!blobJ) continue;
				var base = buildZipBaseName(items[j].track, items[j].index, tpl);
				var name = base + '.mp3';
				var n = 2;
				while (usedNames[name.toLowerCase()]) {
					name = base + ' (' + n + ').mp3';
					n++;
				}
				usedNames[name.toLowerCase()] = true;
				zip.file(name, blobJ);
			}
			var zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
			var zipName = sanitizeFileName(data.name || 'spotdown') +
				(partIndex >= 0 && partsN > 1 ? ' - Parte ' + (partIndex + 1) : (sel.length < allTracks.length ? ' - selecionadas' : '')) +
				'.zip';
			downloadBlob(zipBlob, zipName);
			var okCount = results.filter(Boolean).length;
			var failCount = count - okCount;
			var doneMsg = 'Pronto! ' + fmtBytes(zipBlob.size) + ' • ' + okCount + ' faixas' +
				(partLabel ? ' (' + partLabel + ')' : '') +
				(failCount ? ' (' + failCount + ' com erro)' : '');
			pp.setStatus(doneMsg);
			pp.els.bar.style.width = '100%';
		} catch (e) {
			pp.els.head.classList.add('error');
			pp.setStatus('Erro: ' + ((e && e.message) || 'desconhecido'));
		} finally {
			state.zipRunning = false;
			state.zipCancel = null;
			pp.runTotal = 0;
			pp.els.head.classList.remove('active');
			pp.setBusy(false);
		}
	}

	/* ---------- dialogo de configuracoes do ZIP ---------- */

	function openZipSettings() {
		if (document.querySelector('.overlay')) return;
		var overlay = document.createElement('div');
		overlay.className = 'overlay';
		overlay.innerHTML =
			'<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="zip-dlg-title">' +
				'<div class="dialog-header" id="zip-dlg-title">Configurações do ZIP</div>' +
				'<button class="dialog-close" type="button" aria-label="Fechar">' + ICON_CLOSE + '</button>' +
				'<form class="zip-form" autocomplete="off">' +
					'<label for="zip-template">Template do nome do arquivo:</label>' +
					'<div class="template-row">' +
						'<input id="zip-template" class="template-input" type="text" spellcheck="false">' +
						'<button type="button" class="reset-btn">Restaurar</button>' +
					'</div>' +
					'<ol class="template-help">' +
						'<li><code>{number}</code> — Índice da faixa na playlist.</li>' +
						'<li><code>{name}</code> — Nome da faixa.</li>' +
						'<li><code>{artist}</code> — Primeiro artista.</li>' +
						'<li><code>{album}</code> — Nome do álbum.</li>' +
						'<li><code>{releaseDate}</code> — Data de lançamento da faixa.</li>' +
					'</ol>' +
				'</form>' +
			'</div>';
		document.body.appendChild(overlay);

		var inp = overlay.querySelector('.template-input');
		inp.value = getTemplate();

		function save() {
			var v = inp.value.trim() || DEFAULT_TEMPLATE;
			setTemplate(v);
			inp.value = v;
		}
		inp.addEventListener('input', save);
		inp.addEventListener('change', save);
		overlay.querySelector('.reset-btn').addEventListener('click', function () {
			inp.value = DEFAULT_TEMPLATE;
			save();
		});

		function close() {
			save();
			overlay.remove();
			document.removeEventListener('keydown', onKey);
		}
		function onKey(e) { if (e.key === 'Escape') close(); }
		overlay.querySelector('.dialog-close').addEventListener('click', close);
		overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
		overlay.querySelector('.zip-form').addEventListener('submit', function (e) { e.preventDefault(); close(); });
		document.addEventListener('keydown', onKey);
		inp.focus();
		inp.select();
	}

	/* ---------- login do Spotify ---------- */

	function renderAuthBar() {
		if (!authBar) return;
		if (state.auth.loggedIn) {
			var who = state.auth.username || 'conectado';
			authBar.innerHTML =
				'<span class="auth-chip"><span class="auth-dot"></span>Spotify: <b>' + esc(who) + '</b>' + (state.auth.premium ? ' <em>(Premium)</em>' : '') + '</span>' +
				'<button class="auth-link" type="button" data-auth="logout">Sair</button>';
		} else {
			authBar.innerHTML =
				'<button class="auth-btn" type="button" data-auth="login">Entrar com o Spotify</button>' +
				'<span class="auth-note">para baixar as faixas completas</span>';
		}
	}

	async function loadAuth() {
		try {
			var res = await fetch('/api/auth/status');
			var j = await res.json().catch(function () { return null; });
			if (res.ok && j) state.auth = { loggedIn: !!j.loggedIn, username: j.username || '', premium: !!j.premium };
		} catch (e) {}
		renderAuthBar();
	}

	async function logoutSpotify() {
		try { await fetch('/api/auth/logout', { method: 'POST' }); } catch (e) {}
		state.auth = { loggedIn: false, username: '', premium: false };
		renderAuthBar();
	}

	function setAuthState(j, fallbackUser) {
		state.auth = {
			loggedIn: !!(j && j.loggedIn),
			username: (j && j.username) || fallbackUser || '',
			premium: !!(j && j.premium)
		};
		renderAuthBar();
	}

	function openLoginDialog(reason) {
		return new Promise(function (resolve) {
			if (document.querySelector('.overlay')) { resolve(false); return; }
			var overlay = document.createElement('div');
			overlay.className = 'overlay';
			overlay.innerHTML =
				'<div class="dialog login-dialog" role="dialog" aria-modal="true" aria-labelledby="login-dlg-title">' +
					'<div class="dialog-header" id="login-dlg-title">Entrar no Spotify</div>' +
					'<button class="dialog-close" type="button" aria-label="Fechar">' + ICON_CLOSE + '</button>' +
					'<div class="login-body">' +
						(reason ? '<p class="login-reason">' + esc(reason) + '</p>' : '') +
						'<p class="login-reason">Use sua conta <b>Spotify Premium</b> (criada por e-mail, Facebook, Google ou Apple): abra a página do Spotify, digite o código e aprove.</p>' +
						'<div class="login-code-wrap"><span class="login-code" aria-label="Código de login">······</span><button class="copy-code-btn hidden" type="button">Copiar</button></div>' +
						'<a class="main-btn login-oauth-btn disabled" href="#" target="_blank" rel="noopener">Abrir página do Spotify</a>' +
						'<div class="login-status" aria-live="polite"></div>' +
						'<p class="login-hint">Sua senha não é salva: o SpotDown guarda apenas a sessão gerada pelo Spotify.</p>' +
					'</div>' +
				'</div>';
			document.body.appendChild(overlay);

			var oauthBtn = overlay.querySelector('.login-oauth-btn');
			var codeEl = overlay.querySelector('.login-code');
			var copyBtn = overlay.querySelector('.copy-code-btn');
			var statusEl = overlay.querySelector('.login-status');
			var pollTimer = null;
			var closed = false;
			var code = '';

			function stopPolling() {
				if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
			}
			function close(ok) {
				if (closed) return;
				closed = true;
				stopPolling();
				overlay.remove();
				document.removeEventListener('keydown', onKey);
				// Ao entrar de novo, some com o aviso antigo de limite do Spotify
				if (ok) {
					var quotas = document.querySelectorAll('.status.quota');
					for (var qi = 0; qi < quotas.length; qi++) {
						if (/Limite do Spotify/i.test(quotas[qi].textContent || '')) {
							quotas[qi].textContent = '';
							quotas[qi].classList.remove('wrap');
						}
					}
				}
				resolve(!!ok);
			}
			function onKey(e) { if (e.key === 'Escape') close(false); }
			function setStatus(text, kind) {
				statusEl.textContent = text || '';
				statusEl.className = 'login-status' + (kind ? ' ' + kind : '');
			}

			async function pollStatus() {
				if (closed) return;
				try {
					var res = await fetch('/api/auth/oauth/status');
					var j = await res.json().catch(function () { return null; });
					if (!j || closed) return;
					if (j.loggedIn) {
						setAuthState(j);
						close(true);
					} else if (j.state === 'error') {
						stopPolling();
						setStatus((j.error || 'Não foi possível concluir o login.'), 'error');
					}
				} catch (e) {}
			}

			copyBtn.addEventListener('click', function () {
				if (!code) return;
				try {
					navigator.clipboard.writeText(code).then(function () { copyBtn.textContent = 'Copiado!'; }, function () {});
				} catch (e) {}
			});

			oauthBtn.addEventListener('click', function (e) {
				if (oauthBtn.classList.contains('disabled')) { e.preventDefault(); return; }
				setStatus('Aguardando você aprovar no Spotify...', 'waiting');
			});

			overlay.querySelector('.dialog-close').addEventListener('click', function () { close(false); });
			overlay.addEventListener('click', function (e) { if (e.target === overlay) close(false); });
			document.addEventListener('keydown', onKey);

			(async function prepare() {
				setStatus('Preparando o login no Spotify...');
				try {
					var res = await fetch('/api/auth/oauth/start', { method: 'POST' });
					var j = await res.json().catch(function () { return null; });
					if (closed) return;
					if (!res.ok || !j) throw new Error((j && j.error) || ('Erro ' + res.status));
					if (j.loggedIn) {
						setAuthState(j);
						close(true);
						return;
					}
					if (j.error) throw new Error(j.error);
					code = j.code || '';
					codeEl.textContent = code || '······';
					if (code) copyBtn.classList.remove('hidden');
					oauthBtn.href = j.url;
					oauthBtn.classList.remove('disabled');
					oauthBtn.removeAttribute('aria-disabled');
					setStatus('Aguardando você aprovar no Spotify...', 'waiting');
					pollTimer = setInterval(pollStatus, 1500);
				} catch (err) {
					setStatus((err && err.message) || 'Não foi possível iniciar o login.', 'error');
				}
			})();
		});
	}

	async function ensureLoggedIn(reason) {
		if (state.auth.loggedIn) return true;
		return openLoginDialog(reason || 'Entre com sua conta do Spotify para baixar a faixa completa.');
	}

	/* ---------- busca e renderizacao ---------- */

	function renderResults(data) {
		state.data = data;
		state.panels = [];

		var tracks = data.tracks || [];
		var totalBytes = tracks.reduce(function (sum, t) { return sum + ((t.audio && t.audio.size) || 0); }, 0);

		var root = document.createElement('div');
		root.className = 'result';

		var title = document.createElement('h2');
		title.className = 'result-title';
		title.textContent = 'Resultado da busca:';
		root.appendChild(title);

		if (data.type === 'track') {
			var panels = document.createElement('div');
			panels.className = 'panels single';
			var tp = buildTrackPanel(tracks[0], 0, 1);
			panels.appendChild(tp.el);
			root.appendChild(panels);
			state.panels = [tp];
		} else {
			var pp = buildPlaylistView(data, totalBytes);
			root.appendChild(pp.el);
			state.panels = [pp];
		}

		resultEl.innerHTML = '';
		resultEl.appendChild(root);
		hideLoader();
	}

	async function doSearch() {
		if (state.busy) return;
		var raw = input.value.trim();
		if (!looksLikeSpotify(raw)) {
			shake(input.parentElement);
			input.focus();
			return;
		}
		state.busy = true;
		searchBtn.classList.add('disabled');
		showLoader('Buscando...');
		resultEl.innerHTML = '';
		state.data = null;
		state.panels = [];

		try {
			var res = await fetch('/api/search?url=' + encodeURIComponent(raw));
			var data = await res.json().catch(function () { return null; });
			if (!res.ok) throw new Error((data && data.error) || ('Erro ' + res.status));
			renderResults(data);
		} catch (e) {
			loader.classList.add('error');
			loaderStatus.textContent = 'Erro: ' + ((e && e.message) || 'não foi possível buscar.');
		} finally {
			state.busy = false;
			searchBtn.classList.remove('disabled');
		}
	}

	function init() {
		searchBtn.addEventListener('click', doSearch);
		input.addEventListener('keydown', function (e) {
			if (e.key === 'Enter') {
				e.preventDefault();
				doSearch();
			}
		});
		if (authBar) {
			authBar.addEventListener('click', function (e) {
				var t = e.target.closest('[data-auth]');
				if (!t) return;
				if (t.getAttribute('data-auth') === 'login') {
					openLoginDialog('Entre com sua conta do Spotify (grátis ou Premium) para baixar as faixas completas.');
				} else {
					logoutSpotify();
				}
			});
		}
		loadAuth();

		// busca automatica via ?url=...
		try {
			var q = new URLSearchParams(window.location.search).get('url');
			if (q) {
				input.value = q;
				doSearch();
			}
		} catch (e) {}
	}

	init();
})();
