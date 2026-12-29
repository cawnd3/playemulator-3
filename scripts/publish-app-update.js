/* Publish a new PlayEmulator 3 build through the in-app System Update channel only.
   It replaces the two versionless assets on the existing update-channel release
   in place and redeploys the official site/API; no new GitHub release is created. */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const channelTag = process.env.PE3_UPDATE_TAG || 'v1.0.14';
const setup = path.join('dist', `PlayEmulator-3-Setup-${pkg.version}.exe`);
const portable = path.join('dist', `PlayEmulator-3-Portable-${pkg.version}.exe`);

function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) process.exit(result.status || 1);
}

const channelFiles = [
  [setup, 'PlayEmulator-3-Setup.exe'],
  [portable, 'PlayEmulator-3-Portable.exe'],
];

for (const [rel] of channelFiles) {
  if (!fs.existsSync(path.join(root, rel))) {
    console.error(`Build not found: ${rel}. Run "npm run dist" first.`);
    process.exit(1);
  }
}

console.log(`Publishing ${pkg.version} through the in-app update channel (no new GitHub release)...`);
for (const [rel, assetName] of channelFiles) {
  const stable = path.join('dist', assetName);
  fs.copyFileSync(path.join(root, rel), path.join(root, stable));
  run('gh', ['release', 'upload', channelTag, '--clobber', stable]);
}
run('npm', ['run', 'site:sync']);
run('npm', ['run', 'site:deploy']);
console.log(`Done: PlayEmulator 3 ${pkg.version} is live in System Update.`);
