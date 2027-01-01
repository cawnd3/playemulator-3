/* ============================================================
   PlayEmulator 3 — official site + account API on Cloudflare Workers
   Static site: site/public (assets binding)
   Accounts: D1 (worker/schema.sql)
   ============================================================ */
import manifest from '../site/public/downloads/update.json';
import appManifest from '../site/public/downloads/app-update.json';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOGIN_KEY_TTL_MS = 24 * 60 * 60 * 1000;
const PROOF_ITERATIONS = 100000;
const PROOF_SALT_PREFIX = 'playemulator-3|';
const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без 0/O/1/I
const FRIEND_CODE_LENGTH = 10;
const ONLINE_WINDOW_MS = 3 * 60 * 1000;
const DOWNLOAD_STATS_TTL_MS = 10 * 60 * 1000;
const GH_RELEASE_API = 'https://api.github.com/repos/cawnd3/playemulator-3/releases/tags/v1.0.14';
const DOWNLOAD_TARGETS = {
  setup: 'https://github.com/cawnd3/playemulator-3/releases/download/v1.0.14/PlayEmulator-3-Setup.exe',
  portable: 'https://github.com/cawnd3/playemulator-3/releases/download/v1.0.14/PlayEmulator-3-Portable.exe',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status || 400;
  }
}

function fail(message, status) {
  throw new HttpError(message, status);
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign(
      { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      CORS_HEADERS
    ),
  });
}

function ok(data) {
  return json({ ok: true, data: data === undefined ? null : data });
}

function errorResponse(err) {
  return json({ ok: false, error: (err && err.message) || 'Ошибка сервера' }, (err && err.status) || 500);
}

/* ---------- helpers ---------- */
const encoder = new TextEncoder();

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function bytesToHex(bytes) {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes) {
  let text = '';
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text);
}

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomHex(length) {
  return bytesToHex(randomBytes(length));
}

function randomBase64Url(length) {
  return bytesToBase64(randomBytes(length)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(value) {
  return bytesToHex(await crypto.subtle.digest('SHA-256', encoder.encode(String(value))));
}

function safeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (left.length !== right.length) return false;
  let out = 0;
  for (let i = 0; i < left.length; i++) out |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return out === 0;
}

/* Password proof: the browser runs PBKDF2, the server stores a SHA-256 of it.
   Keeps registration/login CPU-free for the Worker while never storing the password. */
async function hashProof(proof) {
  return 'sha256$' + await sha256Hex('pe3-proof|' + String(proof));
}

async function proofFromBody(body, email) {
  const proof = String(body.proof || '').trim();
  if (proof.length >= 20 && proof.length <= 200) return proof;
  const password = String(body.password || '');
  if (!password) fail('Введите корректный пароль');
  const salt = await crypto.subtle.digest('SHA-256', encoder.encode(PROOF_SALT_PREFIX + normalizeEmail(email)));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PROOF_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return bytesToBase64(bits);
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.email || '',
    email: row.email || '',
    displayName: row.display_name || 'Player',
    friendCode: row.friend_code,
    verified: !!row.verified,
    createdAt: row.created_at,
  };
}

function uid(prefix) {
  return prefix + '_' + crypto.randomUUID();
}

/* ---------- auth ---------- */
async function currentUser(env, token) {
  if (!token) fail('Необходим вход в аккаунт', 401);
  const hash = await sha256Hex(token);
  const session = await env.DB.prepare('SELECT * FROM sessions WHERE token_hash = ?').bind(hash).first();
  if (!session || Date.now() - Number(session.created_at) > SESSION_TTL_MS) {
    fail('Сессия не найдена. Войдите снова', 401);
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(session.user_id).first();
  if (!user) fail('Аккаунт не найден', 401);
  return user;
}

async function createSession(env, userId) {
  const token = randomHex(32);
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)')
    .bind(await sha256Hex(token), userId, Date.now())
    .run();
  return token;
}

async function createLoginKey(env, userId, label) {
  const value = randomBase64Url(32);
  await env.DB.prepare('INSERT INTO login_keys (key_hash, user_id, label, created_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(value), userId, label || 'site', Date.now())
    .run();
  return value;
}

async function uniqueFriendCode(env) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const bytes = randomBytes(FRIEND_CODE_LENGTH);
    let code = '';
    for (let i = 0; i < FRIEND_CODE_LENGTH; i++) {
      code += FRIEND_CODE_ALPHABET[bytes[i] % FRIEND_CODE_ALPHABET.length];
    }
    const existing = await env.DB.prepare('SELECT 1 FROM users WHERE friend_code = ?').bind(code).first();
    if (!existing) return code;
  }
  fail('Не удалось сгенерировать уникальный код друга', 500);
}

function publicRow(user) {
  return {
    id: user.id,
    email: user.email,
    display_name: user.displayName,
    friend_code: user.friendCode,
    verified: user.verified ? 1 : 0,
    created_at: user.createdAt,
  };
}

/* ---------- site registration ---------- */
async function registerOnSite(env, body) {
  const displayName = String(body.displayName || '').trim().replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ');
  const email = normalizeEmail(body.email);

  if (displayName.length < 2) fail('Имя профиля должно содержать минимум 2 символа');
  if (displayName.length > 40) fail('Имя профиля слишком длинное');
  if (!validEmail(email)) fail('Введите корректный email');

  const proof = await proofFromBody(body, email);
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) fail('Этот email уже зарегистрирован. Восстановите ключ на сайте');

  const user = {
    id: uid('user'),
    email,
    passwordHash: await hashProof(proof),
    displayName,
    friendCode: await uniqueFriendCode(env),
    createdAt: Date.now(),
  };

  try {
    await env.DB.prepare(
      'INSERT INTO users (id, email, password_hash, display_name, friend_code, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(user.id, user.email, user.passwordHash, user.displayName, user.friendCode, user.createdAt).run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) {
      fail('Этот email уже зарегистрирован. Восстановите ключ на сайте');
    }
    throw err;
  }

  const loginKey = await createLoginKey(env, user.id, 'registration');
  return { loginKey, user: publicUser(publicRow(user)) };
}

async function recoverKey(env, body) {
  const email = normalizeEmail(body.email);
  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user) fail('Неверный email или пароль');
  const proof = await proofFromBody(body, email);
  if (!safeEqual(await hashProof(proof), user.password_hash)) fail('Неверный email или пароль');
  const loginKey = await createLoginKey(env, user.id, 'recovery');
  return { loginKey, user: publicUser(user) };
}

async function exchangeLoginKey(env, body) {
  const key = String(body.key || '').trim();
  if (key.length < 20 || key.length > 200) fail('Ключ сессии неверный. Скопируйте его полностью с сайта');
  const digest = await sha256Hex(key);
  const entry = await env.DB.prepare('SELECT * FROM login_keys WHERE key_hash = ?').bind(digest).first();
  if (!entry) fail('Ключ не найден или уже использован. Получите новый на официальном сайте');
  if (Date.now() - Number(entry.created_at) > LOGIN_KEY_TTL_MS) {
    await env.DB.prepare('DELETE FROM login_keys WHERE key_hash = ?').bind(digest).run();
    fail('Ключ истёк. Получите новый на официальном сайте');
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(entry.user_id).first();
  if (!user) fail('Аккаунт не найден');
  await env.DB.prepare('DELETE FROM login_keys WHERE key_hash = ?').bind(digest).run();
  const token = await createSession(env, user.id);
  return { token, user: publicUser(user) };
}

async function logout(env, token) {
  if (token) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
  }
  return { ok: true };
}

async function updateProfile(env, token, patch) {
  const user = await currentUser(env, token);
  const displayName = String(patch.displayName || '').trim().replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ');
  if (!displayName) fail('Имя профиля не может быть пустым');
  if (displayName.length > 40) fail('Имя профиля слишком длинное');
  await env.DB.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(displayName, user.id).run();
  user.display_name = displayName;
  return publicUser(user);
}

/* ---------- friends ---------- */
async function areFriends(env, aId, bId) {
  return !!(await env.DB.prepare('SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?').bind(aId, bId).first());
}

async function listFriends(env, token) {
  const user = await currentUser(env, token);
  const rows = await env.DB.prepare(
    'SELECT u.id, u.email, u.display_name, u.friend_code, u.created_at, f.created_at AS since ' +
    'FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? ORDER BY u.display_name COLLATE NOCASE'
  ).bind(user.id).all();
  const items = (rows.results || []).map(row => Object.assign(publicUser(row), { createdAt: row.since }));
  return items;
}

async function requestFriend(env, token, body) {
  const user = await currentUser(env, token);
  const code = String(body.code || '').trim().toUpperCase();
  if (code.length !== FRIEND_CODE_LENGTH || !code.split('').every(ch => FRIEND_CODE_ALPHABET.includes(ch))) {
    fail('Код друга должен содержать 10 символов: A–Z (без 0/O/1/I) и 2–9');
  }
  const target = await env.DB.prepare('SELECT * FROM users WHERE friend_code = ?').bind(code).first();
  if (!target) fail('Пользователь с таким кодом не найден');
  if (target.id === user.id) fail('Нельзя добавить себя в друзья');
  if (await areFriends(env, user.id, target.id)) fail('Этот пользователь уже у вас в друзьях');

  const pending = await env.DB.prepare(
    "SELECT id FROM friend_requests WHERE status = 'pending' AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))"
  ).bind(user.id, target.id, target.id, user.id).first();
  if (pending) fail('Заявка уже отправлена');

  const id = uid('req');
  await env.DB.prepare("INSERT INTO friend_requests (id, from_id, to_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)")
    .bind(id, user.id, target.id, Date.now())
    .run();
  return { id, user: publicUser(target) };
}

async function listRequests(env, token) {
  const user = await currentUser(env, token);
  const rows = await env.DB.prepare(
    "SELECT * FROM friend_requests WHERE status = 'pending' AND (from_id = ? OR to_id = ?) ORDER BY created_at DESC"
  ).bind(user.id, user.id).all();

  const items = [];
  for (const request of rows.results || []) {
    const otherId = request.from_id === user.id ? request.to_id : request.from_id;
    const other = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(otherId).first();
    if (!other) continue;
    items.push({
      id: request.id,
      status: request.status,
      createdAt: request.created_at,
      direction: request.from_id === user.id ? 'outgoing' : 'incoming',
      user: publicUser(other),
    });
  }
  return items;
}

async function findRequest(env, token, id) {
  const user = await currentUser(env, token);
  const request = await env.DB.prepare("SELECT * FROM friend_requests WHERE id = ? AND status = 'pending'").bind(String(id || '')).first();
  if (!request) fail('Заявка не найдена');
  if (request.from_id !== user.id && request.to_id !== user.id) fail('Заявка не принадлежит вам');
  return { user, request };
}

async function acceptRequest(env, token, body) {
  const { user, request } = await findRequest(env, token, body.requestId);
  if (request.to_id !== user.id) fail('Принять заявку может только её получатель');

  const statements = [
    env.DB.prepare("UPDATE friend_requests SET status = 'accepted' WHERE id = ?").bind(request.id),
  ];
  if (!(await areFriends(env, request.from_id, request.to_id))) {
    const now = Date.now();
    statements.push(
      env.DB.prepare('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)').bind(request.from_id, request.to_id, now),
      env.DB.prepare('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)').bind(request.to_id, request.from_id, now)
    );
  }
  await env.DB.batch(statements);
  const other = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(request.from_id).first();
  return { user: publicUser(other) };
}

async function declineRequest(env, token, body) {
  const { request } = await findRequest(env, token, body.requestId);
  await env.DB.prepare('DELETE FROM friend_requests WHERE id = ?').bind(request.id).run();
  return { ok: true };
}

async function removeFriend(env, token, body) {
  const user = await currentUser(env, token);
  const friendId = String(body.friendId || '');
  const result = await env.DB.prepare(
    'DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)'
  ).bind(user.id, friendId, friendId, user.id).run();
  if (!result.meta || !result.meta.changes) fail('Друг не найден');
  return { ok: true };
}

/* ---------- chat (friends only) ---------- */
function sanitizeMessageBody(body) {
  const text = String(body || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) fail('Введите сообщение');
  if (text.length > 1000) fail('Сообщение слишком длинное (максимум 1000 символов)');
  return text;
}

async function ensureFriendPair(env, userId, friendId) {
  const friend = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(friendId || '')).first();
  if (!friend) fail('Пользователь не найден', 404);
  if (!(await areFriends(env, userId, friend.id))) fail('Чат доступен только между друзьями', 403);
  return friend;
}

/* ---------- voice calls (friend-only WebRTC signaling) ---------- */
async function ensureCallPair(env, userId, otherId) {
  const other = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(otherId || '')).first();
  if (!other) fail('Пользователь не найден', 404);
  if (!(await areFriends(env, userId, other.id))) fail('Звонки доступны только между друзьями', 403);
  return other;
}

function publicCall(row) {
  if (!row) return null;
  return {
    id: row.id,
    fromId: row.from_id,
    toId: row.to_id,
    status: row.status,
    offer: row.offer || '',
    answer: row.answer || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getCall(env, id) {
  return env.DB.prepare('SELECT * FROM calls WHERE id = ?').bind(String(id || '')).first();
}

async function startCall(env, token, body) {
  const user = await currentUser(env, token);
  const to = String(body.to || '');
  await ensureCallPair(env, user.id, to);
  const offer = String(body.offer || '');
  if (!offer || offer.length > 100000) fail('Неверное описание звонка', 400);
  const now = Date.now();
  await env.DB.prepare(
    "UPDATE calls SET status = 'ended', updated_at = ? WHERE from_id = ? AND to_id = ? AND status = 'ringing'"
  ).bind(now, user.id, to).run();
  const call = {
    id: uid('call'),
    from_id: user.id,
    to_id: to,
    status: 'ringing',
    offer,
    answer: '',
    created_at: now,
    updated_at: now,
  };
  await env.DB.prepare(
    'INSERT INTO calls (id, from_id, to_id, status, offer, answer, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(call.id, call.from_id, call.to_id, call.status, call.offer, call.answer, call.created_at, call.updated_at).run();
  return publicCall(call);
}

async function incomingCalls(env, token) {
  const user = await currentUser(env, token);
  const rows = await env.DB.prepare(
    "SELECT * FROM calls WHERE to_id = ? AND status = 'ringing' AND updated_at > ? ORDER BY created_at DESC LIMIT 5"
  ).bind(user.id, Date.now() - 60000).all();
  const items = [];
  for (const row of rows.results || []) {
    const peer = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(row.from_id).first();
    if (!peer) continue;
    items.push({ call: publicCall(row), peer: publicUser(peer) });
  }
  return items;
}

async function answerCall(env, token, body) {
  const user = await currentUser(env, token);
  const call = await getCall(env, body.callId);
  if (!call) fail('Звонок не найден', 404);
  if (call.to_id !== user.id) fail('Отвечать на звонок может только получатель', 403);
  await ensureCallPair(env, user.id, call.from_id);
  if (call.status !== 'ringing') fail('Звонок уже завершён', 409);
  const answer = String(body.answer || '');
  if (!answer || answer.length > 100000) fail('Неверное описание звонка', 400);
  await env.DB.prepare("UPDATE calls SET answer = ?, status = 'active', updated_at = ? WHERE id = ?")
    .bind(answer, Date.now(), call.id).run();
  return publicCall(await getCall(env, call.id));
}

async function callStatus(env, token, callId) {
  const user = await currentUser(env, token);
  const call = await getCall(env, callId);
  if (!call) fail('Звонок не найден', 404);
  if (call.from_id !== user.id && call.to_id !== user.id) fail('Звонок недоступен', 403);
  return publicCall(call);
}

async function endCall(env, token, body) {
  const user = await currentUser(env, token);
  const call = await getCall(env, body.callId);
  if (!call) fail('Звонок не найден', 404);
  if (call.from_id !== user.id && call.to_id !== user.id) fail('Звонок недоступен', 403);
  const status = body.status === 'declined' && call.to_id === user.id ? 'declined' : 'ended';
  await env.DB.prepare('UPDATE calls SET status = ?, updated_at = ? WHERE id = ?')
    .bind(status, Date.now(), call.id).run();
  return publicCall(await getCall(env, call.id));
}

async function listThreads(env, token) {
  const user = await currentUser(env, token);
  const friends = await listFriends(env, token);
  const items = [];
  for (const friend of friends) {
    const last = await env.DB.prepare(
      'SELECT id, from_id, to_id, body, created_at FROM messages ' +
      'WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ' +
      'ORDER BY created_at DESC LIMIT 1'
    ).bind(user.id, friend.id, friend.id, user.id).first();
    const unreadRow = await env.DB.prepare(
      'SELECT COUNT(*) AS c FROM messages WHERE from_id = ? AND to_id = ? AND read_at IS NULL'
    ).bind(friend.id, user.id).first();
    items.push({
      friend,
      lastMessage: last ? { id: last.id, fromId: last.from_id, toId: last.to_id, body: last.body, createdAt: last.created_at } : null,
      unread: Number((unreadRow && unreadRow.c) || 0),
    });
  }
  items.sort((a, b) => {
    const at = a.lastMessage ? a.lastMessage.createdAt : 0;
    const bt = b.lastMessage ? b.lastMessage.createdAt : 0;
    if (bt !== at) return bt - at;
    return (a.friend.displayName || '').localeCompare(b.friend.displayName || '');
  });
  return items;
}

async function listMessages(env, token, query) {
  const user = await currentUser(env, token);
  const friendId = String((query && query.with) || '');
  await ensureFriendPair(env, user.id, friendId);
  const limitRaw = Number((query && query.limit) || 100);
  const limit = Math.max(1, Math.min(200, Number.isFinite(limitRaw) ? limitRaw : 100));
  const now = Date.now();
  await env.DB.prepare(
    'UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL'
  ).bind(now, friendId, user.id).run();
  const rows = await env.DB.prepare(
    'SELECT id, from_id, to_id, body, created_at, read_at FROM messages ' +
    'WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ' +
    'ORDER BY created_at DESC LIMIT ?'
  ).bind(user.id, friendId, friendId, user.id, limit).all();
  const items = (rows.results || []).slice().reverse().map(m => ({
    id: m.id,
    fromId: m.from_id,
    toId: m.to_id,
    body: m.body,
    createdAt: m.created_at,
    readAt: m.read_at || null,
    mine: m.from_id === user.id,
  }));
  return items;
}

async function sendMessage(env, token, body) {
  const user = await currentUser(env, token);
  const to = String(body.to || body.friendId || '');
  const friend = await ensureFriendPair(env, user.id, to);
  const message = {
    id: uid('msg'),
    fromId: user.id,
    toId: friend.id,
    body: sanitizeMessageBody(body.body || body.text),
    createdAt: Date.now(),
  };
  await env.DB.prepare(
    'INSERT INTO messages (id, from_id, to_id, body, created_at, read_at) VALUES (?, ?, ?, ?, ?, NULL)'
  ).bind(message.id, message.fromId, message.toId, message.body, message.createdAt).run();
  return { id: message.id, fromId: message.fromId, toId: message.toId, body: message.body, createdAt: message.createdAt, readAt: null, mine: true };
}

/* ---------- presence & developer statistics ---------- */
async function recordPresence(env, body) {
  const installId = String(body.installId || '').trim();
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(installId)) fail('Некорректный идентификатор установки');
  const version = String(body.version || '').slice(0, 32);
  let userId = null;
  if (body.token) {
    try {
      const user = await currentUser(env, body.token);
      userId = user.id;
    } catch (_) { /* anonymous launch is still counted */ }
  }
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO clients (install_id, user_id, version, first_seen, last_seen) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT(install_id) DO UPDATE SET ' +
    'user_id = COALESCE(excluded.user_id, clients.user_id), ' +
    'version = excluded.version, last_seen = excluded.last_seen'
  ).bind(installId, userId, version, now, now).run();
  return { seen: now };
}

async function trackDownload(env, kind, url, method) {
  const target = DOWNLOAD_TARGETS[kind];
  if (!target) return null;
  if (method === 'GET') {
    const installId = String(url.searchParams.get('installId') || '').trim();
    const validInstall = /^[A-Za-z0-9_-]{12,64}$/.test(installId) ? installId : null;
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO download_events (id, kind, version, install_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(uid('dl'), kind, manifest.version, validInstall, now).run();
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}

async function downloadStats(env) {
  const cacheKey = 'download-stats';
  const cached = await env.DB.prepare('SELECT value, updated_at FROM stats_cache WHERE key = ?').bind(cacheKey).first();
  const now = Date.now();
  if (cached && now - Number(cached.updated_at) < DOWNLOAD_STATS_TTL_MS) {
    try { return JSON.parse(cached.value); } catch (_) { /* refresh */ }
  }
  try {
    const headers = { 'User-Agent': 'PlayEmulator-3-Stats', 'Accept': 'application/vnd.github+json' };
    if (env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + env.GITHUB_TOKEN;
    const res = await fetch(GH_RELEASE_API, { headers, cf: { cacheTtl: 300 } });
    if (!res.ok) throw new Error('GitHub HTTP ' + res.status);
    const release = await res.json();
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const ghSetup = assets.filter(a => /^PlayEmulator-3-Setup.*\.exe$/i.test(a.name))
      .reduce((sum, a) => sum + (Number(a.download_count) || 0), 0);
    const ghPortable = assets.filter(a => /^PlayEmulator-3-Portable.*\.exe$/i.test(a.name))
      .reduce((sum, a) => sum + (Number(a.download_count) || 0), 0);
    const own = await env.DB.prepare(
      'SELECT kind, COUNT(*) AS count, COUNT(DISTINCT install_id) AS installs FROM download_events GROUP BY kind'
    ).all();
    const rows = own.results || [];
    const ownSetup = Number((rows.find(r => r.kind === 'setup') || {}).count) || 0;
    const ownPortable = Number((rows.find(r => r.kind === 'portable') || {}).count) || 0;
    const uniqueInstalls = rows.reduce((sum, r) => sum + (Number(r.installs) || 0), 0);
    // GitHub's count includes our redirected downloads, so take the higher value.
    const setup = Math.max(ghSetup, ownSetup);
    const portable = Math.max(ghPortable, ownPortable);
    const result = { setup, portable, total: setup + portable, uniqueInstalls, updatedAt: now };
    await env.DB.prepare(
      'INSERT INTO stats_cache (key, value, updated_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    ).bind(cacheKey, JSON.stringify(result), now).run();
    return result;
  } catch (err) {
    if (cached) {
      try { return JSON.parse(cached.value); } catch (_) { /* fall through */ }
    }
    const own = await env.DB.prepare('SELECT COUNT(*) AS count FROM download_events').first();
    return { setup: 0, portable: 0, total: Number(own.count) || 0, uniqueInstalls: 0, updatedAt: 0, unavailable: true };
  }
}

async function developerStats(env, token) {
  const user = await currentUser(env, token);
  if (!user.verified) fail('Доступно только аккаунту разработчика', 403);
  const now = Date.now();
  const onlineSince = now - ONLINE_WINDOW_MS;
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const clients = await env.DB.prepare(
    'SELECT COUNT(*) AS total, ' +
    'SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS online, ' +
    'SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS day, ' +
    'SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS week, ' +
    'COUNT(DISTINCT user_id) AS linkedUsers ' +
    'FROM clients'
  ).bind(onlineSince, dayAgo, weekAgo).first();
  const accounts = await env.DB.prepare(
    'SELECT COUNT(*) AS total, SUM(CASE WHEN verified = 1 THEN 1 ELSE 0 END) AS verified FROM users'
  ).first();
  const downloads = await downloadStats(env);
  const total = Number(clients.total) || 0;
  const online = Number(clients.online) || 0;
  return {
    downloads,
    clients: {
      total,
      online,
      offline: Math.max(0, total - online),
      last24h: Number(clients.day) || 0,
      last7d: Number(clients.week) || 0,
      linkedUsers: Number(clients.linkedUsers) || 0,
    },
    accounts: {
      total: Number(accounts.total) || 0,
      verified: Number(accounts.verified) || 0,
    },
    onlineWindowMinutes: ONLINE_WINDOW_MS / 60000,
    generatedAt: now,
  };
}

/* ---------- routing ---------- */
async function handleApi(request, env, url) {
  const method = request.method;
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  let body = {};
  if (method === 'POST') {
    try { body = await request.json(); } catch (_) { body = {}; }
  }
  const token = body.token || url.searchParams.get('token');

  try {
    switch (method + ' ' + url.pathname) {
      case 'GET /api/config':
        return ok({ registrationMode: 'official-site', siteUrl: url.origin + '/' });
      case 'GET /api/update': {
        // The desktop updater identifies itself; the public site uses a normal
        // browser request. This keeps the website's download button on the
        // public release while the emulator receives its own update channel.
        const agent = String(request.headers.get('User-Agent') || '');
        return ok(/PlayEmulator-3-Updater/i.test(agent) ? appManifest : manifest);
      }
      case 'POST /api/site-register':
        return ok(await registerOnSite(env, body));
      case 'POST /api/site-recover':
        return ok(await recoverKey(env, body));
      case 'POST /api/login-key':
        return ok(await exchangeLoginKey(env, body));
      case 'POST /api/logout':
        return ok(await logout(env, token));
      case 'GET /api/me':
        return ok(publicUser(await currentUser(env, token)));
      case 'POST /api/profile':
        return ok(await updateProfile(env, token, body));
      case 'GET /api/friends':
        return ok(await listFriends(env, token));
      case 'GET /api/requests':
        return ok(await listRequests(env, token));
      case 'POST /api/friend-request':
        return ok(await requestFriend(env, token, body));
      case 'POST /api/friend-accept':
        return ok(await acceptRequest(env, token, body));
      case 'POST /api/friend-decline':
        return ok(await declineRequest(env, token, body));
      case 'POST /api/friend-remove':
        return ok(await removeFriend(env, token, body));
      case 'GET /api/chat/threads':
        return ok(await listThreads(env, token));
      case 'GET /api/chat/messages':
        return ok(await listMessages(env, token, { with: url.searchParams.get('with'), limit: url.searchParams.get('limit') }));
      case 'POST /api/chat/send':
        return ok(await sendMessage(env, token, body));
      case 'POST /api/call/start':
        return ok(await startCall(env, token, body));
      case 'GET /api/call/incoming':
        return ok(await incomingCalls(env, token));
      case 'POST /api/call/answer':
        return ok(await answerCall(env, token, body));
      case 'GET /api/call/status':
        return ok(await callStatus(env, token, url.searchParams.get('callId')));
      case 'POST /api/call/end':
        return ok(await endCall(env, token, body));
      case 'POST /api/presence':
        return ok(await recordPresence(env, body));
      case 'GET /api/dev/stats':
        return ok(await developerStats(env, token));
      default:
        return json({ ok: false, error: 'Метод не найден' }, 404);
    }
  } catch (err) {
    return errorResponse(err);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return json({
        ok: true,
        service: 'pe3-accounts',
        version: '4.0.0',
        registrationMode: 'official-site',
      });
    }

    if (url.pathname.startsWith('/download/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return json({ ok: false, error: 'Метод не найден' }, 404);
      }
      const name = url.pathname.split('/').pop() || '';
      const kind = /^PlayEmulator-3-Setup.*\.exe$/i.test(name) ? 'setup'
        : /^PlayEmulator-3-Portable.*\.exe$/i.test(name) ? 'portable' : null;
      if (!kind) return json({ ok: false, error: 'Метод не найден' }, 404);
      return trackDownload(env, kind, url, request.method);
    }

    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, url);
    }

    return env.ASSETS.fetch(request);
  },
};

// 1.0.9 update channel

// 1.0.10 update channel
// 1.0.11 update channel
// 1.0.12 update channel
// 1.0.13 update channel

// 1.0.14 update channel

// 1.0.14 in-app update channel

// 1.0.15 update channel

// 1.0.16 update channel
// 1.0.18 update channel
// 1.0.18 release
// 1.0.19 hotfix
// 1.0.20 startup fix
