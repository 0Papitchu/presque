/* PRESQUE — pages statiques : copie du lien de la fiche. */
(function () {
  'use strict';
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
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-copy-url]') : null;
    if (!b) return;
    var url = b.getAttribute('data-copy-url') || location.href;
    copyText(url).then(function (ok) {
      if (!ok) return;
      var old = b.textContent;
      b.textContent = 'Lien copié ✓';
      setTimeout(function () { b.textContent = old; }, 1800);
    });
  });
})();
