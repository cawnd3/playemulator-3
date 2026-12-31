/* ============================================================
   main.js — boot, shader init, global wiring
   ============================================================ */
(function (global) {
  'use strict';

  function updateAccountLabels() {
    const account = global.XMBAccount;
    const D = global.XMB_DATA;
    if (!account || !D || !D.categories) return;
    const find = (categoryId, itemId) => {
      const category = D.categories.find(c => c.id === categoryId);
      return category && category.items.find(i => i.id === itemId);
    };
    const signed = !!(account.user);
    const user = account.user;

    const usersItem = find('users', 'user1');
    if (usersItem) {
      usersItem.label = signed ? user.displayName + (user.verified ? ' ✓' : '') : 'Not signed in';
      usersItem.sub = signed
        ? (user.email || user.username || 'Official site account') + ' · ' + user.friendCode
        : 'Register on the official site to save your profile';
    }

    const psnItem = find('psn', 'signIn');
    if (psnItem) {
      psnItem.label = signed ? 'Account' : 'Sign In / Account Management';
      psnItem.sub = signed ? (user.email || user.username || 'Official site account') + ' · ' + user.friendCode : 'Not signed in';
    }

    const friendsItem = find('friends', 'onlineFriends');
    if (friendsItem) {
      friendsItem.label = signed ? 'My Friends' : 'My Friends';
      friendsItem.sub = signed ? 'View your friends list' : 'Sign in to see friends';
    }

    if (global.XMB && global.XMB.getState().booted) global.XMB.renderItems(false);
  }

  function boot() {
    const canvas = document.getElementById('glcanvas');
    if (canvas && global.XMBShader) {
      try {
        global.xmbShader = new global.XMBShader(canvas);
        const s = global.XMB && global.XMB.state && global.XMB.state.settings;
        if (s) global.xmbShader.setTheme(global.XMB.activeTheme(), global.XMB.effectiveBrightness(), s.sparkles);
      } catch (e) {
        console.warn('XMB shader init failed', e);
      }
    }

    // Unlock audio on first gesture
    const unlock = () => {
      if (global.XMBAudio) global.XMBAudio.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    // Start hint pulse is in CSS; nothing else needed.
    // Ensure XMB is hidden until boot finishes (xmb.js handles visibility)
    const xmb = document.getElementById('xmb');
    if (xmb) { xmb.style.opacity = '0'; xmb.style.transition = 'opacity .6s ease'; }

    // Periodic player bar progress animation
    setInterval(() => {
      const bar = document.getElementById('mpBar');
      if (bar) {
        let w = parseFloat(bar.style.width) || 0;
        w += 0.4; if (w > 100) w = 0;
        bar.style.width = w + '%';
      }
    }, 250);

    console.log('[PlayEmulator 3 XMB] Initialized');

    if (global.XMBAccount) {
      global.XMBAccount.onChange(updateAccountLabels);
      global.XMBAccount.restore().catch(err => {
        console.warn('[PlayEmulator 3] Account restore failed', err);
      });
    }

    if (global.XMBUpdates) global.XMBUpdates.start();
    if (global.XMBCalls) global.XMBCalls.startIncomingPolling();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
