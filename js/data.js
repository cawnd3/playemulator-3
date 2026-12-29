/* ============================================================
   data.js — XMB menu tree, themes and local content
   ============================================================ */
(function (global) {
  'use strict';

  const it = (id, label, sub, icon, action, extra) => Object.assign(
    { id, label, sub, icon, action }, extra || {}
  );

  const categories = [
    {
      id: 'channelOne', label: 'Первый канал', icon: 'channelOne',
      items: [
        it('channelOneLive', 'Первый канал · Прямой эфир', 'Официальная трансляция 1tv.ru в PlayEmulator 3', 'channelOne', 'channelOneLive'),
        it('channelOneSite', 'Открыть 1tv.ru', 'Официальный сайт Первого канала во внешнем браузере', 'browser', 'channelOneExternal')
      ]
    },
    {
      id: 'users', label: 'Users', icon: 'users',
      items: [
        it('power', 'Turn Off System', 'Shut down the PlayEmulator 3 system', 'power', 'shutdown'),
        it('user1', 'Not signed in', 'Register on the official site to save your profile', 'user', 'profile'),
        it('signIn', 'Sign In with Site Key', 'Paste the session key from the official website', 'signIn', 'signIn'),
        it('createUser', 'Create Account on Website', 'Registration is available only on the official site', 'userPlus', 'createUser')
      ]
    },
    {
      id: 'settings', label: 'Settings', icon: 'settings',
      items: [
        it('systemUpdate', 'System Update', 'Check for the latest system software', 'update', 'systemUpdate'),
        it('themeSettings', 'Theme Settings', 'Wave colour, brightness and sparkles', 'palette', 'themeSettings'),
        it('dateTime', 'Date and Time Settings', 'Set clock format and time zone', 'clock', 'dateTime'),
        it('display', 'Display Settings', 'Video output and HUD scaling', 'display', 'display'),
        it('sound', 'Sound Settings', 'System key tone and volume', 'sound', 'sound'),
        it('networkSettings', 'Network Settings', 'Test your internet connection', 'globe', 'networkSettings'),
        it('systemInfo', 'System Information', 'Version, network addresses and storage', 'info', 'systemInfo')
      ]
    },
    {
      id: 'photo', label: 'Photo', icon: 'photo',
      items: [
        it('photoGallery', 'Photo Gallery', '12 photos · PlayEmulator 3 Memory', 'gallery', 'photoGallery'),
        it('photoDate', 'Search by Date', 'Find photos by shooting date', 'calendar', 'photoDate'),
        it('photoUsb', 'USB Device', 'No storage device connected', 'usb', 'photoUsb')
      ]
    },
    {
      id: 'music', label: 'Music', icon: 'music',
      items: [
        it('playlists', 'Playlists', '4 playlists · 86 tracks', 'playlist', 'playlists'),
        it('musicSearch', 'Search', 'Search your music library', 'search', 'musicSearch'),
        it('synthTracks', 'Sample Synth Tracks', 'Ambient generator · 3 loops', 'synth', 'synthTracks')
      ]
    },
    {
      id: 'video', label: 'Video', icon: 'video',
      items: [
        it('bdData', 'BD Data Utility', '1 title · 48.2 GB', 'disc', 'bdData'),
        it('videoEditor', 'Video Editor', 'Create and export video projects', 'videoEditor', 'videoEditor'),
        it('mediaServer', 'Media Server', 'DLNA server is available', 'mediaServer', 'mediaServer')
      ]
    },
    {
      id: 'game', label: 'Game', icon: 'game',
      items: [
        it('gameData', 'Game Data Utility', 'Installed Steam and local games', 'gameData', 'gameData'),
        it('savedData', 'Saved Data Utility', 'No saved data yet', 'saveData', 'savedData'),
        it('trophies', 'Trophy Collection', 'Steam achievements', 'trophy', 'trophies'),
        it('addLocalGame', 'Add Local Game', 'Add an installed game executable', 'gamepad', 'addLocalGame'),
        it('manageLocalGames', 'Manage Local Games', 'Launch or remove local games', 'gamepad', 'manageLocalGames'),
        it('steamStore', 'Steam Store', 'Open store.steampowered.com', 'store', 'steamStore')
      ]
    },
    {
      id: 'network', label: 'Network', icon: 'network',
      items: [
        it('browser', 'Internet Browser', 'Browse the web in the PlayEmulator 3 frame', 'browser', 'browser'),
        it('remotePlay', 'Remote Play', 'Connect to a PlayEmulator 3 system', 'remotePlay', 'remotePlay'),
        it('manuals', 'Online Instruction Manuals', 'View the system manual', 'manual', 'manuals')
      ]
    },
    {
      id: 'psn', label: 'PlayEmulator 3 Network', icon: 'psn',
      items: [
        it('signIn', 'Sign In / Account Management', 'Not signed in', 'signIn', 'signIn'),
        it('whyCodes', 'Friend Codes', 'Add friends by 10-character code', 'friends', 'myCode'),
        it('whatsNew', "What's New", 'No new events', 'news', 'whatsNew'),
        it('home', 'PlayEmulator 3 Home', 'Enter the virtual community', 'home', 'home')
      ]
    },
    {
      id: 'friends', label: 'Friends', icon: 'friends',
      items: [
        it('blockList', 'Block List', '0 blocked players', 'block', 'blockList'),
        it('addFriend', 'Add a Friend', 'Enter a 10-character friend code', 'addFriend', 'addFriend'),
        it('friendRequests', 'Friend Requests', 'No pending requests', 'addFriend', 'friendRequests'),
        it('myCode', 'My Friend Code', 'Share it with friends', 'friends', 'myCode'),
        it('playersMet', 'Players Met', 'No recent players', 'playersMet', 'playersMet'),
        it('messageBox', 'Message Box', 'Chat with friends', 'message', 'messageBox'),
        it('onlineFriends', 'My Friends', 'Sign in to see friends', 'online', 'onlineFriends')
      ]
    }
  ];

  const themes = [
    { id: 'original', label: 'Original (Auto)', month: null, top: '#0a2a6c', bottom: '#020817', wave1: '#cfe6ff', wave2: '#7fb1ff', wave3: '#eff7ff' },
    { id: 'jan', label: 'January · Silver White', month: 1, top: '#dce8f5', bottom: '#111a24', wave1: '#ffffff', wave2: '#c9daea', wave3: '#f5fbff' },
    { id: 'feb', label: 'February · Sunny Yellow', month: 2, top: '#f3d76a', bottom: '#1b1508', wave1: '#fff5c2', wave2: '#ffd964', wave3: '#fffade' },
    { id: 'mar', label: 'March · Spring Green', month: 3, top: '#9fd88a', bottom: '#0b1b10', wave1: '#dfffcf', wave2: '#8dd97c', wave3: '#f1ffea' },
    { id: 'apr', label: 'April · Sakura Pink', month: 4, top: '#f2b8cd', bottom: '#1d0f17', wave1: '#ffe3ec', wave2: '#f4a0bf', wave3: '#fff3f8' },
    { id: 'may', label: 'May · Vibrant Green', month: 5, top: '#5fd07d', bottom: '#061b0c', wave1: '#c4ffd4', wave2: '#52d872', wave3: '#ebfff1' },
    { id: 'jun', label: 'June · Lavender', month: 6, top: '#a99bdd', bottom: '#130e21', wave1: '#e2daff', wave2: '#a390e0', wave3: '#f4efff' },
    { id: 'jul', label: 'July · Ocean Cyan', month: 7, top: '#69cfd8', bottom: '#06171b', wave1: '#ccfeff', wave2: '#58c9d6', wave3: '#ebffff' },
    { id: 'aug', label: 'August · Deep Cobalt', month: 8, top: '#0a2a6c', bottom: '#020817', wave1: '#b8d8ff', wave2: '#5e96e8', wave3: '#e2f0ff' },
    { id: 'sep', label: 'September · Violet', month: 9, top: '#8f63c9', bottom: '#110a1f', wave1: '#e0caff', wave2: '#9468d8', wave3: '#f5ebff' },
    { id: 'oct', label: 'October · Autumn Amber', month: 10, top: '#d8923f', bottom: '#1b1005', wave1: '#ffdca8', wave2: '#e39e48', wave3: '#fff1db' },
    { id: 'nov', label: 'November · Slate Brown', month: 11, top: '#7c6b5d', bottom: '#110e0b', wave1: '#dccdbd', wave2: '#8e7968', wave3: '#f2e8dc' },
    { id: 'dec', label: 'December · Crimson Red', month: 12, top: '#c33a46', bottom: '#1d0509', wave1: '#ffbcc3', wave2: '#dc4653', wave3: '#ffe4e7' },
    { id: 'black', label: 'Classic Black', month: null, top: '#2a3340', bottom: '#000000', wave1: '#dce8f5', wave2: '#93a8bf', wave3: '#ffffff' },
    { id: 'ny2027-gold', label: 'New Year 2027 · Golden Fireworks', month: null, top: '#213a73', bottom: '#040815', wave1: '#ffe9a8', wave2: '#e3b24c', wave3: '#fff6d6', caption: 'С НАСТУПАЮЩИМ 2027 ГОДОМ!', festive: true },
    { id: 'ny2027-frost', label: 'New Year 2027 · Frost Aurora', month: null, top: '#15556b', bottom: '#03121b', wave1: '#dbfbff', wave2: '#69d5e8', wave3: '#f2ffff', caption: 'С НАСТУПАЮЩИМ 2027 ГОДОМ!', festive: true },
    { id: 'ny2027-crimson', label: 'New Year 2027 · Crimson Gold', month: null, top: '#8a1830', bottom: '#190408', wave1: '#ffd68c', wave2: '#d94057', wave3: '#fff0c9', caption: 'С НАСТУПАЮЩИМ 2027 ГОДОМ!', festive: true },
    { id: 'custom', label: 'Custom Background', month: null, top: '#0a2a6c', bottom: '#020817', wave1: '#cfe6ff', wave2: '#7fb1ff', wave3: '#eff7ff', custom: true }
  ];

  // Вымышленные игры и демо удалены. Список игр формируется из Steam и локальных файлов.
  const friends = [];

  const saves = [];

  const trophies = [];

  const gallery = [
    { name: 'DSC_0142.JPG', date: '28/11/2026 18:12', a: '#ffb27a', b: '#4a1e35', c: '#ffd9a8' },
    { name: 'DSC_0143.JPG', date: '28/11/2026 18:15', a: '#7ed6ff', b: '#102a4c', c: '#d9f4ff' },
    { name: 'DSC_0147.JPG', date: '27/11/2026 09:41', a: '#ffd76e', b: '#3a2b0b', c: '#fff3c4' },
    { name: 'DSC_0151.JPG', date: '26/11/2026 20:03', a: '#a98cff', b: '#1b1036', c: '#e7ddff' },
    { name: 'DSC_0158.JPG', date: '25/11/2026 14:27', a: '#74e0a6', b: '#0d2a1b', c: '#d6ffe7' },
    { name: 'DSC_0160.JPG', date: '24/11/2026 07:52', a: '#ff8f9e', b: '#381018', c: '#ffd9df' },
    { name: 'DSC_0164.JPG', date: '22/11/2026 17:36', a: '#6fa8ff', b: '#0d1b38', c: '#d5e8ff' },
    { name: 'DSC_0171.JPG', date: '20/11/2026 11:19', a: '#c9d6e4', b: '#1a2430', c: '#ffffff' },
    { name: 'DSC_0176.JPG', date: '18/11/2026 22:08', a: '#ffc46b', b: '#2c1607', c: '#ffe8bf' },
    { name: 'DSC_0180.JPG', date: '15/11/2026 13:44', a: '#8fd9d0', b: '#0b2a28', c: '#dffffb' },
    { name: 'DSC_0185.JPG', date: '12/11/2026 16:02', a: '#b58cff', b: '#1c1130', c: '#eee0ff' },
    { name: 'DSC_0190.JPG', date: '09/11/2026 08:30', a: '#e8eef5', b: '#1d2733', c: '#ffffff' }
  ];

  const tracks = [
    { name: 'Neon Twilight', artist: 'XMB Synth Engine', bpm: 82, root: 220, chords: [0, 5, 3, 7] },
    { name: 'Silk Ribbon', artist: 'XMB Synth Engine', bpm: 68, root: 196, chords: [0, 7, 4, 9] },
    { name: 'Midnight Crossbar', artist: 'XMB Synth Engine', bpm: 74, root: 174.6, chords: [0, 3, 8, 5] }
  ];

  const messages = [];

  global.XMB_DATA = {
    categories, themes, friends, saves, trophies, gallery, tracks, messages,
    system: {
      version: '4.91', ip: '192.168.1.104', mac: '00:1A:2B:3C:4D:5E',
      subnet: '255.255.255.0', gateway: '192.168.1.1', dns: '8.8.8.8 / 1.1.1.1',
      nat: 'Type 2', download: '48.6 Mbps', upload: '12.3 Mbps',
      free: '248 GB', total: '500 GB'
    },
    themeForMonth: function (month) { return themes.find(t => t.month === month) || themes[0]; },
    findItem: function (categoryId, itemId) {
      const cat = categories.find(c => c.id === categoryId);
      return cat ? cat.items.find(i => i.id === itemId) : null;
    }
  };
})(window);
