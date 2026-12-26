// The page's selftests: run in the app with OMSIHUB_SELFTEST=1 (the app opens the page with
// `?selftest`), or in a browser with `?mock&selftest`. Each check is a name and an async
// function that throws on a failure; the report goes to the app, which prints it and ends
// with its exit code. A port adds its checks to CHECKS.
//
// The ported pages bring suites of their own (SUITES: the drive's start and steps, the editors,
// the bus company, RosterFlow): each is `suite(check, errors)`, where `check(name, ok, detail)`
// tells one result and `errors` holds the page's script errors while it runs. They go through
// every page and state, which takes minutes and needs the company's and the drive's commands:
// they run in the browser mock, and in the app with `?selftest=full`.

import { call, inApp } from './api.js';
import { t } from './i18n.js';
import { PAGES } from './pages/index.js';
import { get, set, subscribe } from './store.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wait until `test()` is true (the page drew), at most `ms`. */
async function until(test, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test()) return;
    await wait(25);
  }
  throw new Error('timed out');
}

function check(ok, what) {
  if (!ok) throw new Error(what);
}

/** What each page of the shell shows once it is drawn. */
const DRAWN = {
  drive: '.hub-start',
  company: '.co',
  editor: '.ed-page .hub-head h2',
};

export const CHECKS = [
  ['depot: WebGL draws native exteriors and classic atlas models', async () => {
    if (!inApp) return;
    const [{DepotRenderer,VIEW},{LEVELS},{Mesh},{palette}] = await Promise.all([
      import('./company/depot3d/renderer.js'),import('./company/depot3d/quality.js'),
      import('./company/depot3d/mesh.js'),import('./company/depot3d/palette.js')]);
    const canvas=document.createElement('canvas');canvas.style.cssText='position:absolute;left:-1000px;top:0;width:320px;height:240px';
    document.body.append(canvas);let view;
    try{
      view=new DepotRenderer(canvas,LEVELS.low);
      check(view.ok,'WebGL2 unavailable');
      const gl=view.gl,pal=palette(),yard=new Mesh();yard.flat(-20,-20,20,20,0,pal.asphalt);
      view.setYard(yard,{x0:-20,z0:-20,x1:20,z1:20},pal);view.resize(320,240);view.aim({...VIEW,tx:0,tz:0},true);
      const model={native:true,verts:new Float32Array([-1.2,3,-6,0,1,0,0,0,-1.2,3,6,0,1,0,0,1,1.2,3,6,0,1,0,1,1,1.2,3,-6,0,1,0,1,0]),indices:new Uint32Array([0,1,2,0,2,3]),groups:[{first:0,count:6,tex:'red',mask:'mask',maskAlpha:true,tint:[1,1,1],cutoff:0.34,alpha:1,glass:false,clamp:true}],textures:new Map([['red',{w:1,h:1,pixels:new Uint8Array([255,30,30,255])}],['mask',{w:1,h:1,pixels:new Uint8Array([255,255,255,255])}]])};
      check(view.setSkin('original',model),'native model was not uploaded');
      view.setSkinned(new Map([['original',new Float32Array([0,0,0,0])]]),true);
      // An explicit framebuffer makes the pixel check independent of WebView's hidden-window
      // compositor. Low quality does not rebind the default framebuffer for a shadow pass.
      const fb=gl.createFramebuffer(),color=gl.createTexture(),depth=gl.createRenderbuffer();
      gl.bindTexture(gl.TEXTURE_2D,color);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,canvas.width,canvas.height);
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,canvas.width,canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      check(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE,'incomplete test framebuffer');
      view.frame();gl.finish();const error=gl.getError();check(error===gl.NO_ERROR,'WebGL error '+error);
      const px=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,px);
      let red=0,opaque=0,peak=[0,0,0,0];for(let i=0;i<px.length;i+=4){if(px[i+3])opaque++;if(px[i]>peak[0])peak=Array.from(px.subarray(i,i+4));if(px[i]>px[i+1]*1.6&&px[i]>px[i+2]*1.6&&px[i]>40)red++;}
      check(red>10,'native repaint pixels: '+red+', opaque: '+opaque+', peak: '+peak.join('/'));
      view.pruneSkins(new Set());check(view.skins.size===0&&view.nativeTextures.size===0,'unused GPU resources kept');
      // The exact classic format: nonindexed textured hull plus locally generated atlas.
      const atlas=document.createElement('canvas');atlas.width=atlas.height=2;
      const ctx=atlas.getContext('2d');ctx.fillStyle='#ff2020';ctx.fillRect(0,0,2,2);
      const classicVerts=new Float32Array(Array.from(model.indices,i=>Array.from(model.verts.subarray(i*8,i*8+8))).flat());
      check(view.setSkin('classic',{verts:classicVerts},atlas),'classic model was not uploaded');
      view.setSkinned(new Map([['classic',new Float32Array([0,0,0,0])]]),true);
      view.frame();gl.finish();check(gl.getError()===gl.NO_ERROR,'classic model WebGL error');
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,px);
      red=0;for(let i=0;i<px.length;i+=4)if(px[i]>px[i+1]*1.6&&px[i]>px[i+2]*1.6&&px[i]>40)red++;
      check(red>10,'classic repaint pixels: '+red);
      view.pruneSkins(new Set());check(view.skins.size===0,'classic GPU resources kept');
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(depth);gl.deleteTexture(color);
    } finally {view?.destroy();canvas.remove();}
  }],
  ['api: Reborn plays locally without legacy account services', async () => {
    if (!inApp) return;
    const state = await call('ol_state');
    if (state.services_available !== false) return; // the explicit development stand-in
    check(state.mode === 'local' && state.offline && !state.sign_up_url, JSON.stringify(state));
    const cloud = await call('cs_state');
    check(!cloud.signed_in && !cloud.listed, JSON.stringify(cloud));
    const online = await call('ol_sign_in', {});
    check(online.code === 'offline', JSON.stringify(online));
  }],
  ['api: hub_version answers', async () => {
    const v = await call('hub_version');
    check(v.min_openomsi === '0.2.22', 'min_openomsi ' + v.min_openomsi);
  }],
  ['api: Play together\'s gate answers', async () => {
    const v = await call('tg_gate', {});
    check(typeof v?.on === 'boolean', JSON.stringify(v));
  }],
  ['api: openOMSI\'s settings answer by group', async () => {
    const v = await call('addon_game_settings');
    const fields = (v.groups || []).flatMap((g) => g.fields || []);
    check(fields.some((f) => f.key === 'msaa' && f.kind === 'choice'), `${fields.length} settings in ${v.path}`);
  }],
  ['store: set and subscribe', async () => {
    let seen = null;
    const off = subscribe((s) => { seen = s.selftestValue; });
    set({ selftestValue: 7 });
    off();
    check(seen === 7 && get().selftestValue === 7, 'seen ' + seen);
  }],
  ['i18n: placeholders are filled', async () => {
    check(t('%{a} of %{b}', { a: 1, b: 2 }) === '1 of 2', t('%{a} of %{b}', { a: 1, b: 2 }));
  }],
  ['setup: the fixture folders are checked and kept', async () => {
    // (the app passes fixtures/ with OMSIHUB_SELFTEST_FIXTURES: the welcome's folders filled in
    // as a player would, then the welcome skipped and the shell)
    const fx = window.__OMSIHUB_FIXTURES__;
    if (!fx || !get().setup) return;
    await until(() => get().hubWelcome?.open);
    set({ hubWelcome: { ...get().hubWelcome, step: 'folder' } });
    await until(() => document.querySelector('#welcome-openomsi'));
    const type = (sel, value) => {
      const el = document.querySelector(sel);
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const said = () => (document.querySelector('#welcome-openomsi-check') || {}).textContent || '';
    type('#welcome-openomsi', fx.old);
    await until(() => /0\.2\.22/.test(said()));
    check(!document.querySelector('#welcome-folders-save'), 'kept with an old openOMSI');
    type('#welcome-openomsi', fx.openomsi);
    type('#welcome-omsi2', fx.omsi2);
    await until(() => document.querySelector('#welcome-folders-save'));
    check(/0\.2\.30/.test(said()), 'the version: ' + said());
    document.querySelector('#welcome-folders-save').click();
    // (kept: the app boots on them, the welcome goes on at the account; skipped from there)
    await until(() => !get().setup && get().hubWelcome?.step === 'account', 8000);
    document.querySelector('.hub-wskip').click();
    await until(() => !get().hubWelcome && document.querySelector('.hub-bar'), 5000);
    set({ page: 'settings' });
    // (the folders are on the second tab: openOMSI and OMSI 2)
    await until(() => document.querySelectorAll('#settings .hub-seg button').length > 1);
    document.querySelectorAll('#settings .hub-seg button')[1].click();
    await until(() => (document.querySelector('#set-openomsi') || {}).textContent === fx.openomsi);
    set({ page: 'drive' });
  }],
  ['setup: the old saves are offered once and copied', async () => {
    // (with the fixtures the app points the old folder at fixtures/old-openomsi)
    if (!window.__OMSIHUB_FIXTURES__ || get().setup) return;
    await until(() => document.querySelector('#migrate'), 4000).catch(() => {});
    if (!document.querySelector('#migrate')) return;
    const found = (document.querySelector('#migrate-found') || {}).textContent || '';
    check(/Stadtbus Grundorf/.test(found) && /Grundorf/.test(found), 'what was found: ' + found);
    document.querySelector('#migrate-copy').click();
    await until(() => document.querySelector('#migrate-done'), 5000);
    const st = await call('hub_setup_state');
    check(st.migrate.offer === false && st.settings.migrated === true, 'offered again');
    // (the look and the navigator taken over; the language chosen in the setup kept)
    check(st.settings.accent === '#2a75f7' && st.settings.company_layout === 'palette' && st.settings.nav_signon === true && st.settings.driver === 'Luc', 'the old settings: ' + JSON.stringify(st.settings));
  }],
  ['settings: the openOMSI tab and the privacy link', async () => {
    if (get().setup) return;
    set({ page: 'settings' });
    await until(() => document.querySelectorAll('#settings .hub-seg button').length > 1);
    document.querySelectorAll('#settings .hub-seg button')[0].click();
    await until(() => document.querySelector('#settings-privacy button'));
    document.querySelectorAll('#settings .hub-seg button')[1].click();
    // (not driven yet: checked at the first drive)
    await until(() => /first drive/.test((document.querySelector('#addon-checked') || {}).textContent || ''), 5000);
    set({ page: 'drive' });
  }],
  ['settings: local Omsi-Hub import remains available after setup', async () => {
    if (get().setup) return;
    set({ page: 'settings' });
      const label = t('Import saves');
      await until(() => [...document.querySelectorAll('#settings .hub-seg button')].some(b => b.textContent.includes(label)));
      [...document.querySelectorAll('#settings .hub-seg button')].find(b => b.textContent.includes(label)).click();
    await until(() => document.querySelector('#import-saves-panel'));
    const buttons = [...document.querySelectorAll('#import-saves-panel button')];
    check(buttons.some(b => b.textContent.includes('Omsi-Hub')) && buttons.some(b => b.textContent.includes('.openomsi')), 'both local sources are available');
    buttons.find(b => b.textContent.includes('.openomsi')).click();
    if (window.__OMSIHUB_FIXTURES__) await until(() => document.querySelector('#import-saves-panel #migrate-found')?.textContent.includes('Stadtbus Grundorf'));
    set({ page: 'drive' });
  }],
  ['api: every command answers in the app (none unknown)', async () => {
    // (the drive's steps and the plugin's page: a few of the commands the round added)
    for (const [cmd, args] of [['hub_maps', {}], ['hub_buses', {}], ['hub_weather', {}], ['addon_state', {}], ['hub_migrate_scan', {}]]) {
      let said = '';
      try { await call(cmd, args); } catch (e) { said = String(e); }
      check(!/unknown command/.test(said), cmd + ': ' + said);
    }
  }],
  ['shell: every page draws', async () => {
    if (get().setup) {
      // (the folders are not chosen: the welcome is what is shown)
      await until(() => document.querySelector('.hub-welcome'));
      return;
    }
    for (const p of PAGES) {
      set({ page: p.id });
      // (the company's first visit loads its style sheets and reads the companies: a while)
      await until(() => document.querySelector('.hub-stage') && document.querySelector(DRAWN[p.id] || '.hub-sheet .hub-head h2'), 10000).catch(() => {
        throw new Error(`page ${p.id}: ${(document.querySelector('#app')?.innerText || '').slice(0, 120)}`);
      });
    }
    set({ page: 'drive', hub: { ...get().hub, step: 'mode' } });
  }],
];

/** The ported pages' own suites, in the order they run (the drive's suite runs the editors',
 * the company's and RosterFlow's after its own). */
export const SUITES = [['hub', () => import('./hub/selftest.js').then((m) => m.selftest)]];

/** Whether the suites run: in the browser mock, or asked for (`?selftest=full`). */
const suitesWanted = () => !inApp || new URLSearchParams(location.search).get('selftest') === 'full';

export async function run() {
  await wait(100);
  const results = [];
  for (const [name, fn] of CHECKS) {
    try {
      await fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: String((e && e.message) || e) });
    }
  }
  if (suitesWanted() && !get().setup) {
    const errors = [];
    const onError = (e) => errors.push(String(e.message || e.reason?.message || e.reason || e));
    addEventListener('error', onError);
    addEventListener('unhandledrejection', onError);
    for (const [suite, load] of SUITES) {
      const tell = (name, ok, detail) => results.push({ name, ok: !!ok, ...(ok ? { detail: String(detail ?? '') } : { error: String(detail ?? 'failed') }) });
      try {
        await (await load())(tell, errors);
      } catch (e) {
        results.push({ name: `${suite}: the suite ran to its end`, ok: false, error: String((e && e.message) || e) });
      }
    }
    removeEventListener('error', onError);
    removeEventListener('unhandledrejection', onError);
  }
  const report = { ok: results.every((r) => r.ok), results };
  window.__OMSIHUB_SELFTEST_REPORT__ = report;
  const { selftestReport } = await import('./api.js');
  await selftestReport(report);
  return report;
}
