/* ============================================================
   steam-achievements.js — official Steam Web API achievements
   Credentials and cached results stay in userData; they are never
   sent to PlayEmulator servers.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const CONFIG_FILE = 'steam-achievements.json';
const CACHE_FILE = 'steam-achievements-cache.json';
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_GAMES = 60;
const API_HOST = 'api.steampowered.com';
const ICON_BASE = 'https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps';

function configPath(userData) {
  return path.join(userData, CONFIG_FILE);
}

function cachePath(userData) {
  return path.join(userData, CACHE_FILE);
}

function readJson(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch (_) {
    return null;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

function removeFile(file) {
  try { fs.unlinkSync(file); } catch (_) { /* already gone */ }
}

function getConfig(userData) {
  const cfg = readJson(configPath(userData));
  if (!cfg || !cfg.steamId || !cfg.apiKey) return null;
  return { steamId: String(cfg.steamId), apiKey: String(cfg.apiKey) };
}

function saveConfig(userData, config) {
  writeJson(configPath(userData), {
    steamId: config.steamId,
    apiKey: config.apiKey,
    updatedAt: Date.now(),
  });
}

function clearConfig(userData) {
  removeFile(configPath(userData));
  removeFile(cachePath(userData));
}

function publicConfig(userData) {
  const cfg = getConfig(userData);
  if (!cfg) return { connected: false, steamId: '', maskedKey: '' };
  const key = cfg.apiKey;
  return {
    connected: true,
    steamId: cfg.steamId,
    maskedKey: key.length > 8 ? key.slice(0, 4) + '••••' + key.slice(-4) : '••••',
  };
}

function steamError(payload, fallback) {
  const err = payload && payload.error;
  if (typeof err === 'string' && err.trim()) return err.trim();
  return fallback;
}

function requestSteam(endpoint, params) {
  return new Promise((resolve, reject) => {
    const query = new URLSearchParams(Object.assign({ format: 'json' }, params || {}));
    const target = new URL('https://' + API_HOST + endpoint + '?' + query.toString());
    if (target.hostname !== API_HOST || target.protocol !== 'https:') {
      return reject(new Error('Invalid Steam API endpoint'));
    }
    const req = https.get(target, {
      headers: {
        'User-Agent': 'PlayEmulator-3',
        Accept: 'application/json',
      },
      timeout: 15000,
      autoSelectFamily: true,
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        try {
          const text = Buffer.concat(chunks).toString('utf8');
          if (response.statusCode !== 200) {
            return reject(new Error('Steam API returned HTTP ' + response.statusCode));
          }
          resolve(JSON.parse(text));
        } catch (err) {
          reject(new Error('Steam API returned an invalid response'));
        }
      });
      response.on('error', () => reject(new Error('Steam API request failed')));
    });
    req.on('timeout', () => req.destroy(new Error('Steam API did not respond in time')));
    req.on('error', err => reject(new Error(err && err.message ? err.message : 'Steam API request failed')));
  });
}

async function resolveSteamId(steamIdOrVanity, apiKey) {
  const value = String(steamIdOrVanity || '').trim();
  if (/^\d{17}$/.test(value)) return value;
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(value)) {
    throw new Error('Enter a 17-digit SteamID64 or a valid Steam vanity URL name');
  }
  const data = await requestSteam('/ISteamUser/ResolveVanityURL/v0001/', {
    key: apiKey,
    vanityurl: value,
  });
  const response = data && data.response;
  if (!response || response.success !== 1 || !response.steamid) {
    throw new Error(steamError(response, 'Steam vanity URL was not found'));
  }
  return String(response.steamid);
}

function iconUrl(appid, hash, gray) {
  if (!hash || !/^[0-9a-f]+$/i.test(String(hash))) return '';
  return `${ICON_BASE}/${appid}/${gray ? 'icongray' : 'icon'}/${hash}.jpg`;
}

async function fetchGameAchievements(apiKey, steamId, appid, language) {
  const [playerData, schemaData] = await Promise.all([
    requestSteam('/ISteamUserStats/GetPlayerAchievements/v0001/', {
      key: apiKey, steamid: steamId, appid: String(appid), l: language,
    }),
    requestSteam('/ISteamUserStats/GetSchemaForGame/v0002/', {
      key: apiKey, appid: String(appid), l: language,
    }),
  ]);

  const stats = playerData && playerData.playerstats;
  if (!stats || stats.success === false) {
    const err = steamError(stats, steamError(playerData, 'Steam achievements are unavailable for this game'));
    if (/not public|private|profile/i.test(err)) return { error: 'Profile is not public' };
    return { error: err };
  }

  const schema = schemaData && schemaData.game && schemaData.game.availableGameStats;
  let achievements = (stats.achievements || []).slice();
  if (!achievements.length && schema && Array.isArray(schema.achievements)) {
    achievements = schema.achievements.map(a => ({ apiname: a.name, achieved: 0, unlocktime: 0 }));
  }
  if (!achievements.length) return { achievements: [], total: 0, unlocked: 0 };

  const byApiName = new Map();
  if (schema && Array.isArray(schema.achievements)) {
    for (const a of schema.achievements) if (a && a.name) byApiName.set(a.name, a);
  }

  let unlocked = 0;
  const list = achievements.map(item => {
    const meta = byApiName.get(item.apiname) || {};
    const achieved = !!item.achieved;
    if (achieved) unlocked++;
    return {
      name: String(item.apiname || meta.name || ''),
      displayName: String(meta.displayName || item.apiname || 'Achievement'),
      description: String(meta.description || ''),
      icon: iconUrl(appid, meta.icon || item.icon, false),
      iconGray: iconUrl(appid, meta.icongray || meta.icon || item.icongray || item.icon, true),
      achieved,
      unlockTime: achieved ? Number(item.unlocktime) || 0 : 0,
      hidden: !!meta.hidden,
    };
  });

  return { achievements: list, total: Math.max(list.length, Number(stats.achievement_count) || 0), unlocked };
}

async function loadFromSteam(userData, cfg, force) {
  const cacheFile = cachePath(userData);
  if (!force) {
    const cached = readJson(cacheFile);
    if (cached && cached.steamId === cfg.steamId && Array.isArray(cached.games) &&
        Date.now() - Number(cached.updatedAt || 0) < CACHE_TTL_MS) {
      return Object.assign({}, cached, { source: 'cache' });
    }
  }

  const apiKey = cfg.apiKey;
  const steamId = cfg.steamId;
  const language = 'english';

  const owned = await requestSteam('/IPlayerService/GetOwnedGames/v0001/', {
    key: apiKey,
    steamid: steamId,
    include_appinfo: 1,
    include_played_free_games: 1,
  });
  const response = owned && owned.response;
  if (!response || !Array.isArray(response.games)) {
    throw new Error(steamError(owned, 'Steam game list is unavailable. Check your SteamID64 and privacy settings.'));
  }

  const candidates = response.games
    .filter(g => g && g.appid)
    .sort((a, b) => (Number(b.playtime_forever) || 0) - (Number(a.playtime_forever) || 0))
    .slice(0, MAX_GAMES);

  const games = [];
  const queue = candidates.slice();
  const workerCount = 4;
  let privacyBlocked = false;
  const warnings = [];

  async function worker() {
    while (queue.length) {
      const game = queue.shift();
      try {
        const result = await fetchGameAchievements(apiKey, steamId, game.appid, language);
        if (result.error) {
          if (/not public|private/i.test(result.error)) privacyBlocked = true;
          else if (warnings.length < 3) warnings.push(result.error);
          continue;
        }
        if (result.total > 0 && result.achievements.length) {
          games.push({
            appid: Number(game.appid),
            name: String(game.name || 'App ' + game.appid),
            total: result.total,
            unlocked: result.unlocked,
            achievements: result.achievements,
          });
        }
      } catch (err) {
        if (warnings.length < 3) warnings.push(err && err.message ? err.message : 'Steam request failed');
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(workerCount, candidates.length) }, worker));

  games.sort((a, b) => a.name.localeCompare(b.name));
  const totals = games.reduce((acc, g) => {
    acc.total += g.total;
    acc.unlocked += g.unlocked;
    return acc;
  }, { total: 0, unlocked: 0 });

  if (privacyBlocked && !games.length) {
    throw new Error('Steam profile is not public. Enable public game details and achievements in Steam privacy settings.');
  }

  const payload = {
    steamId,
    updatedAt: Date.now(),
    games,
    totals,
    warning: privacyBlocked
      ? 'Some games are hidden by Steam privacy settings.'
      : (warnings.length ? warnings[0] : ''),
    source: 'live',
  };
  writeJson(cacheFile, payload);
  return payload;
}

async function connect(userData, input) {
  const apiKey = String(input && input.apiKey || '').trim();
  const steamInput = String(input && input.steamId || '').trim();
  if (!/^[A-Za-z0-9]{32}$/.test(apiKey)) {
    throw new Error('Enter your 32-character Steam Web API key');
  }
  if (!steamInput) throw new Error('Enter your SteamID64 or Steam vanity URL name');

  const steamId = await resolveSteamId(steamInput, apiKey);
  const cfg = { steamId, apiKey };
  const result = await loadFromSteam(userData, cfg, true);
  saveConfig(userData, cfg);
  return result;
}

async function refresh(userData, force) {
  const cfg = getConfig(userData);
  if (!cfg) throw new Error('Steam achievements are not connected');
  try {
    return await loadFromSteam(userData, cfg, !!force);
  } catch (err) {
    const cached = readJson(cachePath(userData));
    if (cached && cached.steamId === cfg.steamId && Array.isArray(cached.games)) {
      return Object.assign({}, cached, {
        source: 'cache',
        warning: err && err.message ? err.message : 'Steam is unavailable; showing cached achievements.',
      });
    }
    throw err;
  }
}

module.exports = {
  publicConfig,
  connect,
  refresh,
  disconnect: clearConfig,
};
