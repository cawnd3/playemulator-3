/* ============================================================
   PlayEmulator 3 вЂ” official site + account API on Cloudflare Workers
   Static site: site/public (assets binding)
   Accounts: D1 (worker/schema.sql)
   ============================================================ */
import manifest from '../site/public/downloads/update.json';
import appManifest from '../site/public/downloads/app-update.json';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOGIN_KEY_TTL_MS = 24 * 60 * 60 * 1000;
const PROOF_ITERATIONS = 100000;
const PROOF_SALT_PREFIX = 'playemulator-3|';
const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Р±РµР· 0/O/1/I
const FRIEND_CODE_LENGTH = 10;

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
  return json({ ok: false, error: (err && err.message) || 'РћС€РёР±РєР° СЃРµСЂРІРµСЂР°' }, (err && err.status) || 500);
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
  if (!password) fail('Р’РІРµРґРёС‚Рµ РєРѕСЂСЂРµРєС‚РЅС‹Р№ РїР°СЂРѕР»СЊ');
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
  if (!token) fail('РќРµРѕР±С…РѕРґРёРј РІС…РѕРґ РІ Р°РєРєР°СѓРЅС‚', 401);
  const hash = await sha256Hex(token);
  const session = await env.DB.prepare('SELECT * FROM sessions WHERE token_hash = ?').bind(hash).first();
  if (!session || Date.now() - Number(session.created_at) > SESSION_TTL_MS) {
    fail('РЎРµСЃСЃРёСЏ РЅРµ РЅР°Р№РґРµРЅР°. Р’РѕР№РґРёС‚Рµ СЃРЅРѕРІР°', 401);
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(session.user_id).first();
  if (!user) fail('РђРєРєР°СѓРЅС‚ РЅРµ РЅР°Р№РґРµРЅ', 401);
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
  fail('РќРµ СѓРґР°Р»РѕСЃСЊ СЃРіРµРЅРµСЂРёСЂРѕРІР°С‚СЊ СѓРЅРёРєР°Р»СЊРЅС‹Р№ РєРѕРґ РґСЂСѓРіР°', 500);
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

  if (displayName.length < 2) fail('РРјСЏ РїСЂРѕС„РёР»СЏ РґРѕР»Р¶РЅРѕ СЃРѕРґРµСЂР¶Р°С‚СЊ РјРёРЅРёРјСѓРј 2 СЃРёРјРІРѕР»Р°');
  if (displayName.length > 40) fail('РРјСЏ РїСЂРѕС„РёР»СЏ СЃР»РёС€РєРѕРј РґР»РёРЅРЅРѕРµ');
  if (!validEmail(email)) fail('Р’РІРµРґРёС‚Рµ РєРѕСЂСЂРµРєС‚РЅС‹Р№ email');

  const proof = await proofFromBody(body, email);
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) fail('Р­С‚РѕС‚ email СѓР¶Рµ Р·Р°СЂРµРіРёСЃС‚СЂРёСЂРѕРІР°РЅ. Р’РѕСЃСЃС‚Р°РЅРѕРІРёС‚Рµ РєР»СЋС‡ РЅР° СЃР°Р№С‚Рµ');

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
      fail('Р­С‚РѕС‚ email СѓР¶Рµ Р·Р°СЂРµРіРёСЃС‚СЂРёСЂРѕРІР°РЅ. Р’РѕСЃСЃС‚Р°РЅРѕРІРёС‚Рµ РєР»СЋС‡ РЅР° СЃР°Р№С‚Рµ');
    }
    throw err;
  }

  const loginKey = await createLoginKey(env, user.id, 'registration');
  return { loginKey, user: publicUser(publicRow(user)) };
}

async function recoverKey(env, body) {
  const email = normalizeEmail(body.email);
  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user) fail('РќРµРІРµСЂРЅС‹Р№ email РёР»Рё РїР°СЂРѕР»СЊ');
  const proof = await proofFromBody(body, email);
  if (!safeEqual(await hashProof(proof), user.password_hash)) fail('РќРµРІРµСЂРЅС‹Р№ email РёР»Рё РїР°СЂРѕР»СЊ');
  const loginKey = await createLoginKey(env, user.id, 'recovery');
  return { loginKey, user: publicUser(user) };
}

async function exchangeLoginKey(env, body) {
  const key = String(body.key || '').trim();
  if (key.length < 20 || key.length > 200) fail('РљР»СЋС‡ СЃРµСЃСЃРёРё РЅРµРІРµСЂРЅС‹Р№. РЎРєРѕРїРёСЂСѓР№С‚Рµ РµРіРѕ РїРѕР»РЅРѕСЃС‚СЊСЋ СЃ СЃР°Р№С‚Р°');
  const digest = await sha256Hex(key);
  const entry = await env.DB.prepare('SELECT * FROM login_keys WHERE key_hash = ?').bind(digest).first();
  if (!entry) fail('РљР»СЋС‡ РЅРµ РЅР°Р№РґРµРЅ РёР»Рё СѓР¶Рµ РёСЃРїРѕР»СЊР·РѕРІР°РЅ. РџРѕР»СѓС‡РёС‚Рµ РЅРѕРІС‹Р№ РЅР° РѕС„РёС†РёР°Р»СЊРЅРѕРј СЃР°Р№С‚Рµ');
  if (Date.now() - Number(entry.created_at) > LOGIN_KEY_TTL_MS) {
    await env.DB.prepare('DELETE FROM login_keys WHERE key_hash = ?').bind(digest).run();
    fail('РљР»СЋС‡ РёСЃС‚С‘Рє. РџРѕР»СѓС‡РёС‚Рµ РЅРѕРІС‹Р№ РЅР° РѕС„РёС†РёР°Р»СЊРЅРѕРј СЃР°Р№С‚Рµ');
  }
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(entry.user_id).first();
  if (!user) fail('РђРєРєР°СѓРЅС‚ РЅРµ РЅР°Р№РґРµРЅ');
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
  if (!displayName) fail('РРјСЏ РїСЂРѕС„РёР»СЏ РЅРµ РјРѕР¶РµС‚ Р±С‹С‚СЊ РїСѓСЃС‚С‹Рј');
  if (displayName.length > 40) fail('РРјСЏ РїСЂРѕС„РёР»СЏ СЃР»РёС€РєРѕРј РґР»РёРЅРЅРѕРµ');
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
    fail('РљРѕРґ РґСЂСѓРіР° РґРѕР»Р¶РµРЅ СЃРѕРґРµСЂР¶Р°С‚СЊ 10 СЃРёРјРІРѕР»РѕРІ: AвЂ“Z (Р±РµР· 0/O/1/I) Рё 2вЂ“9');
  }
  const target = await env.DB.prepare('SELECT * FROM users WHERE friend_code = ?').bind(code).first();
  if (!target) fail('РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ СЃ С‚Р°РєРёРј РєРѕРґРѕРј РЅРµ РЅР°Р№РґРµРЅ');
  if (target.id === user.id) fail('РќРµР»СЊР·СЏ РґРѕР±Р°РІРёС‚СЊ СЃРµР±СЏ РІ РґСЂСѓР·СЊСЏ');
  if (await areFriends(env, user.id, target.id)) fail('Р­С‚РѕС‚ РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ СѓР¶Рµ Сѓ РІР°СЃ РІ РґСЂСѓР·СЊСЏС…');

  const pending = await env.DB.prepare(
    "SELECT id FROM friend_requests WHERE status = 'pending' AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))"
  ).bind(user.id, target.id, target.id, user.id).first();
  if (pending) fail('Р—Р°СЏРІРєР° СѓР¶Рµ РѕС‚РїСЂР°РІР»РµРЅР°');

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
  if (!request) fail('Р—Р°СЏРІРєР° РЅРµ РЅР°Р№РґРµРЅР°');
  if (request.from_id !== user.id && request.to_id !== user.id) fail('Р—Р°СЏРІРєР° РЅРµ РїСЂРёРЅР°РґР»РµР¶РёС‚ РІР°Рј');
  return { user, request };
}

async function acceptRequest(env, token, body) {
  const { user, request } = await findRequest(env, token, body.requestId);
  if (request.to_id !== user.id) fail('РџСЂРёРЅСЏС‚СЊ Р·Р°СЏРІРєСѓ РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ РµС‘ РїРѕР»СѓС‡Р°С‚РµР»СЊ');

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
  if (!result.meta || !result.meta.changes) fail('Р”СЂСѓРі РЅРµ РЅР°Р№РґРµРЅ');
  return { ok: true };
}


/* ---------- chat (friends only) ---------- */
function sanitizeMessageBody(body) {
  const text = String(body || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) fail('Р’РІРµРґРёС‚Рµ СЃРѕРѕР±С‰РµРЅРёРµ');
  if (text.length > 1000) fail('РЎРѕРѕР±С‰РµРЅРёРµ СЃР»РёС€РєРѕРј РґР»РёРЅРЅРѕРµ (РјР°РєСЃРёРјСѓРј 1000 СЃРёРјРІРѕР»РѕРІ)');
  return text;
}

async function ensureFriendPair(env, userId, friendId) {
  const friend = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(friendId || '')).first();
  if (!friend) fail('РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ РЅРµ РЅР°Р№РґРµРЅ', 404);
  if (!(await areFriends(env, userId, friend.id))) fail('Р§Р°С‚ РґРѕСЃС‚СѓРїРµРЅ С‚РѕР»СЊРєРѕ РјРµР¶РґСѓ РґСЂСѓР·СЊСЏРјРё', 403);
  return friend;
}

/* ---------- voice calls (friend-only WebRTC signaling) ---------- */
async function ensureCallPair(env, userId, otherId) {
  const other = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(otherId || '')).first();
  if (!other) fail('РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ РЅРµ РЅР°Р№РґРµРЅ', 404);
  if (!(await areFriends(env, userId, other.id))) fail('Р—РІРѕРЅРєРё РґРѕСЃС‚СѓРїРЅС‹ С‚РѕР»СЊРєРѕ РјРµР¶РґСѓ РґСЂСѓР·СЊСЏРјРё', 403);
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
  if (!offer || offer.length > 100000) fail('РќРµРІРµСЂРЅРѕРµ РѕРїРёСЃР°РЅРёРµ Р·РІРѕРЅРєР°', 400);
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
  if (!call) fail('Р—РІРѕРЅРѕРє РЅРµ РЅР°Р№РґРµРЅ', 404);
  if (call.to_id !== user.id) fail('РћС‚РІРµС‡Р°С‚СЊ РЅР° Р·РІРѕРЅРѕРє РјРѕР¶РµС‚ С‚РѕР»СЊРєРѕ РїРѕР»СѓС‡Р°С‚РµР»СЊ', 403);
  await ensureCallPair(env, user.id, call.from_id);
  if (call.status !== 'ringing') fail('Р—РІРѕРЅРѕРє СѓР¶Рµ Р·Р°РІРµСЂС€С‘РЅ', 409);
  const answer = String(body.answer || '');
  if (!answer || answer.length > 100000) fail('РќРµРІРµСЂРЅРѕРµ РѕРїРёСЃР°РЅРёРµ Р·РІРѕРЅРєР°', 400);
  await env.DB.prepare("UPDATE calls SET answer = ?, status = 'active', updated_at = ? WHERE id = ?")
    .bind(answer, Date.now(), call.id).run();
  return publicCall(await getCall(env, call.id));
}

async function callStatus(env, token, callId) {
  const user = await currentUser(env, token);
  const call = await getCall(env, callId);
  if (!call) fail('Р—РІРѕРЅРѕРє РЅРµ РЅР°Р№РґРµРЅ', 404);
  if (call.from_id !== user.id && call.to_id !== user.id) fail('Р—РІРѕРЅРѕРє РЅРµРґРѕСЃС‚СѓРїРµРЅ', 403);
  return publicCall(call);
}

async function endCall(env, token, body) {
  const user = await currentUser(env, token);
  const call = await getCall(env, body.callId);
  if (!call) fail('Р—РІРѕРЅРѕРє РЅРµ РЅР°Р№РґРµРЅ', 404);
  if (call.from_id !== user.id && call.to_id !== user.id) fail('Р—РІРѕРЅРѕРє РЅРµРґРѕСЃС‚СѓРїРµРЅ', 403);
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
      default:
        return json({ ok: false, error: 'РњРµС‚РѕРґ РЅРµ РЅР°Р№РґРµРЅ' }, 404);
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

    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, url);
    }

    return env.ASSETS.fetch(request);
  },
};

// 1.0.9 update channel


// 1.0.10 update channel

