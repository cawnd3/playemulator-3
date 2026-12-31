/* Publish the latest Windows builds to the in-app System Update manifest and local download folder. */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const repo = process.env.PE3_REPO || 'cawnd3/playemulator-3';
// Fixed update-channel assets on an existing release; replaced in place by
// scripts/publish-app-update.js so no new GitHub releases are published.
const channelTag = process.env.PE3_UPDATE_TAG || 'v1.0.14';
const releaseBase = `https://github.com/${repo}/releases/download/${channelTag}/`;
const siteBase = (process.env.PE3_SITE_URL || 'https://playemulator-3.playemulator-3.workers.dev').replace(/\/+$/, '');
const setupAsset = 'PlayEmulator-3-Setup.exe';
const portableAsset = 'PlayEmulator-3-Portable.exe';

const artifactDir = path.join(root, 'site', 'downloads');
const manifestDir = path.join(root, 'site', 'public', 'downloads');
const manifestFile = path.join(manifestDir, 'update.json');
const appManifestFile = path.join(manifestDir, 'app-update.json');

const artifacts = {
  setup: path.join(root, 'dist', `PlayEmulator-3-Setup-${pkg.version}.exe`),
  portable: path.join(root, 'dist', `PlayEmulator-3-Portable-${pkg.version}.exe`),
};

for (const target of [artifactDir, manifestDir]) fs.mkdirSync(target, { recursive: true });

const sizes = {
  setupSize: 0,
  portableSize: 0,
};

for (const [kind, source] of Object.entries(artifacts)) {
  if (!fs.existsSync(source)) {
    console.error(`${kind} build not found: ${source}`);
    console.error('Run "npm run dist" first.');
    process.exit(1);
  }
  const target = path.join(artifactDir, path.basename(source));
  fs.copyFileSync(source, target);
  const size = fs.statSync(target).size;
  sizes[kind + 'Size'] = size;
  console.log(`Copied ${path.basename(target)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
}

let previous = {};
try { previous = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch (_) { /* first release */ }

const manifest = {
  version: pkg.version,
  published: new Date().toISOString().slice(0, 10),
  title: previous.title || 'PlayEmulator 3',
  notes: previous.notes || `Обновление PlayEmulator 3 ${pkg.version}.`,
  // Downloads pass through the official site so the verified developer
  // account can see real download counts, then redirect to the fixed GitHub asset.
  setup: siteBase + '/download/' + setupAsset,
  portable: siteBase + '/download/' + portableAsset,
  setupSize: sizes.setupSize,
  portableSize: sizes.portableSize,
};
const serialized = JSON.stringify(manifest, null, 2) + '\n';
fs.writeFileSync(manifestFile, serialized, 'utf8');
fs.writeFileSync(appManifestFile, serialized, 'utf8');
console.log(`Updated ${path.relative(root, manifestFile)} and app-update.json for version ${pkg.version}`);
console.log(`In-app update channel: ${releaseBase}`);
