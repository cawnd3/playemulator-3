/* ============================================================
   preload.js — safe bridge between renderer and main process
   ============================================================ */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronXMB', {
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('xmb:toggle-fullscreen'),
  minimize: () => ipcRenderer.invoke('xmb:minimize'),
  quit: () => ipcRenderer.invoke('xmb:quit'),
  getInfo: () => ipcRenderer.invoke('xmb:get-info'),
  openExternal: (url) => ipcRenderer.invoke('xmb:open-external', url),
  openChannelOne: () => ipcRenderer.invoke('xmb:channel-one-open'),
  closeChannelOne: () => ipcRenderer.invoke('xmb:channel-one-close'),
  screenshot: () => ipcRenderer.invoke('xmb:screenshot'),
  getMedia: () => ipcRenderer.invoke('xmb:get-media'),
  pickMediaFolder: (kind) => ipcRenderer.invoke('xmb:pick-media-folder', kind),
  removeMediaFolder: (kind, folder) => ipcRenderer.invoke('xmb:remove-media-folder', kind, folder),
  openPath: (target) => ipcRenderer.invoke('xmb:open-path', target),
  getSteam: () => ipcRenderer.invoke('xmb:get-steam'),
  cacheSteamArt: (appids) => ipcRenderer.invoke('xmb:cache-steam-art', appids),
  onSteamArt: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('xmb:steam-art', (_event, map) => callback(map));
  },
  launchSteamGame: (appid) => ipcRenderer.invoke('xmb:launch-steam-game', appid),
  openSteam: () => ipcRenderer.invoke('xmb:open-steam'),
  getLocalGames: () => ipcRenderer.invoke('xmb:get-local-games'),
  pickLocalGame: () => ipcRenderer.invoke('xmb:pick-local-game'),
  removeLocalGame: (id) => ipcRenderer.invoke('xmb:remove-local-game', id),
  updateLocalGame: (id, patch) => ipcRenderer.invoke('xmb:update-local-game', id, patch),
  pickLocalGameArt: (kind) => ipcRenderer.invoke('xmb:pick-local-game-art', kind),
  launchLocalGame: (id) => ipcRenderer.invoke('xmb:launch-local-game', id),
  getSteamAchievementsConfig: () => ipcRenderer.invoke('xmb:steam-achievements-config'),
  connectSteamAchievements: (input) => ipcRenderer.invoke('xmb:steam-achievements-connect', input),
  refreshSteamAchievements: (force) => ipcRenderer.invoke('xmb:steam-achievements-refresh', !!force),
  disconnectSteamAchievements: () => ipcRenderer.invoke('xmb:steam-achievements-disconnect'),
  openSteamApiKeyPage: () => ipcRenderer.invoke('xmb:steam-achievements-open-key'),
  pickBackground: () => ipcRenderer.invoke('xmb:pick-background'),
  getBackground: () => ipcRenderer.invoke('xmb:get-background'),
  clearBackground: () => ipcRenderer.invoke('xmb:clear-background'),
  ensureAccountServer: () => ipcRenderer.invoke('xmb:ensure-account-server'),
  apiRequest: (request) => ipcRenderer.invoke('xmb:api-request', request),
  checkForUpdate: (serverUrl) => ipcRenderer.invoke('xmb:check-update', serverUrl),
  getUpdateStatus: () => ipcRenderer.invoke('xmb:update-status'),
  onUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('xmb:update-progress', (_event, payload) => callback(payload));
  },
  downloadUpdate: (file) => ipcRenderer.invoke('xmb:download-update', file),
  installUpdate: (preferred) => ipcRenderer.invoke('xmb:install-update', preferred),
  onToast: (callback) => {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('xmb:toast', (_event, payload) => callback(payload));
  },
});
