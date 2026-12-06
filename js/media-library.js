/* ============================================================
   media-library.js — local Photo / Video / Music browsers and
   installed Steam games inside the XMB shell.
   ============================================================ */
(function (global) {
  'use strict';

  const bridge = global.electronXMB;
  const KINDS = {
    photos: { title: 'Local Photos', icon: 'photo', singular: 'photo', glyph: '▣' },
    videos: { title: 'Local Videos', icon: 'video', singular: 'video', glyph: '▶' },
    music: { title: 'Local Music', icon: 'music', singular: 'track', glyph: '♪' },
  };

  let libraryState = {
    photos: [], videos: [], music: [],
    folders: { photos: [], videos: [], music: [] },
    custom: { photos: [], videos: [], music: [] },
  };
  let steamState = { installed: false, path: null, games: [] };
  let activeMedia = null;
  let activeTimer = null;

  const $ = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
  }

  function fmtSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  function fmtDate(ms) {
    try { return new Date(ms).toLocaleDateString(); } catch (_) { return ''; }
  }

  function setLibrary(data) {
    if (!data) return;
    libraryState = Object.assign(libraryState, data);
  }

  function setSteam(data) {
    if (!data) return;
    steamState = data;
  }

  function patchClose(api) {
    if (!api || api.__mediaClosePatched) return;
    api.__mediaClosePatched = true;
    const original = api.closeModal;
    api.closeModal = function () {
      if (activeTimer) { clearTimeout(activeTimer); activeTimer = null; }
      if (activeMedia) {
        try {
          activeMedia.pause();
          activeMedia.removeAttribute('src');
          if (activeMedia.load) activeMedia.load();
        } catch (_) { /* already detached */ }
        activeMedia = null;
      }
      return original.apply(api, arguments);
    };
  }

  function t(s) { return (global.XMBI18n && global.XMBI18n.t) ? global.XMBI18n.t(s) : s; }

  function button(label, cls, onClick) {
    const b = $('button', 'media-btn ' + (cls || ''), escapeHtml(t(label)));
    b.type = 'button';
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(e); });
    return b;
  }

  /* ---------- Media browser ---------- */
  async function refreshLibrary(kind, container, api) {
    const res = bridge && await bridge.getMedia();
    if (res && res.ok) {
      setLibrary(res.data);
      renderBrowser(kind, container, api);
      api.showToast(t('Library Updated'), `${libraryState[kind].length} ${t(KINDS[kind].singular + '(s)')}`, KINDS[kind].icon);
    } else {
      api.showToast(t('Refresh Failed'), (res && res.error) || t('Unable to scan folders'), 'info');
    }
  }

  function renderBrowser(kind, container, api) {
    const cfg = KINDS[kind];
    const files = libraryState[kind] || [];
    container.innerHTML = '';

    const toolbar = $('div', 'media-toolbar');
    toolbar.append(button('+ Add Folder', 'primary', async () => {
      if (!bridge) return;
      const res = await bridge.pickMediaFolder(kind);
      if (!res || res.canceled) return;
      if (res.ok) {
        setLibrary(res.data);
        renderBrowser(kind, container, api);
        api.showToast(t('Folder Added'), `${libraryState[kind].length} ${t('item(s)')}`, cfg.icon);
      }
    }));
    toolbar.append(button('Refresh', '', () => refreshLibrary(kind, container, api)));

    if (kind === 'photos' && files.length) {
      toolbar.append(button('Slide Show', '', () => openViewer(kind, files, 0, api, true)));
    }
    if (files.length) {
      toolbar.append(button('Open Folder', '', () => {
        if (bridge) bridge.openPath(requirePath(files[0]));
      }));
    }
    toolbar.append($('span', 'media-summary', `${files.length} ${t(cfg.singular + '(s)')}`));
    container.append(toolbar);

    const folders = $('div', 'media-folders');
    (libraryState.folders[kind] || []).forEach((folder) => {
      const chip = $('span', 'media-folder-chip');
      const custom = (libraryState.custom[kind] || []).some((c) => c.toLowerCase() === folder.toLowerCase());
      chip.append($('span', '', escapeHtml(folder)));
      if (custom) {
        const x = $('button', '', '×');
        x.title = 'Remove folder';
        x.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (!bridge) return;
          const res = await bridge.removeMediaFolder(kind, folder);
          if (res && res.ok) {
            setLibrary(res.data);
            renderBrowser(kind, container, api);
          }
        });
        chip.append(x);
      }
      folders.append(chip);
    });
    container.append(folders);

    if (!files.length) {
      var emptyTitle = kind === 'photos' ? t('No photos found') : kind === 'videos' ? t('No videos found') : t('No tracks found');
      var emptyHint = kind === 'photos' ? t('Add a folder with your photos to see it here.') : kind === 'videos' ? t('Add a folder with your videos to see it here.') : t('Add a folder with your music to see it here.');
      container.append($('div', 'media-empty', `<strong>${escapeHtml(emptyTitle)}</strong>${escapeHtml(emptyHint)}`));
      return;
    }

    if (kind === 'photos') {
      const grid = $('div', 'media-grid');
      files.forEach((file, index) => {
        const card = $('div', 'media-card');
        const img = $('img', 'media-thumb');
        img.src = file.url;
        img.alt = file.name;
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          img.className = 'media-thumb icon-thumb';
          img.removeAttribute('src');
          img.textContent = cfg.glyph;
        });
        card.append(img);
        const body = $('div', 'media-card-body');
        body.append($('div', 'media-name', escapeHtml(file.name)));
        body.append($('div', 'media-meta', `${escapeHtml(file.ext.toUpperCase())} · ${fmtSize(file.size)}`));
        card.append(body);
        card.addEventListener('click', () => openViewer(kind, files, index, api));
        grid.append(card);
      });
      container.append(grid);
      return;
    }

    const list = $('div', 'media-list');
    files.forEach((file, index) => {
      const row = $('div', 'media-row');
      const main = $('div', 'media-row-main');
      main.append($('div', 'media-row-title', escapeHtml(file.name)));
      main.append($('div', 'media-row-sub',
        `${escapeHtml(file.fileName)} · ${fmtSize(file.size)} · ${fmtDate(file.mtime)}`));
      row.append(main);
      const actions = $('div', 'media-row-actions');
      actions.append(button('Play', 'primary', () => openViewer(kind, files, index, api)));
      actions.append(button('Open in System App', '', () => {
        if (bridge) bridge.openPath(file.path);
      }));
      row.append(actions);
      list.append(row);
    });
    container.append(list);
  }

  function requirePath(file) {
    const idx = file.path.lastIndexOf('\\');
    return idx >= 0 ? file.path.slice(0, idx) : file.path;
  }

  function openBrowser(kind, api) {
    patchClose(api);
    const cfg = KINDS[kind];
    api.openModal({
      title: t(cfg.title),
      icon: cfg.icon,
      wide: true,
      noFoot: true,
      render(body) {
        renderBrowser(kind, body, api);
      },
    });
  }

  /* ---------- Viewer ---------- */
  const VIDEO_OK = /^(mp4|m4v|webm|ogv|ogg|mov)$/i;
  const AUDIO_OK = /^(mp3|wav|ogg|oga|m4a|aac|flac)$/i;

  function openViewer(kind, files, index, api, slideshow) {
    const file = files[index];
    if (!file) return;
    patchClose(api);

    const supported = kind === 'photos' || VIDEO_OK.test(file.ext) || AUDIO_OK.test(file.ext);
    if (!supported) {
      api.showToast(t('Open in System Player'), `${file.fileName} ${t('uses an unsupported codec in this player.')}`, KINDS[kind].icon);
      if (bridge) bridge.openPath(file.path);
      return;
    }

    api.openModal({
      title: file.fileName,
      icon: KINDS[kind].icon,
      wide: true,
      noFoot: true,
      render(body) {
        if (activeTimer) { clearTimeout(activeTimer); activeTimer = null; }
        if (activeMedia) {
          try { activeMedia.pause(); activeMedia.removeAttribute('src'); } catch (_) {}
        }

        const stage = $('div', 'media-stage');
        let media;
        if (kind === 'photos') {
          media = $('img');
          media.src = file.url;
          media.alt = file.name;
        } else if (kind === 'videos') {
          media = document.createElement('video');
          media.src = file.url;
          media.controls = true;
          media.autoplay = true;
        } else {
          media = document.createElement('audio');
          media.src = file.url;
          media.controls = true;
          media.autoplay = true;
        }
        activeMedia = media;
        stage.append(media);

        stage.append($('div', 'media-caption',
          `${escapeHtml(file.name)} · ${fmtSize(file.size)} · ${escapeHtml(file.path)}`));

        const actions = $('div', 'media-actions');
        if (files.length > 1) {
          actions.append(button('Previous', '', () => openViewer(kind, files, (index - 1 + files.length) % files.length, api, slideshow)));
          actions.append(button('Next', '', () => openViewer(kind, files, (index + 1) % files.length, api, slideshow)));
        }
        actions.append(button('Open in System App', '', () => { if (bridge) bridge.openPath(file.path); }));
        actions.append(button('Close', 'primary', () => api.closeModal()));
        stage.append(actions);
        body.append(stage);

        if (slideshow && kind === 'photos') {
          activeTimer = setTimeout(() => {
            activeTimer = null;
            if (api.state.modal) openViewer(kind, files, (index + 1) % files.length, api, true);
          }, 3200);
        }
      },
    });
  }

  /* ---------- Steam ---------- */
  async function refreshSteam(api, container) {
    const res = bridge && await bridge.getSteam();
    if (res && res.ok) {
      setSteam(res.data);
      renderSteam(api, container);
      api.showToast(t('Steam Library'), `${steamState.games.length} ${t('installed game(s)')}`, 'gamepad');
    }
  }

  function renderSteam(api, container) {
    container.innerHTML = '';
    const toolbar = $('div', 'media-toolbar');
    toolbar.append(button('Refresh', 'primary', () => refreshSteam(api, container)));
    toolbar.append(button('Open Steam', '', () => { if (bridge) bridge.openSteam(); }));
    toolbar.append($('span', 'media-summary',
      steamState.installed ? `${steamState.games.length} ${t('installed game(s)')}` : t('Steam not detected')));
    container.append(toolbar);

    if (!steamState.installed) {
      container.append($('div', 'media-empty',
        `<strong>${escapeHtml(t('Steam is not installed'))}</strong>${escapeHtml(t('Install Steam or add your library folder, then press Refresh.'))}`));
      return;
    }
    if (!steamState.games.length) {
      container.append($('div', 'media-empty',
        `<strong>${escapeHtml(t('No installed games found'))}</strong>${escapeHtml(steamState.path || '')}`));
      return;
    }

    const list = $('div', 'media-list');
    steamState.games.forEach((game) => {
      const row = $('div', 'media-row');
      const main = $('div', 'media-row-main');
      main.append($('div', 'media-row-title', escapeHtml(game.name)));
      main.append($('div', 'media-row-sub', `AppID ${escapeHtml(game.appid)} · ${escapeHtml(game.library)}`));
      row.append(main);
      const actions = $('div', 'media-row-actions');
      actions.append(button('Launch', 'primary', async () => {
        const res = bridge && await bridge.launchSteamGame(game.appid);
        api.showToast(res && res.ok ? t('Launching Steam Game') : t('Launch Failed'),
          res && res.ok ? game.name : ((res && res.error) || t('Steam did not respond')), 'gamepad');
      }));
      actions.append(button('Store Page', '', () => {
        if (bridge) bridge.openExternal('https://store.steampowered.com/app/' + game.appid + '/');
      }));
      row.append(actions);
      list.append(row);
    });
    container.append(list);
  }

  function openSteamLibrary(api) {
    patchClose(api);
    api.openModal({
      title: t('Steam Library'),
      icon: 'gamepad',
      wide: true,
      noFoot: true,
      render(body) { renderSteam(api, body); },
    });
  }

  async function launchSteamItem(item, api) {
    const res = bridge && await bridge.launchSteamGame(item.appid);
    api.showToast(res && res.ok ? t('Launching Steam Game') : t('Launch Failed'),
      res && res.ok ? item.label : ((res && res.error) || t('Steam did not respond')), 'gamepad');
  }

  /* ---------- Dispatch patch ---------- */
  const Apps = global.XMBApps;
  if (Apps && typeof Apps.dispatch === 'function') {
    const original = Apps.dispatch;
    Apps.dispatch = function (item, api) {
      switch (item && item.action) {
        case 'localPhotos': return openBrowser('photos', api);
        case 'localMusic': return openBrowser('music', api);
        case 'localVideos': return openBrowser('videos', api);
        case 'steamLibrary': return openSteamLibrary(api);
        case 'launchSteam': return launchSteamItem(item, api);
        default: return original.call(Apps, item, api);
      }
    };
  }

  global.XMBMedia = {
    setLibrary, setSteam, getLibrary: () => libraryState, getSteam: () => steamState,
    openBrowser, openSteamLibrary,
  };
})(window);
