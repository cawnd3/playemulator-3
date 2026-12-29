/* ============================================================
   icons.js — high-craft PlayEmulator 3 XMB monochromatic glass SVG icons
   White silhouettes with metallic vertical gradients, thick
   authentic proportions, soft PlayEmulator 3-style outer bloom on focus.
   ============================================================ */
(function (global) {
  'use strict';

  const G = 'url(#xmbGlass)';
  const GD = 'url(#xmbGlassDim)';
  const GS = 'url(#xmbShine)';

  function svg(inner, cls, fill, stroke, sw) {
    return `<svg viewBox="0 0 64 64" class="${cls||'xmb-svg'}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" ` +
      `fill="${fill||'none'}" stroke="${stroke||G}" stroke-width="${sw||2.8}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  }
  function solid(inner, cls) { return svg(inner, cls, G, 'none', 0); }
  function wrap(inner, cls) { return svg(inner, cls); }

  function trophy(letter, cls) {
    return wrap(`
      <path d="M21 10h22v10c0 9.5-4.8 15-11 15s-11-5.5-11-15z" fill="${GD}"/>
      <path d="M21 13h-7v6c0 5.5 3.4 9 8 9M43 13h7v6c0 5.5-3.4 9-8 9"/>
      <path d="M28 35v7h8v-7M18 48h28M23 42h18l3 6H20z" fill="${GD}"/>
      <text x="32" y="27" font-family="Arial Black,Arial,sans-serif" font-size="11" font-weight="900" text-anchor="middle" fill="#0b1420" stroke="none">${letter}</text>`, cls);
  }

  const I = {};

  // Categories - thick, iconic, PlayEmulator 3 proportions
  I.users = wrap(`
    <circle cx="24" cy="20" r="8.5" fill="${GD}"/>
    <path d="M8 48c0-9.5 7-16 16-16s16 6.5 16 16" fill="${GD}"/>
    <circle cx="44" cy="24" r="6.5" fill="${GD}" opacity=".72"/>
    <path d="M38 41c8.5-1 15.5 3.5 18 10" opacity=".72"/>`);

  I.settings = wrap(`
    <path d="M32 6l4.5 6.5 7.5-2 2.8 7.5 6.5 4.3-2 7.7 2 7.7-6.5 4.3-2.8 7.5-7.5-2L32 58l-4.5-6.5-7.5 2-2.8-7.5-6.5-4.3 2-7.7-2-7.7 6.5-4.3 2.8-7.5 7.5 2z" fill="${GD}"/>
    <circle cx="32" cy="32" r="9.5" fill="rgba(10,16,28,.55)" stroke="${G}" stroke-width="2.5"/>
    <circle cx="32" cy="32" r="4.5" fill="${G}" stroke="none"/>`);

  I.photo = wrap(`
    <rect x="7" y="12" width="50" height="40" rx="5" fill="${GD}"/>
    <circle cx="21" cy="25" r="5.5" fill="rgba(10,16,28,.35)" stroke="${G}" stroke-width="2"/>
    <path d="M11 46l14-14 9 9 8-7 11 12" stroke-width="3"/>`);

  I.music = wrap(`
    <path d="M24 46V16l28-5v30" fill="none" stroke-width="3.2"/>
    <ellipse cx="17" cy="47" rx="7.5" ry="5.5" fill="${GD}" stroke="none"/>
    <ellipse cx="45" cy="42" rx="7.5" ry="5.5" fill="${GD}" stroke="none"/>
    <path d="M24 16l28-5" stroke-width="3.2"/>`);

  I.video = wrap(`
    <rect x="6" y="13" width="52" height="38" rx="4" fill="${GD}"/>
    <path d="M6 23h52M6 41h52M19 13v38M45 13v38" stroke-width="2.2"/>
    <path d="M27 27l11 5.5-11 5.5z" fill="${G}" stroke="none"/>`);

  I.game = wrap(`
    <path d="M19 22h26c8.5 0 14 6 14 14.5S54 50 47 50c-4.2 0-7.5-2.2-9.5-5.5h-11C24.5 47.8 21.2 50 17 50c-7 0-12-6-12-13.5S10.5 22 19 22z" fill="${GD}"/>
    <path d="M17 30v9M12.5 34.5h9" stroke-width="3"/>
    <circle cx="44" cy="31" r="2.8" fill="${G}" stroke="none"/>
    <circle cx="50" cy="37" r="2.8" fill="${G}" stroke="none"/>`);

  I.network = wrap(`
    <circle cx="32" cy="32" r="24" fill="${GD}"/>
    <path d="M8 32h48M32 8c8.5 7.5 13 15.5 13 24s-4.5 16.5-13 24c-8.5-7.5-13-15.5-13-24S23.5 15.5 32 8z"/>
    <path d="M13 19c10 6 28 6 38 0M13 45c10-6 28-6 38 0" opacity=".7"/>`);

  I.psn = wrap(`
    <rect x="4" y="15" width="39" height="34" rx="8" fill="${GD}"/>
    <path d="M13 40V24h7a5.5 5.5 0 0 1 0 11H13" stroke-width="2.8"/>
    <path d="M29 24v16M29 24h10M29 32h7.5M29 40h10" stroke-width="2.8"/>
    <path d="M48 20c5.5 2.5 8.5 8 8.5 14s-3 11.5-8.5 14" stroke-width="2.8" opacity=".85"/>
    <path d="M46 28c2.6 1.5 4 4.2 4 7s-1.4 5.5-4 7" stroke-width="2.2" opacity=".6"/>`);

  I.friends = wrap(`
    <circle cx="22" cy="22" r="8.5" fill="${GD}"/>
    <circle cx="43" cy="25" r="6.5" fill="${GD}" opacity=".75"/>
    <path d="M6 49c0-9.5 7-16 16-16s16 6.5 16 16" fill="${GD}"/>
    <path d="M37 42c7.5-1 14 3.5 16 10" opacity=".75"/>
    <path d="M52 9l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8z" fill="${G}" stroke="none"/>`);

  // Official Channel One ("Первый канал") logomark, exact path from 1tv.ru header SVG.
  I.channelOne = solid(`
    <g transform="translate(14.5 9.5) scale(1.25)">
      <path fill-rule="evenodd" d="m0 13.57 1.307-4.616L28 0l-8.773 31.385-10.08 2.769 7.28-26.123zM2.427 36l6.626-24 5.227-1.754-6.813 24.37z"/>
    </g>`);

  // Sub-item icons
  I.power = wrap(`<path d="M32 8v23" stroke-width="3.6"/><path d="M19 14a22 22 0 1 0 26 0" stroke-width="3.8"/>`);
  I.user = wrap(`<circle cx="32" cy="20" r="11" fill="${GD}"/><path d="M10 53c0-12.5 10-21 22-21s22 8.5 22 21" fill="${GD}"/>`);
  I.userPlus = wrap(`<circle cx="25" cy="21" r="9.5" fill="${GD}"/><path d="M7 50c0-11.5 8-19 18-19 4.2 0 8 1.4 11 3.8"/><path d="M49 30v15M41.5 37.5h15" stroke-width="3"/>`);
  I.check = wrap(`<path d="M11 33l12 12 30-31" stroke-width="4.2"/>`);
  I.update = wrap(`<path d="M51 24A20 20 0 0 0 15 19l-6 6"/><path d="M9 12v13h13"/><path d="M13 40a20 20 0 0 0 36 5l6-6"/><path d="M55 52V39H42"/>`);
  I.palette = wrap(`<path d="M32 8a24 24 0 0 0 0 48c4.2 0 6.5-3 6.5-6.5 0-4-3.5-5-3.5-9 0-3.2 2.3-5.5 5.5-5.5H46c7 0 11-5 11-12C57 14.5 46 8 32 8z" fill="${GD}"/><circle cx="22" cy="25" r="3" fill="${G}" stroke="none"/><circle cx="31" cy="19" r="3" fill="${G}" stroke="none"/><circle cx="41" cy="23" r="3" fill="${G}" stroke="none"/><circle cx="20" cy="37" r="3" fill="${G}" stroke="none"/>`);
  I.clock = wrap(`<circle cx="32" cy="32" r="24" fill="${GD}"/><path d="M32 16v17l12 7" stroke-width="3.2"/>`);
  I.display = wrap(`<rect x="6" y="10" width="52" height="36" rx="4" fill="${GD}"/><path d="M24 53h16M32 46v7"/><path d="M13 35l9-10 7 8 10-13 12 15" opacity=".7"/>`);
  I.sound = wrap(`<path d="M11 24h10l13-11v38L21 40H11z" fill="${GD}"/><path d="M41 23c6.5 5 6.5 13 0 18M47 17c10.5 8.5 10.5 21.5 0 30" opacity=".85"/>`);
  I.globe = I.network;
  I.info = wrap(`<circle cx="32" cy="32" r="24" fill="${GD}"/><path d="M32 27v19" stroke-width="3.4"/><circle cx="32" cy="18.5" r="2.8" fill="${G}" stroke="none"/>`);
  I.infoSmall = I.info;
  I.gallery = wrap(`<rect x="6" y="9" width="36" height="30" rx="3" fill="${GD}"/><rect x="22" y="25" width="36" height="30" rx="3" fill="${GD}"/><circle cx="16" cy="19" r="3.2"/><path d="M9 35l10-9 8 8M28 48l9-9 7 7 8-9"/>`);
  I.calendar = wrap(`<rect x="8" y="13" width="48" height="44" rx="4" fill="${GD}"/><path d="M8 26h48M20 8v10M44 8v10"/><path d="M18 35h7v7h-7zM29 35h7v7h-7zM40 35h7v7h-7zM18 46h7v7h-7zM29 46h7v7h-7z" fill="${G}" stroke="none" opacity=".7"/>`);
  I.usb = wrap(`<rect x="17" y="7" width="30" height="19" rx="3" fill="${GD}"/><path d="M32 26v20M22 46h20l-10 11z" fill="${GD}"/><circle cx="26" cy="14" r="2" fill="#0b1420" stroke="none"/><circle cx="38" cy="14" r="2" fill="#0b1420" stroke="none"/>`);
  I.playlist = wrap(`<path d="M11 16h36M11 26h36M11 36h24" stroke-width="3"/><path d="M40 48V28l17-3v20"/><ellipse cx="35.5" cy="48" rx="5.5" ry="4.5" fill="${GD}" stroke="none"/><ellipse cx="52.5" cy="45" rx="5.5" ry="4.5" fill="${GD}" stroke="none"/>`);
  I.note = I.music;
  I.synth = wrap(`<rect x="5" y="21" width="54" height="27" rx="4" fill="${GD}"/><path d="M11 28h7v13h-7zM22 28h7v13h-7zM33 28h7v13h-7zM44 28h7v13h-7z" fill="rgba(10,16,28,.35)" stroke="${G}" stroke-width="1.5"/><path d="M5 21l7-9h7l6 9M27 21l7-9h7l6 9" opacity=".8"/>`);
  I.search = wrap(`<circle cx="27" cy="27" r="16" fill="${GD}"/><path d="M39 39l16 16" stroke-width="3.8"/>`);
  I.disc = wrap(`<circle cx="32" cy="32" r="24" fill="${GD}"/><circle cx="32" cy="32" r="5.5" fill="rgba(10,16,28,.5)"/><path d="M16 19c11 5.5 21 5.5 32 0M16 45c11-5.5 21-5.5 32 0" opacity=".5"/>`);
  I.videoEditor = wrap(`<rect x="5" y="12" width="54" height="40" rx="4" fill="${GD}"/><path d="M5 24h54"/><path d="M15 18h9M30 18h20"/><path d="M26.5 31.5l11 6.5-11 6.5z" fill="${G}" stroke="none"/>`);
  I.mediaServer = wrap(`<rect x="8" y="9" width="48" height="15" rx="3" fill="${GD}"/><rect x="8" y="27" width="48" height="15" rx="3" fill="${GD}"/><rect x="8" y="45" width="48" height="10" rx="3" fill="${GD}"/><circle cx="16" cy="16.5" r="2.2" fill="#0b1420" stroke="none"/><circle cx="16" cy="34.5" r="2.2" fill="#0b1420" stroke="none"/><path d="M29 16.5h19M29 34.5h19M29 50h19" opacity=".7"/>`);
  I.gameData = wrap(`<path d="M32 7l21 12v26L32 57 11 45V19z" fill="${GD}"/><path d="M11 19l21 12 21-12M32 31v26"/><path d="M21.5 13l21 12" opacity=".5"/>`);
  I.saveData = wrap(`<rect x="12" y="7" width="40" height="50" rx="4" fill="${GD}"/><path d="M20 18h24M20 26h24M20 34h17"/><circle cx="41" cy="45" r="6.5" fill="rgba(10,16,28,.4)"/><path d="M38 45h6M41 42v6"/>`);
  I.trophy = trophy('★');
  I.trophyPlatinum = trophy('P');
  I.trophyGold = trophy('G');
  I.trophySilver = trophy('S');
  I.trophyBronze = trophy('B');
  I.store = wrap(`<path d="M11 23h42l-4 32H15z" fill="${GD}"/><path d="M21 23v-6a11 11 0 0 1 22 0v6"/><path d="M23 39h18" stroke-width="3.2"/>`);
  I.gamepad = I.game;
  I.browser = wrap(`<rect x="6" y="11" width="52" height="42" rx="4" fill="${GD}"/><path d="M6 22h52M12 16.5h4M19 16.5h4"/><path d="M16 32h13v13H16zM34 32h14v4H34zM34 41h11v4H34z" fill="${G}" stroke="none" opacity=".65"/>`);
  I.remotePlay = wrap(`<rect x="7" y="9" width="32" height="40" rx="4" fill="${GD}"/><path d="M47 26l11 7-11 7z" fill="${GD}"/><path d="M15 41h16"/>`);
  I.manual = wrap(`<path d="M9 12c8.5-3 17-3 23 1v41c-6-4-14.5-4-23-1z" fill="${GD}"/><path d="M55 12c-8.5-3-17-3-23 1v41c6-4 14.5-4 23-1z" fill="${GD}"/><path d="M16 25h10M16 33h10M38 25h10M38 33h10"/>`);
  I.signIn = wrap(`<path d="M28 7h-10a6 6 0 0 0-6 6v38a6 6 0 0 0 6 6h10"/><path d="M37 21l11 11-11 11M48 32H22" stroke-width="3.4"/>`);
  I.news = wrap(`<path d="M7 15c13-5 27-5 42 1l8 5v33c-13-5-27-5-42 0l-8-4z" fill="${GD}"/><path d="M17 26h24M17 34h30M17 42h21"/>`);
  I.home = wrap(`<path d="M7 30L32 9l25 21" stroke-width="3.2"/><path d="M14 28v28h36V28" fill="${GD}"/><path d="M27 56V39h10v17"/>`);
  I.block = wrap(`<circle cx="32" cy="32" r="24" fill="${GD}"/><path d="M15 15l34 34" stroke-width="3.8"/>`);
  I.addFriend = wrap(`<circle cx="25" cy="22" r="9.5" fill="${GD}"/><path d="M7 50c0-11.5 8-19 18-19 4 0 7.5 1 10.5 3"/><path d="M48 28v17M39.5 36.5h17" stroke-width="3"/>`);
  I.playersMet = wrap(`<circle cx="22" cy="23" r="8.5" fill="${GD}"/><circle cx="43" cy="23" r="8.5" fill="${GD}"/><path d="M6 50c0-10.5 7-18 16-18s16 7.5 16 18M36 50c0-9.5 5.5-16 13-16s13 6.5 13 16"/>`);
  I.message = wrap(`<rect x="6" y="11" width="52" height="38" rx="5" fill="${GD}"/><path d="M6 18l26 18 26-18"/><path d="M17 57l11-8h8l11 8" opacity=".6"/>`);
  I.online = wrap(`<circle cx="32" cy="32" r="24" fill="${GD}"/><path d="M16 38c5.5-6.5 11-10 16-10s10.5 3.5 16 10M22 45c3.5-3.5 6.5-5 10-5s6.5 1.5 10 5"/><circle cx="32" cy="23" r="3.8" fill="${G}" stroke="none"/>`);
  I.wifi = wrap(`<path d="M7 23c16-14 34-14 50 0M14 33c11.5-10 24.5-10 36 0M21 43c7-6 15-6 22 0"/><circle cx="32" cy="51" r="3.2" fill="${G}" stroke="none"/>`);

  I.close = wrap(`<path d="M14 14l36 36M50 14L14 50" stroke-width="3.4"/>`);
  I.play = solid(`<path d="M20 12l34 20-34 20z"/>`);
  I.pause = solid(`<rect x="17" y="12" width="11" height="40" rx="2"/><rect x="36" y="12" width="11" height="40" rx="2"/>`);
  I.next = solid(`<path d="M13 12l28 20-28 20z"/><rect x="45" y="12" width="8" height="40" rx="2"/>`);
  I.prev = solid(`<path d="M51 12L23 32l28 20z"/><rect x="11" y="12" width="8" height="40" rx="2"/>`);
  I.volume = wrap(`<path d="M9 24h10l13-11v38L19 40H9z" fill="${GD}"/><path d="M38 24c5.5 5 5.5 11 0 16M45 18c10 9 10 19 0 28"/>`);
  I.trash = wrap(`<path d="M13 18h38M23 18v-6h18v6M18 18l3 38h22l3-38M27 27v21M37 27v21"/>`);
  I.copy = wrap(`<rect x="20" y="20" width="36" height="36" rx="4" fill="${GD}"/><path d="M44 20v-8a4 4 0 0 0-4-4H12a4 4 0 0 0-4 4v28a4 4 0 0 0 4 4h8"/>`);
  I.sort = wrap(`<path d="M17 13v38M17 51l-8-8M17 51l8-8M37 17h20M37 27h15M37 37h11M37 47h7"/>`);
  I.group = wrap(`<rect x="6" y="9" width="24" height="20" rx="3" fill="${GD}"/><rect x="34" y="9" width="24" height="20" rx="3" fill="${GD}"/><rect x="20" y="35" width="24" height="20" rx="3" fill="${GD}"/>`);
  I.back = wrap(`<path d="M39 13L21 32l18 19" stroke-width="3.4"/>`);
  I.arrowRight = wrap(`<path d="M25 13l18 19-18 19" stroke-width="3.4"/>`);
  I.keyboard = wrap(`<rect x="4" y="16" width="56" height="33" rx="4" fill="${GD}"/><path d="M11 24h6M21 24h6M31 24h6M41 24h6M51 24h2M11 33h6M21 33h6M31 33h6M41 33h6M51 33h2M17 42h30" stroke-width="3"/>`);
  I.sparkle = wrap(`<path d="M32 6l4.5 16 16 4.5-16 4.5-4.5 16-4.5-16-16-4.5 16-4.5z" fill="${GD}"/><path d="M52 44l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="${G}" stroke="none"/>`);
  I.folder = wrap(`<path d="M6 16h19l5 7h28v32H6z" fill="${GD}"/>`);

  // Avatar as inline SVG
  I.avatar = `<svg viewBox="0 0 64 64" class="xmb-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="avG" cx="35%" cy="28%" r="75%"><stop offset="0%" stop-color="#fff" stop-opacity=".95"/><stop offset="45%" stop-color="#9fb2c6" stop-opacity=".75"/><stop offset="100%" stop-color="#2d3d52" stop-opacity=".95"/></radialGradient></defs><circle cx="32" cy="32" r="30" fill="url(#avG)"/><circle cx="32" cy="24" r="10" fill="rgba(255,255,255,.85)"/><path d="M13 55c1-12.5 8.5-19 19-19s18 6.5 19 19z" fill="rgba(255,255,255,.65)"/></svg>`;

  I._fallback = I.info;
  global.XMB_ICONS = I;
  global.xmbIcon = function (key, cls) {
    const s = I[key] || I._fallback;
    return cls ? s.replace('class="xmb-svg"', `class="${cls}"`) : s;
  };
})(window);
