/* ============================================================
   api.js — официальный сайт, аккаунты, профили и друзья.
   Регистрация только на сайте; приложение входит по ключу сессии.
   ============================================================ */
(function (global) {
  'use strict';

  const SERVER_KEY = 'pe3.server';
  const TOKEN_KEY = 'pe3.token';
  const SERVER_MIGRATED_KEY = 'pe3.serverMigrated';
  const DEFAULT_SERVER = 'https://playemulator-3.playemulator-3.workers.dev';

  let baseUrl = normalize(readStored(SERVER_KEY, DEFAULT_SERVER));
  // Existing installs that used the local development server move to the public site once.
  if (!readStored(SERVER_MIGRATED_KEY, '') && isLocal(baseUrl) && !isLocal(DEFAULT_SERVER)) {
    baseUrl = normalize(DEFAULT_SERVER);
    writeStored(SERVER_KEY, baseUrl);
    writeStored(SERVER_MIGRATED_KEY, '1');
  }
  let token = readStored(TOKEN_KEY, '') || '';
  let user = null;
  const listeners = new Set();

  function readStored(key, fallback) {
    try { return global.localStorage.getItem(key) || fallback; } catch (_) { return fallback; }
  }
  function writeStored(key, value) {
    try { global.localStorage.setItem(key, value); } catch (_) { /* non-fatal */ }
  }
  function normalize(url) {
    const value = String(url || '').trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(value) ? value : 'http://' + value;
  }
  function isLocal(url) {
    try {
      return ['localhost', '127.0.0.1', '::1'].includes(new URL(normalize(url)).hostname);
    } catch (_) { return true; }
  }
  function notify() {
    listeners.forEach(fn => {
      try { fn({ user, token, serverUrl: baseUrl }); } catch (_) { /* non-fatal */ }
    });
  }

  async function request(route, body, method) {
    const verb = method || 'POST';
    const query = verb === 'GET' && body
      ? '?' + Object.keys(body)
          .filter(k => body[k] !== undefined && body[k] !== null)
          .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(body[k]))
          .join('&')
      : '';
    const url = baseUrl + route + query;
    const bridge = global.electronXMB;
    if (bridge && typeof bridge.apiRequest === 'function') {
      let result;
      try {
        result = await bridge.apiRequest({
          url,
          method: verb,
          body: verb === 'GET' ? null : (body || {}),
        });
      } catch (_) {
        throw new Error('Сервер аккаунтов недоступен. Проверьте адрес сервера.');
      }
      if (!result || result.error) {
        throw new Error((result && result.error) || 'Сервер аккаунтов недоступен. Проверьте адрес сервера.');
      }
      const json = result.json || {};
      if ((result.status && result.status >= 400) || json.ok === false) {
        throw new Error(json.error || 'Ошибка сервера ' + result.status);
      }
      return json.data;
    }
    let response;
    try {
      response = await fetch(url, {
        method: verb,
        headers: { 'Content-Type': 'application/json' },
        body: verb === 'GET' ? undefined : JSON.stringify(body || {}),
      });
    } catch (_) {
      throw new Error('Сервер аккаунтов недоступен. Проверьте адрес сервера.');
    }
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.ok === false) throw new Error(json.error || 'Ошибка сервера ' + response.status);
    return json.data;
  }

  function setToken(value) {
    token = value || '';
    if (token) writeStored(TOKEN_KEY, token);
    else {
      try { global.localStorage.removeItem(TOKEN_KEY); } catch (_) { /* non-fatal */ }
    }
  }

  async function ensureServer() {
    if (!isLocal(baseUrl)) return true;
    const bridge = global.electronXMB;
    if (bridge && typeof bridge.ensureAccountServer === 'function') {
      return await bridge.ensureAccountServer();
    }
    return true;
  }

  async function getConfig() {
    await ensureServer();
    try {
      return await request('/api/config', {}, 'GET') || {};
    } catch (_) {
      return {};
    }
  }

  async function restore() {
    await ensureServer();
    if (!token) { notify(); return null; }
    try {
      user = await request('/api/me', { token }, 'GET');
    } catch (_) {
      setToken('');
      user = null;
    }
    notify();
    return user;
  }

  async function loginWithKey(key) {
    const data = await request('/api/login-key', { key });
    setToken(data.token);
    user = data.user;
    notify();
    return user;
  }

  async function logout() {
    if (token) {
      try { await request('/api/logout', { token }); } catch (_) { /* ignore */ }
    }
    setToken('');
    user = null;
    notify();
  }

  async function updateProfile(displayName) {
    user = await request('/api/profile', { token, displayName });
    notify();
    return user;
  }

  function friends() { return request('/api/friends', { token }, 'GET'); }
  function requests() { return request('/api/requests', { token }, 'GET'); }
  function addFriend(code) { return request('/api/friend-request', { token, code }); }
  function acceptRequest(requestId) { return request('/api/friend-accept', { token, requestId }); }
  function declineRequest(requestId) { return request('/api/friend-decline', { token, requestId }); }
  function removeFriend(friendId) { return request('/api/friend-remove', { token, friendId }); }
  function chatThreads() { return request('/api/chat/threads', { token }, 'GET'); }
  function chatMessages(withUserId, limit) {
    const q = new URLSearchParams({ token, with: String(withUserId || ''), limit: String(limit || 100) });
    return request('/api/chat/messages?' + q.toString(), null, 'GET');
  }
  function sendChatMessage(to, body) { return request('/api/chat/send', { token, to, body }); }

  function callStart(to, offer) { return request('/api/call/start', { token, to, offer }); }
  function callIncoming() { return request('/api/call/incoming', { token }, 'GET'); }
  function callAnswer(callId, answer) { return request('/api/call/answer', { token, callId, answer }); }
  function callStatus(callId) { return request('/api/call/status', { token, callId }, 'GET'); }
  function callEnd(callId, status) { return request('/api/call/end', { token, callId, status }); }
  function devStats() { return request('/api/dev/stats', { token }, 'GET'); }

  async function setServer(url) {
    baseUrl = normalize(url || DEFAULT_SERVER);
    writeStored(SERVER_KEY, baseUrl);
    await ensureServer();
    await restore();
    return baseUrl;
  }

  global.XMBAccount = {
    DEFAULT_SERVER,
    get token() { return token; },
    get user() { return user; },
    get serverUrl() { return baseUrl; },
    isLocal,
    ensureServer,
    getConfig,
    restore,
    loginWithKey,
    logout,
    updateProfile,
    friends,
    requests,
    addFriend,
    acceptRequest,
    declineRequest,
    removeFriend,
    chatThreads,
    chatMessages,
    sendChatMessage,
    callStart,
    callIncoming,
    callAnswer,
    callStatus,
    callEnd,
    devStats,
    setServer,
    onChange(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      fn({ user, token, serverUrl: baseUrl });
      return () => listeners.delete(fn);
    },
  };
})(window);
