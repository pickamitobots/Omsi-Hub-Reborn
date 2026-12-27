// After the first run (the welcome, `hub/welcome.js`, which keeps the folders and the language:
// `hub_setup_save`): the old Omsi-Hub's saves, when there are any in ~/.openomsi, offered once.

import { html, useEffect, useState } from '../vendor/preact-htm.js';
import { call } from './api.js';
import { setLanguage, t, useLang } from './i18n.js';
import { get, set } from './store.js';
import { Button, Note } from './ui.js';
import { loadProfiles } from './hub/drive.js';

/** After the setup: the old Omsi-Hub's saves, when there are any (once): what was found -
 * the companies, careers, own lines, depot files and settings - and the choice to copy them into
 * the new app's data folder (`hub_migrate_import`; the old folder is never moved or changed) or
 * not (`hub_migrate_skip`). Either way it is not asked again. */
export function MigrateOffer({ state, onDone, manual = false }) {
  useLang();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const m = state && state.migrate;
  if (done) {
    return html`<div class="card" id="migrate">
      <h2>${t('Import Omsi-Hub saves')}</h2>
      <${Note} tone="ok"><span id="migrate-done">${t('Copied: %{n} files. Your companies are ready.', { n: done.imported })}</span></${Note}>
      ${done.kept > 0 && html`<p>${t('Existing Reborn files kept: %{n}', { n: done.kept })}</p>`}
      <div class="row end"><${Button} onClick=${onDone}>${t('Close')}</${Button}></div>
    </div>`;
  }
  if (!m || (!manual && !m.offer)) return null;
  if (manual && !m.available) return html`<p class="faint">${t('No local Omsi-Hub saves found in this folder')}: ${m.folder}</p>`;
  const p = m.preview || {};
  const skip = async () => {
    // (not asked again either way; a failure said, not an offer that stays without a word)
    try {
      await call('hub_migrate_skip');
    } catch (e) {
      setError(String(e));
      return;
    }
    onDone();
  };
  const copy = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await call('hub_migrate_import', m.source ? { source: m.source } : {});
      setDone(r);
      // (the settings taken over: the language and the look at once)
      if (r && r.settings) {
        const b = get().boot;
        if (b) set({ boot: { ...b, settings: r.settings } });
        set({ settings: { ...get().settings, ...r.settings } });
        if (r.settings.language) await setLanguage(r.settings.language);
      }
      await loadProfiles();
    } catch (e) {
      setError(String(e));
    }
    setBusy(false);
  };
  const row = (label, list) => list && list.length > 0 && html`<li><b>${label}</b>: ${list.join(', ')}</li>`;
  return html`<div class="card warn" id="migrate">
    <h2>${t(m.source === 'normal' ? 'Your saves from Omsi-Hub' : 'Your saves from the old Omsi-Hub')}</h2>
    <p>${t('Copy local saves from %{folder} into Reborn. The source will not be changed.', { folder: m.folder || '~/.openomsi' })}</p>
    <ul class="migrate-found" id="migrate-found">
      ${row(t('Companies'), (p.companies || []).map((c) => c[1] || c[0]))}
      ${row(t('Careers'), p.careers)}
      ${row(t('Profiles'), p.profiles)}
      ${row(t('Own lines'), p.lines)}
      ${row(t('Depot files'), p.depots)}
      ${p.settings && p.settings.length > 0 && html`<li><b>${t('Settings')}</b>: ${t('%{n} settings (look, language, navigator)', { n: p.settings.length })}</li>`}
      ${p.driver && html`<li><b>${t('Driver')}</b>: ${p.driver}</li>`}
    </ul>
    ${m.conflicts?.length > 0 && html`<${Note} tone="warn">${t('Already in Reborn (will not be replaced)')}: ${m.conflicts.map(id => (p.companies || []).find(c => c[0] === id)?.[1] || id).join(', ')}</${Note}>`}
    <p class="faint">${t('%{n} files', { n: p.files != null ? p.files : m.files })}</p>
    ${error && html`<${Note} tone="bad">${error}</${Note}>`}
    <div class="row end">
      ${!manual && html`<${Button} onClick=${skip} disabled=${busy}>${t('Not now')}</${Button}>`}
      <${Button} id="migrate-copy" primary disabled=${busy} onClick=${copy}>${busy ? t('Copying…') : t('Copy them')}</${Button}>
    </div>
  </div>`;
}

/** Available after setup as well: scan one of the two known local sources on demand. */
export function ImportSavesPanel() {
  useLang();
  const [source, setSource] = useState('normal');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    call('hub_migrate_scan', { source }).then(m => { if (active) setResult(m); }, e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [source, revision]);
  return html`<div id="import-saves-panel">
    <div class="row">
      <${Button} primary=${source === 'normal'} onClick=${() => setSource('normal')}>Omsi-Hub</${Button}>
      <${Button} primary=${source === 'legacy'} onClick=${() => setSource('legacy')}>${t('Old launcher (.openomsi)')}</${Button}>
      <${Button} onClick=${() => setRevision(n => n + 1)}>${t('Refresh')}</${Button}>
    </div>
    ${error && html`<${Note} tone="bad">${error}</${Note}>`}
    ${!error && !result && html`<p>${t('Loading…')}</p>`}
    ${result && html`<${MigrateOffer} key=${source + revision} state=${{ migrate: result }} manual=${true} onDone=${() => setRevision(n => n + 1)} />`}
  </div>`;
}
