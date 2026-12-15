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
