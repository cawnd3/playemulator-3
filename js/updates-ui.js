/* ============================================================
   updates-ui.js — in-system update check and notification
   ============================================================ */
(function (global) {
  'use strict';

  const bridge = global.electronXMB || null;
  let latest = null;
  let checking = null;
  let started = false;
  let noticeVersion = '';

  function notify(info) {
    if (!info || !info.available || !global.XMB) return;
    if (noticeVersion === info.version && document.querySelector('.update-toast')) return;
    noticeVersion = info.version;

    const show = () => {
      if (!global.XMB || !global.XMB.getState().booted) {
        setTimeout(show, 600);
        return;
      }
      global.XMB.showUpdateNotice(info, () => {
        if (global.XMBApps && typeof global.XMBApps.openSystemUpdate === 'function') {
          global.XMBApps.openSystemUpdate(global.XMB);
        }
      });
    };
    show();
  }

  async function check(options) {
    if (!bridge || typeof bridge.checkForUpdate !== 'function') {
      throw new Error('Проверка обновлений доступна в десктопной версии PlayEmulator 3.');
    }
    if (checking) return checking;

    checking = (async () => {
      try {
        if (global.XMBAccount && typeof global.XMBAccount.ensureServer === 'function') {
          await global.XMBAccount.ensureServer();
        }
      } catch (_) { /* the check below reports the real error */ }

      const server = (global.XMBAccount && global.XMBAccount.serverUrl) || '';
      const result = await bridge.checkForUpdate(server);
      if (!result || !result.ok) {
        throw new Error((result && result.error) || 'Не удалось проверить обновления.');
      }
      latest = result.data || null;
      if (latest && latest.available && (!options || options.notify !== false)) notify(latest);
      return latest;
    })();

    try {
      return await checking;
    } finally {
      checking = null;
    }
  }

  function start() {
    if (started) return;
    started = true;
    setTimeout(() => {
      check().catch((err) => console.warn('[PlayEmulator 3] Update check failed:', err && err.message ? err.message : err));
    }, 1200);
  }

  global.XMBUpdates = {
    check,
    start,
    notify,
    getLatest: () => latest,
  };
})(window);
