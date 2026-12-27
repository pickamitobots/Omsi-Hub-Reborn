import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stageReborn } from './stage-reborn-windows.mjs';

function fixtures(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reborn-test-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const launcher = path.join(root, 'omsi-hub.exe');
  const runtime = path.join(root, 'game');
  const output = path.join(root, 'portable');
  fs.mkdirSync(runtime);
  fs.writeFileSync(launcher, 'MZ launcher fixture');
  fs.writeFileSync(path.join(runtime, 'omsi-hub-game.exe'), 'MZ game fixture');
  fs.writeFileSync(path.join(runtime, 'steam_api64.dll'), 'test fixture');
  fs.writeFileSync(path.join(runtime, 'LICENSE'), 'engine license fixture');
  fs.writeFileSync(path.join(root, 'LICENSE'), 'launcher license fixture');
  fs.writeFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'notices fixture');
  return {root, launcher, runtime, output};
}

test('portable layout includes the launcher, private runtime and both notices', t => {
  const f = fixtures(t);
  assert.equal(stageReborn(f.launcher, f.runtime, f.output, f.root), f.output);
  for (const rel of ['Omsi-Hub-Reborn.exe', 'runtime/omsi-hub-game.exe', 'runtime/steam_api64.dll', 'runtime/LICENSE', 'LICENSE', 'THIRD_PARTY_NOTICES.md'])
    assert.ok(fs.statSync(path.join(f.output, rel)).isFile(), rel);
  for (const rel of ['runtime/Plugins', 'runtime/Mods'])
    assert.ok(fs.statSync(path.join(f.output, rel)).isDirectory(), rel);
  assert.ok(fs.existsSync(f.launcher));
  assert.ok(fs.existsSync(path.join(f.runtime, 'omsi-hub-game.exe')));
});
test('refuses missing runtime files without touching the destination', t => {
  const f = fixtures(t);
  fs.unlinkSync(path.join(f.runtime, 'steam_api64.dll'));
  assert.throws(() => stageReborn(f.launcher, f.runtime, f.output, f.root), /steam_api64/);
  assert.equal(fs.existsSync(f.output), false);
});
test('refuses an existing output, a nested output, and a non-PE binary', t => {
  const f = fixtures(t);
  fs.mkdirSync(f.output);
  fs.writeFileSync(path.join(f.output, 'keep.txt'), 'keep');
  assert.throws(() => stageReborn(f.launcher, f.runtime, f.output, f.root), /already exists/);
  assert.equal(fs.readFileSync(path.join(f.output, 'keep.txt'), 'utf8'), 'keep');
  assert.throws(() => stageReborn(f.launcher, f.runtime, path.join(f.runtime, 'output'), f.root), /inside the runtime/);
  fs.writeFileSync(f.launcher, 'not a PE file');
  assert.throws(() => stageReborn(f.launcher, f.runtime, path.join(f.root, 'output2'), f.root), /Not a Windows executable/);
});
