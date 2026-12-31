/* ============================================================
   countdown.js — regional (device local time) New Year countdown
   Shown in the top-left corner of the XMB and updates every second.
   ============================================================ */
(function (global) {
  'use strict';

  const NODE_ID = 'nyCountdown';
  const BOOT_NODE_ID = 'bootCountdown';
  let timer = 0;
  let nodes = [];
  let festiveState = false;

  function pad(n) { return String(n).padStart(2, '0'); }

  function localUtcOffset(d) {
    const mins = -d.getTimezoneOffset();
    const sign = mins >= 0 ? '+' : '-';
    const abs = Math.abs(mins);
    const hh = Math.floor(abs / 60);
    const mm = abs % 60;
    return 'UTC' + sign + hh + (mm ? ':' + pad(mm) : '');
  }

  function nextNewYear(now) {
    // Date(year, 0, 1, ...) is interpreted in the user's regional timezone,
    // so DST and local midnight are handled automatically by the runtime.
    return new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
  }

  function render() {
    if (!nodes.length) return;
    const I = global.XMBI18n || { t: (x) => x };
    const now = new Date();
    const target = nextNewYear(now);
    let diff = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
    const days = Math.floor(diff / 86400); diff %= 86400;
    const hours = Math.floor(diff / 3600); diff %= 3600;
    const minutes = Math.floor(diff / 60);
    const seconds = diff % 60;

    const label = String(I.t('New Year countdown label')).replace('{year}', String(target.getFullYear()));
    const unit = I.t('days short');
    const time = `${days}${unit} ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    const tz = localUtcOffset(now);
    const iana = (global.Intl && global.Intl.DateTimeFormat)
      ? global.Intl.DateTimeFormat().resolvedOptions().timeZone : '';

    for (const node of nodes) {
      if (!node.isConnected) continue;
      if (!node.querySelector('.nyc-label')) {
        node.innerHTML =
          `<span class="nyc-label"></span><span class="nyc-time"></span><span class="nyc-tz"></span>`;
      }
      node.querySelector('.nyc-label').textContent = label;
      node.querySelector('.nyc-time').textContent = time;
      node.querySelector('.nyc-tz').textContent = tz;
      node.title = iana ? `${tz} · ${iana}` : tz;
      node.setAttribute('aria-label', `${label} ${time} ${tz}`);
    }
  }

  function start() {
    if (timer) return;
    nodes = [NODE_ID, BOOT_NODE_ID].map(id => document.getElementById(id)).filter(Boolean);
    if (!nodes.length) return;
    render();
    timer = global.setInterval(render, 1000);
    global.addEventListener('focus', render);
    document.addEventListener('visibilitychange', render);
    global.addEventListener('pe3:languagechange', render);
  }

  function syncFestive(active) {
    festiveState = !!active;
    const main = document.getElementById(NODE_ID);
    if (main) main.classList.toggle('festive', festiveState);
  }

  global.XMBCountdown = { start, render, syncFestive, nextNewYear, localUtcOffset };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})(window);
