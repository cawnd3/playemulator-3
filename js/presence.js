/* ============================================================
   presence.js — anonymous launch heartbeat for developer statistics.
   Stores a random install ID locally; sends only install ID, app
   version and (when signed in) the session token. No personal data.
   ============================================================ */
(function (global) {
  'use strict';

  const INSTALL_KEY = 'pe3.installId';
  const PING_INTERVAL_MS = 60000;

  function readInstallId() {
    try {
      const existing = global.localStorage.getItem(INSTALL_KEY);
      if (existing && /^[A-Za-z0-9_-]{12,64}$/.test(existing)) return existing;
    } catch (_) { /* noop */ }
    let value = '';
    try {
      if (global.crypto && typeof global.crypto.randomUUID === 'function') {
        value = global.crypto.randomUUID();
      }
    } catch (_) { /* noop */ }
    if (!value) {
      value = 'pe3-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    }
    try { global.localStorage.setItem(INSTALL_KEY, value); } catch (_) { /* noop */ }
    return value;
  }

  const installId = readInstallId();
  let version = '';
  let inFlight = false;

  function detectVersion() {
    const info = global.XMBUpdates && typeof global.XMBUpdates.getLatest === 'function'
      ? global.XMBUpdates.getLatest() : null;
    if (info && info.currentVersion) version = String(info.currentVersion).slice(0, 32);
    const bridge = global.electronXMB;
    if (bridge && typeof bridge.getInfo === 'function') {
      Promise.resolve(bridge.getInfo()).then(res => {
        if (res && res.version) version = String(res.version).slice(0, 32);
      }).catch(() => {});
    }
  }

  async function ping() {
    if (inFlight) return;
    const account = global.XMBAccount;
    if (!account || !account.serverUrl) return;
    inFlight = true;
    try {
      const payload = { installId, version, token: account.token || '' };
      const url = String(account.serverUrl).replace(/\/+$/, '') + '/api/presence';
      const bridge = global.electronXMB;
      if (bridge && typeof bridge.apiRequest === 'function') {
        await bridge.apiRequest({ url, method: 'POST', body: payload });
      } else {
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          cache: 'no-store',
        });
      }
    } catch (_) { /* offline: next tick will retry */ }
    finally { inFlight = false; }
  }

  function start() {
    detectVersion();
    setTimeout(ping, 700);
    setInterval(ping, PING_INTERVAL_MS);
    if (global.XMBAccount && typeof global.XMBAccount.onChange === 'function') {
      global.XMBAccount.onChange(() => { ping(); });
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ping();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  global.XMBPresence = { installId, ping };
})(window);
