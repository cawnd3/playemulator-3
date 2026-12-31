/* ============================================================
   PlayEmulator 3 official site
   Registration, session keys, download information and UI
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
  const INSTALL_RE = /^[A-Za-z0-9_-]{12,64}$/;

  let activeMode = 'register';
  let toastTimer = null;
  let copyTimer = null;
  let downloadReady = false;
  let downloadSize = 0;
  let lastCredentials = null;
  let keyExpiresAt = 0;
  let countdownTimer = null;
  let manifestAttempt = 0;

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

  function showMode(mode, updateHash) {
    activeMode = mode === 'recover' ? 'recover' : 'register';
    const isRegister = activeMode === 'register';
    if (registerTab) {
      registerTab.classList.toggle('active', isRegister);
      registerTab.setAttribute('aria-selected', String(isRegister));
    }
    if (recoverTab) {
      recoverTab.classList.toggle('active', !isRegister);
      recoverTab.setAttribute('aria-selected', String(!isRegister));
    }
    if (registerForm) registerForm.classList.toggle('hidden', !isRegister);
    if (recoverForm) recoverForm.classList.toggle('hidden', isRegister);
    if (keyResult) keyResult.classList.add('hidden');
    setError($('registerError'), '');
    setError($('recoverError'), '');
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
    if (updateHash !== false && history.replaceState) {
      history.replaceState(null, '', isRegister ? '#register' : '#recover');
    }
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
    clearTimeout(copyTimer);
    copyButton.textContent = 'Скопировать ключ';
    copyButton.classList.remove('copied');

    keyResult.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => { try { keyValue.focus(); keyValue.select(); } catch (_) { /* noop */ } }, 350);
  }

  function formatSize(bytes) {
    const size = Number(bytes || 0);
    return size > 0 ? (size / 1024 / 1024).toFixed(1) + ' МБ' : '.exe';
  }

  function trackedUrl(raw) {
    const url = String(raw || '').trim();
    if (!url) return '';
    let parsed;
    try { parsed = new URL(url, window.location.href); } catch (_) { return url; }
    if (parsed.origin !== window.location.origin || !parsed.pathname.startsWith('/download/')) return url;
    let installId = '';
    try { installId = window.localStorage.getItem('pe3.installId') || ''; } catch (_) { /* noop */ }
    if (INSTALL_RE.test(installId)) parsed.searchParams.set('installId', installId);
    return parsed.toString();
  }

  function setDownloadState(ready, label) {
    downloadReady = ready;
    const link = $('downloadButton');
    const portable = $('portableButton');
    const retry = $('retryDownload');
    if (link) {
      link.classList.toggle('disabled', !ready);
      if (ready) {
        link.removeAttribute('aria-disabled');
        link.setAttribute('download', '');
      } else {
        link.setAttribute('aria-disabled', 'true');
        link.removeAttribute('download');
      }
    }
    if ($('downloadLabel')) $('downloadLabel').textContent = label;
    if (!ready && portable) portable.classList.add('hidden');
    if (retry) retry.classList.toggle('hidden', ready);
  }

  async function loadDownloadInfo() {
    const attempt = ++manifestAttempt;
    const versionPill = $('versionPill');
    const fileSize = $('fileSize');
    try {
      const response = await withTimeout(fetch('/api/update', { cache: 'no-store' }), 12000, 'manifest timeout');
      if (!response.ok) throw new Error('manifest HTTP ' + response.status);
      const payload = await response.json();
      const data = payload && (payload.data || payload);
      const setup = String((data && data.setup) || '').trim();
      const portableUrl = String((data && data.portable) || '').trim();
      if (!data || !data.version || !setup) throw new Error('manifest unavailable');
      if (attempt !== manifestAttempt) return;

      if (versionPill) versionPill.textContent = 'v' + data.version;
      const link = $('downloadButton');
      const portable = $('portableButton');
      const setupUrl = trackedUrl(setup);
      const pUrl = trackedUrl(portableUrl);
      if (link) link.href = setupUrl;
      if (portable && pUrl) {
        portable.href = pUrl;
        portable.classList.remove('hidden');
        if (new URL(pUrl, window.location.href).origin === window.location.origin) portable.setAttribute('download', '');
      }
      downloadSize = Number(data.setupSize || 0);
      if (fileSize) fileSize.textContent = formatSize(downloadSize);
      if ($('portableSize')) $('portableSize').textContent = formatSize(data.portableSize);
      setDownloadState(true, 'Скачать Setup');

      if (data.notes) {
        $('releaseVersion').textContent = data.version;
        $('releaseNotesText').textContent = data.notes;
        $('releaseNotes').hidden = false;
      }
    } catch (_) {
      if (attempt !== manifestAttempt) return;
      if (versionPill) versionPill.textContent = 'Версия недоступна';
      if (fileSize) fileSize.textContent = '.exe';
      setDownloadState(false, 'Информация недоступна');
      // Automatic short retry sequence for transient network resets.
      if (attempt <= 3) {
        setTimeout(() => { if (manifestAttempt === attempt) loadDownloadInfo(); }, 1800);
      }
    }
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
    // Maximum reliability is reserved for long, mixed passwords.
    return Math.min(score, value.length >= 12 ? 4 : 3);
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

  if (registerTab) registerTab.addEventListener('click', () => showMode('register'));
  if (recoverTab) recoverTab.addEventListener('click', () => showMode('recover'));
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash;
    if (hash === '#register' || hash === '#recover') showMode(hash.slice(1), false);
  });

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
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { button.textContent = 'Скопировать ключ'; button.classList.remove('copied'); }, 2200);
  });

  if ($('newKey')) $('newKey').addEventListener('click', async () => {
    if (!lastCredentials || !lastCredentials.email || !lastCredentials.password) {
      showMode('recover');
      $('account').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setError($('recoverError'), 'Введите email и пароль, чтобы получить новый ключ.');
      return;
    }
    const button = $('newKey');
    const label = button.textContent;
    setBusy(button, true, 'Получаю ключ…', label);
    try {
      const proof = await deriveProof(lastCredentials.email, lastCredentials.password);
      const data = await api('/api/site-recover', { email: lastCredentials.email, proof });
      showKey(data, 'Новый ключ готов', 'Используйте этот ключ для входа в PlayEmulator 3.');
      showToast('Новый ключ сессии создан.');
    } catch (err) {
      showToast((err && err.message) || 'Не удалось получить ключ.');
    } finally {
      setBusy(button, false, 'Получаю ключ…', label);
    }
  });

  if ($('downloadButton')) $('downloadButton').addEventListener('click', event => {
    if (!downloadReady) {
      event.preventDefault();
      showToast('Информация о загрузке ещё не получена. Нажмите «Повторить».');
      return;
    }
    showToast('Загрузка установщика началась.');
  });

  if ($('retryDownload')) $('retryDownload').addEventListener('click', () => {
    $('retryDownload').disabled = true;
    loadDownloadInfo().finally(() => { $('retryDownload').disabled = false; });
  });

  /* Mobile navigation */
  const menuToggle = $('menuToggle');
  const mobileNav = $('mobileNav');
  function setMenu(open) {
    if (!menuToggle || !mobileNav) return;
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    mobileNav.hidden = !open;
  }
  if (menuToggle && mobileNav) {
    menuToggle.addEventListener('click', () => setMenu(mobileNav.hidden));
    mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', event => { if (event.key === 'Escape') setMenu(false); });
    document.addEventListener('click', event => {
      if (!mobileNav.hidden && !mobileNav.contains(event.target) && !menuToggle.contains(event.target)) setMenu(false);
    });
    window.addEventListener('resize', () => { if (window.innerWidth > 760) setMenu(false); });
  }

  /* Header shadow and scroll progress */
  const header = $('siteHeader');
  const progress = $('scrollProgress');
  let scrollPending = false;
  function onScroll() {
    if (scrollPending) return;
    scrollPending = true;
    requestAnimationFrame(() => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      if (header) header.classList.toggle('scrolled', y > 12);
      if (progress) {
        const height = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        progress.style.width = Math.min(100, Math.max(0, y / height * 100)) + '%';
      }
      scrollPending = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (window.location.hash === '#register' || window.location.hash === '#recover') {
    showMode(window.location.hash.slice(1), false);
  }
  updateStrength();

  /* Scroll spy + reveals */
  const sections = Array.from(document.querySelectorAll('main section[id]'));
  const navLinks = Array.from(document.querySelectorAll('.site-nav a[href^="#"]'));
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revealNodes = (reduceMotion || !('IntersectionObserver' in window))
    ? []
    : Array.from(document.querySelectorAll('.download-card, .auth-panel, .feature-card, .steps, .notice, .section-head'));
  revealNodes.forEach(node => node.classList.add('reveal'));

  if ('IntersectionObserver' in window) {
    const visible = new Set();
    const spy = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      });
      const current = Array.from(visible).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
      const activeId = current ? '#' + current.id : '';
      navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === activeId));
    }, { rootMargin: '-25% 0px -55% 0px' });
    sections.forEach(section => spy.observe(section));

    if (revealNodes.length) {
      const revealObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('revealed');
          revealObserver.unobserve(entry.target);
        });
      }, { threshold: 0.05, rootMargin: '0px 0px -24px 0px' });
      revealNodes.forEach(node => revealObserver.observe(node));
      // Safety net: never leave content invisible if the observer misses it.
      setTimeout(() => revealNodes.forEach(node => node.classList.add('revealed')), 1400);
    }
  }

  checkServer();
  loadDownloadInfo();
})();
