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
  ['depot: WebGL draws classic atlas models and stable varied fire damage', async () => {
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
      // An explicit framebuffer makes the pixel check independent of WebView's hidden-window
      // compositor. Low quality does not rebind the default framebuffer for a shadow pass.
      const fb=gl.createFramebuffer(),color=gl.createTexture(),depth=gl.createRenderbuffer();
      gl.bindTexture(gl.TEXTURE_2D,color);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,canvas.width,canvas.height);
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,canvas.width,canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      check(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE,'incomplete test framebuffer');
      const px=new Uint8Array(canvas.width*canvas.height*4);
      // The exact classic format: nonindexed textured hull plus locally generated atlas.
      const atlas=document.createElement('canvas');atlas.width=atlas.height=2;
      const ctx=atlas.getContext('2d');ctx.fillStyle='#ff2020';ctx.fillRect(0,0,2,2);
      const classicVerts=new Float32Array([-1.2,3,-6,0,1,0,0,0,-1.2,3,6,0,1,0,0,1,1.2,3,6,0,1,0,1,1,-1.2,3,-6,0,1,0,0,0,1.2,3,6,0,1,0,1,1,1.2,3,-6,0,1,0,1,0]);
      check(view.setSkin('classic',{verts:classicVerts},atlas),'classic model was not uploaded');
      view.setSkinned(new Map([['classic',new Float32Array([0,0,0,0,0])]]),true);
      view.frame();gl.finish();check(gl.getError()===gl.NO_ERROR,'classic model WebGL error');
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,px);
      let red=0;for(let i=0;i<px.length;i+=4)if(px[i]>px[i+1]*1.6&&px[i]>px[i+2]*1.6&&px[i]>40)red++;
      check(red>10,'classic repaint pixels: '+red);
      // Draw the same atlas with two stable fire seeds. Verify pixels change, without
      // replacing the atlas/model or changing the healthy vehicle's livery.
      const normal=new Uint8Array(px);
      const renderBurnt=seed=>{
        view.setSkinned(new Map([['classic',new Float32Array([0,0,0,0,seed])]]),true);
        view.frame();gl.finish();
        check(gl.getError()===gl.NO_ERROR,'burnt bus WebGL error');
        gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,px);
        return new Uint8Array(px);
      };
      const fireA=renderBurnt(321),fireB=renderBurnt(9817),fireAgain=renderBurnt(321);
      let changed=0,variants=0,stable=true;
      for(let i=0;i<px.length;i+=4){
        if(normal[i]>normal[i+1]*1.6&&normal[i]>40 && fireA[i]<normal[i]*.7)changed++;
        if(Math.abs(fireA[i]-fireB[i])+Math.abs(fireA[i+1]-fireB[i+1])+Math.abs(fireA[i+2]-fireB[i+2])>12)variants++;
        if(fireA[i]!==fireAgain[i]||fireA[i+1]!==fireAgain[i+1]||fireA[i+2]!==fireAgain[i+2])stable=false;
      }
      check(changed>10,'burnt model darkened pixels: '+changed);
      check(variants>10,'different seeds must yield different textures: '+variants);
      check(stable,'same seed must produce the same image');

      view.pruneSkins(new Set());check(view.skins.size===0,'classic GPU resources kept');
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(depth);gl.deleteTexture(color);
    } finally {view?.destroy();canvas.remove();}
  }],
  ['depot: fire donors, parking editor, recovery and scrap', async () => {
    if (!window.__OMSIHUB_SELFTEST_FIRE__) return;
    const id='reborn-fire-smoke';
    const boot=await call('co_boot');
    check(boot.chooser?.companies?.tiles?.some(c=>c.id===id),'isolated fire test company not found');
    const {enterCompany,leaveCompany}=await import('./company/company.js');
    const {setCo,setUi,cmd}=await import('./company/kit.js');
    const view=()=>cmd('co_more_view',{view:'depot'});
    const vehicle=id=>cmd('co_view',{view:'vehicle',id});
    try {
      enterCompany({chooser:null,tab:7,want:id});
      await until(()=>get().co.shell?.id===id && document.querySelector('.cm-plan'),12000);
      let v=await view();
      const blocks=v.plan.layout.modules.filter(m=>m.area==='parking'&&!m.building).sort((a,b)=>a.y-b.y||a.x-b.x);
      check(blocks.length>=2,'two parking modules needed');
      const first=blocks[0].id;
      check(v.plan.parked.filter(b=>b?.fire).length===2,'two burnt buses in saved fleet');
      check(v.plan.parked.some(b=>b?.id===3&&!b.fire),'operating bus remains');
      await until(()=>document.querySelector('.cm-plan3d')?.dataset.buses==='3',8000);
      // Enter first person through the actual launcher; movement is local to the camera.
      const oldWidth=document.querySelector('.cm-plan3d').getBoundingClientRect().width;
      const enter=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(t('First-person view')));
      check(enter,'first-person entry missing');enter.click();
      const walker=()=>document.querySelector('.cm-plan3d[data-walk="yes"][data-walk-ready="yes"]');
      await until(()=>!!walker(),8000);
      check(walker().getBoundingClientRect().width>oldWidth,'first person did not expand the viewport');
      const walkZ=Number(walker().dataset.walkZ),walkX=Number(walker().dataset.walkX);
      const keyEvent=(type,code,key)=>window.dispatchEvent(new KeyboardEvent(type,{code,key,bubbles:true,cancelable:true}));
      keyEvent('keydown','KeyW','w');
      try {await until(()=>Number(walker()?.dataset.walkZ)<walkZ-.15,8000);}finally{keyEvent('keyup','KeyW','w');}
      check(Math.abs(Number(walker().dataset.walkX)-walkX)<.02,'walking forward moved sideways');
      const a=Number(walker().dataset.walkYaw);
      keyEvent('keydown','ArrowRight','ArrowRight');
      try{await until(()=>Number(walker()?.dataset.walkYaw)>a+.05,8000);}finally{keyEvent('keyup','ArrowRight','ArrowRight');}
      const reset=[...document.querySelectorAll('.dp-walk-actions button')].find(b=>b.textContent.includes(t('Return to entrance')));
      check(reset,'reset pedestrian missing');reset.click();await until(()=>Math.abs(Number(walker()?.dataset.walkZ)-walkZ)<.02&&Math.abs(Number(walker()?.dataset.walkYaw))<.02);
      const exit=[...document.querySelectorAll('.dp-walk-actions button')].find(b=>b.textContent.includes(t('Return to overhead view')));
      check(exit,'return to aerial view missing');exit.click();
      await until(()=>document.querySelector('.cm-plan3d[data-walk="no"]')&&document.querySelector('.dp-catalog'),8000);
      check((await view()).plan.parked.filter(b=>b?.fire).length===2,'first-person visit changed the fleet');
      const editor=[...document.querySelectorAll('details')].find(el=>el.querySelector('summary')?.textContent.includes(t('Advanced parking configuration')));
      check(editor,'parking editor missing');
      editor.open=true;
      const fields=editor.querySelectorAll('select');
      const input=editor.querySelector('input');
      check(fields.length===4 && !!input,'parking editor fields missing');
      const choose=async(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));await wait(120);};
      await choose(fields[0],String(first));
      input.value='Parque de teste';input.dispatchEvent(new Event('input',{bubbles:true}));await wait(120);
      await choose(fields[1],'diagonal');
      await choose(fields[2],'parts');
      await choose(fields[3],'gravel');
      const save=editor.querySelector('button');
      check(save,'parking save button missing');save.click();
      for(let k=0;k<30;k++){await wait(100);v=await view();if(v.plan.layout.modules.some(m=>m.id===first&&m.zone?.parts))break;}
      const z=v.plan.layout.modules.find(m=>m.id===first)?.zone;
      check(z?.parts&&z.diagonal&&z.surface==='gravel'&&z.name==='Parque de teste','parking settings did not persist: '+JSON.stringify(z));
      const bay=v.plan.parking_bays;
      for(let i=0;i<bay.length;i++) if(bay[i].module===first) check(!v.plan.parked[i]||v.plan.parked[i].fire,'normal bus in donor-only parking');
      const move=await call('co_more_act',{act:'depot_move_bus',id:3,module:first,slot:0});
      check(!!move.popup,'working bus allowed in donor-only parking');
      const moveDonor=await call('co_more_act',{act:'depot_move_bus',id:1,module:first,slot:5});
      check(moveDonor.ok===true,'donor parking move failed');
      v=await view();
      check(v.plan.parked[v.plan.parking_bays.findIndex(b=>b.module===first&&b.slot===5)]?.id===1,'donor did not move');
      setUi('depot',{selected:1});
      setCo({dialog:{kind:'vehicle',id:1}});
      await until(()=>document.querySelector('.co-busdialog')&&[...document.querySelectorAll('button')].some(b=>b.textContent.includes(t('Recover usable parts'))),8000);
      let donor=await vehicle(1);
      check(donor.burnt&&donor.recover_parts,'donor actions missing');
      check(donor.status===t('Burnt — parts donor'),'donor status not translated');
      check(!!(await call('co_act',{act:'bus_service',id:1})).popup,'burnt bus accepted repair');
      const harvest=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(t('Recover usable parts')));
      check(harvest,'recovery button missing');harvest.click();
      for(let k=0;k<30;k++){await wait(100);donor=await vehicle(1);if(!donor.recover_parts)break;}
      check(donor.burnt&&!donor.recover_parts,'parts recovery did not persist');
      check(!!(await call('co_act',{act:'bus_harvest',id:1})).popup,'parts recovered twice');
      await call('co_reread',{id});
      donor=await vehicle(1);
      check(donor.burnt&&!donor.recover_parts,'damage/recovery lost after saved company reopened');
      v=await view();
      check(v.plan.parked.some(b=>b?.id===1&&b.fire===321),'burn pattern lost on reread');
      const scrap=await call('co_act',{act:'confirmed',what:'scrap',id:2});
      check(!scrap.popup,'scrap failed');
      v=await view();
      check(!v.plan.parked.some(b=>b?.id===2)&&v.plan.parked.some(b=>b?.id===1&&b.fire),'scrap removed wrong bus or donor');
      // The construction catalogue is visible above the existing build list. Select the
      // model before placement and send exactly the selected configuration to the purchase.
      setCo({dialog:null,popup:null});setUi('depot',{selected:null,catalog:null});
      const {spot,whyNot}=await import('./company/depot3d/yard.js');
      const {actMore}=await import('./company/more.js');
      const areaButton=()=>[...document.querySelectorAll('.dp-area')].find(b=>b.textContent.includes(v.build.rows.find(r=>r.key==='parking').label));
      await until(()=>!!areaButton(),8000);areaButton().click();
      await until(()=>document.querySelector('.dp-config-form[data-area="parking"]'));
      let form=document.querySelector('.dp-config-form[data-area="parking"]');
      const variant=[...form.querySelectorAll('.dp-choice')].find(b=>b.textContent.includes(t('Diagonal parts yard')));
      check(variant,'diagonal parking preset absent');variant.click();await wait(100);
      const field=form.querySelector('input');field.value='New donor parking';field.dispatchEvent(new Event('input',{bubbles:true}));await wait(100);
      await choose(form.querySelector('select'),'concrete');
      form.querySelector('.dp-config-footer button').click();
      await until(()=>get().co.ui.depot.placing?.area==='parking');
      const spec=get().co.ui.depot.placing;
      check(spec.zone?.diagonal&&spec.zone.parts&&spec.zone.surface==='concrete'&&spec.zone.name==='New donor parking','catalogue did not pass the parking variant to 3D');
      let pos=spot(v.plan.layout,'parking');
      if(!pos){check((await actMore('depot_land')).ok,'land extension needed');v=await view();pos=spot(v.plan.layout,'parking');}
      check(pos,'no space in test depot');
      const purchased=await actMore('depot_build_at',{area:'parking',...pos,zone:spec.zone});check(purchased.ok,'custom park purchase failed');
      setUi('depot',{placing:null});v=await view();
      const created=v.plan.layout.modules.find(m=>m.zone?.name==='New donor parking');
      check(created?.zone?.diagonal&&created.zone.parts,'custom park not saved');
      setUi('depot',{placing:{area:'parking',move:created.id,rot:created.rot,precise:true,zone:created.zone}});
      await until(()=>document.querySelector('.dp-transform[data-ready="yes"]'),8000);
      const xinput=document.querySelector('.dp-transform input[aria-label="X"]');
      check(Number(xinput.value)===created.x*v.plan.layout.cell,'transform starts at actual module position');
      document.querySelector('.dp-transform button[title="X +"]').click();
      await until(()=>Number(document.querySelector('.dp-transform input[aria-label="X"]')?.value)===(created.x+1)*v.plan.layout.cell,8000);
      check((await view()).plan.layout.modules.find(m=>m.id===created.id).x===created.x,'position applied before confirmation');
      const cancel=[...document.querySelectorAll('.dp-transform-actions button')].find(b=>b.textContent.includes(t('Cancel')));cancel.click();
      await until(()=>!get().co.ui.depot.placing);
      check((await view()).plan.layout.modules.find(m=>m.id===created.id).x===created.x,'cancel changed the park');
      v=await view();
      let target=null;
      for(let y=0;y<v.plan.layout.rows&&!target;y++)for(let x=0;x<v.plan.layout.cols&&!target;x++)if((x!==created.x||y!==created.y)&&!whyNot(v.plan.layout,'parking',x,y,created.rot,created.id))target={x,y};
      check(target,'no valid alternate park position');
      setUi('depot',{placing:{area:'parking',move:created.id,rot:created.rot,precise:true,zone:created.zone}});
      await until(()=>document.querySelector('.dp-transform[data-ready="yes"]'),8000);
      await choose(document.querySelector('.dp-transform input[aria-label="X"]'),String(target.x*v.plan.layout.cell));
      await choose(document.querySelector('.dp-transform input[aria-label="Z"]'),String(target.y*v.plan.layout.cell));
      await until(()=>Number(document.querySelector('.dp-transform')?.dataset.x)===target.x&&Number(document.querySelector('.dp-transform')?.dataset.z)===target.y,8000);
      const apply=[...document.querySelectorAll('.dp-transform-actions button')].find(b=>b.textContent.includes(t('Apply position')));
      check(apply&&!apply.disabled,'valid transform refused');apply.click();
      await until(()=>!get().co.ui.depot.placing,8000);v=await view();
      const moved=v.plan.layout.modules.find(m=>m.id===created.id);
      check(moved.x===target.x&&moved.y===target.y&&moved.zone.diagonal,'confirmed transform did not save');
      const building=v.plan.layout.modules.find(m=>m.area==='offices');
      check(building,'no existing building to customise');
      setUi('depot',{catalog:{module:building.id}});
      await until(()=>document.querySelector('.dp-config-form[data-area="offices"]'));
      form=document.querySelector('.dp-config-form[data-area="offices"]');
      [...form.querySelectorAll('.dp-choice')].find(b=>b.textContent.includes(t('Modern building'))).click();await wait(100);
      form.querySelector('.dp-config-footer button').click();
      for(let k=0;k<30;k++){await wait(100);v=await view();if(v.plan.layout.modules.find(m=>m.id===building.id)?.design?.style==='modern')break;}
      check(v.plan.layout.modules.find(m=>m.id===building.id)?.design?.style==='modern','editing building style was not saved');
    } finally {setCo({dialog:null,popup:null});await leaveCompany();}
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
    const label = t('%{a} of %{b}', { a: 1, b: 2 });
    check(label.includes('1') && label.includes('2') && !label.includes('%{'), label);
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
    const expected = t('Checked at the first drive: the plugin then tells Omsi-Hub what this openOMSI offers.');
    await until(() => ((document.querySelector('#addon-checked') || {}).textContent || '').includes(expected), 5000);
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
  for (const [name, fn] of (window.__OMSIHUB_SELFTEST_FIRE__ ? CHECKS.filter(([name])=>name.startsWith('depot:')) : CHECKS)) {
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
