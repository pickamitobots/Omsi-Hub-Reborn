import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {makeManifest} from './update-manifest.mjs';
const names = ['Omsi-Hub-Reborn-1.0.1-windows-x64-setup.exe','Omsi-Hub-Reborn-1.0.1-linux-x64.AppImage'];
const fixtureSignature = Buffer.from('untrusted comment: fixture only; not a cryptographic signature\nRUSTEST\n').toString('base64');
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reborn-manifest-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  for (const name of names) {
    fs.writeFileSync(path.join(dir, name), 'test package');
    fs.writeFileSync(path.join(dir, name + '.sig'), fixtureSignature);
  }
  return dir;
}
test('generates exact Reborn URLs for Windows and Linux only', t => {
  const dir = fixture(t);
  const manifest = makeManifest(dir,'1.0.1',new Date('2026-12-26T00:00:00Z'));
  assert.equal(manifest.version,'1.0.1');
  assert.deepEqual(Object.keys(manifest.platforms), ['windows-x86_64','linux-x86_64']);
  Object.values(manifest.platforms).forEach(({url,signature},i) => {
    assert.equal(url,'https://github.com/pickamitobots/Omsi-Hub-Reborn/releases/download/reborn-v1.0.1/'+names[i]);
    assert.equal(signature,fixtureSignature);
  });
});
test('refuses missing, empty, malformed signatures and prerelease versions', t => {
  const dir = fixture(t);
  assert.throws(() => makeManifest(dir,'1.0.1-beta.1'), /stable/);
  const sig = path.join(dir,names[0]+'.sig');
  fs.unlinkSync(sig);
  assert.throws(() => makeManifest(dir,'1.0.1'), /ENOENT/);
  fs.writeFileSync(sig,'');
  assert.throws(() => makeManifest(dir,'1.0.1'), /Invalid Tauri signature/);
  fs.writeFileSync(sig,'not-a-base64-signature');
  assert.throws(() => makeManifest(dir,'1.0.1'), /Invalid Tauri signature/);
  fs.writeFileSync(sig,fixtureSignature);
  fs.writeFileSync(path.join(dir,names[0]),'');
  assert.throws(() => makeManifest(dir,'1.0.1'), /Missing\/empty package/);
});
