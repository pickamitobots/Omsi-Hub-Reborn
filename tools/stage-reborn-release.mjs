// Stage only files produced by the native Tauri build. No player data or game assets.
import fs from 'node:fs';
import path from 'node:path';
const target = process.argv[2];
const spec = {
  'x86_64-pc-windows-msvc': ['nsis'],
  'x86_64-unknown-linux-gnu': ['appimage', 'deb', 'rpm'],
}[target];
if (!spec) throw new Error('Unsupported target: ' + target);
const release = path.resolve('target', target, 'release');
const bundle = path.join(release, 'bundle');
const dist = path.resolve('dist-release');
if (fs.existsSync(dist)) throw new Error('Refusing to overwrite an existing dist-release folder');
fs.mkdirSync(dist);
function one(directory, suffix) {
  const files = fs.readdirSync(directory, {withFileTypes: true})
    .filter(x => x.isFile() && x.name.toLowerCase().endsWith(suffix.toLowerCase()));
  if (files.length !== 1) throw new Error('Expected exactly one ' + suffix + ' in ' + directory + ': ' + files.map(x => x.name));
  return path.join(directory, files[0].name);
}
function copy(src, dest) {
  if (!fs.statSync(src).isFile() || !fs.statSync(src).size) throw new Error('Missing or empty file: ' + src);
  fs.copyFileSync(src, dest);
}
const {version} = JSON.parse(fs.readFileSync('app/tauri.conf.json', 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid release version: ' + version);
const base = `Omsi-Hub-Reborn-${version}-`;
const signed = process.argv.includes('--signed');
function copyUpdater(src, dest) {
  copy(src, dest);
  if (signed) copy(src + '.sig', dest + '.sig');
}
if (target === 'x86_64-pc-windows-msvc') {
  copyUpdater(one(path.join(bundle, 'nsis'), '.exe'), path.join(dist, base + 'windows-x64-setup.exe'));
  const exe = path.join(release, 'Omsi-Hub-Reborn.exe');
  copy(exe, path.join(dist, 'Omsi-Hub-Reborn.exe'));
  const portable = path.resolve('dist-portable');
  fs.mkdirSync(portable);
  copy(exe, path.join(portable, 'Omsi-Hub-Reborn.exe'));
  for (const notice of ['LICENSE','THIRD_PARTY_NOTICES.md']) copy(notice, path.join(portable, notice));
  fs.writeFileSync(path.join(portable, 'README.txt'),
    `Omsi-Hub-Reborn ${version} - Windows portable preview\nExtract all files to a new folder and run Omsi-Hub-Reborn.exe. Requires your original OMSI 2 and a separately installed openOMSI (0.3.62 or newer recommended for company traffic). Back up your existing saves before importing them. No original game content or independent game runtime is included.\n`);
} else {
  for (const [dir, ext] of [['appimage','AppImage'],['deb','deb'],['rpm','rpm']]) {
    const src = one(path.join(bundle, dir), '.' + ext);
    const dest = path.join(dist, base + 'linux-x64.' + ext);
    if (ext === 'AppImage') copyUpdater(src, dest);
    else copy(src, dest);
  }
}
console.log('Staged', fs.readdirSync(dist));