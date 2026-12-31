/* ============================================================
   account-server.js — официальный сайт, аккаунты, профили, друзья
   и вход по ключу сессии, выданному сайтом.
   Zero dependencies: Node.js http + crypto only.
   ============================================================ */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PE3_PORT || 3100);
const HOST = process.env.PE3_HOST || '127.0.0.1';
const DATA_DIR = process.env.PE3_DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'accounts.json');
const SITE_DIR = process.env.PE3_SITE_DIR || path.join(__dirname, '..', 'site', 'public');
const DOWNLOADS_DIR = process.env.PE3_DOWNLOADS_DIR || path.join(SITE_DIR, 'downloads');
const SITE_DOWNLOADS_DIR = process.env.PE3_SITE_DOWNLOADS_DIR || path.join(__dirname, '..', 'site', 'downloads');

const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без 0/O/1/I
const FRIEND_CODE_LENGTH = 10;
const LOGIN_KEY_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function blank() {
  return { users: [], sessions: [], requests: [], friends: [], loginKeys: [], messages: [], calls: [], clients: [], downloadEvents: [], statsCache: null };
}

function load() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const db = blank();
    Object.keys(db).forEach(key => {
      if (Array.isArray(parsed[key])) db[key] = parsed[key];
    });
    if (!Array.isArray(db.messages)) db.messages = [];
    if (!Array.isArray(db.calls)) db.calls = [];
    if (!Array.isArray(db.clients)) db.clients = [];
    if (!Array.isArray(db.downloadEvents)) db.downloadEvents = [];
    return db;
  } catch (_) {
    return blank();
  }
}

let db = load();

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

function fail(message, status) {
  const err = new Error(message);
  err.status = status || 400;
  throw err;
}

function uid(prefix) {
  return prefix + '_' + crypto.randomUUID();
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const PROOF_ITERATIONS = 100000;
const PROOF_SALT_PREFIX = 'playemulator-3|';

function deriveProof(email, password) {
  const salt = crypto.createHash('sha256').update(PROOF_SALT_PREFIX + normalizeEmail(email)).digest();
  return crypto.pbkdf2Sync(String(password), salt, PROOF_ITERATIONS, 32, 'sha256').toString('base64');
}

function hashProof(proof) {
  return 'sha256$' + crypto.createHash('sha256').update('pe3-proof|' + String(proof)).digest('hex');
}

function proofFromBody(body, email) {
  const proof = String(body.proof || '').trim();
  if (proof.length >= 20 && proof.length <= 200) return proof;
  const password = String(body.password || '');
  if (!password) fail('Введите корректный пароль');
  return deriveProof(email, password);
}

function verifyUserPassword(user, body) {
  const stored = String((user && user.passwordHash) || '');
  if (stored.startsWith('sha256$')) {
    const expected = Buffer.from(stored);
    const actual = Buffer.from(hashProof(proofFromBody(body, user.email)));
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const expected = Buffer.from(parts[2], 'hex');
    const actual = crypto.scryptSync(String(body.password || ''), parts[1], expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (_) {
    return false;
  }
}

function hashKey(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function generateFriendCode() {
  for (let attempt = 0; attempt < 200; attempt++) {
    const bytes = crypto.randomBytes(FRIEND_CODE_LENGTH);
    let code = '';
    for (let i = 0; i < FRIEND_CODE_LENGTH; i++) {
      code += FRIEND_CODE_ALPHABET[bytes[i] % FRIEND_CODE_ALPHABET.length];
    }
    if (!db.users.some(u => u.friendCode === code)) return code;
  }
  fail('Не удалось сгенерировать уникальный код друга', 500);
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username || user.email || '',
    email: user.email || '',
    displayName: user.displayName || user.username || 'Player',
    friendCode: user.friendCode,
    verified: !!user.verified,
    createdAt: user.createdAt,
  };
}

function auth(token) {
  if (!token) fail('Необходим вход в аккаунт', 401);
  const session = db.sessions.find(s => s.token === token);
  if (!session || Date.now() - Number(session.createdAt) > SESSION_TTL_MS) {
    fail('Сессия не найдена. Войдите снова', 401);
  }
  const user = db.users.find(u => u.id === session.userId);
  if (!user) fail('Аккаунт не найден', 401);
  return user;
}

function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions.push({ token, userId: user.id, createdAt: Date.now() });
  return token;
}

function createLoginKey(user, label) {
  const value = crypto.randomBytes(32).toString('base64url');
  db.loginKeys.push({
    id: uid('key'),
    userId: user.id,
    hash: hashKey(value),
    label: label || 'site',
    createdAt: Date.now(),
  });
  return value;
}

/* ---------- Регистрация и ключ сессии только через сайт ---------- */
function registerOnSite(body) {
  const displayName = String(body.displayName || '').trim().replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ');
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const proof = String(body.proof || '').trim();

  if (displayName.length < 2) fail('Имя профиля должно содержать минимум 2 символа');
  if (displayName.length > 40) fail('Имя профиля слишком длинное');
  if (!validEmail(email)) fail('Введите корректный email');
  if (!proof && password.length < 8) fail('Пароль должен содержать минимум 8 символов');
  if (db.users.some(u => normalizeEmail(u.email) === email)) {
    fail('Этот email уже зарегистрирован. Восстановите ключ на сайте');
  }

  const user = {
    id: uid('user'),
    username: email,
    email,
    passwordHash: hashProof(proofFromBody(body, email)),
    displayName,
    friendCode: generateFriendCode(),
    createdAt: Date.now(),
  };
  db.users.push(user);
  const loginKey = createLoginKey(user, 'registration');
  save();
  return { loginKey, user: publicUser(user) };
}

function recoverKey(body) {
  const email = normalizeEmail(body.email);
  const user = db.users.find(u => normalizeEmail(u.email) === email);
  if (!user || !verifyUserPassword(user, body)) fail('Неверный email или пароль');
  const loginKey = createLoginKey(user, 'recovery');
  save();
  return { loginKey, user: publicUser(user) };
}

function exchangeLoginKey(body) {
  const key = String(body.key || '').trim();
  if (key.length < 20 || key.length > 200) fail('Ключ сессии неверный. Скопируйте его полностью с сайта');
  const digest = hashKey(key);
  const entry = db.loginKeys.find(item => item.hash === digest);
  if (!entry) fail('Ключ не найден или уже использован. Получите новый на официальном сайте');
  if (Date.now() - Number(entry.createdAt) > LOGIN_KEY_TTL_MS) {
    db.loginKeys = db.loginKeys.filter(item => item.id !== entry.id);
    save();
    fail('Ключ истёк. Получите новый на официальном сайте');
  }

  const user = db.users.find(u => u.id === entry.userId);
  if (!user) fail('Аккаунт не найден');
  db.loginKeys = db.loginKeys.filter(item => item.id !== entry.id);
  const token = createSession(user);
  save();
  return { token, user: publicUser(user) };
}

function logout(token) {
  db.sessions = db.sessions.filter(s => s.token !== token);
  save();
  return { ok: true };
}

function me(token) {
  return publicUser(auth(token));
}

function updateProfile(token, patch) {
  const user = auth(token);
  const displayName = String(patch.displayName || '').trim();
  if (!displayName) fail('Имя профиля не может быть пустым');
  if (displayName.length > 40) fail('Имя профиля слишком длинное');
  user.displayName = displayName;
  save();
  return publicUser(user);
}

/* ---------- Друзья ---------- */
function areFriends(aId, bId) {
  return db.friends.some(f =>
    (f.userId === aId && f.friendId === bId) || (f.userId === bId && f.friendId === aId)
  );
}

/* ---------- voice calls (friend-only WebRTC signaling) ---------- */
function publicCall(row) {
  if (!row) return null;
  return {
    id: row.id,
    fromId: row.fromId,
    toId: row.toId,
    status: row.status,
    offer: row.offer || '',
    answer: row.answer || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function ensureCallPair(user, otherId) {
  const other = db.users.find(u => u.id === String(otherId || ''));
  if (!other) fail('Пользователь не найден', 404);
  if (!areFriends(user.id, other.id)) fail('Звонки доступны только между друзьями', 403);
  return other;
}

function startCall(token, body) {
  const user = auth(token);
  const to = String(body.to || '');
  ensureCallPair(user, to);
  const offer = String(body.offer || '');
  if (!offer || offer.length > 100000) fail('Неверное описание звонка', 400);
  const now = Date.now();
  db.calls.filter(c => c.fromId === user.id && c.toId === to && c.status === 'ringing')
    .forEach(c => { c.status = 'ended'; c.updatedAt = now; });
  const call = {
    id: uid('call'), fromId: user.id, toId: to, status: 'ringing',
    offer, answer: '', createdAt: now, updatedAt: now,
  };
  db.calls.push(call);
  save();
  return publicCall(call);
}

function incomingCalls(token) {
  const user = auth(token);
  const cutoff = Date.now() - 60000;
  return db.calls
    .filter(c => c.toId === user.id && c.status === 'ringing' && c.updatedAt > cutoff)
    .slice(-5).reverse().map(c => {
      const peer = db.users.find(u => u.id === c.fromId);
      return peer ? { call: publicCall(c), peer: publicUser(peer) } : null;
    }).filter(Boolean);
}

function getCall(id) {
  return db.calls.find(c => c.id === String(id || ''));
}

function answerCall(token, body) {
  const user = auth(token);
  const call = getCall(body.callId);
  if (!call) fail('Звонок не найден', 404);
  if (call.toId !== user.id) fail('Отвечать на звонок может только получатель', 403);
  ensureCallPair(user, call.fromId);
  if (call.status !== 'ringing') fail('Звонок уже завершён', 409);
  const answer = String(body.answer || '');
  if (!answer || answer.length > 100000) fail('Неверное описание звонка', 400);
  call.answer = answer;
  call.status = 'active';
  call.updatedAt = Date.now();
  save();
  return publicCall(call);
}

function callStatus(token, callId) {
  const user = auth(token);
  const call = getCall(callId);
  if (!call) fail('Звонок не найден', 404);
  if (call.fromId !== user.id && call.toId !== user.id) fail('Звонок недоступен', 403);
  return publicCall(call);
}

function endCall(token, body) {
  const user = auth(token);
  const call = getCall(body.callId);
  if (!call) fail('Звонок не найден', 404);
  if (call.fromId !== user.id && call.toId !== user.id) fail('Звонок недоступен', 403);
  call.status = body.status === 'declined' && call.toId === user.id ? 'declined' : 'ended';
  call.updatedAt = Date.now();
  save();
  return publicCall(call);
}

function listFriends(token) {
  const user = auth(token);
  return db.friends
    .filter(f => f.userId === user.id || f.friendId === user.id)
    .map(f => {
      const other = db.users.find(u => u.id === (f.userId === user.id ? f.friendId : f.userId));
      return other ? Object.assign(publicUser(other), { createdAt: f.createdAt }) : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
}

function requestFriend(token, body) {
  const user = auth(token);
  const code = String(body.code || '').trim().toUpperCase();
  if (code.length !== FRIEND_CODE_LENGTH || !code.split('').every(ch => FRIEND_CODE_ALPHABET.includes(ch))) {
    fail('Код друга должен содержать 10 символов: A–Z (без 0/O/1/I) и 2–9');
  }
  const target = db.users.find(u => u.friendCode === code);
  if (!target) fail('Пользователь с таким кодом не найден');
  if (target.id === user.id) fail('Нельзя добавить себя в друзья');
  if (areFriends(user.id, target.id)) fail('Этот пользователь уже у вас в друзьях');
  if (db.requests.some(r => r.status === 'pending' &&
      ((r.fromId === user.id && r.toId === target.id) || (r.fromId === target.id && r.toId === user.id)))) {
    fail('Заявка уже отправлена');
  }
  const request = { id: uid('req'), fromId: user.id, toId: target.id, status: 'pending', createdAt: Date.now() };
  db.requests.push(request);
  save();
  return { id: request.id, user: publicUser(target) };
}

function listRequests(token) {
  const user = auth(token);
  const decorate = (r, other) => ({
    id: r.id,
    status: r.status,
    createdAt: r.createdAt,
    direction: r.fromId === user.id ? 'outgoing' : 'incoming',
    user: publicUser(other),
  });
  return db.requests
    .filter(r => r.status === 'pending' && (r.fromId === user.id || r.toId === user.id))
    .map(r => decorate(r, db.users.find(u => u.id === (r.fromId === user.id ? r.toId : r.fromId))))
    .filter(r => r.user)
    .sort((a, b) => b.createdAt - a.createdAt);
}

function findRequest(token, id) {
  const user = auth(token);
  const request = db.requests.find(r => r.id === id && r.status === 'pending');
  if (!request) fail('Заявка не найдена');
  if (request.fromId !== user.id && request.toId !== user.id) fail('Заявка не принадлежит вам');
  return { user, request };
}

function acceptRequest(token, body) {
  const { user, request } = findRequest(token, body.requestId);
  if (request.toId !== user.id) fail('Принять заявку может только её получатель');
  db.requests = db.requests.filter(r => r.id !== request.id);
  if (!areFriends(request.fromId, request.toId)) {
    db.friends.push({ userId: request.fromId, friendId: request.toId, createdAt: Date.now() });
  }
  save();
  const other = db.users.find(u => u.id === request.fromId);
  return { user: publicUser(other) };
}

function declineRequest(token, body) {
  const { request } = findRequest(token, body.requestId);
  db.requests = db.requests.filter(r => r.id !== request.id);
  save();
  return { ok: true };
}


function sanitizeMessageBody(body) {
  const text = String(body || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) fail('Введите сообщение');
  if (text.length > 1000) fail('Сообщение слишком длинное (максимум 1000 символов)');
  return text;
}

function ensureFriendPair(userId, friendId) {
  const friend = db.users.find(u => u.id === friendId);
  if (!friend) fail('Пользователь не найден', 404);
  if (!areFriends(userId, friendId)) fail('Чат доступен только между друзьями', 403);
  return friend;
}

function listThreads(token) {
  const user = auth(token);
  const friends = listFriends(token);
  return friends.map(friend => {
    const thread = db.messages.filter(m =>
      (m.fromId === user.id && m.toId === friend.id) || (m.fromId === friend.id && m.toId === user.id)
    );
    const last = thread.length ? thread[thread.length - 1] : null;
    const unread = thread.filter(m => m.toId === user.id && !m.readAt).length;
    return {
      friend: publicUser(friend),
      lastMessage: last ? { id: last.id, fromId: last.fromId, toId: last.toId, body: last.body, createdAt: last.createdAt } : null,
      unread,
    };
  }).sort((a, b) => {
    const at = a.lastMessage ? a.lastMessage.createdAt : 0;
    const bt = b.lastMessage ? b.lastMessage.createdAt : 0;
    if (bt !== at) return bt - at;
    return (a.friend.displayName || '').localeCompare(b.friend.displayName || '');
  });
}

function listMessages(token, query) {
  const user = auth(token);
  const friendId = String((query && query.with) || '');
  ensureFriendPair(user.id, friendId);
  const limitRaw = Number((query && query.limit) || 100);
  const limit = Math.max(1, Math.min(200, Number.isFinite(limitRaw) ? limitRaw : 100));
  let changed = false;
  const now = Date.now();
  const thread = db.messages
    .filter(m => (m.fromId === user.id && m.toId === friendId) || (m.fromId === friendId && m.toId === user.id))
    .sort((a, b) => a.createdAt - b.createdAt);
  thread.forEach(m => {
    if (m.toId === user.id && !m.readAt) { m.readAt = now; changed = true; }
  });
  if (changed) save();
  const slice = thread.slice(-limit);
  return slice.map(m => ({ id: m.id, fromId: m.fromId, toId: m.toId, body: m.body, createdAt: m.createdAt, readAt: m.readAt || null, mine: m.fromId === user.id }));
}

function sendMessage(token, body) {
  const user = auth(token);
  const to = String(body.to || body.friendId || '');
  const friend = ensureFriendPair(user.id, to);
  const message = { id: uid('msg'), fromId: user.id, toId: friend.id, body: sanitizeMessageBody(body.body || body.text), createdAt: Date.now(), readAt: null };
  db.messages.push(message);
  save();
  return { id: message.id, fromId: message.fromId, toId: message.toId, body: message.body, createdAt: message.createdAt, readAt: null, mine: true };
}

function removeFriend(token, body) {
  const user = auth(token);
  const friendId = String(body.friendId || '');
  const before = db.friends.length;
  db.friends = db.friends.filter(f =>
    !((f.userId === user.id && f.friendId === friendId) || (f.userId === friendId && f.friendId === user.id))
  );
  if (db.friends.length === before) fail('Друг не найден');
  save();
  return { ok: true };
}

/* ---------- Раздача сайта и файлов ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.exe': 'application/octet-stream',
  '.zip': 'application/zip',
};

function readUpdateManifest(name) {
  try {
    let file = path.join(DOWNLOADS_DIR, name || 'update.json');
    if (!fs.existsSync(file)) file = path.join(DOWNLOADS_DIR, 'update.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || !raw.version) throw new Error('invalid manifest');
    return {
      version: String(raw.version),
      published: raw.published || '',
      title: raw.title || 'PlayEmulator 3',
      notes: raw.notes || '',
      portable: raw.portable || '',
      setup: raw.setup || '',
    };
  } catch (_) {
    return null;
  }
}

function siteUrlFor(req) {
  if (process.env.PE3_SITE_URL) return String(process.env.PE3_SITE_URL).replace(/\/+$/, '') + '/';
  const proto = String((req.headers['x-forwarded-proto'] || '').split(',')[0] || 'http').trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || ('127.0.0.1:' + PORT)).split(',')[0].trim();
  return proto + '://' + host + '/';
}

function resolveStatic(root, pathname) {
  let relative;
  try {
    relative = decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch (_) {
    return null;
  }
  relative = relative.replace(/\\/g, '/');
  const rootAbs = path.resolve(root);
  const target = path.resolve(rootAbs, '.' + path.sep + relative);
  if (target !== rootAbs && !target.startsWith(rootAbs + path.sep)) return null;
  return target;
}

function sendFile(res, file, method) {
  const sendError = (status, text) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(text);
  };

  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      sendError(404, 'Файл не найден');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', ext === '.html' ? 'no-cache' : 'public, max-age=3600');
    if (ext === '.exe' || ext === '.zip') {
      res.setHeader('Content-Disposition', 'attachment; filename="' + path.basename(file).replace(/["\r\n]/g, '') + '"');
    }
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(file);
    stream.on('error', () => { if (!res.headersSent) sendError(500, 'Ошибка чтения файла'); else res.destroy(); });
    stream.pipe(res);
  });
}

function serveStatic(req, res, pathname) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.statusCode = 405;
    res.end('Method not allowed');
    return;
  }
  const isDownload = pathname === '/downloads' || pathname.startsWith('/downloads/');
  if (isDownload) {
    const relative = '/' + pathname.replace(/^\/downloads\/?/, '');
    const primary = resolveStatic(SITE_DOWNLOADS_DIR, relative);
    if (!primary) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }
    fs.stat(primary, (err, stat) => {
      if (!err && stat.isFile()) {
        sendFile(res, primary, req.method);
        return;
      }
      const fallback = resolveStatic(DOWNLOADS_DIR, relative);
      if (!fallback) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      fs.stat(fallback, (errFallback, statFallback) => {
        if (!errFallback && statFallback.isFile()) sendFile(res, fallback, req.method);
        else sendFile(res, primary, req.method);
      });
    });
    return;
  }
  let target = resolveStatic(SITE_DIR, pathname === '/' ? '/index.html' : pathname);
  if (!target) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }
  fs.stat(target, (err, stat) => {
    if (!err && stat.isDirectory()) target = path.join(target, 'index.html');
    sendFile(res, target, req.method);
  });
}

function readBody(req) {
  return new Promise(resolve => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= 1024 * 1024) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (_) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

/* ---------- Presence & developer statistics ---------- */
const ONLINE_WINDOW_MS = 3 * 60 * 1000;
const DOWNLOAD_STATS_TTL_MS = 10 * 60 * 1000;
const GH_RELEASE_API = 'https://api.github.com/repos/cawnd3/playemulator-3/releases/tags/v1.0.14';

function recordPresence(body) {
  const installId = String(body.installId || '').trim();
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(installId)) fail('Некорректный идентификатор установки');
  let userId = null;
  if (body.token) {
    try { userId = auth(body.token).id; } catch (_) { /* anonymous launch */ }
  }
  const now = Date.now();
  const existing = db.clients.find(c => c.installId === installId);
  if (existing) {
    if (userId) existing.userId = userId;
    existing.version = String(body.version || '').slice(0, 32);
    existing.lastSeen = now;
  } else {
    db.clients.push({
      installId, userId, version: String(body.version || '').slice(0, 32),
      firstSeen: now, lastSeen: now,
    });
  }
  save();
  return { seen: now };
}

async function downloadStats() {
  const cache = db.statsCache;
  const now = Date.now();
  if (cache && cache.key === 'download-stats' && now - Number(cache.updatedAt) < DOWNLOAD_STATS_TTL_MS) {
    return cache.value;
  }
  try {
    const response = await fetch(GH_RELEASE_API, {
      headers: { 'User-Agent': 'PlayEmulator-3-Stats', 'Accept': 'application/vnd.github+json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('GitHub HTTP ' + response.status);
    const release = await response.json();
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const setup = assets.filter(a => /^PlayEmulator-3-Setup.*\.exe$/i.test(a.name))
      .reduce((sum, a) => sum + (Number(a.download_count) || 0), 0);
    const portable = assets.filter(a => /^PlayEmulator-3-Portable.*\.exe$/i.test(a.name))
      .reduce((sum, a) => sum + (Number(a.download_count) || 0), 0);
    const ownSetup = db.downloadEvents.filter(e => e.kind === 'setup').length;
    const ownPortable = db.downloadEvents.filter(e => e.kind === 'portable').length;
    const finalSetup = Math.max(setup, ownSetup);
    const finalPortable = Math.max(portable, ownPortable);
    const value = { setup: finalSetup, portable: finalPortable, total: finalSetup + finalPortable, updatedAt: now };
    db.statsCache = { key: 'download-stats', value, updatedAt: now };
    save();
    return value;
  } catch (_) {
    return (cache && cache.value) || {
      setup: db.downloadEvents.filter(e => e.kind === 'setup').length,
      portable: db.downloadEvents.filter(e => e.kind === 'portable').length,
      total: db.downloadEvents.length,
      updatedAt: 0,
      unavailable: true,
    };
  }
}

async function developerStats(token) {
  const user = auth(token);
  if (!user.verified) fail('Доступно только аккаунту разработчика', 403);
  const now = Date.now();
  const onlineSince = now - ONLINE_WINDOW_MS;
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const clients = db.clients;
  const online = clients.filter(c => c.lastSeen >= onlineSince).length;
  const linked = new Set(clients.map(c => c.userId).filter(Boolean)).size;
  const downloads = await downloadStats();
  return {
    downloads,
    clients: {
      total: clients.length,
      online,
      offline: Math.max(0, clients.length - online),
      last24h: clients.filter(c => c.lastSeen >= dayAgo).length,
      last7d: clients.filter(c => c.lastSeen >= weekAgo).length,
      linkedUsers: linked,
    },
    accounts: {
      total: db.users.length,
      verified: db.users.filter(u => u.verified).length,
    },
    onlineWindowMinutes: ONLINE_WINDOW_MS / 60000,
    generatedAt: now,
  };
}

const routes = {
  'GET /api/config': (_body, _url, req) => ({
    registrationMode: 'official-site',
    siteUrl: siteUrlFor(req),
  }),
  'GET /api/update': (_body, _url, req) => readUpdateManifest(
    /PlayEmulator-3-Updater/i.test(String((req && req.headers && req.headers['user-agent']) || ''))
      ? 'app-update.json'
      : 'update.json'
  ),
  'POST /api/call/start': body => startCall(body.token, body),
  'GET /api/call/incoming': (_body, url) => incomingCalls(url.searchParams.get('token')),
  'POST /api/call/answer': body => answerCall(body.token, body),
  'GET /api/call/status': (_body, url) => callStatus(url.searchParams.get('token'), url.searchParams.get('callId')),
  'POST /api/call/end': body => endCall(body.token, body),
  'POST /api/site-register': body => registerOnSite(body),
  'POST /api/site-recover': body => recoverKey(body),
  'POST /api/login-key': body => exchangeLoginKey(body),

  'POST /api/logout': body => logout(body.token),
  'GET /api/me': (_body, url) => me(url.searchParams.get('token')),
  'POST /api/profile': body => updateProfile(body.token, body),

  'GET /api/friends': (_body, url) => listFriends(url.searchParams.get('token')),
  'GET /api/requests': (_body, url) => listRequests(url.searchParams.get('token')),
  'POST /api/friend-request': body => requestFriend(body.token, body),
  'POST /api/friend-accept': body => acceptRequest(body.token, body),
  'POST /api/friend-decline': body => declineRequest(body.token, body),
  'POST /api/friend-remove': body => removeFriend(body.token, body),

  'GET /api/chat/threads': (_body, url) => listThreads(url.searchParams.get('token')),
  'GET /api/chat/messages': (_body, url) => listMessages(url.searchParams.get('token'), { with: url.searchParams.get('with'), limit: url.searchParams.get('limit') }),
  'POST /api/chat/send': body => sendMessage(body.token, body),
  'POST /api/presence': body => recordPresence(body),
  'GET /api/dev/stats': (_body, url) => developerStats(url.searchParams.get('token')),
};

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/health') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 200;
    res.end(JSON.stringify({
      ok: true,
      service: 'pe3-accounts',
      version: '4.0.0',
      registrationMode: 'official-site',
    }));
    return;
  }

  if (url.pathname.startsWith('/download/')) {
    const name = url.pathname.split('/').pop() || '';
    const kind = /^PlayEmulator-3-Setup.*\.exe$/i.test(name) ? 'setup'
      : /^PlayEmulator-3-Portable.*\.exe$/i.test(name) ? 'portable' : null;
    if (!kind || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false, error: 'Метод не найден' }));
      return;
    }
    if (req.method === 'GET') {
      db.downloadEvents.push({
        id: uid('dl'), kind, version: '',
        installId: /^[A-Za-z0-9_-]{12,64}$/.test(String(url.searchParams.get('installId') || ''))
          ? url.searchParams.get('installId') : null,
        createdAt: Date.now(),
      });
      save();
    }
    const target = 'https://github.com/cawnd3/playemulator-3/releases/download/v1.0.14/' +
      (kind === 'setup' ? 'PlayEmulator-3-Setup.exe' : 'PlayEmulator-3-Portable.exe');
    res.statusCode = 302;
    res.setHeader('Location', target);
    res.end();
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    readBody(req).then(body => {
      const handler = routes[req.method + ' ' + url.pathname];
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (!handler) {
        res.statusCode = 404;
        res.end(JSON.stringify({ ok: false, error: 'Метод не найден' }));
        return;
      }
      Promise.resolve().then(() => handler(body, url, req)).then(data => {
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, data: data === undefined ? null : data }));
      }).catch(err => {
        res.statusCode = err.status || 500;
        res.end(JSON.stringify({ ok: false, error: err.message || 'Ошибка сервера' }));
      });
    });
    return;
  }

  serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log('PE3 official site + account server: http://' + HOST + ':' + PORT);
  console.log('Data: ' + DATA_DIR);
  console.log('Site: ' + SITE_DIR);
  console.log('Downloads: ' + DOWNLOADS_DIR);
});
