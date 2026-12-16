/* ==========================================================================
   PRESQUE — générateur, catalogue, fiche complète, partage.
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
    if (n >= 1e4) return nfr(n) + ' $';
    return nfr(n) + ' $';
  }
  function fmtRate(r) {
    if (r < 1) return trimDec((r * 100).toFixed(2)) + ' %';
    return nfr(r) + ' $';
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
      try { window.localStorage.setItem(KEY, JSON.stringify(arr)); } catch (e) { /* mode privé / sandbox : memoria seule */ }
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
    genType: 'Tous', genYear: 'Toutes',
    catType: 'Tous', catYear: 'Toutes', catQuery: '', savedOnly: false,
    draws: 0,
    modalOpen: false, modalId: null, lastFocus: null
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

  /* ------------------------------------------------------------ fiche (spotlight) */
  function spotlightHTML(it) {
    var saved = store.has(it.id);
    var m = it.math;
    var rp = rateParts(it);
    var mrr = mrrOf(it);
    return '' +
      '<article class="fiche ' + TYPE_CLASS[it.type] + '" style="--c:' + TYPE_COLOR[it.type] + ';--on-c:' + TYPE_ONCOLOR[it.type] + '" data-id="' + it.id + '">' +
        '<div class="fiche-bar">' +
          '<span class="fiche-no">N° ' + esc(it.id) + '</span>' +
          '<span class="tag tag-type">' + esc(it.type) + '</span>' +
          '<span class="tag">' + esc(it.format) + '</span>' +
          '<span class="tag tag-ghost">' + it.year + '</span>' +
          '<span class="tag tag-ghost">' + esc(it.sector) + '</span>' +
          '<span class="tag tag-ghost">' + esc(it.market) + '</span>' +
          '<span class="fiche-score">Score <b>' + it.score + '</b><span>/100</span></span>' +
        '</div>' +
        '<div class="fiche-main">' +
          '<div class="fiche-copy">' +
            '<div class="fiche-head">' +
              '<h2 class="fiche-name">' + esc(it.name) + '</h2>' +
              '<p class="fiche-tagline">' + esc(it.tagline) + '</p>' +
            '</div>' +
            '<p class="fiche-pitch">' + esc(it.pitch) + '</p>' +
            '<div class="fiche-math">' +
              '<div><span class="mono-lbl">Unités</span><b>' + esc(nfr(m.units)) + '</b><span>' + esc(m.unitsLabel) + '</span></div>' +
              '<div><span class="mono-lbl">Tarif</span><b>' + esc(rp.big) + '</b><span>' + esc(rp.small) + '</span></div>' +
              '<div class="mrr"><span class="mono-lbl">MRR cible</span><b>' + esc(fmtMoney(mrr)) + '</b><span>' + esc(nfr(mrr)) + ' $ / mois</span></div>' +
            '</div>' +
            '<div class="fiche-breach"><span class="mono-lbl">La brèche</span><p>' + esc(it.twist) + '</p></div>' +
            '<div class="fiche-actions">' +
              '<button type="button" class="btn btn-primary" data-open="' + it.id + '">Lire la fiche complète <span aria-hidden="true">→</span></button>' +
              '<button type="button" class="btn btn-line" data-copy="' + it.id + '">Copier la fiche</button>' +
              '<a class="btn btn-line" href="' + esc(xIntent(it)) + '" target="_blank" rel="noopener">Partager sur X ↗</a>' +
              '<button type="button" class="btn btn-icon" data-download="' + it.id + '" aria-label="Télécharger l’image de cette fiche" title="Télécharger l’image">↓</button>' +
              '<button type="button" class="btn btn-icon" data-save="' + it.id + '" aria-pressed="' + saved + '" aria-label="' + (saved ? 'Retirer des enregistrées' : 'Enregistrer cette fiche') + '" title="' + (saved ? 'Retirer des enregistrées' : 'Enregistrer') + '">✦</button>' +
            '</div>' +
          '</div>' +
          '<aside class="fiche-side" aria-label="Repères">' +
            '<div class="stamp" aria-hidden="true">PRESQUE</div>' +
            '<div class="fiche-side-fig"><b>' + it.months + '</b><span>mois jusqu’à<br>1 M$ de MRR</span></div>' +
            '<div class="fiche-side-foot">Fiche ' + esc(it.id) + ' / ' + IDEAS.length + '</div>' +
          '</aside>' +
        '</div>' +
      '</article>';
  }

  function poolFor(type, year) {
    return IDEAS.filter(function (it) {
      return (type === 'Tous' || it.type === type) && (year === 'Toutes' || String(it.year) === year);
    });
  }

  function renderSpotlight(it, animate) {
    var spot = $('#spotlight');
    if (!spot) return;
    spot.innerHTML = spotlightHTML(it);
    if (animate) {
      var fiche = spot.querySelector('.fiche');
      if (fiche && !reduceMotion()) {
        fiche.classList.add('is-dealing');
      }
    }
    var pool = poolFor(state.genType, state.genYear);
    var num = $('#draw-num');
    var pl = $('#draw-pool');
    if (num) num.textContent = String(state.draws).padStart(3, '0');
    if (pl) pl.textContent = '/ ' + pool.length + (pool.length > 1 ? ' fiches' : ' fiche');
  }

  function drawIdea(opts) {
    opts = opts || {};
    var pool = poolFor(state.genType, state.genYear);
    if (!pool.length) pool = IDEAS;
    var candidates = pool;
    if (pool.length > 1 && state.currentId) {
      candidates = pool.filter(function (it) { return it.id !== state.currentId; });
      if (!candidates.length) candidates = pool;
    }
    var pick = candidates[Math.floor(Math.random() * candidates.length)] || IDEAS[0];
    if (!pick) return;
    state.currentId = pick.id;
    state.draws += 1;
    renderSpotlight(pick, true);
    updateHash(pick);

    if (opts.scroll) {
      var spot = $('#spotlight');
      if (spot) {
        var rect = spot.getBoundingClientRect();
        if (rect.top < 70 || rect.top > window.innerHeight - 180) {
          var y = window.scrollY + rect.top - 86;
          window.scrollTo({ top: Math.max(0, y), behavior: reduceMotion() ? 'auto' : 'smooth' });
        }
      }
    }
  }

  function updateHash(it) {
    // garde l'URL propre ; la fiche tirée n'est pas mise dans l'historique
    if (!it || state.modalOpen) return;
    try {
      var u = new URL(location.href);
      u.searchParams.delete('idea');
      history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
    } catch (e) { /* ignore */ }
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

  function openModal(id) {
    var it = BY_ID[id];
    if (!it) return;
    var modal = $('#modal');
    if (!modal) return;
    if (!state.modalOpen) state.lastFocus = document.activeElement;
    state.modalOpen = true;
    state.modalId = id;
    var content = $('#modal-content');
    content.innerHTML = ficheFullHTML(it);
    content.scrollTop = 0;
    $('#modal-count').textContent = 'N° ' + it.id + ' / ' + IDEAS.length;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    var panel = $('.modal-panel', modal);
    if (panel) panel.focus({ preventScroll: true });
    try {
      var u = new URL(location.href);
      u.searchParams.set('idea', it.slug);
      history.replaceState(null, '', u.pathname + '?' + u.searchParams.toString() + u.hash);
    } catch (e) { /* ignore */ }
  }

  function closeModal() {
    if (!state.modalOpen) return;
    var modal = $('#modal');
    if (modal) modal.hidden = true;
    document.body.classList.remove('modal-open');
    state.modalOpen = false;
    state.modalId = null;
    try {
      var u = new URL(location.href);
      u.searchParams.delete('idea');
      history.replaceState(null, '', u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '') + u.hash);
    } catch (e) { /* ignore */ }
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
      if (b.classList.contains('btn-icon')) {
        b.setAttribute('aria-label', on ? 'Retirer des enregistrées' : 'Enregistrer cette fiche');
        b.title = on ? 'Retirer des enregistrées' : 'Enregistrer';
      } else if (b.classList.contains('cat-save')) {
        var it = BY_ID[id];
        b.setAttribute('aria-label', (on ? 'Retirer ' : 'Enregistrer ') + (it ? it.name : ''));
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
    renderCatalogue();
    showToast(added ? 'Enregistrée — filtre « Enregistrées » pour la retrouver.' : 'Retirée de votre collection.');
  }

  /* ------------------------------------------------------------ catalogue */
  function norm(s) {
    return String(s).toLowerCase()
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function filteredIdeas() {
    var q = norm(state.catQuery.trim());
    return IDEAS.filter(function (it) {
      if (state.catType !== 'Tous' && it.type !== state.catType) return false;
      if (state.catYear !== 'Toutes' && String(it.year) !== state.catYear) return false;
      if (state.savedOnly && !store.has(it.id)) return false;
      if (q) {
        var hay = norm([it.id, it.name, it.type, it.year, it.sector, it.market, it.format,
          it.tagline, it.pitch, it.twist, it.model.motion, it.customer.who].join(' '));
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function catCardHTML(it) {
    var saved = store.has(it.id);
    return '' +
      '<article class="cat-card ' + TYPE_CLASS[it.type] + '" style="--c:' + TYPE_COLOR[it.type] + '">' +
        '<button type="button" class="cat-hit" data-open="' + it.id + '" aria-label="Ouvrir la fiche ' + esc(it.name) + ', ' + esc(it.type) + ' ' + it.year + '">' +
          '<span class="cat-top"><span class="cat-no">N° ' + esc(it.id) + '</span><span class="tag tag-type">' + esc(it.type) + '</span><span class="cat-year">' + it.year + ' · ' + esc(it.sector) + '</span></span>' +
          '<span class="cat-name">' + esc(it.name) + '</span>' +
          '<span class="cat-tag">' + esc(it.tagline) + '</span>' +
          '<span class="cat-bot">' +
            '<span class="cat-mrr">' + esc(fmtMoney(mrrOf(it))) + '<small>MRR cible / mois</small></span>' +
            '<span class="cat-score">score <b>' + it.score + '</b>/100</span>' +
          '</span>' +
        '</button>' +
        '<button type="button" class="cat-save" data-save="' + it.id + '" aria-pressed="' + saved + '" aria-label="' + (saved ? 'Retirer ' : 'Enregistrer ') + esc(it.name) + '" title="' + (saved ? 'Retirer des enregistrées' : 'Enregistrer') + '">✦</button>' +
      '</article>';
  }

  function renderCatalogue() {
    var grid = $('#cat-grid');
    var empty = $('#cat-empty');
    var meta = $('#cat-meta');
    if (!grid) return;
    var list = filteredIdeas();
    grid.innerHTML = list.map(catCardHTML).join('');
    if (empty) empty.hidden = list.length > 0;
    if (meta) {
      var shown = list.length === IDEAS.length ? IDEAS.length + ' fiches' : list.length + ' fiche' + (list.length > 1 ? 's' : '') + ' sur ' + IDEAS.length;
      var bits = [shown];
      if (state.catType !== 'Tous') bits.push('format : ' + state.catType);
      if (state.catYear !== 'Toutes') bits.push('année : ' + state.catYear);
      if (state.savedOnly) bits.push('enregistrées uniquement');
      if (state.catQuery.trim()) bits.push('recherche : « ' + state.catQuery.trim() + ' »');
      meta.innerHTML = '<span>' + esc(bits.join(' · ')) + '</span><span>classées par numéro</span>';
    }
    // boutons de filtre
    $$('#cat-types .chip').forEach(function (c) {
      var on = c.getAttribute('data-cat-type') === state.catType;
      c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', String(on));
    });
    $$('#cat-years .chip').forEach(function (c) {
      var on = c.getAttribute('data-cat-year') === state.catYear;
      c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', String(on));
    });
    var cs = $('#cat-saved');
    if (cs) cs.setAttribute('aria-pressed', String(state.savedOnly));
    var sc = $('#saved-count');
    if (sc) sc.textContent = String(store.list().length);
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
          // dernière ligne : on garde le reste et on élude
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
        // trame papier très légère
        g.strokeStyle = 'rgba(20,19,15,.045)'; g.lineWidth = 1;
        for (var y = 40; y < H; y += 39) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        // cadre
        g.strokeStyle = ink; g.lineWidth = 2.5; g.strokeRect(22, 22, W - 44, H - 44);

        // en-tête
        g.fillStyle = ink; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
        g.font = '500 16px "DM Mono", monospace';
        g.fillText('PRESQUE — LE CATALOGUE DE CE QUI N’EXISTE PAS ENCORE', 48, 66);
        g.textAlign = 'right';
        g.fillText('N° ' + it.id + ' / ' + IDEAS.length, W - 48, 66);
        g.textAlign = 'left';
        g.fillRect(48, 82, W - 96, 1.5);

        // étiquette de type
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

        // tampon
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

        // nom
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

        // tagline
        var tSize = it.tagline.length <= 56 ? 38 : 32;
        g.fillStyle = ink;
        g.font = 'italic 400 ' + tSize + 'px "Instrument Serif", Georgia, serif';
        var tl = wrapCanvas(g, it.tagline, 870, 2);
        tl.forEach(function (line, i) {
          g.fillText(line, 48, 318 + i * Math.round(tSize * 1.12));
        });

        // pied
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
        g.fillText('0papitchu.github.io/presque', W - 48, 582);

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
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var hit;

    hit = t.closest('[data-draw]');
    if (hit) { e.preventDefault(); drawIdea({ scroll: true }); return; }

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

    hit = t.closest('[data-gen-type]');
    if (hit) {
      state.genType = hit.getAttribute('data-gen-type');
      $$('#gen-types .chip').forEach(function (c) {
        var on = c === hit; c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', String(on));
      });
      drawIdea({ scroll: false });
      return;
    }
    hit = t.closest('[data-gen-year]');
    if (hit) {
      state.genYear = hit.getAttribute('data-gen-year');
      $$('#gen-years .chip').forEach(function (c) {
        var on = c === hit; c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', String(on));
      });
      drawIdea({ scroll: false });
      return;
    }

    hit = t.closest('[data-cat-type]');
    if (hit) { state.catType = hit.getAttribute('data-cat-type'); renderCatalogue(); return; }
    hit = t.closest('[data-cat-year]');
    if (hit) { state.catYear = hit.getAttribute('data-cat-year'); renderCatalogue(); return; }

    hit = t.closest('#cat-saved');
    if (hit) {
      state.savedOnly = !state.savedOnly;
      renderCatalogue();
      if (state.savedOnly && !filteredIdeas().length) {
        showToast('Aucune fiche enregistrée pour l’instant — touchez ✦ sur une fiche.');
      }
      return;
    }

    hit = t.closest('#cat-reset');
    if (hit) {
      state.catType = 'Tous'; state.catYear = 'Toutes'; state.catQuery = ''; state.savedOnly = false;
      var si = $('#cat-search');
      if (si) si.value = '';
      renderCatalogue();
      return;
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'cat-search') {
      state.catQuery = e.target.value || '';
      renderCatalogue();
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
    if (el && el.closest && el.closest('button, a, input, textarea, select, [contenteditable="true"], summary')) return;
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      drawIdea({ scroll: true });
    }
  });

  /* ------------------------------------------------------------ démarrage */
  function init() {
    if (!IDEAS.length) {
      var spot = $('#spotlight');
      if (spot) spot.innerHTML = '<p style="font-family:var(--mono);padding:20px">Données indisponibles : relancez le build.</p>';
      return;
    }
    // si l'utilisateur arrive par un lien avec ?idea=slug, on ouvre la fiche
    var params = new URLSearchParams(location.search);
    var ideaParam = params.get('idea');
    var target = null;
    if (ideaParam) {
      target = IDEAS.filter(function (x) { return x.slug === ideaParam; })[0] || null;
    }

    renderCatalogue();
    syncSaveButtons();

    if (target) {
      state.currentId = target.id;
      state.draws = 1;
      renderSpotlight(target, false);
      openModal(target.id);
    } else {
      drawIdea({ scroll: false });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
