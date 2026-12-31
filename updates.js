/* ============================================================
   updates.js — official PE3 update manifest, download and install
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

function compareVersions(a, b) {
  const parse = v => String(v || '').replace(/^v/i, '').split(/[.+-]/).map(n => (/^\d+$/.test(n) ? Number(n) : 0));
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const l = left[i] || 0;
    const r = right[i] || 0;
    if (l !== r) return l > r ? 1 : -1;
  }
  return 0;
}

function getJSON(url, redirects) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(url); } catch (_) { return reject(new Error('Invalid update URL')); }
    if (!['http:', 'https:'].includes(target.protocol)) return reject(new Error('Unsupported update URL'));
    const transport = target.protocol === 'https:' ? https : http;
    const request = transport.get(target, {
      headers: { 'User-Agent': 'PlayEmulator-3-Updater', 'Accept': 'application/json' },
      timeout: 15000,
      autoSelectFamily: true,
    }, response => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && (redirects || 0) < 4) {
        response.resume();
        return resolve(getJSON(new URL(response.headers.location, target).toString(), (redirects || 0) + 1));
      }
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => {
        try {
          if (response.statusCode !== 200) throw new Error('HTTP ' + response.statusCode);
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) { reject(err); }
      });
      response.on('error', reject);
    });
    request.on('error', reject);
    request.on('timeout', () => request.destroy(new Error('Update server did not respond')));
  });
}

async function checkForUpdate(serverUrl, currentVersion) {
  const base = String(serverUrl || '').replace(/\/+$/, '');
  if (!base) throw new Error('Update server is not configured');
  const data = await getJSON(base + '/api/update');
  const info = data && (data.data || data);
  if (!info || !info.version) throw new Error('Update information is unavailable');
  const available = compareVersions(info.version, currentVersion) > 0;
  return {
    available,
    currentVersion: String(currentVersion),
    version: String(info.version),
    published: info.published || '',
    title: info.title || 'PlayEmulator 3',
    notes: info.notes || '',
    portable: info.portable || '',
    setup: info.setup || '',
    serverUrl: base,
  };
}

function downloadUrl(serverUrl, file) {
  const base = String(serverUrl || '').replace(/\/+$/, '');
  const raw = String(file || '').trim();
  if (/^https?:\/\//i.test(raw)) return new URL(raw);
  return new URL('downloads/' + raw.replace(/^\/+/, '').replace(/^downloads\//i, ''), base + '/');
}

function downloadFile(serverUrl, file, destination, onProgress) {
  let url;
  try { url = downloadUrl(serverUrl, file); } catch (_) { return Promise.reject(new Error('Invalid download URL')); }
  if (!['http:', 'https:'].includes(url.protocol)) return Promise.reject(new Error('Invalid download URL'));

  function start(target, redirects) {
    const transport = target.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
      const request = transport.get(target, {
        headers: { 'User-Agent': 'PlayEmulator-3-Updater' },
        timeout: 30000,
        autoSelectFamily: true,
      }, response => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && redirects < 4) {
          response.resume();
          return resolve(start(new URL(response.headers.location, target), redirects + 1));
        }
        if (response.statusCode !== 200) {
          response.resume();
          return reject(new Error('Download failed: HTTP ' + response.statusCode));
        }
        const total = Number(response.headers['content-length'] || 0);
        let received = 0;
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        const temp = destination + '.part';
        const stream = fs.createWriteStream(temp);
        response.on('data', chunk => {
          received += chunk.length;
          if (typeof onProgress === 'function') onProgress(total ? Math.min(100, received / total * 100) : 0, received, total);
        });
        response.on('error', err => { stream.destroy(); reject(err); });
        stream.on('error', reject);
        stream.on('finish', () => {
          fs.renameSync(temp, destination);
          resolve(destination);
        });
        response.pipe(stream);
      });
      request.on('error', reject);
      request.on('timeout', () => request.destroy(new Error('Download timed out')));
    });
  }

  return start(url, 0).catch(err => {
    // If the official site's download counter is temporarily unreachable,
    // fall back to the fixed GitHub release asset directly.
    const direct = directDownloadUrl(url);
    if (direct) return start(direct, 0);
    throw err;
  });
}

function directDownloadUrl(url) {
  if (!/^https?:\/\/playemulator-3\.playemulator-3\.workers\.dev\/download\//i.test(url.toString())) return null;
  const name = /portable/i.test(url.pathname) ? 'PlayEmulator-3-Portable.exe' : 'PlayEmulator-3-Setup.exe';
  try {
    return new URL('https://github.com/cawnd3/playemulator-3/releases/download/v1.0.14/' + name);
  } catch (_) {
    return null;
  }
}

function canReplaceExecutable(execPath) {
  try {
    fs.accessSync(path.dirname(execPath), fs.constants.W_OK);
    fs.accessSync(execPath, fs.constants.W_OK);
    return true;
  } catch (_) {
    return false;
  }
}

function installPortable(downloaded, execPath) {
  const old = execPath + '.old';
  try {
    if (fs.existsSync(old)) fs.unlinkSync(old);
    fs.renameSync(execPath, old);
    fs.copyFileSync(downloaded, execPath);
  } catch (err) {
    if (fs.existsSync(old) && !fs.existsSync(execPath)) {
      try { fs.renameSync(old, execPath); } catch (_) { /* best effort */ }
    }
    throw err;
  }
}

function installSetup(downloaded) {
  const child = spawn(downloaded, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
}

module.exports = {
  compareVersions,
  checkForUpdate,
  downloadFile,
  canReplaceExecutable,
  installPortable,
  installSetup,
};
