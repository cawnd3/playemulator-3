/* ============================================================
   main.js — Electron main process for PlayEmulator 3
   ============================================================ */
'use strict';

const { app, BrowserWindow, WebContentsView, Menu, ipcMain, shell, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const library = require('./library');
const updater = require('./updates');
const steamAchievements = require('./steam-achievements');

const APP_ID = 'com.opencode.playemulator3';
const userData = app.getPath('userData');
const boundsFile = path.join(userData, 'window-bounds.json');
const ACCOUNT_PORT = 3100;
const siteDir = path.join(__dirname, 'site', 'public');
const packagedDownloads = process.resourcesPath ? path.join(process.resourcesPath, 'downloads') : '';
const downloadsDir = app.isPackaged
  ? (packagedDownloads && fs.existsSync(packagedDownloads)
      ? packagedDownloads
      : path.join(path.dirname(process.execPath), 'downloads'))
  : path.join(siteDir, 'downloads');
let accountServerProcess = null;
let accountServerPromise = null;
let updateInfo = null;
let downloadedUpdate = null;
let updateBusy = false;

function pingAccountServer() {
  return new Promise(resolve => {
    const request = http.get('http://127.0.0.1:' + ACCOUNT_PORT + '/health', response => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on('error', () => resolve(false));
    request.setTimeout(1000, () => { request.destroy(); resolve(false); });
  });
}

// Поднимаем сервер аккаунтов автоматически, если используется локальный адрес.
function ensureAccountServer() {
  if (accountServerPromise) return accountServerPromise;
  accountServerPromise = (async () => {
    if (await pingAccountServer()) return true;
    const script = path.join(__dirname, 'server', 'account-server.js');
    if (!fs.existsSync(script)) return false;
    const dataDir = path.join(userData, 'account-data');
    fs.mkdirSync(dataDir, { recursive: true });
    accountServerProcess = spawn(process.execPath, [script], {
      // Нельзя использовать путь внутри app.asar как cwd — его нет в реальной ФС.
      cwd: path.dirname(process.execPath),
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        PE3_PORT: String(ACCOUNT_PORT),
        PE3_HOST: '127.0.0.1',
        PE3_DATA_DIR: dataDir,
        PE3_SITE_DIR: siteDir,
        PE3_DOWNLOADS_DIR: downloadsDir,
        PE3_SITE_URL: 'http://127.0.0.1:' + ACCOUNT_PORT + '/',
      },
      windowsHide: true,
      stdio: 'ignore',
    });
    for (let i = 0; i < 25; i++) {
      await new Promise(resolve => setTimeout(resolve, 300));
      if (await pingAccountServer()) return true;
    }
    accountServerPromise = null;
    return false;
  })();
  return accountServerPromise;
}

/* ---------- Update helpers ---------- */
function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('xmb:update-progress', payload);
  }
}

function portableExecutable() {
  const file = process.env.PORTABLE_EXECUTABLE_FILE;
  return file && fs.existsSync(file) ? file : '';
}

async function prepareUpdateServer(serverUrl) {
  const base = String(serverUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) throw new Error('Не настроен адрес сервера обновлений.');
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/i.test(base)) {
    await ensureAccountServer();
  }
  return base;
}

/* The renderer can hit a broken IPv6 route to the public site, while Node's
   network stack falls back to IPv4. Proxy account API calls through the main
   process so sign-in keeps working on such networks. */
function apiRequest(request) {
  return new Promise(resolve => {
    let target;
    try {
      target = new URL(String((request && request.url) || ''));
    } catch (_) {
      resolve({ status: 0, error: 'Некорректный адрес сервера аккаунтов' });
      return;
    }
    if (!['http:', 'https:'].includes(target.protocol)) {
      resolve({ status: 0, error: 'Некорректный адрес сервера аккаунтов' });
      return;
    }

    const method = String((request && request.method) || 'POST').toUpperCase();
    const body = request && request.body;
    const payload = method === 'GET' || body === undefined || body === null ? null : JSON.stringify(body);
    const transport = target.protocol === 'https:' ? https : http;

    const req = transport.request(target, {
      method,
      headers: Object.assign(
        { Accept: 'application/json', 'User-Agent': 'PlayEmulator-3' },
        payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}
      ),
      timeout: 20000,
      autoSelectFamily: true,
      servername: target.hostname,
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) { /* non-JSON response */ }
        resolve({ status: response.statusCode || 0, json, text });
      });
      response.on('error', err => resolve({ status: 0, error: String(err && err.message || err) }));
    });

    req.on('timeout', () => req.destroy(new Error('Сервер аккаунтов не ответил вовремя')));
    req.on('error', err => resolve({ status: 0, error: String(err && err.message || err) }));
    if (payload) req.write(payload);
    req.end();
  });
}

function updateFileFor(info) {
  if (!info) return null;
  if (portableExecutable()) {
    if (info.portable) return { file: info.portable, kind: 'portable' };
    if (info.setup) return { file: info.setup, kind: 'setup' };
  }
  if (info.setup) return { file: info.setup, kind: 'setup' };
  if (info.portable) return { file: info.portable, kind: 'portable' };
  return null;
}

function psQuote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function writePowerShellUpdater(name, script) {
  const dir = path.join(userData, 'updates');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  fs.writeFileSync(file, Buffer.concat([bom, Buffer.from(script, 'utf8')]));
  return file;
}

function launchDetachedPowerShell(scriptPath) {
  // A directly-spawned PowerShell can be torn down with the app process tree.
  // cmd.exe + "start" creates a truly independent process that outlives the app.
  // The script path travels through the environment so the batch file stays ASCII-safe.
  const launcher = scriptPath.replace(/\.ps1$/i, '.launcher.cmd');
  const content = [
    '@echo off',
    'start "" powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "%PE3_UPDATE_SCRIPT%"',
    'del "%~f0" >nul 2>&1',
  ].join('\r\n');
  fs.writeFileSync(launcher, content, 'ascii');
  const child = spawn('cmd.exe', ['/d', '/c', launcher], {
    cwd: path.dirname(scriptPath),
    env: { ...process.env, PE3_UPDATE_SCRIPT: scriptPath },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  if (!child.pid) throw new Error('Не удалось запустить установщик обновления.');
  child.unref();
}

function schedulePortableUpdate(source) {
  const target = portableExecutable();
  if (!target) throw new Error('Не удалось определить файл портативной версии.');
  const staged = target + '.new';
  const backup = target + '.old';
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '$log = Join-Path $PSScriptRoot "apply-portable-update.log"',
    "function Write-Log($message) { try { Add-Content -LiteralPath $log -Value ((Get-Date -Format 'HH:mm:ss') + ' ' + $message) } catch {} }",
    'Set-Content -LiteralPath $log -Value ((Get-Date -Format \'yyyy-MM-dd HH:mm:ss\') + \' start\') -ErrorAction SilentlyContinue',
    '$source = ' + psQuote(source),
    '$target = ' + psQuote(target),
    '$staged = ' + psQuote(staged),
    '$backup = ' + psQuote(backup),
    'Write-Log ("source=" + $source + " target=" + $target)',
    'for ($i = 0; $i -lt 900; $i++) {',
    '  try {',
    '    if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged -Force -ErrorAction SilentlyContinue }',
    '    Copy-Item -LiteralPath $source -Destination $staged -Force -ErrorAction Stop',
    '    Write-Log "staged update file"',
    '    break',
    '  } catch { Write-Log ("stage retry: " + $_.Exception.Message); Start-Sleep -Milliseconds 1000 }',
    '}',
    'if (-not (Test-Path -LiteralPath $staged)) { Write-Log "failed to stage"; exit 1 }',
    'for ($i = 0; $i -lt 900; $i++) {',
    '  try {',
    '    if (Test-Path -LiteralPath $target) { Move-Item -LiteralPath $target -Destination $backup -Force -ErrorAction Stop }',
    '    Move-Item -LiteralPath $staged -Destination $target -Force -ErrorAction Stop',
    '    Write-Log "replaced portable executable"',
    '    break',
    '  } catch { Write-Log ("replace retry: " + $_.Exception.Message); Start-Sleep -Milliseconds 1000 }',
    '}',
    'if (-not (Test-Path -LiteralPath $target)) {',
    '  if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $target -Force -ErrorAction SilentlyContinue }',
    '  Write-Log "failed to replace"; exit 1',
    '}',
    '$sizeOk = ((Get-Item -LiteralPath $target).Length -eq (Get-Item -LiteralPath $source).Length)',
    'Write-Log ("target size ok=" + $sizeOk)',
    'if ($sizeOk) { Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue }',
    'Write-Log "starting updated app"',
    'Start-Process -FilePath $target',
    'Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
  ].join('\r\n');
  const scriptPath = writePowerShellUpdater('apply-portable-update.ps1', script);
  launchDetachedPowerShell(scriptPath);
}

function scheduleSetupUpdate(source) {
  const appExe = app.getPath('exe');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'Start-Sleep -Seconds 3',
    '$setup = ' + psQuote(source),
    '$app = ' + psQuote(appExe),
    '$process = Start-Process -FilePath $setup -ArgumentList "/S" -Wait -PassThru',
    'if ($process.ExitCode -ne 0) { throw "Installer exited with code $($process.ExitCode)" }',
    'if (Test-Path -LiteralPath $app) { Start-Process -FilePath $app }',
    'Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
  ].join('\r\n');
  const scriptPath = writePowerShellUpdater('apply-setup-update.ps1', script);
  launchDetachedPowerShell(scriptPath);
}

function scheduleQuitForUpdate() {
  sendUpdateProgress({ phase: 'installing', progress: 100 });
  setTimeout(() => {
    isQuitting = true;
    app.quit();
  }, 1400);
}

function copyIfMissing(src, dest) {
  try {
    if (fs.existsSync(src) && !fs.existsSync(dest)) fs.copyFileSync(src, dest);
  } catch (_) { /* non-fatal migration */ }
}

function copyDirIfMissing(src, dest) {
  try {
    if (!fs.existsSync(src) || fs.existsSync(dest)) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      const from = path.join(src, entry.name);
      const to = path.join(dest, entry.name);
      if (entry.isDirectory()) copyDirIfMissing(from, to);
      else copyIfMissing(from, to);
    }
  } catch (_) { /* non-fatal migration */ }
}

function migratePreviousUserData() {
  const previous = path.join(app.getPath('appData'), 'ps3-xmb-clone');
  if (path.resolve(previous) === path.resolve(userData) || !fs.existsSync(previous)) return;
  fs.mkdirSync(userData, { recursive: true });
  copyIfMissing(path.join(previous, 'media-folders.json'), path.join(userData, 'media-folders.json'));
  copyIfMissing(path.join(previous, 'window-bounds.json'), path.join(userData, 'window-bounds.json'));
  copyDirIfMissing(path.join(previous, 'steam-art'), path.join(userData, 'steam-art'));
  copyDirIfMissing(path.join(previous, 'Local Storage'), path.join(userData, 'Local Storage'));
}

migratePreviousUserData();

let mainWindow = null;
let isQuitting = false;

/* ---------- Official Channel One in-app viewer (no stream interception) ---------- */
const CHANNEL_ONE_URL = 'https://www.1tv.ru/live';
const CHANNEL_ONE_BAR_HEIGHT = 56;
let channelOneView = null;

function isChannelOneUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)1tv\.(ru|com)$/i.test(u.hostname);
  } catch (_) { return false; }
}

function syncChannelOneBounds() {
  if (!channelOneView || !mainWindow || mainWindow.isDestroyed()) return;
  const content = mainWindow.getContentBounds();
  channelOneView.setBounds({
    x: 0,
    y: CHANNEL_ONE_BAR_HEIGHT,
    width: Math.max(1, content.width),
    height: Math.max(1, content.height - CHANNEL_ONE_BAR_HEIGHT),
  });
}

function closeChannelOneView() {
  if (!channelOneView) return;
  const view = channelOneView;
  channelOneView = null;
  try {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.contentView) {
      mainWindow.contentView.removeChildView(view);
    }
  } catch (_) { /* non-fatal */ }
  try { if (view.webContents && !view.webContents.isDestroyed()) view.webContents.destroy(); } catch (_) {}
}

function openChannelOneView() {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: 'Window unavailable' };
  if (channelOneView) {
    syncChannelOneBounds();
    return { ok: true };
  }
  try {
    const view = new WebContentsView({
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        backgroundColor: '#05070d',
      },
    });
    channelOneView = view;
    mainWindow.contentView.addChildView(view);
    syncChannelOneBounds();

    view.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    view.webContents.on('will-navigate', (event, url) => {
      if (isChannelOneUrl(url)) return;
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    });
    view.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3 || channelOneView !== view) return;
      closeChannelOneView();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('xmb:toast', {
          title: 'Channel One broadcast unavailable',
          text: 'Could not load 1tv.ru. Check your internet connection or open the live stream on the official website.',
          icon: 'channelOne',
        });
      }
    });
    view.webContents.loadURL(CHANNEL_ONE_URL).catch(() => {
      if (channelOneView === view) {
        closeChannelOneView();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('xmb:toast', {
            title: 'Channel One broadcast unavailable',
            text: 'Could not load 1tv.ru. Check your internet connection or open the live stream on the official website.',
            icon: 'channelOne',
          });
        }
      }
    });
    return { ok: true, url: CHANNEL_ONE_URL };
  } catch (err) {
    closeChannelOneView();
    return { ok: false, error: err && err.message ? err.message : 'Unable to open Channel One' };
  }
}

/* ---------- Single instance ---------- */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(createWindow).catch((err) => {
    console.error('[XMB] Failed to start:', err);
    app.quit();
  });
}

/* ---------- Window ---------- */
function loadBounds() {
  try {
    const raw = JSON.parse(fs.readFileSync(boundsFile, 'utf8'));
    const display = screen.getDisplayMatching(raw);
    if (!display) return null;
    const b = display.workArea;
    if (raw.x >= b.x - 40 && raw.y >= b.y - 40 &&
        raw.x + raw.width <= b.x + b.width + 40 &&
        raw.y + raw.height <= b.y + b.height + 40) {
      return raw;
    }
  } catch (_) { /* first run or invalid file */ }
  return null;
}

function saveBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isFullScreen()) return;
  try {
    fs.mkdirSync(path.dirname(boundsFile), { recursive: true });
    fs.writeFileSync(boundsFile, JSON.stringify(mainWindow.getBounds()));
  } catch (_) { /* non-fatal */ }
}

function createWindow() {
  const saved = loadBounds();
  const display = screen.getPrimaryDisplay();
  const width = saved ? saved.width : Math.min(1600, display.workArea.width);
  const height = saved ? saved.height : Math.min(900, display.workArea.height);
  const x = saved ? saved.x : display.workArea.x + Math.round((display.workArea.width - width) / 2);
  const y = saved ? saved.y : display.workArea.y + Math.round((display.workArea.height - height) / 2);

  mainWindow = new BrowserWindow({
    x, y, width, height,
    minWidth: 960,
    minHeight: 600,
    fullscreen: true,
    frame: false,
    backgroundColor: '#05070d',
    show: true,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    title: 'PlayEmulator 3',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });

  Menu.setApplicationMenu(null);
  app.setAppUserModelId(APP_ID);

  mainWindow.loadFile(path.join(__dirname, 'index.html')).catch((err) => {
    console.error('[XMB] Failed to load interface:', err);
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      saveBounds();
      app.quit();
    }
  });

  mainWindow.on('closed', () => { closeChannelOneView(); mainWindow = null; });
  mainWindow.on('resize', () => { saveBounds(); syncChannelOneBounds(); });
  mainWindow.on('enter-full-screen', syncChannelOneBounds);
  mainWindow.on('leave-full-screen', syncChannelOneBounds);
  mainWindow.on('move', saveBounds);

  // External links are opened only after explicit user action and only over http(s).
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

/* ---------- IPC ---------- */
ipcMain.handle('xmb:toggle-fullscreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('xmb:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  return true;
});

ipcMain.handle('xmb:quit', () => {
  isQuitting = true;
  app.quit();
  return true;
});

ipcMain.handle('xmb:get-info', () => ({
  version: app.getVersion(),
  electron: process.versions.electron,
  platform: process.platform,
  pictures: app.getPath('pictures'),
  userData: app.getPath('userData'),
  fullscreen: !!(mainWindow && mainWindow.isFullScreen()),
}));

ipcMain.handle('xmb:open-external', async (_event, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  await shell.openExternal(url);
  return true;
});

ipcMain.handle('xmb:channel-one-open', () => openChannelOneView());
ipcMain.handle('xmb:channel-one-close', () => { closeChannelOneView(); return true; });

ipcMain.handle('xmb:screenshot', async () => {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: 'Window unavailable' };
  try {
    const image = await mainWindow.webContents.capturePage();
    const dir = path.join(app.getPath('pictures'), 'PlayEmulator 3');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(dir, `xmb-${stamp}.png`);
    fs.writeFileSync(file, image.toPNG());
    mainWindow.webContents.send('xmb:toast', {
      title: 'Screenshot saved',
      text: file,
      icon: 'info',
    });
    return { ok: true, file };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:ensure-account-server', async () => ensureAccountServer());
ipcMain.handle('xmb:api-request', (_event, request) => apiRequest(request));

/* ---------- System update ---------- */
ipcMain.handle('xmb:check-update', async (_event, serverUrl) => {
  try {
    const base = await prepareUpdateServer(serverUrl);
    const info = await updater.checkForUpdate(base, app.getVersion());
    updateInfo = info;
    if (downloadedUpdate && downloadedUpdate.version !== info.version) downloadedUpdate = null;
    return { ok: true, data: info };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:update-status', () => ({
  ok: true,
  data: {
    currentVersion: app.getVersion(),
    info: updateInfo,
    downloaded: downloadedUpdate ? {
      version: downloadedUpdate.version,
      file: downloadedUpdate.file,
      kind: downloadedUpdate.kind,
    } : null,
    busy: updateBusy,
    portable: !!portableExecutable(),
  },
}));

ipcMain.handle('xmb:download-update', async () => {
  if (updateBusy) return { ok: false, error: 'Обновление уже загружается.' };
  const info = updateInfo;
  if (!info || !info.available) return { ok: false, error: 'Нет доступного обновления.' };
  const choice = updateFileFor(info);
  if (!choice) return { ok: false, error: 'В описании обновления нет файла для загрузки.' };
  const safeName = path.basename(String(choice.file).replace(/\\/g, '/'));
  if (!/\.exe$/i.test(safeName)) return { ok: false, error: 'Некорректный файл обновления.' };

  const destination = path.join(userData, 'updates', `${info.version}-${safeName}`);
  updateBusy = true;
  try {
    if (fs.existsSync(destination) && fs.statSync(destination).size > 0) {
      downloadedUpdate = { path: destination, file: safeName, kind: choice.kind, version: info.version };
      sendUpdateProgress({ phase: 'downloaded', progress: 100, version: info.version });
      return { ok: true, path: destination, file: safeName, kind: choice.kind, version: info.version };
    }
    await updater.downloadFile(info.serverUrl, choice.file, destination, (progress, received, total) => {
      sendUpdateProgress({
        phase: 'download',
        progress: Math.round(progress * 10) / 10,
        received,
        total,
        version: info.version,
      });
    });
    downloadedUpdate = { path: destination, file: safeName, kind: choice.kind, version: info.version };
    sendUpdateProgress({ phase: 'downloaded', progress: 100, version: info.version });
    return { ok: true, path: destination, file: safeName, kind: choice.kind, version: info.version };
  } catch (err) {
    sendUpdateProgress({ phase: 'error', error: String(err && err.message || err) });
    return { ok: false, error: String(err && err.message || err) };
  } finally {
    updateBusy = false;
  }
});

ipcMain.handle('xmb:install-update', async () => {
  if (!app.isPackaged) {
    return { ok: false, error: 'Установка обновлений доступна в собранной версии PlayEmulator 3.' };
  }
  if (!downloadedUpdate || !fs.existsSync(downloadedUpdate.path)) {
    return { ok: false, error: 'Сначала скачайте обновление.' };
  }
  try {
    if (downloadedUpdate.kind === 'portable') schedulePortableUpdate(downloadedUpdate.path);
    else scheduleSetupUpdate(downloadedUpdate.path);
    scheduleQuitForUpdate();
    return {
      ok: true,
      mode: downloadedUpdate.kind,
      version: downloadedUpdate.version,
      restart: true,
    };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

/* ---------- Local media + Steam ---------- */
ipcMain.handle('xmb:get-media', async () => {
  try {
    return { ok: true, data: await library.scanMedia(app.getPath('userData')) };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:pick-media-folder', async (_event, kind) => {
  if (!library.KINDS.includes(kind)) return { ok: false, error: 'Unknown media kind' };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add media folder',
    properties: ['openDirectory', 'multiSelections'],
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  result.filePaths.forEach((p) => library.addFolder(app.getPath('userData'), kind, p));
  return { ok: true, data: await library.scanMedia(app.getPath('userData')) };
});

ipcMain.handle('xmb:remove-media-folder', async (_event, kind, folder) => {
  library.removeFolder(app.getPath('userData'), kind, folder);
  return { ok: true, data: await library.scanMedia(app.getPath('userData')) };
});

ipcMain.handle('xmb:open-path', async (_event, target) => {
  if (typeof target !== 'string' || !target) return { ok: false, error: 'No path' };
  const error = await shell.openPath(target);
  return { ok: !error, error: error || null };
});

ipcMain.handle('xmb:get-steam', async () => {
  try {
    return { ok: true, data: library.scanSteam() };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:cache-steam-art', async (_event, appids) => {
  try {
    const map = await library.cacheSteamArt(app.getPath('userData'), appids);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('xmb:steam-art', map);
    }
    return { ok: true, map };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:launch-steam-game', async (_event, appid) => {
  if (!/^\d+$/.test(String(appid))) return { ok: false, error: 'Invalid app id' };
  try {
    await shell.openExternal(`steam://rungameid/${appid}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:open-steam', async () => {
  try {
    await shell.openExternal('steam://open/main');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

/* ---------- Локальные игры ---------- */
ipcMain.handle('xmb:get-local-games', async () => {
  try {
    return { ok: true, data: library.listLocalGames(userData) };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:pick-local-game', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add a local game',
    filters: [
      { name: 'Executable', extensions: ['exe'] },
      { name: 'All files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const file = result.filePaths[0];
  const added = library.addLocalGame(userData, { path: file });
  return Object.assign(added, { data: library.listLocalGames(userData) });
});

ipcMain.handle('xmb:remove-local-game', async (_event, id) => {
  try {
    const result = library.removeLocalGame(userData, String(id || ''));
    return Object.assign(result, { data: library.listLocalGames(userData) });
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:update-local-game', async (_event, id, patch) => {
  try {
    const result = library.updateLocalGame(userData, String(id || ''), patch && typeof patch === 'object' ? patch : {});
    return Object.assign(result, { data: library.listLocalGames(userData) });
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:pick-local-game-art', async (_event, kind) => {
  const artKind = kind === 'icon' ? 'icon' : 'cover';
  const result = await dialog.showOpenDialog(mainWindow, {
    title: artKind === 'icon' ? 'Choose game icon' : 'Choose game cover',
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'] },
      { name: 'All files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

ipcMain.handle('xmb:launch-local-game', async (_event, id) => {
  const game = library.listLocalGames(userData).find(g => g.id === id);
  if (!game) return { ok: false, error: 'Игра не найдена' };
  if (!fs.existsSync(game.path)) return { ok: false, error: 'Файл игры не найден' };
  const error = await shell.openPath(game.path);
  return { ok: !error, error: error || null };
});

/* ---------- Steam achievements ---------- */
ipcMain.handle('xmb:steam-achievements-config', () => ({
  ok: true,
  data: steamAchievements.publicConfig(userData),
}));

ipcMain.handle('xmb:steam-achievements-connect', async (_event, input) => {
  try {
    return { ok: true, data: await steamAchievements.connect(userData, input) };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:steam-achievements-refresh', async (_event, force) => {
  try {
    return { ok: true, data: await steamAchievements.refresh(userData, !!force) };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:steam-achievements-disconnect', () => {
  steamAchievements.disconnect(userData);
  return { ok: true };
});

ipcMain.handle('xmb:steam-achievements-open-key', async () => {
  await shell.openExternal('https://steamcommunity.com/dev/apikey');
  return { ok: true };
});

/* ---------- Custom background ---------- */
const backgroundDir = path.join(userData, 'backgrounds');
const backgroundTypes = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
};

function detectImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') return '.gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return '.bmp';
  if (buf.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(buf.toString('ascii', 8, 16))) return '.avif';
  return null;
}

function clearBackgroundFiles() {
  Object.keys(backgroundTypes).forEach((e) => {
    const p = path.join(backgroundDir, 'custom' + e);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  });
}

function backgroundDataUrl() {
  for (const ext of Object.keys(backgroundTypes)) {
    const file = path.join(backgroundDir, 'custom' + ext);
    if (!fs.existsSync(file)) continue;
    try {
      return `data:${backgroundTypes[ext]};base64,` + fs.readFileSync(file).toString('base64');
    } catch (_) { return ''; }
  }
  return '';
}

ipcMain.handle('xmb:pick-background', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose custom background',
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'] },
      { name: 'All files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const src = result.filePaths[0];
  try {
    const stat = fs.statSync(src);
    if (!stat.size) return { ok: false, error: 'Image file is empty' };
    if (stat.size > 20 * 1024 * 1024) return { ok: false, error: 'Image is too large (max 20 MB)' };
    const buf = fs.readFileSync(src);
    const ext = detectImageType(buf);
    if (!ext) return { ok: false, error: 'Unsupported image format' };
    fs.mkdirSync(backgroundDir, { recursive: true });
    clearBackgroundFiles();
    fs.writeFileSync(path.join(backgroundDir, 'custom' + ext), buf);
    return { ok: true, dataUrl: `data:${backgroundTypes[ext]};base64,` + buf.toString('base64') };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('xmb:get-background', async () => ({ ok: true, dataUrl: backgroundDataUrl() }));

ipcMain.handle('xmb:clear-background', async () => {
  try {
    clearBackgroundFiles();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

/* ---------- App lifecycle ---------- */
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
  closeChannelOneView();
  saveBounds();
  if (accountServerProcess && !accountServerProcess.killed) accountServerProcess.kill();
});
