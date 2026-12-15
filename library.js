/* ============================================================
   library.js — local media + installed Steam games discovery
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const KINDS = ['photos', 'videos', 'music'];
const MAX_PER_KIND = 600;
const MAX_DEPTH = 5;

const EXTENSIONS = {
  photos: new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif']),
  videos: new Set(['.mp4', '.m4v', '.webm', '.ogv', '.ogg', '.mov', '.avi', '.mkv', '.wmv', '.flv', '.mpg', '.mpeg']),
  music: new Set(['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.flac', '.wma', '.opus']),
};

const ICONS = {
  photos: 'photo',
  videos: 'video',
  music: 'music',
};

function configFile(userData) {
  return path.join(userData, 'media-folders.json');
}

function readConfig(userData) {
  try {
    const raw = JSON.parse(fs.readFileSync(configFile(userData), 'utf8'));
    const out = {};
    KINDS.forEach((kind) => {
      out[kind] = Array.isArray(raw[kind]) ? raw[kind].filter((p) => typeof p === 'string') : [];
    });
    return out;
  } catch (_) {
    return { photos: [], videos: [], music: [] };
  }
}

function writeConfig(userData, config) {
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(configFile(userData), JSON.stringify(config, null, 2));
}

function defaultFolders() {
  return {
    photos: [path.join(os.homedir(), 'Pictures')],
    videos: [path.join(os.homedir(), 'Videos')],
    music: [path.join(os.homedir(), 'Music')],
  };
}

function getFolders(userData) {
  const defaults = defaultFolders();
  const custom = readConfig(userData);
  const out = {};
  KINDS.forEach((kind) => {
    const seen = new Set();
    out[kind] = defaults[kind].concat(custom[kind]).filter((p) => {
      const key = p.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });
  return out;
}

function addFolder(userData, kind, folder) {
  if (!KINDS.includes(kind) || typeof folder !== 'string' || !folder) return false;
  const config = readConfig(userData);
  if (!config[kind].some((p) => p.toLowerCase() === folder.toLowerCase())) {
    config[kind].push(folder);
    writeConfig(userData, config);
  }
  return true;
}

function removeFolder(userData, kind, folder) {
  if (!KINDS.includes(kind) || typeof folder !== 'string') return false;
  const config = readConfig(userData);
  config[kind] = config[kind].filter((p) => p.toLowerCase() !== folder.toLowerCase());
  writeConfig(userData, config);
  return true;
}

function labelFromPath(file) {
  return path.basename(file).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
}

async function walk(dir, exts, out, depth) {
  if (depth > MAX_DEPTH || out.length >= MAX_PER_KIND) return;
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch (_) {
    return;
  }
  for (const entry of entries) {
    if (out.length >= MAX_PER_KIND) return;
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'AppData') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, exts, out, depth + 1);
    } else if (entry.isFile() && exts.has(path.extname(entry.name).toLowerCase())) {
      try {
        const stat = await fs.promises.stat(full);
        out.push({
          path: full,
          url: pathToFileURL(full).href,
          name: labelFromPath(full),
          fileName: entry.name,
          ext: path.extname(entry.name).toLowerCase().slice(1),
          size: stat.size,
          mtime: stat.mtimeMs,
        });
      } catch (_) { /* unreadable file */ }
    }
  }
}

async function scanKind(kind, roots) {
  const out = [];
  for (const root of roots) {
    await walk(root, EXTENSIONS[kind], out, 0);
    if (out.length >= MAX_PER_KIND) break;
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out.slice(0, MAX_PER_KIND).map((f) => Object.assign({ kind, icon: ICONS[kind] }, f));
}

async function scanMedia(userData) {
  const folders = getFolders(userData);
  const [photos, videos, music] = await Promise.all([
    scanKind('photos', folders.photos),
    scanKind('videos', folders.videos),
    scanKind('music', folders.music),
  ]);
  return { photos, videos, music, folders, custom: readConfig(userData) };
}

/* ---------- Steam ---------- */
function findSteamPath() {
  const candidates = [];
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
      encoding: 'utf8',
      timeout: 4000,
      windowsHide: true,
    });
    const match = out.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    if (match) candidates.push(match[1].trim());
  } catch (_) { /* registry missing */ }

  const pf32 = process.env['ProgramFiles(x86)'];
  const pf = process.env.ProgramFiles;
  if (pf32) candidates.push(path.join(pf32, 'Steam'));
  if (pf) candidates.push(path.join(pf, 'Steam'));
  candidates.push(path.join(os.homedir(), 'AppData', 'Local', 'Steam'));

  for (const c of candidates) {
    if (c && fs.existsSync(path.join(c, 'steamapps'))) return c;
  }
  return null;
}

function parseLibraryFolders(text) {
  const paths = [];
  const re = /"path"\s+"([^"]+)"/gi;
  let m;
  while ((m = re.exec(text))) {
    paths.push(m[1].replace(/\\\\/g, '\\'));
  }
  return paths;
}

function parseManifest(text) {
  const id = (text.match(/"appid"\s+"(\d+)"/i) || [])[1];
  const name = (text.match(/"name"\s+"([^"]+)"/i) || [])[1];
  if (!id || !name) return null;
  return { appid: id, name: name.replace(/\\\\/g, '\\') };
}

function scanSteam() {
  const steam = findSteamPath();
  if (!steam) return { installed: false, path: null, games: [] };

  const libraries = [steam];
  const vdf = path.join(steam, 'steamapps', 'libraryfolders.vdf');
  try {
    if (fs.existsSync(vdf)) {
      parseLibraryFolders(fs.readFileSync(vdf, 'utf8')).forEach((p) => {
        if (p && !libraries.some((l) => l.toLowerCase() === p.toLowerCase())) libraries.push(p);
      });
    }
  } catch (_) { /* unreadable vdf */ }

  const games = [];
  for (const library of libraries) {
    const appsDir = path.join(library, 'steamapps');
    let files = [];
    try {
      files = fs.readdirSync(appsDir).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
    } catch (_) { continue; }
    for (const file of files) {
      try {
        const full = path.join(appsDir, file);
        const info = parseManifest(fs.readFileSync(full, 'utf8'));
        if (!info || /redistributable|steamworks/i.test(info.name)) continue;
        const stat = fs.statSync(full);
        games.push(Object.assign(info, {
          id: 'steam-' + info.appid,
          icon: 'gamepad',
          library,
          installDir: path.join(appsDir, 'common'),
          mtime: stat.mtimeMs,
          artUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${info.appid}/library_hero_2x.jpg`,
          heroUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${info.appid}/library_hero_2x.jpg`,
          coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${info.appid}/library_600x900_2x.jpg`,
          posterUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${info.appid}/library_600x900_2x.jpg`,
        }));
      } catch (_) { /* broken manifest */ }
    }
  }

  const seen = new Set();
  const unique = games
    .filter((g) => !seen.has(g.appid) && seen.add(g.appid))
    .sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));

  return { installed: true, path: steam, games: unique };
}

function steamArtDir(userData) {
  return path.join(userData, 'steam-art');
}

async function downloadFile(url, file) {
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 0) return true;
  } catch (_) { /* re-download */ }
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw new Error('Empty response');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buffer);
  return true;
}

async function downloadFirst(dir, id, candidates, fallbackUrl) {
  for (const candidate of candidates) {
    const file = path.join(dir, `${id}-${candidate.file}.jpg`);
    try {
      await downloadFile(`https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/${candidate.remote}`, file);
      return pathToFileURL(file).href;
    } catch (_) { /* try next quality level */ }
  }
  return fallbackUrl;
}

async function cacheSteamArt(userData, appids) {
  const dir = steamArtDir(userData);
  const out = {};
  const ids = (Array.isArray(appids) ? appids : []).slice(0, 24).filter((id) => /^\d+$/.test(String(id)));
  await Promise.all(ids.map(async (id) => {
    const headerUrl = `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`;
    const [heroUrl, posterUrl] = await Promise.all([
      downloadFirst(dir, id, [
        { remote: 'library_hero_2x.jpg', file: 'hero2x' },
        { remote: 'library_hero.jpg', file: 'hero' },
      ], headerUrl),
      downloadFirst(dir, id, [
        { remote: 'library_600x900_2x.jpg', file: 'poster2x' },
        { remote: 'library_600x900.jpg', file: 'poster' },
      ], headerUrl),
    ]);
    out[id] = { artUrl: heroUrl, heroUrl, coverUrl: posterUrl, posterUrl };
  }));
  return out;
}

/* ---------- Локальные игры (не из Steam) ---------- */
function localGamesFile(userData) {
  return path.join(userData, 'local-games.json');
}

function listLocalGames(userData) {
  try {
    const games = JSON.parse(fs.readFileSync(localGamesFile(userData), 'utf8'));
    return Array.isArray(games) ? games.filter(g => g && g.id && g.path) : [];
  } catch (_) {
    return [];
  }
}

function saveLocalGames(userData, games) {
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(localGamesFile(userData), JSON.stringify(games, null, 2), 'utf8');
}

function addLocalGame(userData, game) {
  const file = String(game && game.path || '');
  if (!file || !fs.existsSync(file)) return { ok: false, error: 'Файл не найден' };
  const games = listLocalGames(userData);
  const id = crypto.createHash('sha1').update(file.toLowerCase()).digest('hex').slice(0, 12);
  if (games.some(g => g.id === id)) return { ok: false, error: 'Эта игра уже добавлена' };
  const name = String(game.name || '').trim() || path.basename(file).replace(/\.[^.]+$/, '');
  games.push({ id, name, path: file, addedAt: Date.now() });
  saveLocalGames(userData, games);
  return { ok: true, game: { id, name, path: file } };
}

function removeLocalGame(userData, id) {
  const games = listLocalGames(userData);
  const next = games.filter(g => g.id !== id);
  if (next.length === games.length) return { ok: false, error: 'Игра не найдена' };
  saveLocalGames(userData, next);
  return { ok: true, games: next };
}

module.exports = {
  KINDS,
  getFolders,
  addFolder,
  removeFolder,
  scanMedia,
  scanSteam,
  cacheSteamArt,
  listLocalGames,
  addLocalGame,
  removeLocalGame,
};

/* ---------- Local games (not from Steam) ---------- */
function localGamesFile(userData) {
  return path.join(userData, 'local-games.json');
}

function fileUrl(filePath) {
  try {
    return filePath && fs.existsSync(filePath) ? pathToFileURL(filePath).href : '';
  } catch (_) {
    return '';
  }
}

function normalizeLocalGame(game) {
  if (!game || !game.id || !game.path) return null;
  return {
    id: String(game.id),
    name: String(game.name || path.basename(String(game.path)).replace(/\.[^.]+$/, '')),
    path: String(game.path),
    iconPath: typeof game.iconPath === 'string' ? game.iconPath : '',
    coverPath: typeof game.coverPath === 'string' ? game.coverPath : '',
    addedAt: Number(game.addedAt) || Date.now(),
    iconUrl: fileUrl(typeof game.iconPath === 'string' ? game.iconPath : ''),
    coverUrl: fileUrl(typeof game.coverPath === 'string' ? game.coverPath : ''),
  };
}

function listLocalGames(userData) {
  try {
    const games = JSON.parse(fs.readFileSync(localGamesFile(userData), 'utf8'));
    return Array.isArray(games) ? games.map(normalizeLocalGame).filter(Boolean) : [];
  } catch (_) {
    return [];
  }
}

function saveLocalGames(userData, games) {
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(localGamesFile(userData), JSON.stringify(games, null, 2), 'utf8');
}

function addLocalGame(userData, game) {
  const file = String(game && game.path || '');
  if (!file || !fs.existsSync(file)) return { ok: false, error: '???? ?? ??????.' };
  const games = listLocalGames(userData).map(g => ({
    id: g.id, name: g.name, path: g.path, iconPath: g.iconPath || '', coverPath: g.coverPath || '', addedAt: g.addedAt,
  }));
  const id = crypto.createHash('sha1').update(file.toLowerCase()).digest('hex').slice(0, 12);
  if (games.some(g => g.id === id)) return { ok: false, error: '??? ???? ??? ?????????.' };
  const name = String(game.name || '').trim() || path.basename(file).replace(/\.[^.]+$/, '');
  games.push({ id, name, path: file, iconPath: '', coverPath: '', addedAt: Date.now() });
  saveLocalGames(userData, games);
  const saved = normalizeLocalGame(games[games.length - 1]);
  return { ok: true, game: saved };
}

function removeLocalGame(userData, id) {
  const games = listLocalGames(userData).map(g => ({
    id: g.id, name: g.name, path: g.path, iconPath: g.iconPath || '', coverPath: g.coverPath || '', addedAt: g.addedAt,
  }));
  const next = games.filter(g => g.id !== id);
  if (next.length === games.length) return { ok: false, error: '???? ?? ???????.' };
  saveLocalGames(userData, next);
  return { ok: true, games: next };
}

function updateLocalGame(userData, id, patch) {
  const games = listLocalGames(userData).map(g => ({
    id: g.id, name: g.name, path: g.path, iconPath: g.iconPath || '', coverPath: g.coverPath || '', addedAt: g.addedAt,
  }));
  const game = games.find(g => g.id === id);
  if (!game) return { ok: false, error: '???? ?? ???????.' };
  if (patch && typeof patch === 'object') {
    if (typeof patch.name === 'string' && patch.name.trim()) game.name = patch.name.trim().slice(0, 80);
    if (Object.prototype.hasOwnProperty.call(patch, 'iconPath')) {
      const value = typeof patch.iconPath === 'string' ? patch.iconPath : '';
      if (value && !fs.existsSync(value)) return { ok: false, error: '???? ?????? ?? ??????.' };
      game.iconPath = value;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'coverPath')) {
      const value = typeof patch.coverPath === 'string' ? patch.coverPath : '';
      if (value && !fs.existsSync(value)) return { ok: false, error: '???? ??????? ?? ??????.' };
      game.coverPath = value;
    }
  }
  saveLocalGames(userData, games);
  return { ok: true, game: normalizeLocalGame(game) };
}

module.exports = {
  KINDS,
  getFolders,
  addFolder,
  removeFolder,
  scanMedia,
  scanSteam,
  cacheSteamArt,
  listLocalGames,
  addLocalGame,
  removeLocalGame,
  updateLocalGame,
};
