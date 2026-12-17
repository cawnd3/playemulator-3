/* ============================================================
   PlayEmulator 3 official site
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
  let activeMode = 'register';
  let toastTimer = null;
  let downloadReady = true;
  let downloadSize = 0;

  const PBKDF2_ITERATIONS = 100000;
  const PROOF_SALT_PREFIX = 'playemulator-3|';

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
    const salt = await window.crypto.subtle.digest('SHA-256', encoder.encode(PROOF_SALT_PREFIX + String(email).trim().toLowerCase()));
    const key = await window.crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await window.crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      key,
      256
    );
    return base64FromBytes(bits);
  }

  async function api(route, payload) {
    let response;
    try {
      response = await fetch(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
      });
    } catch (_) {
      throw new Error('Сервер аккаунтов недоступен. Попробуйте позже.');
    }
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.ok === false) {
      throw new Error(json.error || 'Ошибка сервера ' + response.status);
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
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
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
  }

  function showKey(data, title, subtitle) {
    keyValue.value = data.loginKey || '';
    $('keyTitle').textContent = title;
    $('keySubtitle').textContent = subtitle;
    registerForm.classList.add('hidden');
    recoverForm.classList.add('hidden');
    keyResult.classList.remove('hidden');
    keyResult.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function showDownloadSize() {
    const link = $('downloadButton');
    if (!link) return;
    if (downloadSize > 0) {
      $('fileSize').textContent = (downloadSize / 1024 / 1024).toFixed(1) + ' МБ';
      return;
    }
    const href = link.href || '';
    const external = /^https?:\/\//i.test(href) && !href.startsWith(window.location.origin + '/');
    if (external) {
      $('fileSize').textContent = '.exe';
      return;
    }
    fetch(href, { method: 'HEAD', cache: 'no-store' })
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

  async async function loadDownloadInfo() {
    const link = $('downloadButton');
    if (!link) return;
    try {
      const response = await fetch('/api/update', { cache: 'no-store' });
      if (!response.ok) throw new Error('manifest unavailable');
      const payload = await response.json();
      const data = payload && (payload.data || payload);
      const setup = String((data && data.setup) || '').trim();
      if (!data || !data.version || !setup) throw new Error('manifest unavailable');

      $('versionPill').textContent = 'v' + data.version;
      const absolute = /^https?:\/\//i.test(setup);
      link.href = absolute ? setup : 'downloads/' + setup.replace(/^\/+/, '');
      link.setAttribute('download', '');
      downloadSize = Number(data.setupSize || 0);
      downloadReady = true;

      if (data.notes) {
        $('releaseVersion').textContent = data.version;
        $('releaseNotesText').textContent = data.notes;
        $('releaseNotes').hidden = false;
      }
    } catch (_) {
      /* fall back to the published file name in the page */
    }
    showDownloadSize();
  }

  async function checkServer() {
    const status = $('serverStatus');
    if (!status) return;
    try {
      const response = await fetch('health', { cache: 'no-store' });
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

  registerTab.addEventListener('click', () => showMode('register'));
  recoverTab.addEventListener('click', () => showMode('recover'));

  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    const error = $('registerError');
    const submit = $('registerSubmit');
    setError(error, '');
    const displayName = $('regName').value.trim();
    const email = $('regEmail').value.trim();
    const password = $('regPassword').value;

    if (displayName.length < 2) { setError(error, 'Введите имя профиля (минимум 2 символа).'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError(error, 'Введите корректный email.'); return; }
    if (password.length < 8) { setError(error, 'Пароль должен содержать минимум 8 символов.'); return; }

    setBusy(submit, true, 'Создаю аккаунт…', 'Создать аккаунт и получить ключ');
    try {
      const proof = await deriveProof(email, password);
      const data = await api('/api/site-register', { displayName, email, proof });
      showKey(data, 'Аккаунт создан', 'Ключ сессии готов. Скопируйте его и вставьте в PlayEmulator 3.');
      showToast('Аккаунт создан. Ключ сессии готов.');
      $('regPassword').value = '';
    } catch (err) {
      setError(error, err.message);
    } finally {
      setBusy(submit, false, 'Создаю аккаунт…', 'Создать аккаунт и получить ключ');
    }
  });

  recoverForm.addEventListener('submit', async event => {
    event.preventDefault();
    const error = $('recoverError');
    const submit = $('recoverSubmit');
    setError(error, '');
    const email = $('recEmail').value.trim();
    const password = $('recPassword').value;

    if (!email) { setError(error, 'Введите email.'); return; }
    if (!password) { setError(error, 'Введите пароль.'); return; }

    setBusy(submit, true, 'Проверяю…', 'Получить новый ключ');
    try {
      const proof = await deriveProof(email, password);
      const data = await api('/api/site-recover', { email, proof });
      showKey(data, 'Новый ключ готов', 'Старый ключ больше не нужен. Используйте этот для входа.');
      showToast('Новый ключ сессии создан.');
      $('recPassword').value = '';
    } catch (err) {
      setError(error, err.message);
    } finally {
      setBusy(submit, false, 'Проверяю…', 'Получить новый ключ');
    }
  });

  $('copyKey').addEventListener('click', async () => {
    if (!keyValue.value) return;
    await copyValue(keyValue.value);
    showToast('Ключ скопирован.');
  });

  $('newKey').addEventListener('click', () => {
    showMode(activeMode);
    $('account').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('downloadButton').addEventListener('click', event => {
    if (!downloadReady) {
      event.preventDefault();
      showToast('Установщик будет доступен после публикации сайта.');
      return;
    }
    showToast('Загрузка установщика началась.');
  });

  if (window.location.hash === '#register') showMode('register');
  if (window.location.hash === '#recover') showMode('recover');

  const sections = Array.from(document.querySelectorAll('main section[id]'));
  const navLinks = Array.from(document.querySelectorAll('.site-nav a'));
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === '#' + entry.target.id));
      });
    }, { rootMargin: '-30% 0px -55% 0px' });
    sections.forEach(section => observer.observe(section));
  }

  checkServer();
  loadDownloadInfo();
})();
