/* ============================================================
   game-gate.js — mandatory Steam notice before entering Games
   ============================================================ */
(function (global) {
  'use strict';

  const bridge = global.electronXMB;
  const DISMISS_KEY = 'pe3.game-gate.dismissed';
  let active = false;
  let overlay = null;
  let acceptBtn = null;
  let dismissBtn = null;
  let countdown = null;
  let callback = null;

  function isDismissed() {
    try { return global.localStorage.getItem(DISMISS_KEY) === '1'; } catch (_) { return false; }
  }

  function setDismissed(value) {
    try {
      if (value) global.localStorage.setItem(DISMISS_KEY, '1');
      else global.localStorage.removeItem(DISMISS_KEY);
    } catch (_) { /* storage disabled */ }
  }

  function onKeyDown(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (acceptBtn && !acceptBtn.disabled && (e.key === 'Enter' || e.key === ' ')) {
      acceptBtn.click();
    }
  }

  function cleanup() {
    if (countdown) { clearInterval(countdown); countdown = null; }
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    acceptBtn = null;
    dismissBtn = null;
    callback = null;
    active = false;
    global.removeEventListener('keydown', onKeyDown, true);
  }

  function show(onAccept) {
    if (active) return;
    active = true;
    callback = typeof onAccept === 'function' ? onAccept : null;

    var t = (global.XMBI18n && global.XMBI18n.t) ? global.XMBI18n.t.bind(global.XMBI18n) : function (s) { return s; };
    overlay = document.createElement('div');
    overlay.className = 'game-gate';
    overlay.innerHTML = `
      <section class="game-gate-card" role="dialog" aria-modal="true" aria-label="${t('Steam notice')}">
        <div class="game-gate-mark">⚠</div>
        <h2>${t('Перед входом в раздел «Игры»')}</h2>
        <p>${t('PlayEmulator 3 показывает игры из вашей библиотеки Steam и локальные игры, которые вы добавили сами. Оболочка не содержит и не взламывает игры.')}</p>
        <ol>
          <li>${t('Скачайте и установите Steam с официального сайта')} <strong>store.steampowered.com</strong>.</li>
          <li>${t('Создайте новый аккаунт или войдите в уже существующий.')}</li>
          <li>${t('Купите или бесплатно добавьте игру в библиотеку и установите её.')}</li>
          <li>${t('После этого игра появится здесь, а её обложка будет взята из Steam.')}</li>
        </ol>
        <div class="game-gate-note">
          ${t('Игры не из Steam можно добавить вручную через пункт «Add Local Game» — выберите исполняемый файл установленной игры.')}
        </div>
        <div class="game-gate-actions">
          <button type="button" class="media-btn primary" data-action="download">${t('Download Steam')}</button>
          <button type="button" class="media-btn" data-action="open">${t('Open Steam')}</button>
        </div>
        <div class="gate-accept-row">
          <button type="button" class="gate-accept" id="gateAccept" disabled>${t('Я понял(а)')} (5)</button>
          <button type="button" class="gate-accept gate-dismiss" id="gateDismiss" disabled>${t('Я понял(а), больше не показывать')} (5)</button>
        </div>
      </section>`;
    document.body.appendChild(overlay);

    acceptBtn = overlay.querySelector('#gateAccept');
    dismissBtn = overlay.querySelector('#gateDismiss');
    let seconds = 5;
    countdown = setInterval(() => {
      seconds -= 1;
      if (seconds > 0) {
        acceptBtn.textContent = `${t('Я понял(а)')} (${seconds})`;
        dismissBtn.textContent = `${t('Я понял(а), больше не показывать')} (${seconds})`;
      } else {
        clearInterval(countdown);
        countdown = null;
        acceptBtn.disabled = false;
        acceptBtn.textContent = t('Я понял(а)');
        dismissBtn.disabled = false;
        dismissBtn.textContent = t('Я понял(а), больше не показывать');
      }
    }, 1000);

    function finish(remember) {
      if (acceptBtn.disabled) return;
      if (remember) setDismissed(true);
      const done = callback;
      cleanup();
      if (done) done();
    }

    acceptBtn.addEventListener('click', () => finish(false));
    dismissBtn.addEventListener('click', () => finish(true));

    overlay.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!bridge) return;
        if (btn.dataset.action === 'download') bridge.openExternal('https://store.steampowered.com/about/');
        if (btn.dataset.action === 'open') bridge.openSteam();
      });
    });

    global.addEventListener('keydown', onKeyDown, true);
  }

  global.XMBGate = { show, isDismissed, dismiss: () => setDismissed(true), resetDismissed: () => setDismissed(false) };
})(window);
