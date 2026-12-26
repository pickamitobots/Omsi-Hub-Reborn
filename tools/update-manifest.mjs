// Generate the Tauri updater manifest from the two signed native packages.
// This script never publishes anything and never reads a private signing key.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = 'https://github.com/pickamitobots/Omsi-Hub-Reborn';
export function makeManifest(dir, version, now = new Date()) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a stable three-part Reborn version');
  const files = {
    'windows-x86_64': `Omsi-Hub-Reborn-${version}-windows-x64-setup.exe`,
    'linux-x86_64': `Omsi-Hub-Reborn-${version}-linux-x64.AppImage`,
  };
  const platforms = {};
  for (const [platform, name] of Object.entries(files)) {
    const file = path.join(dir, name);
    if (!fs.statSync(file).isFile() || !fs.statSync(file).size) throw new Error('Missing/empty package: ' + name);
    const signatureFile = file + '.sig';
    const signature = fs.readFileSync(signatureFile, 'utf8').trim();
    // Tauri produces a base64-encoded minisign signature. Tauri verifies it at installation.
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(signature) || signature.length % 4 !== 0 ||
        !Buffer.from(signature, 'base64').toString('utf8').startsWith('untrusted comment:')) {
      throw new Error('Invalid Tauri signature: ' + name);
    }
    platforms[platform] = {signature, url: `${repo}/releases/download/reborn-v${version}/${name}`};
  }
  return {version, notes: `Omsi-Hub-Reborn ${version}`, pub_date: now.toISOString(), platforms};
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const dir = path.resolve(process.argv[2] || 'release-assets');
  const {version} = JSON.parse(fs.readFileSync(new URL('../app/tauri.conf.json', import.meta.url), 'utf8'));
  const manifest = makeManifest(dir, version);
  // Do not accidentally overwrite an existing manifest.
  fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n', {flag: 'wx'});
  console.log('Prepared test latest.json for', version, Object.keys(manifest.platforms).join(', '));
}
