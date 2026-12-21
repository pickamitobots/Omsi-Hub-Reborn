// Assemble a portable Windows x64 prototype from independently built, clean artifacts.
// No downloads, installers, game assets from OMSI 2, or existing player saves are copied.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXE = 'omsi-hub-game.exe';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function regular(file) {
  try { return fs.lstatSync(file).isFile(); } catch { return false; }
}
function requirePe(file) {
  if (!regular(file)) throw new Error('Missing executable: ' + file);
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(2);
    if (fs.readSync(fd, header, 0, 2, 0) !== 2 || header.toString('ascii') !== 'MZ')
      throw new Error('Not a Windows executable: ' + file);
  } finally { fs.closeSync(fd); }
}
function checkTree(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Symbolic link in runtime: ' + full);
    if (entry.isDirectory()) checkTree(full);
    else if (!entry.isFile()) throw new Error('Unsupported runtime entry: ' + full);
  }
}
function descendant(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

export function stageReborn(launcher, runtime, output, noticeRoot = ROOT) {
  launcher = fs.realpathSync(launcher);
  runtime = fs.realpathSync(runtime);
  output = path.resolve(output);
  if (!fs.statSync(runtime).isDirectory()) throw new Error('Runtime must be a directory');
  const outputParent = fs.realpathSync(path.dirname(output));
  output = path.join(outputParent, path.basename(output));
  if (fs.existsSync(output)) throw new Error('Output already exists; choose a fresh directory');
  if (descendant(runtime, output)) throw new Error('Output must not be inside the runtime input');
  requirePe(launcher);
  requirePe(path.join(runtime, EXE));
  if (!regular(path.join(runtime, 'steam_api64.dll'))) throw new Error('Runtime needs its matching steam_api64.dll');
  if (!regular(path.join(runtime, 'LICENSE')) && !regular(path.join(runtime, 'LICENSE.txt')))
    throw new Error('Include the game runtime license in the clean runtime input');
  const notices = ['LICENSE', 'THIRD_PARTY_NOTICES.md'];
  for (const name of notices)
    if (!regular(path.join(noticeRoot, name))) throw new Error('Missing launcher notice: ' + name);
  checkTree(runtime);
  const staged = fs.mkdtempSync(path.join(outputParent, '.reborn-stage-'));
  try {
    fs.copyFileSync(launcher, path.join(staged, 'Omsi-Hub-Reborn.exe'));
    fs.cpSync(runtime, path.join(staged, 'runtime'), { recursive: true, errorOnExist: true, force: false });
    for (const dir of ['Plugins', 'Mods']) fs.mkdirSync(path.join(staged, 'runtime', dir), {recursive: true});
    for (const name of notices) fs.copyFileSync(path.join(noticeRoot, name), path.join(staged, name));
    if (fs.existsSync(output)) throw new Error('Output appeared during staging');
    fs.renameSync(staged, output);
    return output;
  } finally {
    if (fs.existsSync(staged)) fs.rmSync(staged, {recursive: true, force: true});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , launcher, runtime, output, ...extra] = process.argv;
  if (!launcher || !runtime || !output || extra.length) {
    console.error('Usage: node tools/stage-reborn-windows.mjs <built-launcher.exe> <clean-game-runtime-dir> <new-output-dir>');
    process.exitCode = 2;
  } else {
    try { console.log('Staged: ' + stageReborn(launcher, runtime, output)); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
