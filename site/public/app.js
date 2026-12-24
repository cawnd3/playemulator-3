/* ============================================================
   PlayEmulator 3 official site
   Registration, session keys and download information
   ============================================================ */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const registerTab = $('registerTab');
  const recoverTab = $('recoverTab');
  const registerForm = $('registerForm');
  const recoverForm = $('recoverForm');
  const keyResult = $('keyResult');
  const keyValue = $('keyValue');
  const toast = $('toast');

  const PBKDF2_ITERATIONS = 100000;
  const PROOF_SALT_PREFIX = 'playemulator-3|';
  const KEY_TTL_MS = 24 * 60 * 60 * 1000;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  let activeMode = 'register';
  let toastTimer = null;
  let downloadReady = true;
  let downloadSize = 0;
  let lastCredentials = null;
  let keyExpiresAt = 0;
  let countdownTimer = null;

  function base64FromBytes(bytes) {
    let binary = '';
    new Uint8Array(bytes).forEach(byte => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  /* Password never leaves the browser in plain text: PBKDF2 proof, server stores a hash of it. */
  async function deriveProof(email, password) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Для регистрации нужен HTTPS. Откройте официальный сайт по защищённому адресу.');
    }
    const encoder = new TextEncoder();
    const salt = await window.crypto.subtle.digest(
      'SHA-256',
      encoder.encode(PROOF_SALT_PREFIX + String(email).trim().toLowerCase())
    );
    const key = await window.crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await window.crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      key,
      256
    );
    return base64FromBytes(bits);
  }

  function withTimeout(promise, ms, message) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(message)), ms);
      promise.then(
        value => { clearTimeout(timer); resolve(value); },
        error => { clearTimeout(timer); reject(error); }
      );
    });
  }

  async function api(route, payload) {
    let response;
    try {
      response = await withTimeout(
        fetch(route, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify(payload || {}),
        }),
        20000,
        'Сервер не ответил вовремя. Попробуйте ещё раз.'
      );
    } catch (err) {
      throw new Error(err && err.message && /вовремя/.test(err.message)
        ? err.message
        : 'Сервер аккаунтов недоступен. Попробуйте позже.');
    }
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.ok === false) {
      throw new Error(json.error || 'Ошибка сервера ' + response.status);
    }
    if (!json.data || !json.data.loginKey) {
      throw new Error('Сервер не выдал ключ сессии. Попробуйте ещё раз.');
    }
    return json.data;
  }

  function setError(node, message) {
    if (node) node.textContent = message || '';
  }

  function setBusy(button, busy, busyText, idleText) {
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy ? busyText : idleText;
    button.classList.toggle('is-busy', busy);
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
  }

  function showMode(mode) {
    activeMode = mode === 'recover' ? 'recover' : 'register';
    const isRegister = activeMode === 'register';
    registerTab.classList.toggle('active', isRegister);
    recoverTab.classList.toggle('active', !isRegister);
    registerTab.setAttribute('aria-selected', String(isRegister));
    recoverTab.setAttribute('aria-selected', String(!isRegister));
    registerForm.classList.toggle('hidden', !isRegister);
    recoverForm.classList.toggle('hidden', isRegister);
    keyResult.classList.add('hidden');
    setError($('registerError'), '');
    setError($('recoverError'), '');
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  }

  function updateCountdown() {
    const node = $('keyExpiry');
    if (!node) return;
    if (!keyExpiresAt) { node.textContent = ''; return; }
    const left = keyExpiresAt - Date.now();
    if (left <= 0) {
      node.textContent = 'Срок действия ключа истёк — получите новый.';
      clearInterval(countdownTimer);
      countdownTimer = null;
      return;
    }
    const hours = Math.floor(left / 3600000);
    const minutes = Math.floor((left % 3600000) / 60000);
    node.textContent = 'Действует ещё ' + hours + ' ч ' + minutes + ' мин.';
  }

  function showKey(data, title, subtitle) {
    if (!data || !data.loginKey) {
      throw new Error('Не удалось получить ключ сессии. Попробуйте ещё раз.');
    }
    keyValue.value = data.loginKey;
    $('keyTitle').textContent = title;
    $('keySubtitle').textContent = subtitle;
    registerForm.classList.add('hidden');
    recoverForm.classList.add('hidden');
    keyResult.classList.remove('hidden');
    keyExpiresAt = Date.now() + KEY_TTL_MS;
    updateCountdown();
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(updateCountdown, 30000);

    const copyButton = $('copyKey');
    copyButton.textContent = 'Скопировать ключ';
    copyButton.classList.remove('copied');

    keyResult.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => { try { keyValue.focus(); keyValue.select(); } catch (_) { /* noop */ } }, 350);
  }

  function setLinkSize(node, bytes) {
    const size = Number(bytes || 0);
    if (size > 0) node.textContent = (size / 1024 / 1024).toFixed(1) + ' МБ';
  }

  async function loadDownloadInfo() {
    const link = $('downloadButton');
    const portable = $('portableButton');
    if (!link) return;
    try {
      const response = await withTimeout(
        fetch('/api/update', { cache: 'no-store' }),
        12000,
        'manifest timeout'
      );
      if (!response.ok) throw new Error('manifest unavailable');
      const payload = await response.json();
      const data = payload && (payload.data || payload);
      const setup = String((data && data.setup) || '').trim();
      const portableUrl = String((data && data.portable) || '').trim();
      if (!data || !data.version || !setup) throw new Error('manifest unavailable');

      $('versionPill').textContent = 'v' + data.version;
      const resolve = url => /^https?:\/\//i.test(url) ? url : 'downloads/' + url.replace(/^\/+/, '');
      link.href = resolve(setup);
      link.setAttribute('download', '');
      if (portable && portableUrl) {
        portable.href = resolve(portableUrl);
        portable.classList.remove('hidden');
      }
      downloadSize = Number(data.setupSize || 0);
      setLinkSize($('fileSize'), downloadSize);
      if (portable && portableUrl) setLinkSize($('portableSize'), Number(data.portableSize || 0));
      downloadReady = true;

      if (data.notes) {
        $('releaseVersion').textContent = data.version;
        $('releaseNotesText').textContent = data.notes;
        $('releaseNotes').hidden = false;
      }
    } catch (_) {
      /* fall back to the published file names in the page */
      if (portable) portable.classList.add('hidden');
    }
    showDownloadSize();
  }

  function showDownloadSize() {
    const link = $('downloadButton');
    if (!link) return;
    if (downloadSize > 0) return;
    const href = link.href || '';
    const external = /^https?:\/\//i.test(href) && !href.startsWith(window.location.origin + '/');
    if (external) {
      $('fileSize').textContent = '.exe';
      return;
    }
    withTimeout(fetch(href, { method: 'HEAD', cache: 'no-store' }), 12000, 'head timeout')
      .then(response => {
        if (!response.ok) throw new Error('not found');
        const length = Number(response.headers.get('content-length') || 0);
        if (length > 0) $('fileSize').textContent = (length / 1024 / 1024).toFixed(1) + ' МБ';
      })
      .catch(() => {
        downloadReady = false;
        $('fileSize').textContent = 'Файл ещё не опубликован';
        link.classList.add('disabled');
        link.setAttribute('aria-disabled', 'true');
        link.removeAttribute('download');
        link.textContent = 'Установщик пока не опубликован';
      });
  }

  async function checkServer() {
    const status = $('serverStatus');
    if (!status) return;
    try {
      const response = await withTimeout(fetch('/health', { cache: 'no-store' }), 8000, 'offline');
      const json = await response.json();
      if (!response.ok || !json.ok) throw new Error('offline');
      status.className = 'status-pill online';
      status.innerHTML = '<i></i> Сервер аккаунтов онлайн';
    } catch (_) {
      status.className = 'status-pill offline';
      status.innerHTML = '<i></i> Сервер аккаунтов офлайн';
    }
  }

  function copyValue(value) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(value).catch(() => fallbackCopy(value));
    }
    return Promise.resolve(fallbackCopy(value));
  }

  function fallbackCopy(value) {
    const input = document.createElement('textarea');
    input.value = value;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    try { document.execCommand('copy'); } catch (_) { /* non-fatal */ }
    input.remove();
  }

  function passwordScore(value) {
    let score = 0;
    if (value.length >= 8) score++;
    if (value.length >= 12) score++;
    if (/[a-zа-яё]/i.test(value) && /[A-ZА-ЯЁ]/.test(value)) score++;
    if (/\d/.test(value)) score++;
    if (/[^A-Za-zА-Яа-яЁё0-9]/.test(value)) score++;
    return Math.min(score, 4);
  }

  function updateStrength() {
    const input = $('regPassword');
    const bar = $('strengthBar');
    const label = $('strengthLabel');
    if (!input || !bar) return;
    const score = passwordScore(input.value);
    bar.setAttribute('data-score', String(score));
    bar.style.width = (score / 4 * 100) + '%';
    const labels = ['Слабый', 'Слабый', 'Средний', 'Хороший', 'Надёжный'];
    if (label) label.textContent = input.value ? labels[score] : 'Минимум 8 символов';
  }

  function bindPasswordToggle(buttonId, inputId) {
    const button = $(buttonId);
    const input = $(inputId);
    if (!button || !input) return;
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? 'Скрыть' : 'Показать';
      button.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
      input.focus();
    });
  }

  function toCredentials(form) {
    const email = $(form === 'register' ? 'regEmail' : 'recEmail').value.trim();
    const password = $(form === 'register' ? 'regPassword' : 'recPassword').value;
    return { email, password };
  }

  if (registerTab) registerTab.addEventListener('click', () => showMode('register'));
  if (recoverTab) recoverTab.addEventListener('click', () => showMode('recover'));

  if (registerForm) registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    const error = $('registerError');
    const submit = $('registerSubmit');
    setError(error, '');
    const displayName = $('regName').value.trim();
    const email = $('regEmail').value.trim();
    const password = $('regPassword').value;
    const confirm = $('regPasswordConfirm') ? $('regPasswordConfirm').value : password;

    if (displayName.length < 2) { setError(error, 'Введите имя профиля (минимум 2 символа).'); return; }
    if (displayName.length > 40) { setError(error, 'Имя профиля слишком длинное (максимум 40 символов).'); return; }
    if (!EMAIL_RE.test(email)) { setError(error, 'Введите корректный email.'); return; }
    if (password.length < 8) { setError(error, 'Пароль должен содержать минимум 8 символов.'); return; }
    if (confirm !== password) { setError(error, 'Пароли не совпадают.'); return; }

    setBusy(submit, true, 'Создаю аккаунт…', 'Создать аккаунт и получить ключ');
    try {
      const proof = await deriveProof(email, password);
      const data = await api('/api/site-register', { displayName, email, proof });
      lastCredentials = { email, password };
      showKey(data, 'Аккаунт создан', 'Ключ сессии готов. Скопируйте его и вставьте в PlayEmulator 3.');
      showToast('Аккаунт создан. Ключ сессии готов.');
      $('regPassword').value = '';
      if ($('regPasswordConfirm')) $('regPasswordConfirm').value = '';
      updateStrength();
    } catch (err) {
      setError(error, (err && err.message) || 'Не удалось создать аккаунт.');
    } finally {
      setBusy(submit, false, 'Создаю аккаунт…', 'Создать аккаунт и получить ключ');
    }
  });

  if (recoverForm) recoverForm.addEventListener('submit', async event => {
    event.preventDefault();
    const error = $('recoverError');
    const submit = $('recoverSubmit');
    setError(error, '');
    const email = $('recEmail').value.trim();
    const password = $('recPassword').value;

    if (!EMAIL_RE.test(email)) { setError(error, 'Введите корректный email.'); return; }
    if (!password) { setError(error, 'Введите пароль.'); return; }

    setBusy(submit, true, 'Проверяю…', 'Получить новый ключ');
    try {
      const proof = await deriveProof(email, password);
      const data = await api('/api/site-recover', { email, proof });
      lastCredentials = { email, password };
      showKey(data, 'Новый ключ готов', 'Старый ключ больше не нужен. Используйте этот для входа.');
      showToast('Новый ключ сессии создан.');
      $('recPassword').value = '';
    } catch (err) {
      setError(error, (err && err.message) || 'Не удалось получить ключ.');
    } finally {
      setBusy(submit, false, 'Проверяю…', 'Получить новый ключ');
    }
  });

  if ($('regPassword')) $('regPassword').addEventListener('input', updateStrength);
  bindPasswordToggle('toggleRegPassword', 'regPassword');
  bindPasswordToggle('toggleRegConfirm', 'regPasswordConfirm');
  bindPasswordToggle('toggleRecPassword', 'recPassword');

  if ($('copyKey')) $('copyKey').addEventListener('click', async () => {
    if (!keyValue.value) return;
    await copyValue(keyValue.value);
    const button = $('copyKey');
    button.textContent = 'Скопировано ✓';
    button.classList.add('copied');
    showToast('Ключ скопирован.');
    setTimeout(() => { button.textContent = 'Скопировать ключ'; button.classList.remove('copied'); }, 2200);
  });

  if ($('newKey')) $('newKey').addEventListener('click', async () => {
    if (!lastCredentials || !lastCredentials.email || !lastCredentials.password) {
      showMode('recover');
      $('account').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setError($('recoverError'), 'Введите email и пароль, чтобы получить новый ключ.');
      return;
    }
    const button = $('newKey');
    button.disabled = true;
    try {
      const proof = await deriveProof(lastCredentials.email, lastCredentials.password);
      const data = await api('/api/site-recover', { email: lastCredentials.email, proof });
      showKey(data, 'Новый ключ готов', 'Используйте этот ключ для входа в PlayEmulator 3.');
      showToast('Новый ключ сессии создан.');
    } catch (err) {
      showToast((err && err.message) || 'Не удалось получить ключ.');
    } finally {
      button.disabled = false;
    }
  });

  if ($('downloadButton')) $('downloadButton').addEventListener('click', () => {
    if (!downloadReady) {
      showToast('Установщик будет доступен после публикации сайта.');
      return;
    }
    showToast('Загрузка установщика началась.');
  });

  if (window.location.hash === '#register') showMode('register');
  if (window.location.hash === '#recover') showMode('recover');
  updateStrength();

  const sections = Array.from(document.querySelectorAll('main section[id]'));
  const navLinks = Array.from(document.querySelectorAll('.site-nav a'));
  document.querySelectorAll('.download-card, .auth-panel, .feature-card, .steps, .notice, .section-head')
    .forEach(node => node.classList.add('reveal'));
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === '#' + entry.target.id));
      });
    }, { rootMargin: '-30% 0px -55% 0px' });
    sections.forEach(section => observer.observe(section));

    const revealObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.reveal').forEach(node => revealObserver.observe(node));
  } else {
    document.querySelectorAll('.reveal').forEach(node => node.classList.add('revealed'));
  }

  checkServer();
  loadDownloadInfo();
})();
