/* ============================================================
   electron-bridge.js — desktop-only enhancements
   - persists XMB settings in localStorage
   - maps a standard gamepad to XMB controls
   - adds F11 / fullscreen, screenshots and native toasts
   ============================================================ */
(function (global) {
  'use strict';

  const bridge = global.electronXMB || null;
  const SETTINGS_KEY = 'ps3xmb.settings.v1';
  const CUSTOM_BG_KEY = 'pe3.custom-background';
  const DEFAULT_SETTINGS = {
    theme: 'original',
    brightness: 1,
    sparkles: true,
    time24: true,
    hud: 1080,
    keyTone: true,
  };

  let settingsPatched = false;
  let contentHooked = false;
  let localGames = [];

  /* ---------- Settings persistence ---------- */
  function loadSettings() {
    try {
      const raw = global.localStorage.getItem(SETTINGS_KEY);
      return Object.assign({}, DEFAULT_SETTINGS, raw ? JSON.parse(raw) : {});
    } catch (_) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettings(settings) {
    try {
      global.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) { /* storage disabled — non-fatal */ }
  }

  function patchSettings(XMB) {
    if (!XMB || settingsPatched || typeof XMB.setSetting !== 'function') return;
    settingsPatched = true;

    const original = XMB.setSetting;
    XMB.setSetting = function (key, value) {
      const result = original.call(XMB, key, value);
      saveSettings(Object.assign({}, XMB.getState().settings));
      return result;
    };

    const saved = loadSettings();
    Object.keys(saved).forEach((key) => {
      if (key in XMB.getState().settings && XMB.getState().settings[key] !== saved[key]) {
        XMB.setSetting(key, saved[key]);
      }
    });
  }

  /* ---------- Native helpers ---------- */
  function nativeToast(payload) {
    if (!payload || !global.XMB || typeof global.XMB.showToast !== 'function') return;
    const T = global.XMBI18n ? global.XMBI18n.t.bind(global.XMBI18n) : (s) => s;
    global.XMB.showToast(T(payload.title || 'PlayEmulator 3'), T(payload.text || ''), payload.icon || 'info');
  }

  function installNativeShortcuts() {
    global.addEventListener('keydown', (e) => {
      if (e.key === 'F11') {
        e.preventDefault();
        if (bridge) bridge.toggleFullscreen();
      }
    }, true);

    if (bridge && typeof bridge.onToast === 'function') bridge.onToast(nativeToast);

    if (bridge && typeof bridge.onSteamArt === 'function') {
      bridge.onSteamArt((map) => {
        if (!map || !global.XMBMedia) return;
        const steam = global.XMBMedia.getSteam();
        steam.games.forEach((g) => {
          const art = map[g.appid];
          if (!art) return;
          g.artUrl = art.artUrl;
          g.heroUrl = art.heroUrl || art.artUrl;
          g.coverUrl = art.coverUrl || art.posterUrl;
          g.posterUrl = art.posterUrl;
        });
        global.XMBMedia.setSteam(steam);
      });
    }
  }

  /* ---------- Gamepad → keyboard bridge ---------- */
  const actions = Object.create(null);

  function setAction(name, key, pressed) {
    let state = actions[name];
    if (!state) {
      state = actions[name] = { key: key, pressed: false };
    }
    if (state.pressed === pressed) return;
    state.pressed = pressed;
    try {
      global.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', {
        key: state.key,
        bubbles: true,
        cancelable: true,
      }));
    } catch (_) { /* KeyboardEvent unsupported — ignore */ }
  }

  let bootPressed = false;

  function isTyping() {
    const el = global.document && global.document.activeElement;
    if (!el) return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true;
  }

  function pollGamepad() {
    const XMB = global.XMB;
    const booted = !!(XMB && XMB.getState && XMB.getState().booted);

    let pad = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) { pad = pads[i]; break; }
      }
    } catch (_) { pad = null; }

    const btn = (i) => !!(pad && pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
    const axis = (i) => (pad && pad.axes[i]) || 0;
    const typing = isTyping();
    const allow = (name) => !typing || name === 'cancel' || name === 'options';

    const values = {
      up: allow('up') && (btn(12) || axis(1) < -0.55),
      down: allow('down') && (btn(13) || axis(1) > 0.55),
      left: allow('left') && (btn(14) || axis(0) < -0.55),
      right: allow('right') && (btn(15) || axis(0) > 0.55),
      accept: allow('accept') && (btn(0) || btn(9)),
      cancel: btn(1) || btn(8),
      options: allow('options') && btn(3),
      fullscreen: allow('fullscreen') && btn(2),
      prevTrack: allow('prevTrack') && btn(4),
      nextTrack: allow('nextTrack') && btn(5),
    };

    // During boot any gamepad button should skip the warning / coldboot.
    if (!booted) {
      const any = Object.keys(values).some((k) => values[k]);
      if (any && !bootPressed) {
        setAction('boot', 'Enter', true);
        setAction('boot', 'Enter', false);
      }
      bootPressed = any;
      global.requestAnimationFrame(pollGamepad);
      return;
    }

    setAction('up', 'ArrowUp', values.up);
    setAction('down', 'ArrowDown', values.down);
    setAction('left', 'ArrowLeft', values.left);
    setAction('right', 'ArrowRight', values.right);
    setAction('accept', 'Enter', values.accept);
    setAction('cancel', 'Escape', values.cancel);
    setAction('options', 'Tab', values.options);
    setAction('fullscreen', 'F11', values.fullscreen);
    setAction('prevTrack', 'p', values.prevTrack);
    setAction('nextTrack', 'n', values.nextTrack);

    global.requestAnimationFrame(pollGamepad);
  }

  /* ---------- Native library injection ---------- */
  function makeItem(id, label, sub, icon, action, extra) {
    return Object.assign({ id, label, sub, icon, action }, extra || {});
  }

  function category(id) {
    const D = global.XMB_DATA;
    return D && D.categories ? D.categories.find((c) => c.id === id) : null;
  }

  function injectNativeItems() {
    const media = global.XMBMedia && global.XMBMedia.getLibrary();
    const steam = global.XMBMedia && global.XMBMedia.getSteam();
    if (!media || !steam) return;

    ['photo', 'music', 'video', 'game'].forEach((id) => {
      const c = category(id);
      if (c) c.items = c.items.filter((i) => !/^native-/.test(i.id));
    });

    const photo = category('photo');
    if (photo) photo.items.unshift(makeItem(
      'native-photos', 'Local Photos',
      `${media.photos.length} photo(s) · Local library`, 'photo', 'localPhotos'
    ));

    const music = category('music');
    if (music) music.items.unshift(makeItem(
      'native-music', 'Local Music',
      `${media.music.length} track(s) · Local library`, 'music', 'localMusic'
    ));

    const video = category('video');
    if (video) video.items.unshift(makeItem(
      'native-videos', 'Local Videos',
      `${media.videos.length} video(s) · Local library`, 'video', 'localVideos'
    ));

    const game = category('game');
    if (game) {
      steam.games.slice(0, 12).forEach((g) => game.items.push(makeItem(
        'native-steam-' + g.appid, g.name,
        `Steam · AppID ${g.appid}`, 'gamepad', 'launchSteam', {
          appid: g.appid,
          card: g.name.toUpperCase(),
          art: 'steam-' + g.appid,
          coverUrl: g.coverUrl || g.posterUrl || g.artUrl,
          posterUrl: g.posterUrl || g.coverUrl,
          heroUrl: g.heroUrl || g.artUrl,
        }
      )));
      localGames.forEach((g) => game.items.push(makeItem(
        'native-local-' + g.id, g.name,
        `Local game · ${g.path}`, g.iconUrl ? '' : 'gamepad', 'launchLocalGame', {
          id: g.id,
          card: g.name.toUpperCase(),
          iconUrl: g.iconUrl || '',
          coverUrl: g.coverUrl || g.iconUrl || '',
          posterUrl: g.coverUrl || g.iconUrl || '',
          heroUrl: g.coverUrl || '',
        }
      )));
      game.items.push(makeItem(
        'native-manage-local', 'Manage Local Games',
        `${localGames.length} local game(s)`, 'gamepad', 'manageLocalGames'
      ));
      game.items.push(makeItem(
        'native-steam-library', 'Steam Library',
        steam.installed ? `${steam.games.length} installed game(s)` : 'Steam not detected',
        'gamepad', 'steamLibrary'
      ));
    }

    if (global.XMB && global.XMB.getState().booted) {
      global.XMB.renderCategories(false);
      global.XMB.renderItems(false);
    }
  }

  async function reloadGames() {
    if (!bridge || !global.XMBMedia) return;
    try {
      const [steamRes, localRes] = await Promise.all([
        bridge.getSteam(),
        bridge.getLocalGames(),
      ]);
      if (steamRes && steamRes.ok) global.XMBMedia.setSteam(steamRes.data);
      if (localRes && localRes.ok) localGames = localRes.data || [];
      injectNativeItems();
      console.log('[XMB] Games:', steamRes && steamRes.ok
        ? `${steamRes.data.games.length} Steam / ${localGames.length} local`
        : `${localGames.length} local`);
      return true;
    } catch (err) {
      console.warn('[XMB] Game library scan failed', err);
      return false;
    }
  }

  async function loadNativeContent() {
    const Media = global.XMBMedia;
    if (!bridge || !Media) return;

    if (!contentHooked) {
      contentHooked = true;
      const originalSetLibrary = Media.setLibrary;
      const originalSetSteam = Media.setSteam;
      Media.setLibrary = function (data) {
        const result = originalSetLibrary(data);
        injectNativeItems();
        return result;
      };
      Media.setSteam = function (data) {
        const result = originalSetSteam(data);
        injectNativeItems();
        return result;
      };
    }

    try {
      const mediaRes = await bridge.getMedia();
      if (mediaRes && mediaRes.ok) Media.setLibrary(mediaRes.data);
      console.log('[XMB] Media library:', mediaRes && mediaRes.ok
        ? `${mediaRes.data.photos.length} photos / ${mediaRes.data.videos.length} videos / ${mediaRes.data.music.length} tracks`
        : 'unavailable');
      await reloadGames();
      const steam = Media.getSteam();
      if (steam && steam.games && steam.games.length) {
        bridge.cacheSteamArt(steam.games.slice(0, 12).map((g) => g.appid)).catch(() => {});
      }
    } catch (err) {
      console.warn('[XMB] Native library scan failed', err);
    }
  }

  /* ---------- Custom background ---------- */
  function compressDataUrl(src, cb) {
    const img = new Image();
    img.onload = () => {
      try {
        const max = 1920;
        const scale = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
        c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', 0.86));
      } catch (_) { cb(src); }
    };
    img.onerror = () => cb('');
    img.src = src;
  }

  async function pickCustomBackground() {
    if (bridge && typeof bridge.pickBackground === 'function') {
      try {
        const res = await bridge.pickBackground();
        if (!res || !res.ok) return { canceled: !(res && res.error), error: res && res.error };
        if (!res.dataUrl) return { error: 'Unable to read image' };
        return { dataUrl: res.dataUrl };
      } catch (err) {
        return { error: String(err && err.message || err) };
      }
    }
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = () => {
        const f = input.files && input.files[0];
        if (!f) return resolve({ canceled: true });
        const reader = new FileReader();
        reader.onload = () => compressDataUrl(String(reader.result || ''), (dataUrl) => {
          resolve(dataUrl ? { dataUrl } : { error: 'Unable to read image' });
        });
        reader.onerror = () => resolve({ error: 'Unable to read image' });
        reader.readAsDataURL(f);
      };
      input.click();
    });
  }

  function saveCustomBackground(dataUrl) {
    if (bridge) return; // Native mode persists the file in userData/backgrounds.
    try {
      if (dataUrl) global.localStorage.setItem(CUSTOM_BG_KEY, dataUrl);
      else global.localStorage.removeItem(CUSTOM_BG_KEY);
    } catch (_) { /* quota or storage disabled */ }
  }

  async function clearCustomBackground() {
    if (bridge && typeof bridge.clearBackground === 'function') {
      try { await bridge.clearBackground(); } catch (_) {}
    }
    saveCustomBackground('');
  }

  async function loadCustomBackground() {
    let dataUrl = '';
    if (bridge && typeof bridge.getBackground === 'function') {
      try { const res = await bridge.getBackground(); dataUrl = (res && res.dataUrl) || ''; } catch (_) {}
    }
    if (!dataUrl) {
      try { dataUrl = global.localStorage.getItem(CUSTOM_BG_KEY) || ''; } catch (_) {}
    }
    if (global.XMB && typeof global.XMB.setCustomBackground === 'function') {
      if (dataUrl) global.XMB.setCustomBackground(dataUrl, global.XMB.getState().settings.theme === 'custom');
      else if (global.XMB.getState().settings.theme === 'custom') {
        global.XMB.setSetting('theme', 'original');
      }
    }
    return dataUrl;
  }

  /* ---------- Init ---------- */
  function init() {
    installNativeShortcuts();
    patchSettings(global.XMB);
    const steamAchievements = bridge ? {
      getSteamAchievementsConfig: async () => {
        try {
          const res = await bridge.getSteamAchievementsConfig();
          return (res && res.data) || { connected: false };
        } catch (_) {
          return { connected: false };
        }
      },
      connectSteamAchievements: (input) => bridge.connectSteamAchievements(input),
      refreshSteamAchievements: (force) => bridge.refreshSteamAchievements(!!force),
      disconnectSteamAchievements: () => bridge.disconnectSteamAchievements(),
      openSteamApiKeyPage: () => bridge.openSteamApiKeyPage(),
    } : null;

    global.XMBBridge = Object.assign({
      reloadGames,
      pickCustomBackground,
      saveCustomBackground,
      clearCustomBackground,
      loadCustomBackground,
      getCustomBackground: () => (global.XMB && global.XMB.getState().customBackgroundUrl) || '',
    }, steamAchievements || {});
    loadCustomBackground();
    loadNativeContent();
    global.requestAnimationFrame(pollGamepad);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
