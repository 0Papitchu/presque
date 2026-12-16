/* ==========================================================================
   PRESQUE — palette de recherche / générateur, fiche complète, partage.
   Vanilla JS, aucune dépendance. Tout reste dans le navigateur.
   ========================================================================== */
(function () {
  'use strict';

  var META = window.PRESQUE_META || {};
  var IDEAS = (window.PRESQUE_IDEAS || []).slice().sort(function (a, b) {
    return String(a.id).localeCompare(String(b.id));
  });
  var BASE = META.baseUrl || (location.origin + location.pathname.replace(/[^/]*$/, ''));
  if (BASE.slice(-1) !== '/') BASE += '/';

  var TYPE_CLASS = { App: 't-app', Site: 't-site', Business: 't-business' };
  var TYPE_COLOR = { App: '#2643FF', Site: '#FF5B2E', Business: '#0E6B4F' };
  var TYPE_ONCOLOR = { App: '#FAF7F0', Site: '#14130F', Business: '#FAF7F0' };

  var FORMATS = ['Tous', 'App', 'App mobile', 'App web', 'Site', 'Site web', 'Business'];
  var YEARS = ['Toutes', '2027', '2028'];

  var BY_ID = {};
  IDEAS.forEach(function (it) { BY_ID[it.id] = it; });

  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function reduceMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ------------------------------------------------------------ formats */
  var NF = new Intl.NumberFormat('fr-FR');
  function nfr(n) { return NF.format(Math.round(Number(n))); }
  function trimDec(v) { return v.replace(/0+$/, '').replace(/\.$/, '').replace('.', ','); }
  function fmtMoney(n) {
    n = Number(n);
    if (n >= 1e6) return trimDec((n / 1e6).toFixed(3)) + ' M$';
    return nfr(n) + ' $';
  }
  function mrrOf(it) { return Math.round(it.math.units * it.math.rate); }
  function unitsText(it) { return nfr(it.math.units) + ' ' + it.math.unitsLabel; }
  function tariffText(it) {
    var m = it.math, lab = String(m.rateLabel || '').trim();
    if (m.rate < 1) return trimDec((m.rate * 100).toFixed(2)) + ' % ' + lab;
    if (lab.charAt(0) === '$') return nfr(m.rate) + ' ' + lab;
    return nfr(m.rate) + ' $ ' + lab;
  }
  function rateParts(it) {
    var m = it.math;
    if (m.rate < 1) {
      return { big: trimDec((m.rate * 100).toFixed(2)) + ' %', small: String(m.rateLabel || '').trim() };
    }
    return { big: nfr(m.rate) + ' $', small: String(m.rateLabel || '').trim().replace(/^\$\s*/, '') };
  }
  function shareUrl(it) { return BASE + 'idee/' + it.slug + '/'; }
  function shareText(it) {
    return '« ' + it.name + ' » — ' + it.tagline + ' Une idée PRESQUE : ' + it.type + ' ' + it.year +
      ', ' + fmtMoney(mrrOf(it)) + ' de MRR visé.';
  }
  function xIntent(it) {
    return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareText(it)) +
      '&url=' + encodeURIComponent(shareUrl(it));
  }

  /* ------------------------------------------------------------ stockage (localStorage + repli mémoire) */
  var store = (function () {
    var KEY = 'presque:saved:v1';
    var mem = null;
    function read() {
      if (mem) return mem;
      try {
        var raw = window.localStorage.getItem(KEY);
        var arr = raw ? JSON.parse(raw) : [];
        mem = Array.isArray(arr) ? arr.filter(function (x) { return typeof x === 'string'; }) : [];
      } catch (e) { mem = []; }
      return mem;
    }
    function write(arr) {
      mem = arr;
      try { window.localStorage.setItem(KEY, JSON.stringify(arr)); } catch (e) { /* mode privé / sandbox : mémoire seule */ }
    }
    return {
      list: function () { return read().filter(function (id) { return !!BY_ID[id]; }); },
      has: function (id) { return read().indexOf(id) >= 0; },
      toggle: function (id) {
        var arr = read().slice();
        var i = arr.indexOf(id);
        if (i >= 0) { arr.splice(i, 1); write(arr); return false; }
        arr.push(id); write(arr); return true;
      }
    };
  })();

  var state = {
    currentId: null,
    genFormat: 'Tous', genYear: 'Toutes', savedOnly: false,
    query: '',
    draws: 0,
    hitsOpen: false, hitsList: [], hitIndex: -1,
    scanSeq: 0, scanTimer: null, scanRaf: null, scanTimers: [],
    modalOpen: false, modalId: null, lastFocus: null,
    suppressHistory: false
  };

  /* ------------------------------------------------------------ toast */
  var toastTimer = null;
  function showToast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2600);
  }

  /* ------------------------------------------------------------ presse-papiers */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function ideaAsText(it) {
    var m = it.math;
    var out = [];
    out.push('PRESQUE — N° ' + it.id + ' · ' + it.name);
    out.push(it.type + ' · ' + it.year + ' · ' + it.sector + ' · ' + it.market + ' · ' + it.format);
    out.push('« ' + it.tagline + ' »');
    out.push('');
    out.push(it.pitch);
    out.push('');
    out.push('POURQUOI MAINTENANT');
    it.whyNow.forEach(function (x) { out.push('— ' + x); });
    out.push('');
    out.push('POURQUOI PAS ENCORE');
    out.push(it.whyNotYet);
    out.push('');
    out.push('CLIENT ZÉRO');
    out.push('Qui : ' + it.customer.who);
    out.push('Déclencheur : ' + it.customer.trigger);
    out.push('');
    out.push('MODÈLE');
    it.model.lines.forEach(function (x) { out.push('— ' + x); });
    out.push('Acquisition : ' + it.model.motion);
    out.push('');
    out.push('L’ÉQUATION');
    out.push(unitsText(it) + ' × ' + tariffText(it) + ' = ' + fmtMoney(mrrOf(it)) + ' / mois');
    out.push('Part de marché : ' + m.share);
    out.push('');
    out.push('MVP EN 30 JOURS');
    it.mvp.forEach(function (x, i) { out.push((i + 1) + '. ' + x); });
    out.push('');
    out.push('RISQUES');
    it.risks.forEach(function (x) { out.push('— ' + x); });
    out.push('');
    out.push('LA BRÈCHE');
    out.push(it.twist);
    out.push('');
    out.push('Score ' + it.score + '/100 · 1 M$ de MRR en ' + it.months + ' mois');
    out.push(shareUrl(it));
    return out.join('\n');
  }

  /* ------------------------------------------------------------ filtres & recherche */
  function norm(s) {
    return String(s).toLowerCase()
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function matchFormat(it, f) {
    switch (f) {
      case 'Tous': return true;
      case 'App': return it.type === 'App';
      case 'App mobile': return it.type === 'App' && /mobile/i.test(it.format);
      case 'App web': return it.type === 'App' && /web/i.test(it.format);
      case 'Site': return it.type === 'Site';
      case 'Site web': return it.type === 'Site' && /web/i.test(it.format);
      case 'Business': return it.type === 'Business';
      default: return true;
    }
  }

  function haystack(it) {
    return norm([
      it.id, it.name, it.type, it.format, it.sector, it.market, it.year,
      it.tagline, it.pitch, it.twist, it.model.motion, it.customer.who,
      it.customer.trigger, it.moat
    ].join(' '));
  }

  function poolFor() {
    var q = norm(state.query.trim());
    return IDEAS.filter(function (it) {
      if (!matchFormat(it, state.genFormat)) return false;
      if (state.genYear !== 'Toutes' && String(it.year) !== state.genYear) return false;
      if (state.savedOnly && !store.has(it.id)) return false;
      if (q && haystack(it).indexOf(q) < 0) return false;
      return true;
    });
  }

  function filterLabel() {
    var bits = [];
    bits.push(state.genFormat === 'Tous' ? 'Tous formats' : state.genFormat);
    bits.push(state.genYear === 'Toutes' ? '2027—2028' : state.genYear);
    if (state.savedOnly) bits.push('Enregistrées');
    if (state.query.trim()) bits.push('« ' + state.query.trim() + ' »');
    return bits.join(' · ');
  }

  function syncFilterUI() {
    $$('#gen-formats [data-gen-format]').forEach(function (c) {
      var on = c.getAttribute('data-gen-format') === state.genFormat;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    });
    $$('#gen-years [data-gen-year]').forEach(function (c) {
      var on = c.getAttribute('data-gen-year') === state.genYear;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    });
    var gs = $('#gen-saved');
    if (gs) gs.setAttribute('aria-pressed', String(state.savedOnly));
    var sc = $('#saved-count');
    if (sc) sc.textContent = String(store.list().length);
  }

  function updateCount() {
    var pool = poolFor();
    var num = $('#draw-num');
    var pl = $('#draw-pool');
    if (num) num.textContent = String(state.draws).padStart(3, '0');
    if (pl) pl.textContent = '/ ' + pool.length + (pool.length > 1 ? ' fiches' : ' fiche');
  }

  /* ------------------------------------------------------------ URL (deep link + tirage) */
  function readURLState() {
    var p = new URLSearchParams(location.search);
    var format = p.get('format') || 'Tous';
    if (FORMATS.indexOf(format) < 0) format = 'Tous';
    var year = p.get('year') || 'Toutes';
    if (YEARS.indexOf(year) < 0) year = 'Toutes';
    var slug = p.get('idea');
    var idea = null;
    if (slug) {
      for (var i = 0; i < IDEAS.length; i++) {
        if (IDEAS[i].slug === slug) { idea = IDEAS[i]; break; }
      }
    }
    return {
      format: format, year: year, saved: p.get('saved') === '1',
      idea: idea, fiche: p.get('fiche') === '1'
    };
  }

  function currentIdea() {
    return state.currentId ? BY_ID[state.currentId] : null;
  }

  function buildURL(it) {
    var u = new URL(location.href);
    u.search = '';
    u.hash = '';
    if (it) u.searchParams.set('idea', it.slug);
    if (state.genFormat !== 'Tous') u.searchParams.set('format', state.genFormat);
    if (state.genYear !== 'Toutes') u.searchParams.set('year', state.genYear);
    if (state.savedOnly) u.searchParams.set('saved', '1');
    if (state.modalOpen) u.searchParams.set('fiche', '1');
    return u.pathname + (u.search ? '?' + u.searchParams.toString() : '');
  }

  function setURL(it, mode) {
    if (state.suppressHistory) return;
    try {
      var url = buildURL(it);
      var cur = location.pathname + location.search + location.hash;
      if (url === cur) return;
      if (mode === 'push') history.pushState({ presque: true }, '', url);
      else history.replaceState({ presque: true }, '', url);
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------ suggestions (recherche) */
  function searchScore(it, q) {
    var name = norm(it.name), tag = norm(it.tagline);
    if (name.indexOf(q) === 0) return 0;
    if (name.indexOf(q) >= 0) return 1;
    if (tag.indexOf(q) >= 0) return 2;
    return 3;
  }

  function hideHits() {
    var el = $('#launch-hits');
    if (el) { el.hidden = true; el.innerHTML = ''; }
    state.hitsOpen = false;
    state.hitsList = [];
    state.hitIndex = -1;
  }

  function renderHits() {
    var el = $('#launch-hits');
    if (!el) return;
    var q = norm(state.query.trim());
    if (!q) { hideHits(); return; }
    var list = poolFor().slice().sort(function (a, b) {
      var d = searchScore(a, q) - searchScore(b, q);
      if (d !== 0) return d;
      var sc = (b.score || 0) - (a.score || 0);
      if (sc !== 0) return sc;
      return String(a.id).localeCompare(String(b.id));
    });
    state.hitsList = list.slice(0, 6);
    state.hitIndex = -1;
    if (!state.hitsList.length) {
      el.innerHTML = '<div class="lx-hits-head"><span>Aucune fiche ne correspond</span><span>Échap pour effacer</span></div>';
      el.hidden = false;
      state.hitsOpen = true;
      updateCount();
      return;
    }
    var rows = state.hitsList.map(function (it, i) {
      return '' +
        '<button type="button" class="lx-hit ' + TYPE_CLASS[it.type] + '" data-pick="' + it.id + '" data-hit-index="' + i + '">' +
          '<span class="lx-hit-dot" aria-hidden="true"></span>' +
          '<span class="lx-hit-no">' + esc(it.id) + '</span>' +
          '<span class="lx-hit-main">' +
            '<span class="lx-hit-name">' + esc(it.name) + '</span>' +
            '<span class="lx-hit-tag">' + esc(it.tagline) + '</span>' +
          '</span>' +
          '<span class="lx-hit-meta"><b>' + esc(fmtMoney(mrrOf(it))) + '</b>' + esc(it.type) + ' · ' + it.year + '</span>' +
        '</button>';
    }).join('');
    var head = state.hitsList.length > 1
      ? state.hitsList.length + ' fiches · Entrée pour tirer · clic pour choisir'
      : '1 fiche · Entrée ou clic pour ouvrir';
    el.innerHTML = '<div class="lx-hits-head"><span>' + esc(head) + '</span><span>Échap pour effacer</span></div>' + rows;
    el.hidden = false;
    state.hitsOpen = true;
    updateCount();
  }

  function updateHitActive() {
    $$('#launch-hits .lx-hit').forEach(function (b, i) {
      var on = i === state.hitIndex;
      b.classList.toggle('is-active', on);
      if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
    });
  }

  /* ------------------------------------------------------------ résultat */
  function resultHTML(it) {
    var saved = store.has(it.id);
    var m = it.math;
    var rp = rateParts(it);
    var mrr = mrrOf(it);
    return '' +
      '<article class="lx-result-card ' + TYPE_CLASS[it.type] + '" data-id="' + it.id + '">' +
        '<div class="lx-res-top">' +
          '<span class="lx-res-no">N° ' + esc(it.id) + '</span>' +
          '<span class="lx-pill lx-pill-type"><i class="lx-pill-dot" aria-hidden="true"></i>' + esc(it.type) + '</span>' +
          '<span class="lx-pill">' + esc(it.format) + '</span>' +
          '<span class="lx-pill">' + it.year + '</span>' +
          '<span class="lx-pill">' + esc(it.sector) + '</span>' +
          '<span class="lx-pill">' + esc(it.market) + '</span>' +
          '<span class="lx-res-score">Score <b>' + it.score + '</b>/100</span>' +
        '</div>' +
        '<div class="lx-res-body">' +
          '<div>' +
            '<h2 class="lx-res-name">' + esc(it.name) + '</h2>' +
            '<p class="lx-res-tagline">' + esc(it.tagline) + '</p>' +
            '<p class="lx-res-pitch">' + esc(it.pitch) + '</p>' +
            '<div class="lx-eq">' +
              '<div class="lx-eq-cell"><span class="lx-eq-lbl">Unités</span><b data-anim-units="' + m.units + '">' + esc(nfr(m.units)) + '</b><small>' + esc(m.unitsLabel) + '</small></div>' +
              '<div class="lx-eq-cell"><span class="lx-eq-lbl">Tarif</span><b>' + esc(rp.big) + '</b><small>' + esc(rp.small) + '</small></div>' +
              '<div class="lx-eq-cell lx-eq-mrr"><span class="lx-eq-lbl">MRR cible</span><b data-anim-mrr="' + mrr + '">' + esc(fmtMoney(mrr)) + '</b><small>' + esc(nfr(mrr)) + ' $ / mois</small></div>' +
            '</div>' +
            '<div class="lx-breach"><span class="lx-breach-lbl">La brèche</span><p>' + esc(it.twist) + '</p></div>' +
            '<div class="lx-actions">' +
              '<button type="button" class="lx-btn lx-btn-primary" data-open="' + it.id + '">Lire la fiche complète <span aria-hidden="true">→</span></button>' +
              '<button type="button" class="lx-btn" data-copy="' + it.id + '">Copier</button>' +
              '<a class="lx-btn" href="' + esc(xIntent(it)) + '" target="_blank" rel="noopener">X ↗</a>' +
              '<button type="button" class="lx-btn lx-btn-icon" data-download="' + it.id + '" aria-label="Télécharger l’image de cette fiche" title="Télécharger l’image">↓</button>' +
              '<button type="button" class="lx-btn lx-btn-icon lx-save" data-save="' + it.id + '" aria-pressed="' + saved + '" aria-label="' + (saved ? 'Retirer des enregistrées' : 'Enregistrer cette fiche') + '" title="' + (saved ? 'Retirer des enregistrées' : 'Enregistrer') + '">' + (saved ? '★' : '✦') + '</button>' +
              '<a class="lx-btn lx-btn-subtle" href="idee/' + esc(it.slug) + '/">Page dédiée ↗</a>' +
            '</div>' +
          '</div>' +
          '<aside class="lx-res-side" aria-label="Repères">' +
            '<div class="lx-score-ring" style="--p:' + it.score + '"><div class="lx-score-in"><b data-anim-score="' + it.score + '">' + it.score + '</b><span>score</span></div></div>' +
            '<div class="lx-months"><b data-anim-months="' + it.months + '">' + it.months + '</b><span>mois jusqu’à<br>1 M$ de MRR</span></div>' +
            '<div class="lx-side-tag">Fiche ' + esc(it.id) + ' / ' + IDEAS.length + '</div>' +
          '</aside>' +
        '</div>' +
      '</article>';
  }

  function animateCount(el, target, formatter, duration) {
    if (!el) return;
    var start = null;
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = formatter(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = formatter(target);
    }
    requestAnimationFrame(step);
  }

  function runResultAnimations(root, it) {
    if (reduceMotion()) return;
    var card = root.querySelector('.lx-result-card');
    if (!card) return;
    var m = it.math;
    var unitsEl = card.querySelector('[data-anim-units]');
    if (unitsEl) { unitsEl.textContent = '0'; animateCount(unitsEl, m.units, nfr, 760); }
    var mrrEl = card.querySelector('[data-anim-mrr]');
    if (mrrEl) { mrrEl.textContent = '0 $'; animateCount(mrrEl, mrrOf(it), fmtMoney, 820); }
    var scoreEl = card.querySelector('[data-anim-score]');
    if (scoreEl) { scoreEl.textContent = '0'; animateCount(scoreEl, it.score, String, 820); }
    var monthsEl = card.querySelector('[data-anim-months]');
    if (monthsEl) { monthsEl.textContent = '0'; animateCount(monthsEl, it.months, String, 900); }
    var ring = card.querySelector('.lx-score-ring');
    if (ring) {
      ring.style.setProperty('--p', '0');
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { ring.style.setProperty('--p', String(it.score)); });
      });
    }
  }

  function setPaletteType(type) {
    var pal = $('.palette');
    if (!pal) return;
    if (type) pal.setAttribute('data-type', type);
    else pal.removeAttribute('data-type');
  }

  function renderResult(it, animate) {
    var res = $('#launcher-result');
    if (!res) return;
    res.removeAttribute('aria-busy');
    setPaletteType(it.type);
    res.innerHTML = resultHTML(it);
    var card = res.querySelector('.lx-result-card');
    if (animate === false) {
      if (card) card.classList.add('no-anim');
    } else {
      runResultAnimations(res, it);
    }
    syncSaveButtons();
  }

  function renderScan(pool, pick) {
    var res = $('#launcher-result');
    if (!res) return;
    res.setAttribute('aria-busy', 'true');
    var pills = '<span class="lx-pill">' + esc(state.genFormat === 'Tous' ? 'Tous formats' : state.genFormat) + '</span>' +
      '<span class="lx-pill">' + esc(state.genYear === 'Toutes' ? '2027—2028' : state.genYear) + '</span>' +
      (state.savedOnly ? '<span class="lx-pill">Enregistrées</span>' : '') +
      '<span class="lx-pill">' + pool.length + (pool.length > 1 ? ' fiches' : ' fiche') + '</span>';
    res.innerHTML = '' +
      '<div class="lx-scan" role="status" aria-label="Génération en cours">' +
        '<div class="lx-scan-visual" aria-hidden="true">' +
          '<span class="lx-scan-orbit"></span><span class="lx-scan-orbit"></span><span class="lx-scan-orbit"></span>' +
          '<div class="lx-scan-center"><b id="lx-scan-num">000</b><small>fiches</small></div>' +
        '</div>' +
        '<div class="lx-scan-info">' +
          '<div class="lx-scan-top"><i class="lx-scan-dot"></i> <span id="lx-scan-stage">Lecture du registre…</span><span class="lx-scan-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>' +
          '<div class="lx-scan-bar" aria-hidden="true"><i id="lx-scan-progress"></i></div>' +
          '<div class="lx-scan-scope">' + pills + '</div>' +
          '<div class="lx-scan-lines" aria-hidden="true"><span></span><span></span><span></span><span></span></div>' +
          '<div class="lx-scan-note">Signature <b>unités × tarif = 1 M$+</b> · tirage <b>N° ' + esc(String(state.draws + 1).padStart(3, '0')) + '</b></div>' +
        '</div>' +
      '</div>';
  }

  function renderEmpty() {
    var res = $('#launcher-result');
    if (!res) return;
    res.removeAttribute('aria-busy');
    setPaletteType(null);
    state.currentId = null;
    res.innerHTML = '' +
      '<div class="lx-empty">' +
        '<div class="lx-empty-mark" aria-hidden="true">∅</div>' +
        '<p>Aucune fiche dans ce périmètre.</p>' +
        '<small>Changez de format ou d’année, effacez la recherche, ou retirez le filtre « Enregistrées ».</small>' +
        '<button type="button" class="lx-btn lx-btn-primary" data-reset-launch>Réinitialiser les filtres</button>' +
      '</div>';
    updateCount();
  }

  function cancelPending() {
    state.scanSeq += 1;
    if (state.scanTimer) { clearTimeout(state.scanTimer); state.scanTimer = null; }
    if (state.scanRaf) { cancelAnimationFrame(state.scanRaf); state.scanRaf = null; }
    state.scanTimers.forEach(function (t) { clearTimeout(t); });
    state.scanTimers = [];
    var pal = $('.palette');
    if (pal) pal.classList.remove('is-scanning');
  }

  function pickRandom(pool, allowSame) {
    var candidates = pool;
    if (!allowSame && pool.length > 1 && state.currentId) {
      candidates = pool.filter(function (it) { return it.id !== state.currentId; });
      if (!candidates.length) candidates = pool;
    }
    return candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
  }

  function startScan(pool, pick, opts, token) {
    renderScan(pool, pick);
    var pal = $('.palette');
    if (pal) pal.classList.add('is-scanning');
    var total = 820;
    var stages = [
      'Lecture du registre…',
      'Filtrage — ' + filterLabel() + '…',
      'Croisement unités × tarif…',
      'Extraction de la brèche…'
    ];
    var numEl = $('#lx-scan-num');
    var stageEl = $('#lx-scan-stage');
    stages.forEach(function (label, i) {
      if (i === 0) return;
      state.scanTimers.push(setTimeout(function () {
        if (token === state.scanSeq && stageEl) stageEl.textContent = label;
      }, i * 205));
    });
    var start = null;
    function frame(now) {
      if (token !== state.scanSeq) return;
      if (start === null) start = now;
      var p = Math.min(1, (now - start) / total);
      if (numEl) numEl.textContent = String(Math.round(pool.length * (1 - Math.pow(1 - p, 2)))).padStart(3, '0');
      if (p < 1) state.scanRaf = requestAnimationFrame(frame);
    }
    state.scanRaf = requestAnimationFrame(frame);
    state.scanTimer = setTimeout(function () {
      if (token !== state.scanSeq) return;
      finishDraw(pick, opts);
    }, total);
  }

  function triggerDraw(opts) {
    opts = opts || {};
    var pool = poolFor();
    updateCount();
    if (!pool.length) {
      cancelPending();
      renderEmpty();
      if (!opts.silent) setURL(null, opts.push ? 'push' : 'replace');
      return;
    }
    var pick = null;
    if (opts.pickId) {
      for (var i = 0; i < pool.length; i++) {
        if (pool[i].id === opts.pickId) { pick = pool[i]; break; }
      }
    }
    if (!pick) pick = pickRandom(pool, opts.allowSame || opts.initial);

    if (opts.scan === false || reduceMotion()) {
      cancelPending();
      finishDraw(pick, opts);
      return;
    }

    cancelPending();
    var token = state.scanSeq;
    setPaletteType(pick.type);
    var card = document.querySelector('.lx-result-card');
    var delay = 0;
    if (card) {
      card.classList.add('is-exiting');
      delay = 120;
    }
    state.scanTimer = setTimeout(function () {
      if (token !== state.scanSeq) return;
      startScan(pool, pick, opts, token);
    }, delay);
  }

  function finishDraw(pick, opts) {
    if (state.scanRaf) { cancelAnimationFrame(state.scanRaf); state.scanRaf = null; }
    if (state.scanTimer) { clearTimeout(state.scanTimer); state.scanTimer = null; }
    state.scanTimers.forEach(function (t) { clearTimeout(t); });
    state.scanTimers = [];
    var pal = $('.palette');
    if (pal) pal.classList.remove('is-scanning');
    state.currentId = pick.id;
    state.draws += 1;
    renderResult(pick, opts.animate !== false);
    updateCount();
    var num = $('#draw-num');
    if (num) {
      num.classList.remove('is-pop');
      void num.offsetWidth;
      num.classList.add('is-pop');
    }
    if (!opts.silent) {
      if (opts.push) setURL(pick, 'push');
      else if (opts.replace) setURL(pick, 'replace');
    }
  }

  /* ------------------------------------------------------------ fiche complète (modal) */
  function ficheFullHTML(it) {
    var m = it.math;
    var mrr = mrrOf(it);
    var saved = store.has(it.id);
    var mid = Math.max(3, Math.round(it.months / 6));
    function li(arr) { return arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join(''); }
    return '' +
      '<article class="sheet ' + TYPE_CLASS[it.type] + '" style="--c:' + TYPE_COLOR[it.type] + ';--on-c:' + TYPE_ONCOLOR[it.type] + '">' +
        '<header class="f-head">' +
          '<div class="f-meta">' +
            '<span class="tag tag-type">' + esc(it.type) + '</span>' +
            '<span class="tag">' + esc(it.format) + '</span>' +
            '<span class="tag tag-ghost">' + it.year + '</span>' +
            '<span class="tag tag-ghost">' + esc(it.sector) + '</span>' +
            '<span class="tag tag-ghost">' + esc(it.market) + '</span>' +
          '</div>' +
          '<div class="f-title-row">' +
            '<div>' +
              '<h2 class="f-name" id="modal-title">' + esc(it.name) + '</h2>' +
              '<p class="f-tagline">' + esc(it.tagline) + '</p>' +
            '</div>' +
            '<div class="f-score" aria-label="Score ' + it.score + ' sur 100">' +
              '<span class="f-score-num">' + it.score + '</span><span class="f-score-den">/100</span><span class="f-score-lbl">score</span>' +
            '</div>' +
          '</div>' +
        '</header>' +
        '<p class="f-pitch">' + esc(it.pitch) + '</p>' +
        '<div class="f-grid">' +
          '<section class="f-sec"><h3><span>01</span> Pourquoi maintenant</h3><ol class="f-list">' + li(it.whyNow) + '</ol></section>' +
          '<section class="f-sec"><h3><span>02</span> Pourquoi pas encore</h3><p>' + esc(it.whyNotYet) + '</p></section>' +
          '<section class="f-sec"><h3><span>03</span> Client zéro</h3><dl class="f-dl"><dt>Qui</dt><dd>' + esc(it.customer.who) + '</dd><dt>Déclencheur</dt><dd>' + esc(it.customer.trigger) + '</dd></dl></section>' +
          '<section class="f-sec"><h3><span>04</span> Modèle</h3><ul class="f-list f-list-lines">' + li(it.model.lines) + '</ul><p class="f-small"><span class="mono-lbl">ACQUISITION</span> ' + esc(it.model.motion) + '</p></section>' +
          '<section class="f-sec f-wide f-math-sec">' +
            '<h3><span>05</span> L’équation</h3>' +
            '<div class="f-equation">' +
              '<div class="f-eq-cell"><span class="mono-lbl">UNITÉS</span><b>' + esc(unitsText(it)) + '</b></div>' +
              '<span class="f-eq-op" aria-hidden="true">×</span>' +
              '<div class="f-eq-cell"><span class="mono-lbl">TARIF</span><b>' + esc(tariffText(it)) + '</b></div>' +
              '<span class="f-eq-op" aria-hidden="true">=</span>' +
              '<div class="f-eq-cell f-eq-mrr"><span class="mono-lbl">MRR CIBLE</span><b>' + esc(fmtMoney(mrr)) + '</b><small>' + esc(nfr(mrr)) + ' $ / mois</small></div>' +
            '</div>' +
            '<p class="f-share"><span class="mono-lbl">PART DE MARCHÉ</span> ' + esc(m.share) + '</p>' +
            '<div class="f-timeline" aria-label="Trajectoire : MVP en 30 jours, 1 M$ de MRR en ' + it.months + ' mois">' +
              '<div class="f-tl-track"><div class="f-tl-fill"></div></div>' +
              '<div class="f-tl-marks">' +
                '<span><b>Jour 0</b>MVP 30 jours</span>' +
                '<span><b>Mois ' + mid + '</b>Premiers payeurs</span>' +
                '<span><b>Mois ' + it.months + '</b>1 M$ MRR</span>' +
              '</div>' +
            '</div>' +
          '</section>' +
          '<section class="f-sec"><h3><span>06</span> Ce qui protège</h3><p>' + esc(it.moat) + '</p></section>' +
          '<section class="f-sec"><h3><span>07</span> Ce qui existe déjà</h3><p>' + esc(it.competition) + '</p></section>' +
          '<section class="f-sec"><h3><span>08</span> MVP en 30 jours</h3><ol class="f-list">' + li(it.mvp) + '</ol></section>' +
          '<section class="f-sec"><h3><span>09</span> Risques</h3><ul class="f-list f-list-risks">' + li(it.risks) + '</ul></section>' +
          '<section class="f-sec f-wide f-breach"><h3><span>10</span> La brèche</h3><p>' + esc(it.twist) + '</p></section>' +
        '</div>' +
        '<div class="f-actions">' +
          '<a class="btn btn-primary" href="' + esc(xIntent(it)) + '" target="_blank" rel="noopener">Partager sur X ↗</a>' +
          '<button class="btn btn-line" type="button" data-copy="' + it.id + '">Copier la fiche</button>' +
          '<button class="btn btn-line" type="button" data-download="' + it.id + '">Télécharger l’image</button>' +
          '<button class="btn btn-line" type="button" data-save="' + it.id + '" aria-pressed="' + saved + '">' + (saved ? '★ Enregistrée' : '✦ Enregistrer') + '</button>' +
          '<a class="btn btn-line" href="idee/' + esc(it.slug) + '/">Ouvrir la page ↗</a>' +
        '</div>' +
      '</article>';
  }

  function openModal(id, opts) {
    opts = opts || {};
    var it = BY_ID[id];
    if (!it) return;
    var modal = $('#modal');
    if (!modal) return;
    if (!state.modalOpen) state.lastFocus = document.activeElement;
    state.modalOpen = true;
    state.modalId = id;
    if (state.currentId !== id) {
      state.currentId = id;
      renderResult(it, false);
      updateCount();
    }
    var content = $('#modal-content');
    content.innerHTML = ficheFullHTML(it);
    content.scrollTop = 0;
    $('#modal-count').textContent = 'N° ' + it.id + ' / ' + IDEAS.length;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    var panel = $('.modal-panel', modal);
    if (panel && opts.focus !== false) panel.focus({ preventScroll: true });
    if (!opts.silent) setURL(it, 'replace');
  }

  function closeModal(opts) {
    opts = opts || {};
    if (!state.modalOpen) return;
    var modal = $('#modal');
    if (modal) modal.hidden = true;
    document.body.classList.remove('modal-open');
    state.modalOpen = false;
    state.modalId = null;
    if (!opts.silent) setURL(currentIdea(), 'replace');
    var back = state.lastFocus;
    state.lastFocus = null;
    if (back && typeof back.focus === 'function' && document.contains(back)) back.focus({ preventScroll: true });
  }

  function stepModal(dir) {
    if (!state.modalId) return;
    var i = IDEAS.findIndex(function (x) { return x.id === state.modalId; });
    if (i < 0) return;
    var next = IDEAS[(i + dir + IDEAS.length) % IDEAS.length];
    openModal(next.id);
  }

  function trapFocus(e) {
    var panel = $('.modal-panel');
    if (!panel) return;
    var f = $$('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', panel)
      .filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
    if (!f.length) { e.preventDefault(); panel.focus(); return; }
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  /* ------------------------------------------------------------ enregistrées */
  function syncSaveButtons() {
    $$('[data-save]').forEach(function (b) {
      var id = b.getAttribute('data-save');
      var on = store.has(id);
      b.setAttribute('aria-pressed', String(on));
      if (b.classList.contains('lx-btn-icon')) {
        b.textContent = on ? '★' : '✦';
        b.setAttribute('aria-label', on ? 'Retirer des enregistrées' : 'Enregistrer cette fiche');
        b.title = on ? 'Retirer des enregistrées' : 'Enregistrer';
      } else if (b.classList.contains('btn-icon')) {
        b.setAttribute('aria-label', on ? 'Retirer des enregistrées' : 'Enregistrer cette fiche');
        b.title = on ? 'Retirer des enregistrées' : 'Enregistrer';
      } else if (b.classList.contains('btn')) {
        b.textContent = on ? '★ Enregistrée' : '✦ Enregistrer';
      }
    });
    var n = store.list().length;
    var sc = $('#saved-count');
    if (sc) sc.textContent = String(n);
  }

  function toggleSave(id) {
    if (!BY_ID[id]) return;
    var added = store.toggle(id);
    syncSaveButtons();
    if (state.savedOnly && !added && state.currentId === id) {
      triggerDraw({ scan: true, push: true });
    } else if (state.hitsOpen) {
      renderHits();
    }
    showToast(added ? 'Enregistrée — filtre « Enregistrées » pour la retrouver.' : 'Retirée de votre collection.');
  }

  /* ------------------------------------------------------------ image de partage (canvas) */
  function wrapCanvas(g, text, maxWidth, maxLines) {
    var words = String(text).split(/\s+/);
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = words[i];
        if (maxLines && lines.length === maxLines - 1) {
          cur = words.slice(i).join(' ');
          break;
        }
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    if (maxLines && lines.length > maxLines) lines = lines.slice(0, maxLines);
    return lines;
  }

  function downloadImage(it) {
    var fontsLoaded = Promise.resolve();
    if (document.fonts && document.fonts.load) {
      fontsLoaded = Promise.all([
        document.fonts.load('850 100px Archivo'),
        document.fonts.load('italic 400 40px "Instrument Serif"'),
        document.fonts.load('500 16px "DM Mono"')
      ]).catch(function () {});
    }
    fontsLoaded.then(function () {
      try {
        var W = 1200, H = 630;
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var g = c.getContext('2d');
        var color = TYPE_COLOR[it.type];
        var onColor = TYPE_ONCOLOR[it.type];
        var ink = '#14130F', paper = '#F3EFE6';

        g.fillStyle = paper; g.fillRect(0, 0, W, H);
        g.strokeStyle = 'rgba(20,19,15,.045)'; g.lineWidth = 1;
        for (var y = 40; y < H; y += 39) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        g.strokeStyle = ink; g.lineWidth = 2.5; g.strokeRect(22, 22, W - 44, H - 44);

        g.fillStyle = ink; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
        g.font = '500 16px "DM Mono", monospace';
        g.fillText('PRESQUE — LE CATALOGUE DE CE QUI N’EXISTE PAS ENCORE', 48, 66);
        g.textAlign = 'right';
        g.fillText('N° ' + it.id + ' / ' + IDEAS.length, W - 48, 66);
        g.textAlign = 'left';
        g.fillRect(48, 82, W - 96, 1.5);

        g.font = '500 17px "DM Mono", monospace';
        var typeTxt = it.type.toUpperCase();
        var tw = g.measureText(typeTxt).width;
        var chipW = tw + 26;
        g.fillStyle = color; g.fillRect(48, 106, chipW, 32);
        g.fillStyle = onColor; g.textBaseline = 'middle';
        g.fillText(typeTxt, 48 + 13, 123);
        g.fillStyle = ink;
        g.font = '400 17px "DM Mono", monospace';
        g.fillText(it.year + ' · ' + it.format + ' · ' + it.sector + ' · ' + it.market, 48 + chipW + 14, 123);
        g.textBaseline = 'alphabetic';

        g.save();
        g.translate(1048, 176);
        g.rotate(0.19);
        g.strokeStyle = color; g.lineWidth = 3;
        g.beginPath(); g.arc(0, 0, 74, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.arc(0, 0, 67, 0, Math.PI * 2); g.stroke();
        g.fillStyle = color; g.textAlign = 'center';
        g.font = '900 27px Archivo, Arial, sans-serif';
        g.fillText('PRESQUE', 0, -2);
        g.font = '500 13px "DM Mono", monospace';
        g.fillText('N° ' + it.id + ' · 2027—28', 0, 22);
        g.restore();

        var name = it.name.toUpperCase();
        var maxNameW = 860;
        var size = 118;
        g.font = '850 ' + size + 'px Archivo, Arial, sans-serif';
        while (g.measureText(name).width > maxNameW && size > 54) {
          size -= 4;
          g.font = '850 ' + size + 'px Archivo, Arial, sans-serif';
        }
        g.fillStyle = ink; g.textAlign = 'left';
        g.fillText(name, 44, 258);

        var tSize = it.tagline.length <= 56 ? 38 : 32;
        g.fillStyle = ink;
        g.font = 'italic 400 ' + tSize + 'px "Instrument Serif", Georgia, serif';
        var tl = wrapCanvas(g, it.tagline, 870, 2);
        tl.forEach(function (line, i) {
          g.fillText(line, 48, 318 + i * Math.round(tSize * 1.12));
        });

        g.fillRect(48, 514, W - 96, 1.5);
        var mrr = fmtMoney(mrrOf(it));
        g.fillStyle = color;
        g.font = '850 58px Archivo, Arial, sans-serif';
        g.fillText(mrr, 44, 582);
        var mrrW = g.measureText(mrr).width;
        g.fillStyle = ink;
        g.font = '400 14px "DM Mono", monospace';
        var eq = unitsText(it) + ' × ' + tariffText(it);
        g.fillText(eq, 48 + mrrW + 18, 560);
        g.fillText('MRR visé · 1 M$ / mois en ' + it.months + ' mois', 48 + mrrW + 18, 582);
        g.textAlign = 'right';
        var host = BASE.replace(/^https?:\/\//, '').replace(/\/$/, '');
        g.fillText(host, W - 48, 582);

        c.toBlob(function (blob) {
          if (!blob) { showToast('Image impossible à générer.'); return; }
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = 'presque-' + it.id + '-' + it.slug + '.png';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
          showToast('Image téléchargée.');
        }, 'image/png');
      } catch (e) {
        showToast('Image impossible à générer sur ce navigateur.');
      }
    });
  }

  /* ------------------------------------------------------------ événements */
  var inputWasFocused = false;

  function resetLaunch() {
    state.genFormat = 'Tous';
    state.genYear = 'Toutes';
    state.savedOnly = false;
    state.query = '';
    state.hitIndex = -1;
    var input = $('#launch-input');
    if (input) input.value = '';
    hideHits();
    syncFilterUI();
    triggerDraw({ scan: true, push: true });
  }

  function pickIdea(id) {
    var it = BY_ID[id];
    if (!it) return;
    var input = $('#launch-input');
    if (input) { input.value = ''; input.blur(); }
    state.query = '';
    hideHits();
    triggerDraw({ pickId: id, scan: true, push: true, allowSame: true });
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var hit;

    hit = t.closest('[data-draw]');
    if (hit) {
      e.preventDefault();
      var inp = $('#launch-input');
      if (inp && document.activeElement !== inp) inp.focus({ preventScroll: true });
      triggerDraw({ scan: true, push: true });
      return;
    }

    hit = t.closest('[data-open]');
    if (hit) { openModal(hit.getAttribute('data-open')); return; }

    hit = t.closest('[data-close]');
    if (hit) { closeModal(); return; }

    hit = t.closest('[data-prev]');
    if (hit) { stepModal(-1); return; }

    hit = t.closest('[data-next]');
    if (hit) { stepModal(1); return; }

    hit = t.closest('[data-save]');
    if (hit) { toggleSave(hit.getAttribute('data-save')); return; }

    hit = t.closest('[data-copy]');
    if (hit) {
      var it = BY_ID[hit.getAttribute('data-copy')];
      if (it) {
        copyText(ideaAsText(it)).then(function (ok) {
          showToast(ok ? 'Fiche copiée dans le presse-papiers.' : 'Copie impossible ici — sélectionnez le texte.');
        });
      }
      return;
    }

    hit = t.closest('[data-download]');
    if (hit) {
      var dit = BY_ID[hit.getAttribute('data-download')];
      if (dit) downloadImage(dit);
      return;
    }

    hit = t.closest('[data-pick]');
    if (hit) { pickIdea(hit.getAttribute('data-pick')); return; }

    hit = t.closest('[data-reset-launch]');
    if (hit) { resetLaunch(); return; }

    hit = t.closest('[data-gen-format]');
    if (hit) {
      state.genFormat = hit.getAttribute('data-gen-format');
      syncFilterUI();
      hideHits();
      triggerDraw({ scan: true, push: true, allowSame: true });
      return;
    }

    hit = t.closest('[data-gen-year]');
    if (hit) {
      state.genYear = hit.getAttribute('data-gen-year');
      syncFilterUI();
      hideHits();
      triggerDraw({ scan: true, push: true, allowSame: true });
      return;
    }

    hit = t.closest('[data-gen-saved]');
    if (hit) {
      state.savedOnly = !state.savedOnly;
      syncFilterUI();
      hideHits();
      triggerDraw({ scan: true, push: true, allowSame: true });
      if (state.savedOnly && !poolFor().length) {
        showToast('Aucune fiche enregistrée pour l’instant — touchez ✦ sur une fiche.');
      }
      return;
    }
  });

  // clic en dehors des suggestions : on referme la liste
  document.addEventListener('click', function (e) {
    if (!state.hitsOpen) return;
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#launch-hits') || t.closest('#launch-form')) return;
    hideHits();
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'launch-input') {
      state.query = e.target.value || '';
      state.hitIndex = -1;
      renderHits();
      updateCount();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.modalOpen) {
      e.preventDefault();
      closeModal();
      return;
    }
    if (state.modalOpen) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepModal(-1); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); stepModal(1); return; }
      if (e.key === 'Tab') { trapFocus(e); return; }
      return;
    }
    if (e.defaultPrevented) return;

    var el = e.target;
    var inInput = !!(el && el.closest && el.closest('input, textarea, select, [contenteditable="true"]'));

    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      var inp = $('#launch-input');
      if (inp) { inp.focus(); inp.select(); }
      return;
    }

    if (e.key === '/' && !inInput) {
      e.preventDefault();
      var inp2 = $('#launch-input');
      if (inp2) inp2.focus();
      return;
    }

    if (state.hitsOpen && el && el.id === 'launch-input') {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (state.hitsList.length) {
          state.hitIndex = (state.hitIndex + 1) % state.hitsList.length;
          updateHitActive();
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (state.hitsList.length) {
          state.hitIndex = state.hitIndex <= 0 ? state.hitsList.length - 1 : state.hitIndex - 1;
          updateHitActive();
        }
        return;
      }
    }

    if (e.key === 'Escape') {
      if (inInput && (state.query || state.hitsOpen)) {
        e.preventDefault();
        var inp3 = $('#launch-input');
        if (inp3) { inp3.value = ''; inp3.focus(); }
        state.query = '';
        hideHits();
        updateCount();
        return;
      }
      return;
    }

    if (el && el.closest && el.closest('button, a, input, textarea, select, [contenteditable="true"], summary')) return;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      triggerDraw({ scan: true, push: true });
    }
  });

  /* ------------------------------------------------------------ démarrage */
  function onPopState() {
    state.suppressHistory = true;
    var s = readURLState();
    state.genFormat = s.format;
    state.genYear = s.year;
    state.savedOnly = s.saved;
    state.query = '';
    state.hitIndex = -1;
    var input = $('#launch-input');
    if (input) input.value = '';
    hideHits();
    syncFilterUI();
    if (state.modalOpen) closeModal({ silent: true });
    if (s.idea) {
      state.currentId = s.idea.id;
      if (state.draws === 0) state.draws = 1;
      renderResult(s.idea, false);
      updateCount();
      if (s.fiche) openModal(s.idea.id, { silent: true });
    } else {
      triggerDraw({ scan: false, silent: true, initial: true });
    }
    state.suppressHistory = false;
  }

  function resetTilt() {
    var pal = $('.palette');
    if (pal) pal.style.transform = '';
    var bg = $('.lx-bg');
    if (bg) { bg.style.setProperty('--px', '0'); bg.style.setProperty('--py', '0'); }
  }

  function initAmbient() {
    if (reduceMotion()) return;
    var particles = $('#lx-particles');
    if (particles) {
      var frag = document.createDocumentFragment();
      for (var i = 0; i < 18; i++) {
        var sp = document.createElement('span');
        var size = (1.5 + Math.random() * 2.8).toFixed(1);
        sp.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
        sp.style.setProperty('--s', size + 'px');
        sp.style.setProperty('--d', (12 + Math.random() * 16).toFixed(1) + 's');
        sp.style.setProperty('--delay', (-Math.random() * 24).toFixed(1) + 's');
        sp.style.setProperty('--dx', (Math.random() * 120 - 60).toFixed(0) + 'px');
        frag.appendChild(sp);
      }
      particles.appendChild(frag);
    }

    var bg = $('.lx-bg');
    var spot = $('#lx-spot');
    var pal = $('.palette');
    var raf = null, lastX = 0, lastY = 0;
    function applyPointer() {
      raf = null;
      var nx = (lastX / window.innerWidth) - .5;
      var ny = (lastY / window.innerHeight) - .5;
      if (bg) {
        bg.style.setProperty('--px', nx.toFixed(3));
        bg.style.setProperty('--py', ny.toFixed(3));
      }
      if (spot) {
        spot.style.setProperty('--mx', lastX.toFixed(1) + 'px');
        spot.style.setProperty('--my', lastY.toFixed(1) + 'px');
      }
      if (pal && window.innerWidth > 760) {
        var rx = (-ny * 1.7).toFixed(2);
        var ry = (nx * 2.3).toFixed(2);
        pal.style.transform = 'perspective(1400px) rotateX(' + rx + 'deg) rotateY(' + ry + 'deg)';
      }
    }
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(applyPointer);
    }, { passive: true });
    document.addEventListener('mouseleave', resetTilt);
    window.addEventListener('blur', resetTilt);
  }

  function initPlaceholder() {
    var input = $('#launch-input');
    if (!input || reduceMotion()) return;
    var phrases = [
      'Cliquez pour générer — ou tapez pour chercher…',
      'Tapez « app mobile », « business », « 2027 »…',
      'Un clic, une idée à 1 M$ de MRR.'
    ];
    var phrase = 0, char = 0, deleting = false, timer = null, paused = false;
    function stop() { if (timer) { clearTimeout(timer); timer = null; } }
    function tick() {
      timer = null;
      if (paused || document.activeElement === input || input.value) return;
      var text = phrases[phrase];
      if (!deleting) {
        char += 1;
        input.placeholder = text.slice(0, char);
        if (char >= text.length) {
          deleting = true;
          timer = setTimeout(tick, 2200);
          return;
        }
        timer = setTimeout(tick, 28 + Math.random() * 26);
      } else {
        char -= 1;
        input.placeholder = text.slice(0, Math.max(0, char));
        if (char <= 0) {
          deleting = false;
          phrase = (phrase + 1) % phrases.length;
          timer = setTimeout(tick, 280);
          return;
        }
        timer = setTimeout(tick, 14);
      }
    }
    input.addEventListener('focus', function () { paused = true; stop(); });
    input.addEventListener('blur', function () {
      paused = false;
      if (!input.value) {
        phrase = 0; char = 0; deleting = false;
        input.placeholder = phrases[0];
        stop();
        timer = setTimeout(tick, 700);
      }
    });
    timer = setTimeout(tick, 1500);
  }

  function init() {
    initAmbient();
    initPlaceholder();
    var input = $('#launch-input');
    if (input) {
      input.addEventListener('pointerdown', function () {
        inputWasFocused = document.activeElement === input;
      });
      input.addEventListener('click', function () {
        if (!inputWasFocused && input.value.trim() === '') {
          inputWasFocused = true;
          input.focus({ preventScroll: true });
          triggerDraw({ scan: true, push: true });
        }
      });
      input.addEventListener('focus', function () {
        if (state.query.trim() && !state.hitsOpen) renderHits();
      });
    }

    var icon = $('.lx-search-icon');
    if (icon) {
      icon.addEventListener('click', function () {
        var inp = $('#launch-input');
        if (inp) inp.focus({ preventScroll: true });
        triggerDraw({ scan: true, push: true });
      });
    }

    var form = $('#launch-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (state.hitsOpen && state.hitIndex >= 0 && state.hitsList[state.hitIndex]) {
          pickIdea(state.hitsList[state.hitIndex].id);
          return;
        }
        hideHits();
        triggerDraw({ scan: true, push: true });
      });
    }

    window.addEventListener('popstate', onPopState);

    if (!IDEAS.length) {
      var res = $('#launcher-result');
      if (res) res.innerHTML = '<div class="lx-empty"><p>Données indisponibles : relancez le build.</p></div>';
      return;
    }

    var s = readURLState();
    state.genFormat = s.format;
    state.genYear = s.year;
    state.savedOnly = s.saved;
    syncFilterUI();
    syncSaveButtons();

    if (s.idea) {
      state.currentId = s.idea.id;
      state.draws = 1;
      renderResult(s.idea, false);
      updateCount();
      if (s.fiche) {
        state.suppressHistory = true;
        openModal(s.idea.id, { silent: true });
        state.suppressHistory = false;
      }
    } else {
      triggerDraw({ scan: false, replace: true, initial: true, animate: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
