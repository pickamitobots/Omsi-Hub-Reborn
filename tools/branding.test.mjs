// Regression checks for the shared, theme-aware Reborn logo and both intros.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MARK, LOGO_SVG } from '../ui/js/hub/logo.js';
import { look } from '../ui/js/hub/intro.js';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
test('the six vector letters and three original stops appear in every full logo', () => {
  assert.equal(MARK.reborn.map(([letter]) => letter).join(''), 'REBORN');
  assert.equal(MARK.stops.length, 3);
  for (const file of ['assets/brand/logo.svg', 'assets/brand/logo-light.svg',
    'ui/img/logo.svg', 'ui/img/logo-light.svg', 'plugin/theme-logo.svg']) {
    const logo = read(file);
    for (const [, , path] of MARK.reborn) assert.ok(logo.includes(path), file);
    assert.ok(logo.includes('Omsi-Hub-Reborn'), file);
  }
  for (const [, , path] of MARK.reborn) assert.ok(LOGO_SVG.includes(path));
  assert.ok(LOGO_SVG.includes('var(--hub-logo-ink)'));
  assert.ok(LOGO_SVG.includes('var(--hub-accent-chosen)'));
});
test('all animated loading marks have independent progressive entry points', () => {
  const logo = read('plugin/theme-loading.svg');
  let previous = 0;
  MARK.reborn.forEach(([, , path], i) => {
    const group = new RegExp('<g id="reborn-' + (i + 1) + '" data-at="([0-9.]+)"><path d="([^"]+)"').exec(logo);
    assert.ok(group);
    assert.ok(+group[1] > previous && +group[1] <= 1);
    assert.equal(group[2], path);
    previous = +group[1];
  });
});
test('the launcher opening evolves from hidden to fully visible lettering', () => {
  const letters = [...MARK.words, MARK.reborn].flat().map(([, box]) =>
    0.4 + 0.6 * ((box[0] + box[2]) / 2 - MARK.ringEnd) / (MARK.lineEnd - MARK.ringEnd));
  const timing = { ring: 0.4, letters, stops: [0.4, 0.65, 1] };
  assert.equal(look(0, null, timing).letters.length, 8);
  assert.ok(look(0, null, timing).letters.every(([opacity]) => opacity === 0));
  assert.ok(look(1.9, null, timing).letters.every(([opacity, offset]) => opacity === 1 && offset === 0));
});
