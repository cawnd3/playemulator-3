/* ============================================================
   apps.js — modal apps, settings, gallery, browser, music, etc.
   Authentic PlayEmulator 3 dark translucent glass UI.
   ============================================================ */
(function (global) {
  'use strict';
  const D = global.XMB_DATA;
  const icon = global.xmbIcon;
  const bridge = global.electronXMB || null;
  let updateProgressSink = null;
  let updateProgressBound = false;

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  function appendVerified(target, user) {
    if (!target || !user || !user.verified) return;
    const mark = document.createElement('span');
    mark.className = 'verified-check';
    mark.title = 'Verified developer';
    mark.textContent = '✓';
    target.appendChild(mark);
  }

  function kv(rows) {
    const dl = el('dl','kv');
    rows.forEach(([k,v]) => {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      dl.append(dt,dd);
    });
    return dl;
  }

  function copyText(value) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(value);
    } catch (_) { /* fallback below */ }
    const input = document.createElement('input');
    input.value = value;
    document.body.appendChild(input);
    input.select();
    try { document.execCommand('copy'); } catch (_) { /* non-fatal */ }
    input.remove();
    return Promise.resolve();
  }

  function accountReady(api) {
    if (global.XMBAccount && global.XMBAccount.user) return true;
    api.showToast('Sign In Required', 'Зарегистрируйтесь на официальном сайте и вставьте ключ сессии.', 'user');
    openSignIn(api);
    return false;
  }

  function errorText(err) {
    return (err && err.message) ? err.message : 'Ошибка';
  }

  function openInfo(item, api) {
    if (!item) return;
    api.openModal({
      title: 'Information', icon: item.icon || 'info', narrow: true,
      render(body) {
        body.append(el('h3','', ''));
        body.querySelector('h3').textContent = item.label;
        body.append(el('p','muted',''));
        body.lastChild.textContent = item.sub || '';
        body.append(kv([
          ['Type', ['launchGame', 'launchSteam', 'launchLocalGame'].includes(item.action) ? 'Installed Game' : 'XMB Item'],
          ['Category', D.categories[api.state.cat].label],
          ['ID', item.id],
        ]));
      }
    });
  }

  async function chooseCustomBackground(api) {
    const I = window.XMBI18n || { t: (x)=>x };
    const B = global.XMBBridge;
    if (!B || typeof B.pickCustomBackground !== 'function') return false;
    const res = await B.pickCustomBackground();
    if (res && res.canceled) return false;
    if (!res || res.error || !res.dataUrl) {
      api.showToast(I.t('Custom Background'), (res && res.error) || I.t('Could not load the selected image.'), 'settings');
      return false;
    }
    api.setCustomBackground(res.dataUrl, true);
    if (B.saveCustomBackground) B.saveCustomBackground(res.dataUrl);
    return true;
  }

  function openSettings(api) {
    const s = api.state.settings;
    const I = window.XMBI18n || { t: (x)=>x };
    api.openModal({
      title: I.t('Settings'), icon: 'settings', wide: true,
      render(body, foot) {
        body.innerHTML = `
          <h4>${I.t('Language')}</h4><div class="option-list" id="langList"></div>
          <h4>${I.t('Theme')}</h4><div class="option-list" id="themeList"></div>
          <h4>${I.t('Custom background')}</h4><div class="option-list" id="bgList"></div>
          <div class="settings-hint" id="bgHint"></div>
          <h4>${I.t('Brightness')}</h4>
          <div class="range-row"><input type="range" id="brightRange" min="20" max="100" value="${Math.round(s.brightness*100)}"><output id="brightOut">${Math.round(s.brightness*100)}%</output></div>
          <h4>${I.t('System')}</h4><div class="option-list" id="sysToggles"></div>`;
        const ll = body.querySelector('#langList');
        if (I.languages) {
          I.languages.forEach(function(lng) {
            const row = el('div','option-row'+(I.current()===lng.code?' selected':''),`<span class="opt-label"></span><span class="tick">✓</span>`);
            row.querySelector('.opt-label').textContent = lng.name;
            row.addEventListener('click', function() {
              I.set(lng.code);
              body.querySelectorAll('#langList .option-row').forEach(function(r){ r.classList.remove('selected'); });
              row.classList.add('selected');
              api.Audio.confirm();
            });
            ll.appendChild(row);
          });
        }
        const tl = body.querySelector('#themeList');
        const bgl = body.querySelector('#bgList');
        const bgHint = body.querySelector('#bgHint');
        const customUrl = () => (global.XMBBridge && global.XMBBridge.getCustomBackground)
          ? (global.XMBBridge.getCustomBackground() || '') : (api.state.customBackgroundUrl || '');
        function selectThemeRow(id) {
          body.querySelectorAll('#themeList .option-row, #bgList .option-row').forEach(r => r.classList.remove('selected'));
          const row = tl.querySelector(`.option-row[data-theme-id="${id}"]`);
          if (row) row.classList.add('selected');
          const pick = bgl.querySelector('.option-row');
          if (pick) pick.classList.toggle('selected', id === 'custom');
        }
        function renderBg() {
          const url = customUrl();
          bgl.innerHTML = '';
          const pick = el('div','option-row'+(api.state.settings.theme==='custom'?' selected':''),
            `<span class="opt-label"></span><span class="tick">✓</span>`);
          pick.querySelector('.opt-label').textContent = I.t(url ? 'Custom image loaded' : 'Choose image…');
          pick.addEventListener('click', async () => {
            const ok = await chooseCustomBackground(api);
            if (ok) { api.Audio.confirm(); selectThemeRow('custom'); renderBg(); }
          });
          bgl.appendChild(pick);
          if (url) {
            const rem = el('div','option-row', `<span class="opt-label"></span>`);
            rem.querySelector('.opt-label').textContent = I.t('Remove custom background');
            rem.addEventListener('click', async () => {
              const B = global.XMBBridge;
              if (B && B.clearCustomBackground) await B.clearCustomBackground();
              api.setCustomBackground('', false);
              if (api.state.settings.theme === 'custom') api.setSetting('theme', 'original');
              selectThemeRow(api.state.settings.theme);
              renderBg();
              api.Audio.back();
            });
            bgl.appendChild(rem);
          }
          bgHint.innerHTML = '';
          bgHint.textContent = I.t('Wave, glow and sparkles stay on top of your image.');
          if (url) {
            const img = document.createElement('img');
            img.className = 'bg-preview';
            img.src = url;
            img.alt = I.t('Custom background');
            bgHint.appendChild(img);
          }
        }
        D.themes.forEach(t => {
          const row = el('div','option-row'+(s.theme===t.id?' selected':''),`
            <span class="swatch" style="background:linear-gradient(180deg,${t.top},${t.bottom})"></span>
            <span class="opt-label"></span><span class="tick">✓</span>`);
          row.dataset.themeId = t.id;
          row.querySelector('.opt-label').textContent = I.t(t.label) || t.label;
          row.addEventListener('click', async () => {
            if (t.custom && !customUrl()) {
              const ok = await chooseCustomBackground(api);
              if (!ok) return;
            } else if (t.custom) {
              api.setCustomBackground(customUrl(), true);
            } else {
              api.setSetting('theme', t.id);
            }
            selectThemeRow(t.id);
            renderBg();
            api.Audio.confirm();
          });
          tl.appendChild(row);
        });
        renderBg();
        const br = body.querySelector('#brightRange'), bo = body.querySelector('#brightOut');
        br.addEventListener('input', () => { const v=+br.value/100; bo.textContent=br.value+'%'; api.setSetting('brightness', v); });
        const toggles = body.querySelector('#sysToggles');
        [
          ['Sparkles', 'sparkles', s.sparkles],
          ['24-Hour Clock', 'time24', s.time24],
          ['Key Tone', 'keyTone', s.keyTone],
        ].forEach(([label, key, val]) => {
          const row = el('div','option-row'+(val?' selected':''), `<span class="opt-label"></span><span class="opt-value"></span><span class="tick">✓</span>`);
          row.querySelector('.opt-label').textContent = I.t(label);
          row.querySelector('.opt-value').textContent = val ? I.t('On') : I.t('Off');
          row.addEventListener('click', () => {
            const nv = !api.state.settings[key];
            api.setSetting(key, nv);
            row.classList.toggle('selected', nv);
            row.querySelector('.opt-value').textContent = nv ? I.t('On') : I.t('Off');
            api.Audio.move();
          });
          toggles.appendChild(row);
        });
        foot.append(el('button','ps-btn primary', I.t('Close')));
        foot.lastChild.addEventListener('click', () => { api.closeModal(); api.Audio.back(); });
      }
    });
  }

  function openThemeSettings(api) { openSettings(api); }

  function openSystemUpdate(api) {
    const I = window.XMBI18n || { t: (x) => x };

    api.openModal({
      title: I.t('System Update'), icon: 'update',
      render(body, foot) {
        body.innerHTML = `<div class="update-panel">
          <div class="update-summary">
            <span class="update-mark">${icon('update')}</span>
            <div class="update-summary-copy">
              <div class="update-state" id="updState"></div>
              <div class="update-current" id="updCurrent"></div>
            </div>
          </div>
          <div class="update-notes" id="updNotes" hidden></div>
          <div class="update-progress" id="updProgress" hidden>
            <div class="progress-track"><i id="updBar"></i></div>
            <div class="progress-label" id="updLbl"></div>
          </div>
          <p class="update-error" id="updError" hidden></p>
        </div>`;

        const stateEl = body.querySelector('#updState');
        const currentEl = body.querySelector('#updCurrent');
        const notesEl = body.querySelector('#updNotes');
        const progressEl = body.querySelector('#updProgress');
        const barEl = body.querySelector('#updBar');
        const labelEl = body.querySelector('#updLbl');
        const errorEl = body.querySelector('#updError');
        let info = null;
        let busy = false;
        const alive = () => body.isConnected;

        function setText(main, sub) {
          if (!alive()) return;
          stateEl.textContent = main || '';
          currentEl.textContent = sub || '';
        }
        function clearError() {
          if (!alive()) return;
          errorEl.hidden = true;
          errorEl.textContent = '';
        }
        function showError(message) {
          if (!alive()) return;
          errorEl.hidden = false;
          errorEl.textContent = message || 'Не удалось выполнить обновление.';
        }
        function close() {
          updateProgressSink = null;
          api.closeModal();
          api.Audio.back();
        }
        function footButton(label, primary, handler, disabled) {
          const button = el('button', 'ps-btn' + (primary ? ' primary' : ''), '');
          button.textContent = label;
          button.disabled = !!disabled;
          if (handler) button.addEventListener('click', handler);
          foot.appendChild(button);
          return button;
        }
        function renderFoot(mode) {
          foot.innerHTML = '';
          if (mode === 'checking') {
            footButton(I.t('Checking...'), false, null, true);
            footButton(I.t('Close'), false, close);
            return;
          }
          if (mode === 'downloading' || mode === 'installing') {
            footButton(I.t(mode === 'downloading' ? 'Downloading...' : 'Installing...'), true, null, true);
            return;
          }
          if (mode === 'available') {
            footButton(I.t('Download and install'), true, runUpdate);
            footButton(I.t('Later'), false, close);
            return;
          }
          if (mode === 'error') {
            footButton(I.t('Retry'), true, runCheck);
            footButton(I.t('Close'), false, close);
            return;
          }
          if (mode === 'installed') {
            footButton(I.t('Close'), true, close);
            return;
          }
          if (mode === 'current') {
            footButton(I.t('Check again'), true, runCheck);
            footButton(I.t('Close'), false, close);
            return;
          }
          footButton(I.t('Close'), true, close);
        }

        async function runCheck() {
          if (busy) return;
          if (!bridge || !global.XMBUpdates) {
            setText(I.t('Update unavailable'), 'Проверка обновлений доступна в десктопной версии.');
            showError(I.t('Update unavailable'));
            renderFoot('error');
            return;
          }
          busy = true;
          clearError();
          notesEl.hidden = true;
          progressEl.hidden = true;
          setText(I.t('Checking for updates...'), '');
          renderFoot('checking');
          try {
            info = await global.XMBUpdates.check({ notify: false });
            if (!alive()) return;
            if (!info) throw new Error(I.t('The update could not be checked.'));
            if (info.available) {
              setText(I.t('Update available') + ' ' + info.version,
                I.t('Current version') + ': ' + info.currentVersion);
              notesEl.textContent = info.notes || '';
              notesEl.hidden = !info.notes;
              renderFoot('available');
              api.Audio.confirm();
            } else {
              setText(I.t('Your system is up to date.'),
                I.t('Current version') + ': ' + info.currentVersion);
              renderFoot('current');
              api.Audio.confirm();
            }
          } catch (err) {
            if (!alive()) return;
            setText(I.t('The update could not be checked.'), '');
            showError(errorText(err));
            renderFoot('error');
            api.Audio.error();
          } finally {
            busy = false;
          }
        }

        async function runUpdate() {
          if (busy || !info || !info.available || !bridge) return;
          busy = true;
          clearError();
          progressEl.hidden = false;
          barEl.style.width = '0%';
          labelEl.textContent = I.t('Preparing update...');
          setText(I.t('Downloading update...'), I.t('Do not close PlayEmulator 3.'));
          renderFoot('downloading');
          try {
            const result = await bridge.downloadUpdate();
            if (!alive()) return;
            if (!result || !result.ok) throw new Error((result && result.error) || I.t('The update could not be downloaded.'));
            barEl.style.width = '100%';
            labelEl.textContent = I.t('Download complete.');
            setText(I.t('Installing update...'), I.t('The application will close to finish the update.'));
            renderFoot('installing');
            const installed = await bridge.installUpdate();
            if (!alive()) return;
            if (!installed || !installed.ok) throw new Error((installed && installed.error) || I.t('The update could not be installed.'));
            barEl.style.width = '100%';
            labelEl.textContent = I.t('The application will close to finish the update.');
            setText(I.t('Update installed.'), I.t('PlayEmulator 3 will restart automatically.'));
            renderFoot('installed');
            api.showToast(I.t('System Update'), I.t('Update installed.'), 'update');
            api.Audio.confirm();
          } catch (err) {
            if (!alive()) return;
            busy = false;
            progressEl.hidden = true;
            setText(I.t('The update could not be installed.'), '');
            showError(errorText(err));
            renderFoot('error');
            api.Audio.error();
          }
        }

        if (bridge && !updateProgressBound && typeof bridge.onUpdateProgress === 'function') {
          updateProgressBound = true;
          bridge.onUpdateProgress((payload) => {
            if (updateProgressSink) updateProgressSink(payload);
          });
        }
        updateProgressSink = (payload) => {
          if (!alive() || !payload) return;
          if (payload.phase === 'download') {
            progressEl.hidden = false;
            const pct = Math.max(0, Math.min(100, Number(payload.progress) || 0));
            barEl.style.width = pct.toFixed(1) + '%';
            const mb = payload.total
              ? ` · ${(payload.received / 1048576).toFixed(1)} / ${(payload.total / 1048576).toFixed(1)} МБ`
              : '';
            labelEl.textContent = I.t('Downloading update...') + ' ' + pct.toFixed(0) + '%' + mb;
          } else if (payload.phase === 'downloaded') {
            barEl.style.width = '100%';
            labelEl.textContent = I.t('Download complete.');
          } else if (payload.phase === 'installing') {
            progressEl.hidden = false;
            barEl.style.width = '100%';
            labelEl.textContent = I.t('The application will close to finish the update.');
          } else if (payload.phase === 'error') {
            showError(payload.error || I.t('The update could not be downloaded.'));
          }
        };

        runCheck();
      }
    });
  }

  function openDateTime(api) {
    api.openModal({
      title: 'Date and Time Settings', icon: 'clock', narrow: true,
      render(body, foot) {
        const s = api.state.settings;
        body.innerHTML = `<h4>Clock Format</h4><div class="option-list" id="tf"></div>
          <p class="muted" style="margin-top:18px">Current time: <strong id="dtCur"></strong></p>`;
        const tf = body.querySelector('#tf');
        [['24-hour','24-Hour',true],['12-hour','12-Hour',false]].forEach(([id,label,val])=>{
          const row = el('div','option-row'+(s.time24===val?' selected':''),`<span class="opt-label"></span><span class="tick">✓</span>`);
          row.querySelector('.opt-label').textContent = label;
          row.addEventListener('click',()=>{ api.setSetting('time24',val); tf.querySelectorAll('.option-row').forEach(r=>r.classList.remove('selected')); row.classList.add('selected'); api.Audio.move(); body.querySelector('#dtCur').textContent=api.fmtClock(); });
          tf.appendChild(row);
        });
        body.querySelector('#dtCur').textContent = api.fmtClock();
        foot.append(el('button','ps-btn primary','OK'));
        foot.lastChild.onclick = () => { api.closeModal(); api.Audio.confirm(); };
      }
    });
  }

  function openDisplay(api) {
    api.openModal({
      title: 'Display Settings', icon: 'display', narrow: true,
      render(body, foot) {
        body.innerHTML = `<h4>HUD Resolution Simulation</h4><div class="option-list" id="hudList"></div>
          <p class="muted" style="margin-top:16px">Simulates UI density for 1080p / 1440p / 4K displays.</p>`;
        const hl = body.querySelector('#hudList');
        [[1080,'1080p (Full HD)'],[1440,'1440p (QHD)'],[2160,'4K (2160p)']].forEach(([v,label])=>{
          const row = el('div','option-row'+(api.state.settings.hud===v?' selected':''),`<span class="opt-label"></span><span class="tick">✓</span>`);
          row.querySelector('.opt-label').textContent = label;
          row.addEventListener('click',()=>{ api.setSetting('hud',v); hl.querySelectorAll('.option-row').forEach(r=>r.classList.remove('selected')); row.classList.add('selected'); api.Audio.move(); });
          hl.appendChild(row);
        });
        foot.append(el('button','ps-btn primary','OK'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.confirm(); };
      }
    });
  }

  function openSound(api) {
    api.openModal({
      title: 'Sound Settings', icon: 'sound', narrow: true,
      render(body, foot) {
        const on = api.state.settings.keyTone;
        body.innerHTML = `<h4>Key Tone</h4><div class="option-list" id="kt"></div>`;
        const kt = body.querySelector('#kt');
        [['On',true],['Off',false]].forEach(([label,val])=>{
          const row=el('div','option-row'+(on===val?' selected':''),`<span class="opt-label"></span><span class="tick">✓</span>`);
          row.querySelector('.opt-label').textContent=label;
          row.addEventListener('click',()=>{ api.setSetting('keyTone',val); kt.querySelectorAll('.option-row').forEach(r=>r.classList.remove('selected')); row.classList.add('selected'); if(val) api.Audio.move(); });
          kt.appendChild(row);
        });
        foot.append(el('button','ps-btn primary','OK'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.confirm(); };
      }
    });
  }

  function openNetworkSettings(api) {
    api.openModal({
      title: 'Network Settings', icon: 'globe', narrow: true,
      render(body, foot) {
        body.innerHTML = `<p>Testing internet connection...</p><div class="progress-track"><i id="netBar"></i></div><div class="progress-label" id="netLbl">Obtaining IP address...</div><div id="netRes" style="margin-top:14px;display:none"></div>`;
        const bar=body.querySelector('#netBar'), lbl=body.querySelector('#netLbl'), res=body.querySelector('#netRes');
        const steps = ['Obtaining IP address...','Connecting to internet...','Testing NAT type...','Checking download speed...','Checking upload speed...','Connection test complete.'];
        let i=0;
        const iv = setInterval(()=>{
          i++; bar.style.width=Math.min(100,i/steps.length*100)+'%';
          lbl.textContent=steps[Math.min(i,steps.length-1)];
          if(i>=steps.length){ clearInterval(iv); res.style.display='block'; res.append(kv([['NAT Type',D.system.nat],['IP Address',D.system.ip],['Download',D.system.download],['Upload',D.system.upload]])); }
        }, 550);
        foot.append(el('button','ps-btn primary','OK'));
        foot.lastChild.onclick=()=>{ clearInterval(iv); api.closeModal(); api.Audio.confirm(); };
      }
    });
  }

  function openSystemInfo(api) {
    api.openModal({
      title: 'System Information', icon: 'info',
      render(body, foot) {
        body.append(kv([
          ['System Software', `Version ${D.system.version}`],
          ['IP Address', D.system.ip],
          ['MAC Address', D.system.mac],
          ['Subnet Mask', D.system.subnet],
          ['Default Gateway', D.system.gateway],
          ['DNS', D.system.dns],
          ['NAT Type', D.system.nat],
          ['Free Space', `${D.system.free} / ${D.system.total}`],
        ]));
        foot.append(el('button','ps-btn primary','OK'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.confirm(); };
      }
    });
  }

  function openPhotoGallery(api) {
    api.openModal({
      title: 'Photo Gallery', icon: 'gallery', wide: true,
      render(body, foot) {
        const grid = el('div','gallery-grid');
        D.gallery.forEach((p, idx) => {
          const cell = el('div','gallery-cell');
          cell.innerHTML = `<svg viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="pg${idx}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${p.a}"/><stop offset="100%" stop-color="${p.b}"/></linearGradient></defs><rect width="160" height="120" fill="url(#pg${idx})"/><circle cx="${40+idx*3%60}" cy="${35+idx*5%30}" r="${24+idx%12}" fill="${p.c}" opacity=".18"/><path d="M0 95 L45 60 L75 82 L105 52 L160 95 V120 H0Z" fill="rgba(0,0,0,.22)"/></svg><span></span>`;
          cell.querySelector('span').textContent = p.name;
          cell.addEventListener('click', () => openPhotoZoom(p, idx, api));
          grid.appendChild(cell);
        });
        body.append(grid);
        foot.append(el('button','ps-btn primary','Close'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.back(); };
      }
    });
  }
  function openPhotoZoom(p, idx, api) {
    api.openModal({
      title: p.name, icon: 'photo', wide: true,
      render(body, foot) {
        body.innerHTML = `<div class="zoom-stage"><svg viewBox="0 0 1600 1200" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="pz" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${p.a}"/><stop offset="100%" stop-color="${p.b}"/></linearGradient></defs><rect width="1600" height="1200" fill="url(#pz)"/><circle cx="520" cy="360" r="260" fill="${p.c}" opacity=".14"/><circle cx="1180" cy="760" r="340" fill="#ffffff" opacity=".06"/><path d="M0 920 L420 560 L760 780 L1080 480 L1600 920 V1200 H0Z" fill="rgba(0,0,0,.2)"/></svg></div><p class="muted" style="margin-top:10px">${p.date}</p>`;
        foot.append(el('button','ps-btn primary','Close'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.back(); };
      }
    });
  }

  /* ---------- Music / mini player ---------- */
  function updatePlayer(api) {
    const p = api.dom.player;
    const ms = api.Audio.musicState();
    if (!ms.playing) { p.classList.remove('visible'); p.innerHTML=''; return; }
    p.classList.add('visible');
    const t = ms.track;
    p.innerHTML = `<div class="mp-row"><div class="mp-orb"></div><div class="mp-title"><strong></strong><small></small></div>
      <button class="mp-btn" id="mpPrev" title="Previous">${icon('prev')}</button>
      <button class="mp-btn" id="mpToggle" title="Pause/Play">${icon('pause')}</button>
      <button class="mp-btn" id="mpNext" title="Next">${icon('next')}</button></div>
      <div class="mp-bar"><i id="mpBar" style="width:35%"></i></div>`;
    p.querySelector('.mp-title strong').textContent = t ? t.name : 'Track';
    p.querySelector('.mp-title small').textContent = t ? t.artist : '';
    p.querySelector('#mpPrev').onclick = () => { prevTrack(api); };
    p.querySelector('#mpToggle').onclick = () => { toggleMusic(api); };
    p.querySelector('#mpNext').onclick = () => { nextTrack(api); };
  }

  function playTrack(index, api) {
    const ok = api.Audio.startMusic(index);
    if (!ok) { api.showToast('Music', 'Audio unavailable (click to unlock).', 'music'); return; }
    api.state.music.playing = true;
    api.state.music.index = index % D.tracks.length;
    updatePlayer(api);
    const t = D.tracks[api.state.music.index];
    api.showToast('Now Playing', `${t.name} — ${t.artist}`, 'music');
  }
  function stopMusic(api) { api.Audio.stopMusic(); api.state.music.playing = false; updatePlayer(api); }
  function toggleMusic(api) {
    if (api.state.music.playing) { stopMusic(api); api.Audio.back(); }
    else { playTrack(api.state.music.index || 0, api); }
  }
  function nextTrack(api) { playTrack((api.state.music.index + 1) % D.tracks.length, api); }
  function prevTrack(api) { playTrack((api.state.music.index - 1 + D.tracks.length) % D.tracks.length, api); }

  function openSynthTracks(api) {
    api.openModal({
      title: 'Sample Synth Tracks', icon: 'synth',
      render(body, foot) {
        body.innerHTML = `<p class="muted">Procedurally generated ambient loops using Web Audio API.</p><div class="option-list" id="trkList"></div>`;
        const tl = body.querySelector('#trkList');
        D.tracks.forEach((t,i) => {
          const row = el('div','list-row');
          row.innerHTML = `<span class="row-icon">${icon('music')}</span><div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div><div class="row-side"></div>`;
          row.querySelector('.row-title').textContent = t.name;
          row.querySelector('.row-sub').textContent = t.artist;
          row.querySelector('.row-side').textContent = t.bpm + ' BPM';
          row.addEventListener('click', () => { playTrack(i, api); api.Audio.confirm(); });
          tl.appendChild(row);
        });
        const stop = el('button','ps-btn danger','Stop Music');
        stop.onclick = () => { stopMusic(api); api.Audio.back(); };
        foot.append(stop);
        const close = el('button','ps-btn primary','Close');
        close.onclick = () => { api.closeModal(); api.Audio.back(); };
        foot.append(close);
      }
    });
  }

  function openChannelOne(api) {
    if (!bridge || !bridge.openChannelOne) {
      api.showToast('Channel One broadcast unavailable', 'Official live broadcast is available in the desktop version of PlayEmulator 3.', 'channelOne');
      return;
    }
    api.Audio.confirm();
    Promise.resolve(bridge.openChannelOne()).then(result => {
      if (!result || !result.ok) {
        api.showToast('Channel One broadcast unavailable',
          (result && result.error) || 'Could not load 1tv.ru. Check your internet connection or open the live stream on the official website.',
          'channelOne');
        return;
      }
      api.openModal({
        title: 'Channel One Live', icon: 'channelOne', className: 'channel-one-modal', noFoot: true,
        onClose: () => { if (bridge && bridge.closeChannelOne) bridge.closeChannelOne(); },
        render(body) {
          body.innerHTML = `<div class="channel-one-bar">
            <span class="co-logo">${icon('channelOne','xmb-svg co-logo-svg')}</span>
            <span class="co-title" data-i18n="Channel One Live"></span>
            <span class="co-live"><i></i><span data-i18n="Live on 1tv.ru"></span></span>
            <span class="co-note" data-i18n="Official broadcast of 1tv.ru. PlayEmulator 3 does not host or rebroadcast the TV signal."></span>
            <button class="ps-btn co-external" type="button" data-i18n="Open on 1tv.ru"></button>
            <button class="ps-btn primary co-back" type="button" data-i18n="Back to XMB"></button>
          </div>`;
          if (global.XMBI18n) global.XMBI18n.apply(body);
          body.querySelector('.co-external').onclick = () => {
            if (bridge && bridge.openExternal) bridge.openExternal('https://www.1tv.ru/live');
          };
          body.querySelector('.co-back').onclick = () => { api.closeModal(); api.Audio.back(); };
        }
      });
    }).catch(err => {
      api.showToast('Channel One broadcast unavailable', errorText(err), 'channelOne');
    });
  }

  function openBrowser(api) {
    api.openModal({
      title: 'Internet Browser', icon: 'browser', wide: true,
      render(body, foot) {
        body.innerHTML = `<div class="browser-frame"><div class="browser-bar">
          <button class="ps-btn icon" id="brBack" title="Back">${icon('back')}</button>
          <button class="ps-btn icon" id="brFwd" title="Forward">${icon('arrowRight')}</button>
          <input class="ps-input" id="brUrl" value="https://www.store.steampowered.com/">
          <button class="ps-btn primary" id="brGo">Go</button></div>
          <div class="browser-view" id="brView"></div></div>`;
        const view = body.querySelector('#brView'), url = body.querySelector('#brUrl');
        const pages = {
          home: `<h3>PlayEmulator 3</h3><p class="muted">Welcome to the XMB Internet Browser simulation.</p>
            <p>This is a safe, offline mock browser running inside the PlayEmulator 3 XMB replica. External navigation is simulated.</p>
            <h4>Quick Links</h4>
            <p><a href="#" data-page="psn">PlayEmulator 3 Network</a> · <a href="#" data-page="manual">System Manual</a> · <a href="#" data-page="news">What's New</a></p>`,
          psn: `<h3>PlayEmulator 3 Network</h3><p>Connect with friends and share your friend code.</p><p class="muted" id="brAccount"></p>`,
          manual: `<h3>Online Instruction Manual</h3><p>Learn how to use your PlayEmulator 3 system, XMB navigation, media features, and network settings.</p>`,
          news: `<h3>What's New</h3><ul><li>Accounts and friend codes are now live.</li><li>Only installed Steam and local games are listed.</li><li>Simulated demo games have been removed.</li></ul>`,
        };
        function load(name) {
          view.innerHTML = pages[name] || `<h3>${name}</h3><p class="muted">Simulated page. No external network request was made.</p>`;
          const accountLine = view.querySelector('#brAccount');
          if (accountLine) {
            const accountUser = global.XMBAccount && global.XMBAccount.user;
            accountLine.textContent = accountUser
              ? `You are signed in as ${accountUser.displayName} (@${accountUser.username}).`
              : 'You are not signed in.';
          }
          view.querySelectorAll('[data-page]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); url.value = 'ps3://'+a.dataset.page; load(a.dataset.page); }));
        }
        load('home');
        body.querySelector('#brGo').onclick = () => { api.Audio.confirm(); const v=url.value.toLowerCase(); if(v.includes('psn')) load('psn'); else if(v.includes('manual')) load('manual'); else if(v.includes('news')) load('news'); else load('home'); };
        body.querySelector('#brBack').onclick = () => { api.Audio.back(); load('home'); url.value='https://www.store.steampowered.com/'; };
        body.querySelector('#brFwd').onclick = () => { api.Audio.move(); };
        foot.append(el('button','ps-btn primary','Close'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.back(); };
      }
    });
  }

  function openSavedData(api) {
    api.openModal({
      title: 'Saved Data Utility (PlayEmulator 3)', icon: 'saveData', wide: true,
      render(body, foot) {
        if (!D.saves.length) {
          const empty = el('p','muted','');
          empty.textContent = 'Нет сохранённых данных.';
          body.append(empty);
        }
        D.saves.forEach(s => {
          const row = el('div','list-row');
          row.innerHTML = `<span class="row-icon">${icon('saveData')}</span><div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div><div class="row-side"></div>`;
          row.querySelector('.row-title').textContent = s.name;
          row.querySelector('.row-sub').textContent = s.detail;
          row.querySelector('.row-side').textContent = s.size;
          row.addEventListener('click', () => api.showToast('Saved Data', `${s.name} — ${s.date}`, 'saveData'));
          body.appendChild(row);
        });
        foot.append(el('button','ps-btn primary','Close'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.back(); };
      }
    });
  }

  function openTrophies(api) {
    const I = window.XMBI18n || { t: x => x };
    const tr = (key, vars) => {
      let text = I.t(key);
      if (vars) Object.keys(vars).forEach(k => { text = text.split('{' + k + '}').join(String(vars[k])); });
      return text;
    };
    const B = global.XMBBridge;
    const supported = !!(B && typeof B.getSteamAchievementsConfig === 'function' &&
      typeof B.connectSteamAchievements === 'function' &&
      typeof B.refreshSteamAchievements === 'function');

    api.openModal({
      title: I.t('Trophy Collection'), icon: 'trophy', wide: true,
      render(body, foot) {
        let config = null;
        let data = null;
        let error = '';
        let busy = false;
        let selected = 0;
        let showLocked = true;

        function setButton(btn, label, disabled) {
          btn.textContent = label;
          btn.disabled = !!disabled;
        }

        function renderFoot() {
          foot.innerHTML = '';
          if (supported && config && config.connected) {
            const refresh = el('button', 'ps-btn', '');
            setButton(refresh, I.t('Refresh'), busy);
            refresh.onclick = () => loadData(true);
            const toggle = el('button', 'ps-btn', '');
            setButton(toggle, I.t(showLocked ? 'Hide locked' : 'Show locked'), busy);
            toggle.onclick = () => { showLocked = !showLocked; api.Audio.move(); render(); };
            const disconnect = el('button', 'ps-btn danger', '');
            setButton(disconnect, I.t('Disconnect'), busy);
            disconnect.onclick = disconnectSteam;
            foot.append(refresh, toggle, disconnect);
          }
          const close = el('button', 'ps-btn primary', I.t('Close'));
          close.onclick = () => { api.closeModal(); api.Audio.back(); };
          foot.append(close);
        }

        function renderError() {
          if (!error) return;
          const note = el('p', 'muted achievement-error', '');
          note.textContent = error;
          body.append(note);
        }

        function inputRow(labelText, type, placeholder, value) {
          const label = el('label', '', '');
          label.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.className = 'ps-input';
          input.type = type;
          input.autocomplete = 'off';
          input.spellcheck = false;
          input.placeholder = placeholder;
          input.value = value || '';
          label.appendChild(input);
          return { label, input };
        }

        function renderConnect() {
          const intro = el('p', 'muted', '');
          intro.textContent = I.t('Make your Steam profile public');
          body.append(intro);
          const form = el('div', 'steam-connect-form');
          const id = inputRow(I.t('SteamID64 or vanity URL'), 'text', '76561198...',
            config && config.steamId ? config.steamId : '');
          const key = inputRow(I.t('Steam Web API key'), 'password', '32-character key', '');
          form.append(id.label, key.label);
          if (config && config.connected && config.maskedKey) {
            const saved = el('p', 'muted', '');
            saved.textContent = tr('API key', { key: config.maskedKey });
            form.append(saved);
          }
          const keyLink = el('button', 'ps-btn steam-key-link', I.t('Get your Steam Web API key'));
          keyLink.type = 'button';
          keyLink.onclick = () => { if (B.openSteamApiKeyPage) B.openSteamApiKeyPage(); };
          form.append(keyLink);
          const privacy = el('p', 'muted', '');
          privacy.textContent = I.t('Steam credentials privacy');
          form.append(privacy);
          const submit = el('button', 'ps-btn primary', '');
          setButton(submit, I.t(busy ? 'Connecting...' : 'Connect'), busy);
          submit.type = 'button';
          submit.onclick = () => connectSteam(id.input.value, key.input.value);
          key.input.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); connectSteam(id.input.value, key.input.value); }
          });
          form.append(submit);
          body.append(form);
        }

        function renderData() {
          const totals = data.totals || { total: 0, unlocked: 0 };
          const percent = totals.total ? Math.round(totals.unlocked / totals.total * 100) : 0;
          const hero = el('div', 'trophy-hero', `
            <div class="trophy-level"></div>
            <div class="th-main"><div class="th-name"></div><div class="th-sub"></div><div class="th-meta"></div></div>`);
          hero.querySelector('.trophy-level').textContent = percent + '%';
          hero.querySelector('.th-name').textContent = I.t('Steam achievements');
          hero.querySelector('.th-sub').textContent = tr('achievements unlocked', totals) +
            ' · ' + tr('Unlock rate', { percent });
          const updated = data.updatedAt ? new Date(data.updatedAt).toLocaleString() : '';
          hero.querySelector('.th-meta').textContent = tr('Connected as', { id: data.steamId }) +
            (updated ? ' · ' + tr('Last updated', { date: updated }) : '') +
            (data.source === 'cache' ? ' · ' + I.t('Cached data') : '');
          body.append(hero);
          if (data.warning) {
            const warn = el('p', 'muted achievement-note', '');
            warn.textContent = data.warning;
            body.append(warn);
          }
          const games = data.games || [];
          if (!games.length) {
            const empty = el('p', 'muted', '');
            empty.textContent = I.t('No games with achievements');
            body.append(empty);
            return;
          }
          if (selected >= games.length) selected = 0;
          const tabs = el('div', 'trophy-tabs');
          games.forEach((g, i) => {
            const b = el('button', 'trophy-tab' + (i === selected ? ' active' : ''));
            b.type = 'button';
            b.textContent = g.name + ' · ' + g.unlocked + '/' + g.total;
            b.onclick = () => { selected = i; api.Audio.move(); render(); };
            tabs.appendChild(b);
          });
          body.append(tabs);
          const game = games[selected];
          const grid = el('div', 'trophy-grid');
          const all = Array.isArray(game.achievements) ? game.achievements : [];
          const list = showLocked ? all : all.filter(a => a.achieved);
          if (!list.length) {
            const empty = el('p', 'muted', '');
            empty.textContent = I.t('No achievements in this game');
            body.append(empty);
            return;
          }
          list.forEach(a => {
            const card = el('div', 'trophy-card' + (a.achieved ? '' : ' locked'));
            const imgSrc = a.achieved ? (a.icon || a.iconGray) : a.iconGray;
            const iconHtml = imgSrc
              ? `<img class="trophy-icon" src="${imgSrc.replace(/"/g, '&quot;')}" alt="">`
              : icon('trophy');
            card.innerHTML = `${iconHtml}<div class="tc-copy"><div class="tc-name"></div><div class="tc-desc"></div><div class="tc-time"></div></div>`;
            card.querySelector('.tc-name').textContent = a.hidden && !a.achieved ? I.t('Hidden achievement') : a.displayName;
            card.querySelector('.tc-desc').textContent = a.hidden && !a.achieved
              ? I.t('Locked')
              : (a.description || I.t('Steam achievements'));
            card.querySelector('.tc-time').textContent = a.achieved && a.unlockTime
              ? tr('Unlocked on', { date: new Date(a.unlockTime * 1000).toLocaleDateString() })
              : I.t('Locked');
            grid.appendChild(card);
          });
          body.append(grid);
        }

        function render() {
          body.innerHTML = '';
          if (!supported) {
            body.append(el('p', 'muted', I.t('Steam achievements require the desktop version')));
            body.append(el('p', 'muted', I.t('Make your Steam profile public')));
          } else if (busy) {
            body.append(el('p', 'muted', I.t('Loading achievements...')));
          } else {
            if (config && config.connected && data) renderData();
            else renderConnect();
            renderError();
          }
          renderFoot();
        }

        async function connectSteam(steamId, apiKey) {
          if (!supported || busy) return;
          error = '';
          busy = true;
          render();
          try {
            const res = await B.connectSteamAchievements({ steamId, apiKey });
            if (!body.isConnected) return;
            if (res && res.ok) {
              data = res.data;
              config = await B.getSteamAchievementsConfig();
              selected = 0;
              api.Audio.confirm();
            } else {
              error = (res && res.error) || errorText(null);
            }
          } catch (e) {
            error = errorText(e);
          } finally {
            busy = false;
            if (body.isConnected) render();
          }
        }

        async function loadData(force) {
          if (!supported || busy) return;
          error = '';
          busy = true;
          render();
          try {
            const res = await B.refreshSteamAchievements(!!force);
            if (!body.isConnected) return;
            if (res && res.ok) {
              data = res.data;
              config = await B.getSteamAchievementsConfig();
              selected = 0;
              api.Audio.confirm();
            } else {
              error = (res && res.error) || errorText(null);
            }
          } catch (e) {
            error = errorText(e);
          } finally {
            busy = false;
            if (body.isConnected) render();
          }
        }

        async function disconnectSteam() {
          if (!supported || busy) return;
          error = '';
          busy = true;
          render();
          try {
            await B.disconnectSteamAchievements();
            data = null;
            config = { connected: false, steamId: '', maskedKey: '' };
            selected = 0;
            api.Audio.back();
          } catch (e) {
            error = errorText(e);
          } finally {
            busy = false;
            if (body.isConnected) render();
          }
        }

        (async () => {
          if (!supported) { render(); return; }
          try {
            config = await B.getSteamAchievementsConfig();
            if (config && config.connected) {
              busy = true;
              render();
              const res = await B.refreshSteamAchievements(false);
              if (!body.isConnected) return;
              if (res && res.ok) data = res.data;
              else error = (res && res.error) || errorText(null);
              busy = false;
            }
          } catch (e) {
            error = errorText(e);
            busy = false;
          }
          if (body.isConnected) render();
        })();
      }
    });
  }

  function openWhatsNew(api) {
    api.openModal({
      title: "What's New", icon: 'news',
      render(body, foot) {
        const info = global.XMBUpdates && global.XMBUpdates.getLatest();
        const current = (info && info.currentVersion) || '';
        body.innerHTML = `<div class="list-row"><span class="row-icon">${icon('update')}</span><div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div></div>
          <div class="list-row"><span class="row-icon">${icon('friends')}</span><div class="row-main"><div class="row-title">Friend Codes</div><div class="row-sub">Add friends with a 10-character code instead of a username.</div></div></div>
          <div class="list-row"><span class="row-icon">${icon('gamepad')}</span><div class="row-main"><div class="row-title">Real Game Library</div><div class="row-sub">Only installed Steam games and games you add yourself are shown.</div></div></div>`;
        const titleEl = body.querySelector('.row-title');
        const subEl = body.querySelector('.row-sub');
        titleEl.textContent = current ? `PlayEmulator 3 ${current}` : 'PlayEmulator 3';
        subEl.textContent = info && info.available
          ? `Update ${info.version} is available in System Update.`
          : 'Use System Update to check for the latest version.';

        const updateBtn = el('button', 'ps-btn', 'System Update');
        updateBtn.onclick = () => {
          api.Audio.confirm();
          if (global.XMBApps && typeof global.XMBApps.openSystemUpdate === 'function') {
            global.XMBApps.openSystemUpdate(api);
          }
        };
        const close = el('button','ps-btn primary','Close');
        close.onclick=()=>{ api.closeModal(); api.Audio.back(); };
        foot.append(updateBtn, close);

        if (global.electronXMB && typeof global.electronXMB.getInfo === 'function' && !current) {
          Promise.resolve(global.electronXMB.getInfo()).then(res => {
            if (!body.isConnected || !res || !res.version) return;
            titleEl.textContent = `PlayEmulator 3 ${res.version}`;
          }).catch(() => {});
        }
      }
    });
  }

  function openMessages(api) {
    if (!accountReady(api)) return;
    api.openModal({
      title: 'Message Box', icon: 'message', wide: true,
      render(body, foot) {
        const status = el('p', 'muted', 'Загрузка...');
        const list = el('div', '', '');
        body.append(status, list);

        async function load() {
          try {
            const threads = await global.XMBAccount.chatThreads();
            if (!body.isConnected) return;
            status.remove();
            list.innerHTML = '';
            if (!threads.length) {
              const empty = el('p', 'muted', 'Пока нет друзей для чата. Добавьте друга по коду, чтобы начать переписку.');
              list.appendChild(empty);
              return;
            }
            threads.forEach(t => {
              const f = t.friend || {};
              const row = el('button', 'list-row');
              row.type = 'button';
              row.style.width = '100%';
              row.style.textAlign = 'left';
              row.style.cursor = 'pointer';
              const preview = t.lastMessage ? String(t.lastMessage.body || '').replace(/\s+/g, ' ').slice(0, 60) : 'Нет сообщений';
              const when = t.lastMessage && t.lastMessage.createdAt ? new Date(t.lastMessage.createdAt).toLocaleString() : '';
              const unread = t.unread ? ' • ' + t.unread + ' new' : '';
              row.innerHTML = `<span class="row-icon">${icon('message')}</span><div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div><div class="row-side"></div>`;
              const title = row.querySelector('.row-title');
              title.textContent = f.displayName || 'Friend';
              appendVerified(title, f);
              row.querySelector('.row-sub').textContent = preview;
              row.querySelector('.row-side').textContent = (when + unread).trim();
              row.onclick = () => { api.Audio.confirm(); openChat(f, api); };
              list.appendChild(row);
            });
          } catch (err) {
            if (!body.isConnected) return;
            status.textContent = errorText(err);
          }
        }

        load();
        const refresh = el('button', 'ps-btn', 'Refresh');
        refresh.onclick = () => { api.Audio.move(); status.textContent = 'Загрузка...'; if (!status.isConnected) body.insertBefore(status, list); load(); };
        const close = el('button', 'ps-btn primary', 'Close');
        close.onclick = () => { api.closeModal(); api.Audio.back(); };
        foot.append(refresh, close);
      }
    });
  }

  function openFriends(api) {
    if (!accountReady(api)) return;
    api.openModal({
      title: 'My Friends', icon: 'friends', wide: true,
      render(body, foot) {
        const hint = el('p', 'muted', 'Загрузка...');
        body.append(hint);
        global.XMBAccount.friends().then(list => {
          if (!body.isConnected) return;
          hint.remove();
          if (!list.length) {
            const empty = el('p', 'muted', 'У вас пока нет друзей. Добавьте друга по 10-символьному коду.');
            body.append(empty);
          }
          list.forEach(f => {
            const row = el('div', 'list-row');
            row.style.cursor = 'pointer';
            row.innerHTML = `<span class="row-icon">${icon('user')}</span><div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div><div class="row-side"></div>`;
            const title = row.querySelector('.row-title');
            title.textContent = f.displayName;
            appendVerified(title, f);
            row.querySelector('.row-sub').textContent = '@' + (f.username || f.email || 'friend') + ' • нажмите, чтобы открыть чат';
            row.querySelector('.row-side').textContent = f.friendCode;
            row.onclick = () => { api.Audio.confirm(); openChat(f, api); };
            body.appendChild(row);
          });
        }).catch(err => {
          if (!body.isConnected) return;
          hint.textContent = errorText(err);
        });
        foot.append(el('button', 'ps-btn primary', 'Close'));
        foot.lastChild.onclick = () => { api.closeModal(); api.Audio.back(); };
      }
    });
  }

  function openChat(f, api) {
    if (!accountReady(api)) return;
    api.openModal({
      title: f.displayName || f.name || 'Chat', icon: 'message', wide: true,
      render(body, foot) {
        body.innerHTML = `<div class="chat-friend"><span style="width:52px;height:52px;display:grid;place-items:center">${icon('user')}</span><div><div class="cf-name"></div><div class="cf-status"></div></div><div class="cf-level"></div></div>
          <div class="msg-thread" id="chatThread"></div>
          <p class="muted" id="chatStatus" style="margin-top:8px"></p>
          <div style="display:flex;gap:8px;margin-top:12px"><input class="ps-input" id="chatIn" placeholder="Type a message..." maxlength="1000"><button class="ps-btn primary" id="chatSend">Send</button></div>`;
        const cfName = body.querySelector('.cf-name');
        cfName.textContent = f.displayName || f.name || 'Friend';
        appendVerified(cfName, f);
        body.querySelector('.cf-status').textContent = '@' + (f.username || f.email || 'friend') + ' • чат только между друзьями';
        body.querySelector('.cf-level').textContent = f.friendCode || '';
        const thread = body.querySelector('#chatThread');
        const status = body.querySelector('#chatStatus');
        const inp = body.querySelector('#chatIn');
        const sendBtn = body.querySelector('#chatSend');
        let lastRenderKey = '';

        function renderMessages(items) {
          const key = JSON.stringify((items || []).map(m => [m.id, m.readAt]));
          if (key === lastRenderKey) return;
          lastRenderKey = key;
          const wasNearBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40;
          thread.innerHTML = '';
          if (!items || !items.length) {
            const empty = el('p', 'muted', 'Сообщений пока нет. Напишите первым.');
            thread.appendChild(empty);
            return;
          }
          items.forEach(m => {
            const b = el('div', 'msg-bubble' + (m.mine ? ' me' : ''));
            b.style.whiteSpace = 'pre-wrap';
            b.style.wordBreak = 'break-word';
            b.textContent = String(m.body || '');
            b.title = m.createdAt ? new Date(m.createdAt).toLocaleString() : '';
            thread.appendChild(b);
          });
          if (wasNearBottom) thread.scrollTop = thread.scrollHeight;
        }

        async function load(silent) {
          if (!thread.isConnected) return;
          try {
            if (!silent) status.textContent = 'Загрузка...';
            const items = await global.XMBAccount.chatMessages(f.id, 100);
            if (!thread.isConnected) return;
            renderMessages(items);
            status.textContent = '';
          } catch (err) {
            if (!thread.isConnected) return;
            status.textContent = errorText(err);
          }
        }

        async function send() {
          const v = inp.value.trim();
          if (!v) return;
          sendBtn.disabled = true;
          try {
            await global.XMBAccount.sendChatMessage(f.id, v);
            inp.value = '';
            api.Audio.confirm();
            await load(true);
            thread.scrollTop = thread.scrollHeight;
          } catch (err) {
            api.Audio.error();
            status.textContent = errorText(err);
          } finally {
            sendBtn.disabled = false;
            if (thread.isConnected) inp.focus();
          }
        }

        sendBtn.onclick = send;
        inp.addEventListener('keydown', e => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
        });

        load(false);
        const timer = setInterval(() => {
          if (!thread.isConnected) { clearInterval(timer); return; }
          load(true);
        }, 4000);

        const callBtn = el('button', 'ps-btn', 'Call');
        callBtn.onclick = async () => {
          if (!global.XMBCalls) { status.textContent = 'Звонки недоступны в этой сборке.'; return; }
          callBtn.disabled = true;
          status.textContent = 'Соединение...';
          try {
            await global.XMBCalls.start(f);
            status.textContent = '';
          } catch (err) {
            status.textContent = errorText(err);
            api.Audio.error();
          } finally {
            callBtn.disabled = false;
          }
        };

        const close = el('button', 'ps-btn primary', 'Close');
        close.onclick = () => { clearInterval(timer); api.closeModal(); api.Audio.back(); };
        foot.append(callBtn, close);
        setTimeout(() => { if (inp.isConnected) inp.focus(); }, 50);
      }
    });
  }

  function siteUrl(value, anchor) {
    let base = String(value || (global.XMBAccount && global.XMBAccount.serverUrl) || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(base)) base = 'http://' + base;
    return base + '/' + (anchor || '');
  }

  function openOfficialSite(api, anchor, serverValue) {
    const url = siteUrl(serverValue, anchor);
    if (bridge && typeof bridge.openExternal === 'function') {
      bridge.openExternal(url);
      api.showToast('Official Site', 'Открываю официальный сайт PlayEmulator 3.', 'globe');
    } else {
      api.showToast('Official Site', url, 'globe');
    }
  }

  function openSignIn(api, openRegister) {
    api.openModal({
      title: 'Sign In with Official Site Key', icon: 'signIn', wide: true,
      render(body, foot) {
        body.innerHTML = `<div class="site-signin-head">
            <span class="site-signin-mark">PE3</span>
            <div><strong>Аккаунт создаётся только на официальном сайте.</strong>
            <p class="muted" id="siteStatus">Проверяю сервер аккаунтов…</p></div>
          </div>
          <p><strong>1.</strong> Откройте официальный сайт и зарегистрируйтесь или восстановите ключ.</p>
          <div class="site-signin-actions">
            <button class="ps-btn primary" id="siteOpen">Open Official Site</button>
            <button class="ps-btn" id="siteRegister">Create Account</button>
          </div>
          <p><strong>2.</strong> Скопируйте ключ сессии с сайта и вставьте его здесь:</p>
          <label>Session key<textarea class="ps-input site-key" id="siteKey" rows="3" spellcheck="false" autocomplete="off" placeholder="Вставьте ключ, который выдал сайт"></textarea></label>
          <p class="muted" id="siteError"></p>
          <details class="site-advanced">
            <summary>Server settings</summary>
            <label>Server URL<input class="ps-input" id="siteServer" maxlength="160"></label>
            <p class="muted">По умолчанию используется официальный сайт. Для локальной разработки можно указать <code>http://127.0.0.1:3100</code>.</p>
          </details>`;

        const status = body.querySelector('#siteStatus');
        const err = body.querySelector('#siteError');
        const key = body.querySelector('#siteKey');
        const server = body.querySelector('#siteServer');
        const openBtn = body.querySelector('#siteOpen');
        const registerBtn = body.querySelector('#siteRegister');

        server.value = (global.XMBAccount && global.XMBAccount.serverUrl) || global.XMBAccount.DEFAULT_SERVER;

        global.XMBAccount.getConfig().then(config => {
          const cfg = config || {};
          status.textContent = cfg.siteUrl
            ? 'Официальный сайт: ' + cfg.siteUrl
            : 'Сервер аккаунтов готов. Регистрация и восстановление ключа — на сайте.';
        }).catch(e => {
          status.textContent = errorText(e);
        });

        openBtn.onclick = () => openOfficialSite(api, '', server.value);
        registerBtn.onclick = () => openOfficialSite(api, '#register', server.value);

        key.addEventListener('keydown', event => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            submit.click();
          }
        });

        const submit = el('button','ps-btn primary','Sign In');
        submit.onclick = async () => {
          err.textContent = '';
          try {
            const value = key.value.trim();
            if (!value) throw new Error('Вставьте ключ сессии с официального сайта.');
            const serverValue = server.value.trim();
            if (serverValue && serverValue !== global.XMBAccount.serverUrl) {
              await global.XMBAccount.setServer(serverValue);
            }
            await global.XMBAccount.loginWithKey(value);
            api.closeModal();
            api.Audio.confirm();
            api.showToast('Sign In Complete', 'Welcome to PlayEmulator 3', 'user');
          } catch (e) { err.textContent = errorText(e); api.Audio.error(); }
        };

        const cancel = el('button','ps-btn','Cancel');
        cancel.onclick = () => { api.closeModal(); api.Audio.back(); };
        foot.append(submit, cancel);

        if (openRegister) setTimeout(() => openOfficialSite(api, '#register', server.value), 200);
      }
    });
  }

  function openAccount(api) {
    const account = global.XMBAccount;
    if (!account || !account.user) { openSignIn(api); return; }
    api.openModal({
      title: 'Account', icon: 'user', wide: true,
      render(body, foot) {
        const me = account.user;
        body.innerHTML = `<div class="chat-friend"><span style="width:52px;height:52px;display:grid;place-items:center">${icon('user')}</span><div><div class="cf-name"></div><div class="cf-status"></div></div></div>
          <h4>Friend code</h4><div class="code-box" id="codeBox">${me.friendCode}</div>
          <label>Display name<input class="ps-input" id="accName" maxlength="40"></label>
          <label>Server URL<input class="ps-input" id="accServer" maxlength="120"></label>
          <p class="muted" id="accError"></p>`;
        const cfName = body.querySelector('.cf-name');
        cfName.textContent = me.displayName;
        appendVerified(cfName, me);
        body.querySelector('.cf-status').textContent = me.email || me.username || 'Official site account';
        body.querySelector('#accName').value = me.displayName;
        body.querySelector('#accServer').value = account.serverUrl;
        const err = body.querySelector('#accError');
        const copy = el('button','ps-btn','Copy code');
        copy.onclick = async () => { await copyText(me.friendCode); api.showToast('Copied', me.friendCode, 'friends'); };
        const save = el('button','ps-btn primary','Save');
        save.onclick = async () => {
          err.textContent = '';
          try {
            const server = body.querySelector('#accServer').value.trim();
            if (server && server !== account.serverUrl) await account.setServer(server);
            await account.updateProfile(body.querySelector('#accName').value.trim());
            api.closeModal();
            api.Audio.confirm();
            api.showToast('Profile Saved', 'Профиль обновлён.', 'user');
          } catch (e) { err.textContent = errorText(e); }
        };
        const signout = el('button','ps-btn','Sign Out');
        signout.onclick = async () => {
          await account.logout();
          api.closeModal();
          api.showToast('Signed Out', 'Вы вышли из аккаунта.', 'user');
        };
        const close = el('button','ps-btn','Close');
        close.onclick = () => { api.closeModal(); api.Audio.back(); };
        foot.append(copy, save, signout, close);
        if (me.verified) {
          const stats = el('button','ps-btn','Developer Statistics');
          stats.onclick = () => { api.Audio.confirm(); openDevStats(api); };
          foot.append(stats);
        }
      }
    });
  }

  function openDevStats(api) {
    const account = global.XMBAccount;
    if (!account || !account.user || !account.user.verified) return;
    api.openModal({
      title: 'Developer Statistics', icon: 'globe', wide: true,
      render(body, foot) {
        body.innerHTML = `<div class="dev-stats-head"><strong>Статистика PlayEmulator 3</strong><span class="muted" id="devStatsTime"></span></div>
          <div class="dev-stats-grid" id="devStatsGrid"></div>
          <p class="muted" id="devStatsError"></p>`;
        const grid = body.querySelector('#devStatsGrid');
        const time = body.querySelector('#devStatsTime');
        const err = body.querySelector('#devStatsError');
        let busy = false;

        async function load() {
          if (busy) return;
          busy = true;
          err.textContent = '';
          try {
            const s = await account.devStats();
            if (!body.isConnected) return;
            const cards = [
              ['Скачали', s.downloads.total, 'установщик: ' + s.downloads.setup + ' · portable: ' + s.downloads.portable],
              ['Пользуются', s.clients.total, 'уникальных запусков эмулятора'],
              ['В сети', s.clients.online, 'активны за последние ' + s.onlineWindowMinutes + ' мин'],
              ['Офлайн', s.clients.offline, 'запускали раньше, сейчас не активны'],
              ['За 24 часа', s.clients.last24h, 'уникальных клиентов'],
              ['Аккаунтов', s.accounts.total, 'зарегистрировано на официальном сайте'],
            ];
            grid.innerHTML = '';
            cards.forEach(([label, value, hint]) => {
              const card = el('div', 'dev-stat');
              const l = el('div', 'dev-stat-label'); l.textContent = label;
              const v = el('div', 'dev-stat-value'); v.textContent = String(value);
              const h = el('div', 'dev-stat-hint'); h.textContent = hint;
              card.append(l, v, h);
              grid.append(card);
            });
            time.textContent = 'обновлено ' + new Date(s.generatedAt).toLocaleTimeString();
          } catch (e) { err.textContent = errorText(e); }
          finally { busy = false; }
        }

        const refresh = el('button','ps-btn primary','Обновить');
        refresh.onclick = () => { api.Audio.confirm(); load(); };
        const close = el('button','ps-btn','Закрыть');
        close.onclick = () => { api.closeModal(); api.Audio.back(); };
        foot.append(refresh, close);
        load();
      }
    });
  }

  function openMyCode(api) {
    const account = global.XMBAccount;
    if (!account || !account.user) { openSignIn(api); return; }
    api.openModal({
      title: 'My Friend Code', icon: 'friends', narrow: true,
      render(body, foot) {
        body.innerHTML = `<p class="muted">Отправьте этот код другу. По нему он сможет отправить вам заявку.</p>
          <div class="code-box">${account.user.friendCode}</div>`;
        const copy = el('button','ps-btn primary','Copy');
        copy.onclick = async () => { await copyText(account.user.friendCode); api.showToast('Copied', account.user.friendCode, 'friends'); };
        foot.append(copy);
      }
    });
  }

  function openAddFriend(api) {
    if (!accountReady(api)) return;
    api.openModal({
      title: 'Add a Friend', icon: 'addFriend', narrow: true,
      render(body, foot) {
        body.innerHTML = `<p class="muted">Введите код друга — 10 символов (латиница и цифры 2–9).</p>
          <input class="ps-input" id="friendCode" maxlength="10" placeholder="ABC234DEFG" style="text-transform:uppercase">
          <p class="muted" id="friendError"></p>`;
        const inp = body.querySelector('#friendCode');
        const err = body.querySelector('#friendError');
        inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase(); });
        const submit = el('button','ps-btn primary','Send Request');
        submit.onclick = async () => {
          err.textContent = '';
          try {
            await global.XMBAccount.addFriend(inp.value.trim());
            api.closeModal();
            api.Audio.confirm();
            api.showToast('Friend Request Sent', 'Заявка отправлена.', 'addFriend');
          } catch (e) { err.textContent = errorText(e); api.Audio.error(); }
        };
        foot.append(submit);
      }
    });
  }

  function openFriendRequests(api) {
    if (!accountReady(api)) return;
    api.openModal({
      title: 'Friend Requests', icon: 'addFriend', wide: true,
      render(body, foot) {
        const hint = el('p','muted','Загрузка…');
        body.append(hint);
        async function load() {
          hint.textContent = 'Загрузка…';
          try {
            const list = await global.XMBAccount.requests();
            body.querySelectorAll('.request-row').forEach(row => row.remove());
            if (!list.length) {
              const empty = el('p','muted','Нет заявок.');
              empty.className = 'muted request-row';
              body.appendChild(empty);
              return;
            }
            list.forEach(r => {
              const row = el('div','list-row request-row');
              row.innerHTML = `<span class="row-icon">${icon('user')}</span><div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div><div class="row-side"></div>`;
              row.querySelector('.row-title').textContent = (r.user && r.user.displayName) || 'Unknown';
              row.querySelector('.row-sub').textContent = r.direction === 'incoming' ? 'Входящая заявка' : 'Исходящая заявка · ожидает';
              const side = row.querySelector('.row-side');
              if (r.direction === 'incoming') {
                const accept = el('button','ps-btn primary','Accept');
                accept.onclick = async () => {
                  try {
                    await global.XMBAccount.acceptRequest(r.id);
                    api.showToast('Friend Added', 'Заявка принята.', 'friends');
                    load();
                  } catch (e) { api.showToast('Error', errorText(e), 'info'); }
                };
                const decline = el('button','ps-btn','Decline');
                decline.onclick = async () => {
                  try { await global.XMBAccount.declineRequest(r.id); load(); } catch (e) { api.showToast('Error', errorText(e), 'info'); }
                };
                side.append(accept, decline);
              } else {
                const cancel = el('button','ps-btn','Cancel');
                cancel.onclick = async () => {
                  try { await global.XMBAccount.declineRequest(r.id); load(); } catch (e) { api.showToast('Error', errorText(e), 'info'); }
                };
                side.append(cancel);
              }
              body.appendChild(row);
            });
          } catch (e) { hint.textContent = errorText(e); }
        }
        load();
        const refresh = el('button','ps-btn','Refresh');
        refresh.onclick = load;
        foot.append(refresh);
      }
    });
  }

  function openLocalGames(api) {
    if (!bridge || typeof bridge.getLocalGames !== 'function') {
      api.showToast('Local Games', 'Локальные игры доступны в десктопной версии.', 'gamepad');
      return;
    }
    api.openModal({
      title: 'Local Games', icon: 'gamepad', wide: true,
      render(body, foot) {
        const hint = el('p','muted','Загрузка...');
        body.append(hint);

        async function load() {
          hint.textContent = 'Загрузка...';
          try {
            const result = await bridge.getLocalGames();
            const games = (result && result.ok && result.data) || [];
            body.querySelectorAll('.local-game-row').forEach(row => row.remove());
            if (!games.length) {
              const empty = el('p','muted local-game-row','');
              empty.textContent = 'Пока нет добавленных игр. Нажмите «Add Game», чтобы выбрать исполняемый файл на компьютере.';
              body.append(empty);
            }
            games.forEach(g => {
              const row = el('div','list-row local-game-row');
              const thumbUrl = g.iconUrl || g.coverUrl;
              const thumb = thumbUrl
                ? `<img class="local-game-thumb" src="${String(thumbUrl).replace(/"/g, '&quot;')}" alt="">`
                : `<span class="row-icon">${icon('gamepad')}</span>`;
              row.innerHTML = `${thumb}<div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div><div class="row-side"></div>`;
              row.querySelector('.row-title').textContent = g.name;
              row.querySelector('.row-sub').textContent = g.path;
              const side = row.querySelector('.row-side');
              const launch = el('button','ps-btn','Launch');
              launch.onclick = async () => {
                const res = await bridge.launchLocalGame(g.id);
                api.showToast(res && res.ok ? 'Launching Game' : 'Launch Failed',
                  res && res.ok ? g.name : ((res && res.error) || 'Не удалось запустить игру.'), 'gamepad');
              };
              const coverBtn = el('button','ps-btn','Cover');
              coverBtn.onclick = async () => {
                const pick = await bridge.pickLocalGameArt('cover');
                if (!pick || pick.canceled || !pick.ok) return;
                const res = await bridge.updateLocalGame(g.id, { coverPath: pick.path });
                if (res && res.ok) {
                  if (global.XMBBridge && global.XMBBridge.reloadGames) global.XMBBridge.reloadGames();
                  api.showToast('Cover Updated', g.name, 'photo');
                  load();
                } else {
                  api.showToast('Error', (res && res.error) || 'Не удалось обновить обложку.', 'info');
                }
              };
              const iconBtn = el('button','ps-btn','Icon');
              iconBtn.onclick = async () => {
                const pick = await bridge.pickLocalGameArt('icon');
                if (!pick || pick.canceled || !pick.ok) return;
                const res = await bridge.updateLocalGame(g.id, { iconPath: pick.path });
                if (res && res.ok) {
                  if (global.XMBBridge && global.XMBBridge.reloadGames) global.XMBBridge.reloadGames();
                  api.showToast('Icon Updated', g.name, 'photo');
                  load();
                } else {
                  api.showToast('Error', (res && res.error) || 'Не удалось обновить иконку.', 'info');
                }
              };
              const clearBtn = el('button','ps-btn','Clear Art');
              clearBtn.onclick = async () => {
                const res = await bridge.updateLocalGame(g.id, { coverPath: '', iconPath: '' });
                if (res && res.ok) {
                  if (global.XMBBridge && global.XMBBridge.reloadGames) global.XMBBridge.reloadGames();
                  api.showToast('Artwork Cleared', g.name, 'gamepad');
                  load();
                }
              };
              const remove = el('button','ps-btn danger','Remove');
              remove.onclick = async () => {
                const res = await bridge.removeLocalGame(g.id);
                if (res && res.ok) {
                  if (global.XMBBridge && global.XMBBridge.reloadGames) global.XMBBridge.reloadGames();
                  api.showToast('Game Removed', g.name, 'gamepad');
                  load();
                } else {
                  api.showToast('Error', (res && res.error) || 'Не удалось удалить игру.', 'info');
                }
              };
              side.append(launch, coverBtn, iconBtn, clearBtn, remove);
              body.append(row);
            });
          } catch (e) { hint.textContent = errorText(e); }
        }

        const add = el('button','ps-btn primary','Add Game');
        add.onclick = async () => {
          const result = await bridge.pickLocalGame();
          if (result && result.ok) {
            if (global.XMBBridge && global.XMBBridge.reloadGames) global.XMBBridge.reloadGames();
            api.showToast('Game Added', result.game ? result.game.name : 'Игра добавлена.', 'gamepad');
            load();
          } else if (result && !result.canceled) {
            api.showToast('Error', result.error || 'Не удалось добавить игру.', 'info');
          }
        };
        const close = el('button','ps-btn','Close');
        close.onclick = () => { api.closeModal(); api.Audio.back(); };
        foot.append(add, close);
        load();
      }
    });
  }

  function openManuals(api) {
    api.openModal({
      title: 'Online Instruction Manuals', icon: 'manual', wide: true,
      render(body, foot) {
        body.innerHTML = `<h3>PlayEmulator 3 System Manual</h3>
          <p class="muted">This is a simulated manual viewer.</p>
          <h4>Navigation</h4><p>Use Arrow Keys/WASD or mouse to navigate the XMB. Press Enter/Click to open, Esc/Backspace to go back.</p>
          <h4>Options</h4><p>Right-click anywhere or press Tab/M to open the Options side panel.</p>
          <h4>Games</h4><p>The Game column lists installed Steam games and local games you add yourself. Select a game and press Enter to launch it.</p>`;
        foot.append(el('button','ps-btn primary','Close'));
        foot.lastChild.onclick=()=>{ api.closeModal(); api.Audio.back(); };
      }
    });
  }

  function openPlaylists(api) { api.openModal({ title:'Playlists', icon:'playlist', render(body,foot){ ['Favorites','Chill PlayEmulator 3','Workout','Classics'].forEach(n=>{ const r=el('div','list-row'); r.innerHTML=`<span class="row-icon">${icon('playlist')}</span><div class="row-main"><div class="row-title"></div><div class="row-sub"></div></div>`; r.querySelector('.row-title').textContent=n; r.querySelector('.row-sub').textContent='Simulated playlist'; body.appendChild(r); }); foot.append(el('button','ps-btn primary','Close')); foot.lastChild.onclick=()=>{api.closeModal();api.Audio.back();}; }}); }
  function openPlaceholder(title, iconKey, text, api) { api.openModal({ title, icon:iconKey, render(body,foot){ body.append(el('p','','')); body.lastChild.textContent=text; foot.append(el('button','ps-btn primary','OK')); foot.lastChild.onclick=()=>{api.closeModal();api.Audio.confirm();}; }}); }

  /* ---------- Dispatch ---------- */
  function dispatch(item, api) {
    const a = item.action;
    switch(a) {
      case 'shutdown':
        api.openModal({ title:'Turn Off System', icon:'power', narrow:true, render(body,foot){
          body.innerHTML = '<p>Do you want to turn off the system?</p>';
          const yes = el('button','ps-btn danger','Yes');
          yes.onclick = () => { api.closeModal(); api.Audio.shutdown(); doShutdown(api); };
          const no = el('button','ps-btn primary','No');
          no.onclick = () => { api.closeModal(); api.Audio.back(); };
          foot.append(yes,no);
        }}); break;
      case 'profile': openAccount(api); break;
      case 'createUser': openSignIn(api, true); break;
      case 'systemUpdate': openSystemUpdate(api); break;
      case 'themeSettings': openThemeSettings(api); break;
      case 'dateTime': openDateTime(api); break;
      case 'display': openDisplay(api); break;
      case 'sound': openSound(api); break;
      case 'networkSettings': openNetworkSettings(api); break;
      case 'systemInfo': openSystemInfo(api); break;
      case 'photoGallery': openPhotoGallery(api); break;
      case 'photoDate': api.showToast('Search by Date','No filter applied (simulated).','calendar'); break;
      case 'photoUsb': api.showToast('USB Device','No storage device connected.','usb'); break;
      case 'playlists': openPlaylists(api); break;
      case 'musicSearch': api.showToast('Search','Music search simulated.','search'); break;
      case 'synthTracks': openSynthTracks(api); break;
      case 'bdData': api.showToast('BD Data Utility','1 title · 48.2 GB','disc'); break;
      case 'videoEditor': api.showToast('Video Editor','Video editor simulated.','videoEditor'); break;
      case 'mediaServer': api.showToast('Media Server','DLNA server is available.','mediaServer'); break;
      case 'gameData': api.showToast('Game Data Utility','Installed Steam and local games are listed in the Game column.','gameData'); break;
      case 'savedData': openSavedData(api); break;
      case 'trophies': openTrophies(api); break;
      case 'store': case 'steamStore':
        if (bridge) bridge.openExternal('https://store.steampowered.com/');
        else api.showToast('Steam Store', 'https://store.steampowered.com/', 'store');
        break;
      case 'addLocalGame':
        if (!bridge) { api.showToast('Local Games', 'Доступно только в десктопной версии.', 'gamepad'); break; }
        bridge.pickLocalGame().then(result => {
          if (result && result.ok) {
            api.showToast('Game Added', result.game ? result.game.name : 'Игра добавлена.', 'gamepad');
            if (global.XMBBridge && global.XMBBridge.reloadGames) global.XMBBridge.reloadGames();
            openLocalGames(api);
          } else if (result && !result.canceled) {
            api.showToast('Error', result.error || 'Не удалось добавить игру', 'info');
          }
        });
        break;
      case 'manageLocalGames': openLocalGames(api); break;
      case 'launchSteam':
        if (bridge) bridge.launchSteamGame(item.appid);
        break;
      case 'launchLocalGame':
        if (bridge) bridge.launchLocalGame(item.id);
        break;
      case 'launchGame':
        api.showToast('Demo Removed', 'Встроенные демо-игры удалены. Используйте Steam или добавьте локальную игру.', 'gamepad');
        break;
      case 'channelOneLive': openChannelOne(api); break;
      case 'channelOneExternal':
        if (bridge && bridge.openExternal) bridge.openExternal('https://www.1tv.ru/live');
        else api.showToast('Открыть 1tv.ru', 'https://www.1tv.ru/live', 'browser');
        break;
      case 'browser': openBrowser(api); break;
      case 'remotePlay': api.showToast('Remote Play','No remote system found (simulated).','remotePlay'); break;
      case 'manuals': openManuals(api); break;
      case 'signIn': openSignIn(api); break;
      case 'myCode': openMyCode(api); break;
      case 'whatsNew': openWhatsNew(api); break;
      case 'home': api.showToast('PlayEmulator 3 Home','Home service simulated.','home'); break;
      case 'blockList': api.showToast('Block List','0 blocked players','block'); break;
      case 'addFriend': openAddFriend(api); break;
      case 'friendRequests': openFriendRequests(api); break;
      case 'playersMet': api.showToast('Players Met','No recent players.','playersMet'); break;
      case 'messageBox': openMessages(api); break;
      case 'onlineFriends': openFriends(api); break;
      default: api.showToast(item.label, item.sub || '', item.icon || 'info');
    }
  }

  function doShutdown(api) {
    let sd = document.querySelector('.shutdown-screen');
    if (!sd) { sd = document.createElement('div'); sd.className='shutdown-screen'; sd.innerHTML='<div class="sd-text">POWERING OFF...</div><div class="sd-hint">PRESS ANY KEY TO RESTART</div>'; document.body.appendChild(sd); }
    requestAnimationFrame(()=>sd.classList.add('on'));
    const restart = (e) => { e.preventDefault(); sd.classList.remove('on'); window.removeEventListener('keydown', restart); window.removeEventListener('click', restart); api.Audio.chime(); };
    setTimeout(()=>{ window.addEventListener('keydown', restart); window.addEventListener('click', restart); }, 1200);
  }

  global.XMBApps = {
    dispatch, openInfo, openSettings, openThemeSettings, openSystemUpdate,
    nextTrack: (api)=>nextTrack(api), prevTrack: (api)=>prevTrack(api),
    toggleMusic: (api)=>toggleMusic(api), playTrack: (api,i)=>playTrack(i,api),
    stopMusic: (api)=>stopMusic(api), updatePlayer,
  };
})(window);
