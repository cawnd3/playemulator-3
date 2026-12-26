/* Publish the latest Windows builds to the site manifest and local download folder. */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const repo = process.env.PE3_REPO || 'cawnd3/playemulator-3';
const tag = 'v' + pkg.version;
const releaseBase = `https://github.com/${repo}/releases/download/${tag}/`;

const artifactDir = path.join(root, 'site', 'downloads');
const manifestDir = path.join(root, 'site', 'public', 'downloads');
const manifestFile = path.join(manifestDir, 'update.json');
const appManifestFile = path.join(manifestDir, 'app-update.json');

const artifacts = {
  setup: path.join(root, 'dist', `PlayEmulator-3-Setup-${pkg.version}.exe`),
  portable: path.join(root, 'dist', `PlayEmulator-3-Portable-${pkg.version}.exe`),
};

for (const target of [artifactDir, manifestDir]) fs.mkdirSync(target, { recursive: true });

const icons = {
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
  icons[kind + 'Size'] = size;
  console.log(`Copied ${path.basename(target)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
}

let previous = {};
try { previous = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch (_) { /* first release */ }

const manifest = {
  version: pkg.version,
  published: new Date().toISOString().slice(0, 10),
  title: previous.title || 'PlayEmulator 3',
  notes: previous.notes || `Обновление PlayEmulator 3 ${pkg.version}.`,
  setup: releaseBase + path.basename(artifacts.setup),
  portable: releaseBase + path.basename(artifacts.portable),
  setupSize: icons.setupSize,
  portableSize: icons.portableSize,
};
const serialized = JSON.stringify(manifest, null, 2) + '\n';
fs.writeFileSync(manifestFile, serialized, 'utf8');
fs.writeFileSync(appManifestFile, serialized, 'utf8');
console.log(`Updated ${path.relative(root, manifestFile)} and app-update.json for version ${pkg.version}`);
console.log(`Release downloads: ${releaseBase}`);
