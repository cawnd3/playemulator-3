/* ============================================================
   xmb.js — core XMB state, rendering, navigation, transitions
   Authentic PlayEmulator 3 crossbar: 34% top, 26% left, sub-menu drill-down,
   game takeover, status bar, toasts, options drawer.
   ============================================================ */
(function (global) {
  'use strict';

  const D = global.XMB_DATA;
  const Icons = global.XMB_ICONS;
  const icon = global.xmbIcon;
  const Audio = global.XMBAudio;

  const $ = (id) => document.getElementById(id);
  const qs = (s, r=document) => r.querySelector(s);
  const qsa = (s, r=document) => Array.from(r.querySelectorAll(s));

  const state = {
    booted: false, bootPhase: 'warning',
    cat: 5, // Game by default? PlayEmulator 3 usually starts on Game; but spec shows Users..Friends; start at 0
    itemIndex: D.categories.map(() => 0),
    inSub: false,
    modal: null,
    drawer: false,
    drawerIndex: 0,
    gameGateAccepted: false,
    game: null,
    takeoverTimer: null,
    takeoverKey: null,
    takeoverItem: null,
    settings: {
      theme: 'original',
      brightness: 1,
      sparkles: true,
      time24: true,
      hud: 1080,
      keyTone: true,
    },
    customBackgroundUrl: '',
    music: { playing: false, index: 0 },
  };
  // start on Users (index 1) like PlayEmulator 3; Channel One is the first category
  state.cat = 1;

  const dom = {};
  function cacheDom() {
    ['glcanvas','takeover','takeoverArt','takeoverFx','takeoverCard','takeoverDisc','takeoverLabel','takeoverSub',
     'boot','xmb','xmbMain','categories','items','subFocus','statusPill','toasts','drawerScrim','drawer','player',
     'modalRoot','gameRoot','startHint'].forEach(id => dom[id] = $(id));
  }

  function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
  function escAttr(v){ return String(v || '').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function curCat(){ return D.categories[state.cat]; }
  function curItem(){ const c=curCat(); return c.items[state.itemIndex[state.cat]||0]; }

  /* ---------- Theme / day-night ---------- */
  function activeTheme() {
    const s = state.settings;
    if (s.theme === 'original' || !s.theme) return D.themeForMonth(new Date().getMonth() + 1);
    return D.themes.find(t => t.id === s.theme) || D.themeForMonth(new Date().getMonth() + 1);
  }
  function dayFactor() {
    return global.XMBShader ? global.XMBShader.dayFactor(new Date()) : 1;
  }
  function effectiveBrightness() {
    return clamp(state.settings.brightness * (0.24 + dayFactor() * 0.76), 0.08, 1);
  }
  function applyTheme() {
    const t = activeTheme();
    if (global.xmbShader) {
      global.xmbShader.setTheme(t, effectiveBrightness(), state.settings.sparkles);
      if (t.custom) {
        global.xmbShader.setBackground(state.customBackgroundUrl || null, { festive: false });
      } else if (t.caption || t.image) {
        const bg = global.XMBFestiveBackgrounds && global.XMBFestiveBackgrounds.get(t.id, t);
        global.xmbShader.setBackground(bg && bg.dataUrl, { festive: !!t.festive });
      } else {
        global.xmbShader.setBackground(null, { festive: false });
      }
    }
    document.documentElement.style.setProperty('--ui', ({720:0.84,1080:1,1440:1.12,2160:1.35}[state.settings.hud] || 1));
    if (global.XMBCountdown && global.XMBCountdown.syncFestive) {
      global.XMBCountdown.syncFestive(!!t.festive);
    }
  }

  /* ---------- Status pill ---------- */
  function fmtClock() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2,'0');
    const mm = String(d.getMonth()+1).padStart(2,'0');
    let hh = d.getHours(), mi = String(d.getMinutes()).padStart(2,'0');
    if (state.settings.time24) return `${dd}/${mm} ${String(hh).padStart(2,'0')}:${mi}`;
    const ap = hh >= 12 ? 'PM' : 'AM';
    hh = hh % 12 || 12;
    return `${dd}/${mm} ${hh}:${mi} ${ap}`;
  }
  function renderStatus() {
    const online = D.friends.length;
    dom.statusPill.innerHTML = `
      <span class="status-avatar">${icon('avatar','status-avatar-svg')}</span>
      <span class="pill-user">User 1</span>
      <span class="pill-divider"></span>
      <span class="pill-time" id="pillClock">${fmtClock()}</span>
      <span class="pill-divider"></span>
      <span class="pill-net" title="Network">${icon('wifi','pill-net-icon')}</span>
      <span class="pill-badge" title="Friends online">${online}</span>`;
  }
  function tickClock() {
    const el = $('pillClock');
    if (el) el.textContent = fmtClock();
  }

  /* ---------- Toasts ---------- */
  function showToast(title, text, iconKey='info') {
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<span class="toast-icon">${icon(iconKey||'info')}</span>
      <div class="toast-copy"><div class="toast-title"></div><div class="toast-text"></div></div>`;
    t.querySelector('.toast-title').textContent = title || '';
    t.querySelector('.toast-text').textContent = text || '';
    dom.toasts.appendChild(t);
    setTimeout(() => { t.style.animation = 'toastOut .45s ease forwards'; setTimeout(()=>t.remove(), 500); }, 4200);
    Audio.chime();
  }

  /* ---------- In-system update notice ---------- */
  function showUpdateNotice(info, onOpen) {
    if (!info || !info.version) return null;
    const existing = dom.toasts.querySelector('.update-toast');
    if (existing) existing.remove();
    const I = global.XMBI18n || { t: (x) => x };
    const card = document.createElement('div');
    card.className = 'toast update-toast';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.innerHTML = `<span class="toast-icon">${icon('update')}</span>
      <div class="toast-copy">
        <div class="update-kicker">PlayEmulator 3</div>
        <div class="toast-title update-title"></div>
        <div class="toast-text update-text"></div>
        <button class="update-action" type="button"></button>
      </div>
      <button class="update-close" type="button" aria-label="Close">${icon('close')}</button>`;
    card.querySelector('.update-title').textContent =
      `Вышло новое обновление (${info.version})`;
    card.querySelector('.update-text').textContent =
      info.notes || 'Доступна новая версия PlayEmulator 3.';
    card.querySelector('.update-action').textContent = I.t('System Update');

    const open = () => {
      if (typeof onOpen === 'function') onOpen(info);
      card.remove();
    };
    card.addEventListener('click', (event) => {
      if (event.target.closest('.update-close')) return;
      open();
    });
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
    card.querySelector('.update-close').addEventListener('click', (event) => {
      event.stopPropagation();
      card.remove();
      Audio.back();
    });
    dom.toasts.appendChild(card);
    Audio.chime();
    return card;
  }

  /* ---------- Categories / items render ---------- */
  let catEls = [];
  function renderCategories() {
    dom.categories.innerHTML = '';
    catEls = D.categories.map((c, i) => {
      const el = document.createElement('button');
      el.className = 'xmb-cat';
      el.type = 'button';
      el.dataset.index = i;
      el.innerHTML = `<span class="cat-icon-wrap">${icon(c.icon,'xmb-svg cat-svg')}</span><span class="cat-label"></span>`;
      el.querySelector('.cat-label').textContent = c.label;
      el.addEventListener('click', () => onCatClick(i));
      dom.categories.appendChild(el);
      return el;
    });
    layoutCategories(false);
  }

  function layoutCategories(animate=true) {
    const n = D.categories.length;
    const gap = Math.max(86, Math.min(124, window.innerWidth * 0.078));
    const drillShift = state.inSub ? -40 : 0;
    const drillOp = state.inSub ? 0.25 : 1;
    dom.categories.style.transition = animate ? 'transform 280ms cubic-bezier(0.16,1,0.3,1), opacity 280ms cubic-bezier(0.16,1,0.3,1)' : 'none';
    dom.categories.style.transform = `translateX(${drillShift}px)`;
    dom.categories.style.opacity = String(drillOp);
    dom.subFocus.classList.toggle('visible', state.inSub);
    const T = global.XMBI18n ? global.XMBI18n.t.bind(global.XMBI18n) : (s)=>s;
    if (state.inSub) {
      const cat = curCat();
      dom.subFocus.innerHTML = `<span class="sub-back">◀</span><span class="sub-breadcrumb-icon">${icon(cat.icon,'sub-crumb-svg')}</span><span class="sub-breadcrumb-label"></span>`;
      dom.subFocus.querySelector('.sub-breadcrumb-label').textContent = T(cat.label);
    } else {
      dom.subFocus.innerHTML = '';
    }
    catEls.forEach((el, i) => {
      const lbl = el.querySelector('.cat-label');
      if (lbl) lbl.textContent = T(D.categories[i].label);
      const d = i - state.cat;
      const x = d * gap;
      const active = d === 0;
      const scale = active ? 1.28 : 0.72;
      const op = active ? 1 : 0.52;
      const y = active ? 0 : 6;
      el.style.transition = animate ? 'transform 280ms cubic-bezier(0.16,1,0.3,1), opacity 280ms cubic-bezier(0.16,1,0.3,1), filter 280ms ease' : 'none';
      el.style.transform = `translate(calc(-50% + ${x}px), ${y}px) scale(${scale})`;
      el.style.opacity = String(op);
      el.style.zIndex = String(100 - Math.abs(d));
      el.classList.toggle('active', active);
    });
    if (global.xmbShader) global.xmbShader.setParallax(clamp(state.cat / (n-1) * 2 - 1, -1, 1));
  }

  let itemEls = [];
  function renderItems(animate=true) {
    const cat = curCat();
    // Category lists can shrink (e.g. removing a local game) while an item is selected.
    // Clamp the index so keyboard/gamepad navigation never soft-locks out of bounds.
    const maxIndex = Math.max(0, cat.items.length - 1);
    state.itemIndex[state.cat] = clamp(state.itemIndex[state.cat] || 0, 0, maxIndex);
    const sel = state.itemIndex[state.cat];
    dom.items.innerHTML = '';
    itemEls = cat.items.map((item, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'xmb-item';
      el.dataset.index = i;
      const artUrl = item.iconUrl || item.coverUrl || '';
      const iconHtml = artUrl
        ? `<span class="item-icon-wrap"><img class="xmb-cover" src="${escAttr(artUrl)}" alt="" loading="lazy"></span>`
        : `<span class="item-icon-wrap">${icon(item.icon || 'gamepad','xmb-svg item-svg')}</span>`;
      el.innerHTML = `
        ${iconHtml}
        <span class="item-copy">
          <span class="item-label"></span>
          <span class="item-sub"></span>
        </span>`;
      if (artUrl) {
        const img = el.querySelector('.xmb-cover');
        img.addEventListener('error', () => {
          img.remove();
          const wrap = el.querySelector('.item-icon-wrap');
          if (wrap) wrap.insertAdjacentHTML('beforeend', icon(item.icon || 'gamepad','xmb-svg item-svg'));
        }, { once: true });
      }
      const T = global.XMBI18n ? global.XMBI18n.t.bind(global.XMBI18n) : (s)=>s;
      el.querySelector('.item-label').textContent = T(item.label);
      el.querySelector('.item-sub').textContent = item.sub ? T(item.sub) : '';
      el.addEventListener('click', () => onItemClick(i));
      dom.items.appendChild(el);
      return el;
    });
    layoutItems(animate);
    scheduleTakeover();
  }

  function layoutItems(animate=true) {
    const sel = state.itemIndex[state.cat] || 0;
    const step = Math.max(64, Math.min(80, window.innerHeight * 0.074));
    const aboveStep = step * 0.72;
    // Compute how far above the focused item must be pushed so its topmost visible
    // above-item stays above ~22% viewport (relative to items container at 48%).
    // Container is at 48%; 22% is -26% of viewport above it.
    const minAboveY = -(window.innerHeight * 0.26);
    itemEls.forEach((el, i) => {
      const d = i - sel;
      let y = 0, op = 1, sc = 1;
      if (d === 0) {
        y = 0; op = 1; sc = 1.0;
      } else if (d < 0) {
        // stack above; ensure they never collide with horizontal category row
        y = d * aboveStep;
        const topLimit = minAboveY + 10;
        if (y < topLimit) y = topLimit + (d * 8); // compress if many
        op = clamp(0.55 + d * 0.08, 0.08, 0.55);
        sc = 0.9;
      } else {
        y = 52 + (d - 1) * step; // clearly below focused item
        op = clamp(0.78 - (d - 1) * 0.12, 0.16, 0.78);
        sc = 0.96;
      }
      el.style.transition = animate ? 'transform 280ms cubic-bezier(0.16,1,0.3,1), opacity 280ms cubic-bezier(0.16,1,0.3,1), filter 280ms ease' : 'none';
      el.style.transform = `translateY(${y}px) scale(${sc})`;
      el.style.opacity = String(op);
      el.style.zIndex = String(100 - Math.abs(d));
      el.classList.toggle('active', d === 0);
      el.classList.toggle('above', d < 0);
      el.classList.toggle('below', d > 0);
    });
  }

  /* ---------- Takeover ---------- */
  function clearTakeoverTimer() { if (state.takeoverTimer) { clearTimeout(state.takeoverTimer); state.takeoverTimer = null; } }
  function scheduleTakeover() {
    clearTakeoverTimer();
    hideTakeover();
    const item = curItem();
    if (!item || !item.art || !['launchGame', 'launchSteam'].includes(item.action)) return;
    state.takeoverTimer = setTimeout(() => {
      const cur = curItem();
      if (cur && cur.id === item.id && !state.modal && !state.drawer && !state.game) showTakeover(item);
    }, 600);
  }
  function showTakeover(item) {
    state.takeoverKey = item.art;
    state.takeoverItem = item;
    dom.takeover.classList.add('visible');
    dom.takeoverLabel.textContent = item.card || item.label;
    dom.takeoverSub.textContent = item.sub || 'PLAYABLE DEMO';
    renderTakeoverArt(item.art, item);
    renderTakeoverDisc(item.art, item);
    if (global.xmbShader) global.xmbShader.setBoost(1.2);
  }
  function hideTakeover() {
    state.takeoverKey = null;
    state.takeoverItem = null;
    dom.takeover.classList.remove('visible');
    if (global.xmbShader) global.xmbShader.setBoost(1.0);
  }

  function renderTakeoverDisc(key, item) {
    const custom = !!(item && item.posterUrl);
    const p = custom
      ? ['#6fa8ff','#0b1a30','#dcecff', item.card || item.label]
      : ['#6fa8ff','#0b1a30','#dcecff', item && item.card ? item.card : 'GAME'];
    const artStyle = custom
      ? `background-image:linear-gradient(180deg, rgba(0,0,0,.05), rgba(0,0,0,.72)), url('${escAttr(item.posterUrl).replace(/\)/g,'%29')}');background-size:cover;background-position:center;`
      : '';
    dom.takeoverDisc.innerHTML = `<div class="disc-cover ${custom ? 'has-art' : ''}" style="--c1:${p[0]};--c2:${p[1]};--c3:${p[2]};${artStyle}">
      <div class="disc-spine"></div>
      <div class="disc-art"><div class="disc-title"></div><div class="disc-ps3">PlayEmulator 3</div></div>
      <div class="disc-gloss"></div>
    </div>`;
    dom.takeoverDisc.querySelector('.disc-title').textContent = p[3];
  }

  function renderTakeoverArt(key, item) {
    const c = dom.takeoverFx;
    const ctx = c.getContext('2d');
    const w = c.width = Math.floor(window.innerWidth * Math.min(devicePixelRatio||1,1.5));
    const h = c.height = Math.floor(window.innerHeight * Math.min(devicePixelRatio||1,1.5));

    if (item && (item.heroUrl || item.coverUrl)) {
      const art = item.heroUrl || item.coverUrl;
      ctx.clearRect(0, 0, w, h);
      dom.takeoverArt.style.background =
        `linear-gradient(180deg, rgba(2,6,16,0.12), rgba(2,6,16,0.58)), url("${escAttr(art)}") center/cover no-repeat`;
      return;
    }

    const pal = {a:'#1a3358',b:'#040810',c:'#7fb3ff',fog:'#b8d8ff'};
    const g = ctx.createLinearGradient(0,0,0,h);
    g.addColorStop(0,pal.a); g.addColorStop(1,pal.b);
    ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
    // atmospheric layers
    for(let i=0;i<5;i++){
      const rg = ctx.createRadialGradient(w*(0.2+i*0.18), h*(0.3+(i%2)*0.25), 20, w*(0.2+i*0.18), h*(0.3+(i%2)*0.25), w*0.45);
      rg.addColorStop(0, pal.c+'22'); rg.addColorStop(1, 'transparent');
      ctx.fillStyle=rg; ctx.fillRect(0,0,w,h);
    }
    // horizon haze
    const hg = ctx.createLinearGradient(0,h*0.45,0,h*0.75);
    hg.addColorStop(0,'transparent'); hg.addColorStop(0.5,pal.fog+'18'); hg.addColorStop(1,'transparent');
    ctx.fillStyle=hg; ctx.fillRect(0,0,w,h);
    // particles
    for(let i=0;i<90;i++){
      const x=Math.random()*w, y=Math.random()*h, r=Math.random()*2.2+0.3;
      ctx.fillStyle = `rgba(255,255,255,${Math.random()*0.12})`;
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
    }
    dom.takeoverArt.style.background = `radial-gradient(ellipse at 60% 35%, ${pal.a}55, transparent 60%), linear-gradient(180deg, ${pal.a}88, ${pal.b}cc)`;
  }

  /* ---------- Navigation ---------- */
  function drillIn() {
    if (state.inSub) return;
    state.inSub = true;
    Audio.confirm();
    layoutCategories(true);
    layoutItems(true);
    scheduleTakeover();
  }
  function drillOut() {
    if (!state.inSub) return false;
    state.inSub = false;
    Audio.back();
    hideTakeover(); clearTakeoverTimer();
    layoutCategories(true);
    layoutItems(true);
    return true;
  }

  function switchCategory(i) {
    state.cat = i;
    state.inSub = false;
    Audio.move();
    hideTakeover(); clearTakeoverTimer();
    layoutCategories(true); renderItems(true);
  }
  function requestGameGate(i) {
    if (D.categories[i] && D.categories[i].id === 'game' && !state.gameGateAccepted) {
      if (global.XMBGate && typeof global.XMBGate.isDismissed === 'function' && global.XMBGate.isDismissed()) {
        state.gameGateAccepted = true;
        switchCategory(i);
        return;
      }
      if (global.XMBGate && typeof global.XMBGate.show === 'function') {
        global.XMBGate.show(() => {
          state.gameGateAccepted = true;
          switchCategory(i);
        });
      } else {
        state.gameGateAccepted = true;
        switchCategory(i);
      }
      return;
    }
    switchCategory(i);
  }
  function onCatClick(i) {
    if (!state.booted || state.modal || state.game || state.drawer) return;
    if (i === state.cat) {
      if (!state.inSub) { drillIn(); }
      else { activateCurrent(); }
      return;
    }
    requestGameGate(i);
  }
  function onItemClick(i) {
    if (!state.booted || state.modal || state.game || state.drawer) return;
    const sel = state.itemIndex[state.cat] || 0;
    if (i === sel) { if (!state.inSub) { drillIn(); } else { activateCurrent(); } return; }
    state.itemIndex[state.cat] = i;
    state.inSub = true;
    Audio.move();
    layoutCategories(true);
    layoutItems(true);
    scheduleTakeover();
  }

  function moveCat(dir) {
    if (state.inSub) { drillOut(); return; }
    const n = state.cat + dir;
    if (n < 0 || n >= D.categories.length) { Audio.error(); return; }
    requestGameGate(n);
  }
  function moveItem(dir) {
    if (!state.inSub) { drillIn(); return; }
    const cat = curCat();
    const idx = state.itemIndex[state.cat] || 0;
    const n = idx + dir;
    if (n < 0 || n >= cat.items.length) { Audio.error(); return; }
    state.itemIndex[state.cat] = n;
    Audio.move();
    layoutItems(true);
    scheduleTakeover();
  }

  function activateCurrent() {
    if (state.drawer) { activateDrawer(); return; }
    if (!state.inSub) { drillIn(); return; }
    const item = curItem();
    if (!item) return;
    Audio.confirm();
    global.XMBApps.dispatch(item, api);
  }
  function backAction() {
    if (state.drawer) { closeDrawer(); Audio.back(); return; }
    if (state.modal) { closeModal(); Audio.back(); return; }
    if (drillOut()) return;
    Audio.back();
  }

  /* ---------- Options drawer ---------- */
  const drawerActions = [
    { id:'info', label:'Information', icon:'info', run: () => global.XMBApps.openInfo(curItem(), api) },
    { id:'copy', label:'Copy', icon:'copy', run: () => showToast('Copy', 'Item copied to clipboard (simulated).', 'copy') },
    { id:'delete', label:'Delete', icon:'trash', run: () => showToast('Delete', 'This item cannot be deleted.', 'trash') },
    { id:'sort', label:'Sort', icon:'sort', run: () => showToast('Sort', 'Items sorted by name (simulated).', 'sort') },
    { id:'search', label:'Search', icon:'search', run: () => showToast('Search', 'Search is not available here.', 'search') },
    { id:'settings', label:'Settings', icon:'settings', run: () => global.XMBApps.openSettings(api) },
  ];
  function openDrawer() {
    state.drawer = true; state.drawerIndex = 0;
    dom.drawerScrim.classList.add('open');
    dom.drawer.classList.add('open');
    renderDrawer();
    Audio.drawer();
  }
  function closeDrawer() {
    state.drawer = false;
    dom.drawerScrim.classList.remove('open');
    dom.drawer.classList.remove('open');
  }
  function renderDrawer() {
    const item = curItem();
    dom.drawer.innerHTML = `
      <div class="drawer-head"><div class="drawer-kicker">OPTIONS</div><div class="drawer-title"></div></div>
      <div class="drawer-list"></div>`;
    dom.drawer.querySelector('.drawer-title').textContent = item ? item.label : 'Options';
    const list = dom.drawer.querySelector('.drawer-list');
    drawerActions.forEach((a, i) => {
      const b = document.createElement('button');
      b.type='button'; b.className='drawer-item' + (i===state.drawerIndex?' selected':'');
      b.innerHTML = `${icon(a.icon)}<span class="drawer-label"></span><span class="key-hint"></span>`;
      b.querySelector('.drawer-label').textContent = a.label;
      b.addEventListener('click', () => { state.drawerIndex=i; activateDrawer(); });
      list.appendChild(b);
    });
  }
  function updateDrawer() {
    qsa('.drawer-item', dom.drawer).forEach((el,i)=> el.classList.toggle('selected', i===state.drawerIndex));
  }
  function activateDrawer() {
    const a = drawerActions[state.drawerIndex];
    closeDrawer();
    if (a && a.run) a.run();
  }

  /* ---------- Modal ---------- */
  function openModal(opts) {
    closeModal();
    state.modal = opts;
    dom.modalRoot.classList.add('open');
    dom.modalRoot.innerHTML = '';
    const modal = document.createElement('div');
    modal.className = `ps-modal ${opts.wide?'wide':''} ${opts.narrow?'narrow':''} ${opts.className||''}`.trim();
    modal.innerHTML = `
      <div class="modal-head">
        <span class="modal-icon">${icon(opts.icon||'info')}</span>
        <h2></h2>
        <button class="modal-close" aria-label="Close">${icon('close')}</button>
      </div>
      <div class="modal-body"></div>
      ${opts.noFoot ? '' : '<div class="modal-foot"></div>'}`;
    modal.querySelector('h2').textContent = opts.title || '';
    modal.querySelector('.modal-close').addEventListener('click', () => { closeModal(); Audio.back(); });
    const body = modal.querySelector('.modal-body');
    const foot = modal.querySelector('.modal-foot');
    if (opts.render) opts.render(body, foot, api);
    if (foot && !foot.children.length && !opts.noFoot) {
      const ok = document.createElement('button');
      ok.className='ps-btn primary'; ok.textContent = opts.okText || 'OK';
      ok.addEventListener('click', () => { closeModal(); Audio.confirm(); });
      foot.appendChild(ok);
    }
    dom.modalRoot.appendChild(modal);
    dom.modalRoot.addEventListener('click', modalBgClose);
  }
  function modalBgClose(e) { if (e.target === dom.modalRoot) { closeModal(); Audio.back(); } }
  function closeModal() {
    const prev = state.modal;
    state.modal = null;
    dom.modalRoot.classList.remove('open');
    dom.modalRoot.innerHTML = '';
    dom.modalRoot.removeEventListener('click', modalBgClose);
    if (prev && typeof prev.onClose === 'function') {
      try { prev.onClose(); } catch (_) { /* non-fatal */ }
    }
  }

  /* ---------- Boot ---------- */
  function updateBootScale() {
    if (!dom.boot) return;
    const scale = Math.max(window.innerWidth / 1920, window.innerHeight / 1080) || 1;
    dom.boot.style.setProperty('--ny-scale', scale.toFixed(4));
  }
  function showBoot() {
    state.bootPhase = 'warning';
    dom.boot.dataset.phase = 'warning';
    dom.boot.classList.remove('ny-boot-running');
    dom.boot.style.display = 'grid';
    updateBootScale();
    dom.xmb.style.visibility = 'hidden';
    dom.xmb.style.opacity = '0';
  }
  function playBootSound() {
    if (Audio && Audio.unlock) try { Audio.unlock(); } catch (_) {}
    const audio = $('bootAudio');
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = 1.0;
        const p = audio.play();
        if (p && p.catch) p.catch(() => { if (Audio && Audio.coldboot) Audio.coldboot(); });
        return;
      } catch (_) { /* fallback below */ }
    }
    if (Audio && Audio.coldboot) Audio.coldboot();
  }

  function stopBootSound() {
    const audio = $('bootAudio');
    if (!audio) return;
    try { audio.pause(); audio.currentTime = 0; } catch (_) {}
  }

  function startColdboot() {
    if (state.bootPhase === 'coldboot' || state.booted) return;
    updateBootScale();
    state.bootPhase = 'coldboot';
    dom.boot.dataset.phase = 'coldboot';
    // Starts the New Year sleigh flight and the subsequent logo reveal.
    dom.boot.classList.add('ny-boot-running');
    playBootSound();
    setTimeout(() => { if (state.bootPhase === 'coldboot') finishBoot(); }, 6200);
  }
  function finishBoot() {
    if (state.booted) return;
    stopBootSound();
    state.booted = true; state.bootPhase = 'done';
    dom.boot.classList.add('hide');
    setTimeout(() => { dom.boot.style.display = 'none'; }, 900);
    dom.xmb.style.visibility = 'visible';
    requestAnimationFrame(() => { dom.xmb.style.opacity = '1'; });
    renderStatus();
    renderCategories();
    renderItems(false);
    applyTheme();
    showToast('PlayEmulator 3', 'System ready. Sign in to use your profile and friends.', 'user');
  }
  let lastSkipAt = -Infinity;
  function skipBoot() {
    if (state.booted) return;
    // One physical key press / click / wheel gesture advances exactly one boot
    // phase; without this guard bubbling listeners skipped both phases at once.
    const now = performance.now();
    if (now - lastSkipAt < 400) return;
    lastSkipAt = now;
    if (state.bootPhase === 'warning') startColdboot();
    else if (state.bootPhase === 'coldboot') finishBoot();
  }

  /* ---------- Input ---------- */
  let wheelAccum = 0;
  function onWheel(e) {
    if (!state.booted) { skipBoot(); return; }
    if (state.modal || state.game || state.drawer) return;
    wheelAccum += e.deltaY;
    const threshold = 40;
    if (wheelAccum >= threshold) { wheelAccum = 0; moveItem(1); }
    else if (wheelAccum <= -threshold) { wheelAccum = 0; moveItem(-1); }
  }
  function onKey(e) {
    const k = e.key;
    if (!state.booted) {
      if ([' ', 'Enter', 'Escape'].includes(k) || k.length === 1) { e.preventDefault(); skipBoot(); }
      return;
    }
    if (state.game) {
      if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); backAction(); }
      return; // game handles its own keys
    }
    if (state.modal) {
      const target = e.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' || target.isContentEditable);
      if (k === 'Escape' || (k === 'Backspace' && !typing)) {
        e.preventDefault(); closeModal(); Audio.back();
      }
      return;
    }
    if (state.drawer) {
      if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); closeDrawer(); Audio.back(); return; }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); state.drawerIndex = Math.max(0, state.drawerIndex-1); Audio.move(); updateDrawer(); return; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); state.drawerIndex = Math.min(drawerActions.length-1, state.drawerIndex+1); Audio.move(); updateDrawer(); return; }
      if (k === 'Enter' || k === ' ') { e.preventDefault(); activateDrawer(); return; }
      return;
    }
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); moveCat(-1); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); moveCat(1); }
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); moveItem(-1); }
    else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); moveItem(1); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); activateCurrent(); }
    else if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); backAction(); }
    else if (k === 'Tab' || k === 'm' || k === 'M') { e.preventDefault(); state.drawer ? closeDrawer() : openDrawer(); }
    else if (k === 'n' || k === 'N') { e.preventDefault(); global.XMBApps.nextTrack(api); }
    else if (k === 'p' || k === 'P') { e.preventDefault(); global.XMBApps.toggleMusic(api); }
  }
  function onClick(e) {
    if (!state.booted) { skipBoot(); return; }
  }
  function onContext(e) {
    e.preventDefault();
    if (!state.booted) return;
    if (state.modal || state.game) return;
    state.drawer ? closeDrawer() : openDrawer();
  }

  /* ---------- Public API for apps/games/main ---------- */
  const api = {
    state, dom, D, icon, Audio,
    showToast, showUpdateNotice, openModal, closeModal, openDrawer, closeDrawer,
    applyTheme, renderStatus, renderItems, renderCategories, layoutItems, layoutCategories,
    showTakeover, hideTakeover, fmtClock, effectiveBrightness, activeTheme,
    getState: () => state,
    setSetting: (k,v) => { state.settings[k]=v; if(k==='keyTone') Audio.setKeyTone(v); applyTheme(); renderStatus(); },
    setCustomBackground: (dataUrl, selectTheme) => {
      state.customBackgroundUrl = typeof dataUrl === 'string' ? dataUrl : '';
      if (selectTheme) api.setSetting('theme', 'custom');
      else applyTheme();
    },
  };

  function init() {
    cacheDom();
    Audio.setKeyTone(state.settings.keyTone);
    renderStatus();
    applyTheme();
    showBoot();

    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('click', onClick);
    window.addEventListener('contextmenu', onContext);
    dom.drawerScrim.addEventListener('click', () => { closeDrawer(); Audio.back(); });

    setInterval(tickClock, 1000);
    setInterval(applyTheme, 60000); // day/night drift
    window.addEventListener('resize', () => { updateBootScale(); layoutCategories(false); layoutItems(false); if (state.takeoverKey) renderTakeoverArt(state.takeoverKey, state.takeoverItem); });
    window.addEventListener('pe3:languagechange', () => { renderCategories(false); renderItems(false); renderStatus(); });

    // expose
    global.XMB = api;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})(window);
