// The depot in 3D on the depot page: the yard from `scene.js` drawn by `renderer.js`, its
// labels floating over the buildings, the buses to pick (clicked: picked for the workshop's
// list, clicked again: let go), the modules to move or pull down (clicked: their card). In the
// build mode (`placing`: a module of an area to put down, or one to move) its ghost follows the
// pointer on the yard's grid, green where it fits (`yard.js`), R turns it, a click puts it down,
// Escape or a right click stops. Drag to turn the yard round (in 2D: to move it), right-drag (or
// Shift) to move it,
// scroll to zoom; the camera is kept for when the page comes back. Each bus is drawn as its own
// model in its livery once that is there (`skins.js`), until then as the plain one. The staff at
// work walk about the yard (`people.js`, their figures `figures.js`); with the animations off
// they stand still. A bus that goes out on its tours drives out of the gate, one back from them
// drives in through the wash lane to its space, one going to the workshop drives there
// (`drive.js`: each change of where a bus is, once the page saw it before). How finely it is
// drawn is chosen in its menu (`quality.js`). Without WebGL2
// the page draws its plan from above instead (`onFail`).

import { html, useEffect, useRef, useState, tr, Icon, IconBtn, Btn, ui, setUi, setCo } from '../kit.js';
import { actMore } from '../more.js';
import { project } from '../../hub/bus3d/math.js';
import { buildScene, AREAS, ghostMesh, ghostHeight, gridMesh, transformGizmo } from './scene.js';
import { rectOf, apronsOf, whyNot } from './yard.js';
import { busMesh, instances, pickBus, skinned } from './bus.js';
import { skin, skinKey, skinState, selectSkinMode } from './skins.js';
import { personMesh, people, rolesOf, rounds } from './people.js';
import { DepotRenderer, VIEW, ZOOM } from './renderer.js';
import { palette, rgb01 } from './palette.js';
import { LEVELS, chooseQuality, chosenQuality, levelOf, stepDown } from './quality.js';
import { figure } from './figures.js';
import { grid, route, at as along, length } from './drive.js';
import { pointerPixels, rayBox } from './pointer.js';
import { spawnWalk, stepWalk, lookWalk, forward } from './walk.js';

/** The menu's levels: what is chosen, its name, and what it gives up. */
const QUALITY = [
  ['auto', 'Automatic', ''],
  ['high', 'High', 'Shadows, smooth edges, full sharpness'],
  ['medium', 'Medium', 'Softer shadows, a little less sharp'],
  ['low', 'Low', 'No shadows or trees: for slower computers'],
];
const NAMES = { high: 'Now: high', medium: 'Now: medium', low: 'Now: low' };
/** Why a module does not fit, in words (as `hub_core::company::yard::fits` says it). */
const WHY = {
  land: 'It does not fit on your land here: put it elsewhere or buy more land.',
  gate: 'It would block the way in from the gate.',
  taken: 'Something stands there already.',
  lane: 'Keep the lanes in front of the buildings and spaces free.',
};
const GREEN = [0.2, 0.78, 0.42, 0.7];
const RED = [0.92, 0.26, 0.22, 0.7];

/** The areas' icons, as the Build list has them (`depot::Area::icon`), for an area it does not
 * list. */
const ICONS = { parking: 'local_parking', workshop: 'construction', wash: 'water_drop', fuel: 'inventory_2', charging: 'bolt', offices: 'groups' };

const still = () => document.documentElement.classList.contains('hub-still');

export function Depot3D({ p, names, w, h, selected, hover, onPick, onFail, placing, onPlaced, flat, moving, onMove, onCancelMove, retryLow, walk=false, onExitWalk }) {
  const root=useRef(null), walkPose=useRef(null), walkActive=useRef(walk), lookDrag=useRef(null), walkKeys=useRef(new Set());
  const [locked,setLocked]=useState(false),[nearby,setNearby]=useState(null);
  walkActive.current=walk;
  const canvas = useRef(null);
  const tags = useRef(null);
  const r = useRef(null);
  const scene = useRef(null);
  const drag = useRef(null);
  const [under, setUnder] = useState(null);
  const [quality, setQuality] = useState(chosenQuality);
  const [config, setConfig] = useState(() => {
    const mode='classic';
    const q=chosenQuality(),l=levelOf(q);
    // Classic/plain recovery uses the small framebuffer; the user may raise quality later.
    return {mode,level:retryLow?'low':q==='auto'&&p.parked?.length>50&&l==='high'?'medium':l};
  });
  const {mode,level}=config;
  const rendererKey=mode+':'+level;
  const setLevel=l=>setConfig(c=>({...c,level:l}));
  const chooseMode=(m)=>{
    selectSkinMode(m);
    setConfig({mode:m,level:'low'});
  };
  const [menu, setMenu] = useState(false);
  const [, setBuilt] = useState(0);
  const [ghost, setGhost] = useState(null);
  const preview=useRef(null);
  const handles=useRef(null), axisDrag=useRef(null);
  const applying=useRef(false);
  const [rot, setRot] = useState(0);
  const [sel, setSel] = useState(null);
  const [sure, setSure] = useState(false);
  const pointer = useRef(null);
  // the buses driving (id -> { moments, t0, kind }), where each was last to stand (id -> its
  // place, null: out on its tours), the yard's modules they last stood among, the buses drawn
  const drives = useRef(new Map());
  const where = useRef(null);
  const yardKey = useRef('');
  const shown = useRef([]);
  const loop = useRef(0);
  const latest = useRef(null);
  const [skins, setSkins] = useState(0);
  const modelReady = useRef(() => setSkins(n => n + 1));
  const crowd = useRef(0);
  const auto = useRef(quality === 'auto');
  auto.current = quality === 'auto';
  const pal = palette(p.look,p.night);
  const key = JSON.stringify([p, pal.dark, pal.accent]);

  // the renderer, on a canvas of its own for each level (smoothing is the context's); its
  // context let go when the page goes
  useEffect(() => {
    const el = canvas.current;
    selectSkinMode(mode);
    let recovering=false;
    const failed = reason => {
      if(recovering)return;
      recovering=true;
      if(r.current)r.current.ok=false;
      console.warn('Depot 3D:',mode,reason);
      if(mode==='classic'){chooseMode('plain');return;}
      if(level!=='low'){setLevel('low');return;}
      onFail?.(reason);
    };
    const slow = () => {
      if(!auto.current||recovering)return;
      if(level!=='low')setLevel(stepDown(level));

    };
    let view;
    try { view = new DepotRenderer(el, LEVELS[level], { onFrame: (vp, cw, ch) => placeTags(vp, cw, ch), onSlow: slow, onLost: reason => failed(reason || 'WebGL context lost') }); }
    catch(e){failed(e?.message||String(e));return undefined;}
    if (!view.ok) {failed('WebGL2 unavailable');return undefined;}
    r.current = view;
    view.setBusModel(busMesh(pal));
    if (LEVELS[level].staff) view.setPersonModel(personMesh());
    view.resize(w, h);
    const kept = ui('depot').cam;
    view.aim(kept || VIEW, true);
    // scrolling zooms towards the point under the pointer
    const wheel = (e) => {
      e.preventDefault();
      if(walkActive.current)return;
      const g = view.goal;
      const zoom = Math.max(ZOOM[0], Math.min(ZOOM[1], g.zoom * Math.exp(e.deltaY * 0.0012)));
      const b = el.getBoundingClientRect();
      const hit = view.ground(...pointerPixels(b,view.size,e.clientX,e.clientY));
      const f = 1 - zoom / g.zoom;
      view.aim(hit ? { zoom, tx: g.tx + (hit[0] - g.tx) * f, tz: g.tz + (hit[1] - g.tz) * f } : { zoom }, still());
      keep();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel);
      if(document.pointerLockElement===el)document.exitPointerLock?.();
      view.destroy();
      r.current = null;
    };
  }, [rendererKey]);

  useEffect(() => r.current?.resize(w, h), [w, h]);

  // the yard again when the depot (or the look) changed
  useEffect(() => {
    const view = r.current;
    if (!view) return;
    const s = buildScene(p, pal, LEVELS[level]);
    scene.current = s;
    view.setYard(s.mesh, s.bounds, pal, s.world);
    view.setDecals(s.decals);
    drive(s);
    buses(true);
    setBuilt((n) => n + 1);
  }, [key, rendererKey]);

  /** Ground-level visit. Input and camera live outside the company simulation; no save edits. */
  function syncWalk(pose){
    if(!pose||!r.current)return;
    walkPose.current=pose;r.current.setWalk(pose);
    const el=root.current;if(el){el.dataset.walkReady='yes';el.dataset.walkX=pose.x.toFixed(3);el.dataset.walkZ=pose.z.toFixed(3);el.dataset.walkYaw=pose.yaw.toFixed(3);el.dataset.walkPitch=pose.pitch.toFixed(3);}
  }
  function resetWalk(){
    const pose=spawnWalk(scene.current,shown.current);
    if(pose)syncWalk(pose);
    return pose;
  }
  function walkTarget(){
    const pose=walkPose.current,sc=scene.current;if(!pose||!sc)return null;
    const o=[pose.x,pose.height,pose.z],d=forward(pose),list=shown.current;
    const i=pickBus(list,o,d);if(i<0)return null;
    const b=list[i],c=Math.cos(b.heading),s=Math.sin(b.heading),dx=pose.x-b.x,dz=pose.z-b.z;
    const width=(b.width||2.55)/2,len=(b.len||12)/2;
    const t=rayBox([c*dx-s*dz,o[1],s*dx+c*dz],[c*d[0]-s*d[2],d[1],s*d[0]+c*d[2]],[-width,0,-len],[width,b.height||3.2,len]);
    if(!Number.isFinite(t)||t>7)return null;
    for(const a of sc.walkObstacles||[]){if(rayBox(o,d,[a.x0,0,a.z0],[a.x1,2,a.z1])<t)return null;}
    return b;
  }
  const releaseLook=()=>{if(document.pointerLockElement===canvas.current)document.exitPointerLock?.();lookDrag.current=null;walkKeys.current.clear();};
  const walkModal=()=>!!document.querySelector('.co-busdialog, .co-popup');
  function inspectWalk(){const b=walkTarget();if(!b)return;releaseLook();setCo({dialog:{kind:'vehicle',id:b.id}});}
  useEffect(()=>{
    const view=r.current,el=canvas.current;
    if(!walk){walkPose.current=null;view?.setWalk(null);walkKeys.current.clear();setNearby(null);setLocked(false);if(root.current)delete root.current.dataset.walkReady;return;}
    if(!view||!el)return;
    // Keep an existing pose if automatic graphics quality rebuilds the renderer.
    if(walkPose.current)syncWalk(walkPose.current);else if(!resetWalk())return;
    view.highlight(0);setSel(null);setUnder(null);setMenu(false);
    el.focus({preventScroll:true});
    const movement=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);
    const input=e=>e.target?.closest?.('input, textarea, select, [contenteditable]');
    const press=e=>{
      if(input(e)||walkModal())return;
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();releaseLook();onExitWalk?.();return;}
      if(e.code==='Home'){e.preventDefault();e.stopImmediatePropagation();resetWalk();return;}
      if(e.code==='KeyE'){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)inspectWalk();return;}
      if(!movement.has(e.code)||e.ctrlKey||e.altKey||e.metaKey)return;
      e.preventDefault();e.stopImmediatePropagation();walkKeys.current.add(e.code);
    };
    const lift=e=>{if(movement.has(e.code)){walkKeys.current.delete(e.code);e.preventDefault();e.stopImmediatePropagation();}};
    const lockChange=()=>setLocked(document.pointerLockElement===el);
    const mouse=e=>{if(document.pointerLockElement===el&&walkPose.current&&!walkModal())syncWalk(lookWalk(walkPose.current,e.movementX||0,e.movementY||0));};
    const clear=()=>{walkKeys.current.clear();lookDrag.current=null;};
    const visibility=()=>{if(document.hidden)clear();};
    window.addEventListener('keydown',press,true);window.addEventListener('keyup',lift,true);window.addEventListener('blur',clear);
    document.addEventListener('pointerlockchange',lockChange);document.addEventListener('mousemove',mouse);document.addEventListener('visibilitychange',visibility);
    let frame=0,last=0,targetTime=0;
    const tick=now=>{
      frame=requestAnimationFrame(tick);
      const dt=last?(now-last)/1000:0;last=now;
      const q=walkPose.current;
      if(q&&walkKeys.current.size&&!walkModal()&&!document.hidden)syncWalk(stepWalk(q,walkKeys.current,dt,scene.current,shown.current));
      if(now-targetTime>140){targetTime=now;const b=walkTarget();setNearby(old=>old?.id===b?.id?old:b?{id:b.id,number:b.number,tip:b.tip}:null);}
    };
    frame=requestAnimationFrame(tick);
    return()=>{cancelAnimationFrame(frame);releaseLook();view.setWalk(null);window.removeEventListener('keydown',press,true);window.removeEventListener('keyup',lift,true);window.removeEventListener('blur',clear);document.removeEventListener('pointerlockchange',lockChange);document.removeEventListener('mousemove',mouse);document.removeEventListener('visibilitychange',visibility);};
  },[walk,rendererKey]);

  useEffect(() => () => cancelAnimationFrame(loop.current), []);

  /** Each bus that is to stand somewhere else than it did (or is out on its tours now, or back
   * from them) sent on its way there: a few seconds after each other, at most a dozen at once
   * (the others there at once). Not when the page first shows the yard, its modules moved, or
   * the animations off. */
  function drive(s) {
    const L = p.layout;
    const lay = JSON.stringify(L.modules.map((o) => [o.id, o.x, o.y, o.rot, o.building]));
    const snap = where.current === null || lay !== yardKey.current || still();
    yardKey.current = lay;
    const now = performance.now() / 1000;
    const before = where.current || new Map();
    const next = new Map();
    const g = snap ? null : grid(L);
    const same = (a, b) => (a === null || b === null ? a === b : Math.hypot(a.x - b.x, a.z - b.z) < 0.5 && Math.abs(Math.sin((a.heading - b.heading) / 2)) < 0.05);
    let started = 0;
    for (const b of s.buses) {
      const to = b.out ? null : { x: b.x, z: b.z, heading: b.heading };
      next.set(b.id, to);
      const had = before.get(b.id);
      if (snap) {
        drives.current.delete(b.id);
        continue;
      }
      if (had !== undefined && same(had, to)) continue;
      // (from where it is: on its way, or where it stood)
      const d = drives.current.get(b.id);
      const on = d ? poseOf(d, now) : undefined;
      const from = on !== undefined ? on : had === undefined ? null : had;
      drives.current.delete(b.id);
      if (!from && !to) continue;
      if (started >= 12) continue;
      const kind = !to ? 'leave' : !from ? 'arrive' : 'move';
      const moments = route(g, from || to, to, kind);
      if (moments.length < 2) continue;
      drives.current.set(b.id, { moments, t0: now + started * 2.5, kind });
      started++;
    }
    for (const id of [...drives.current.keys()]) if (!next.has(id)) drives.current.delete(id);
    where.current = next;
    if (drives.current.size) run();
  }

  /** Where a bus on its drive is now (null: not on the yard yet; undefined: the drive done). */
  function poseOf(d, now) {
    const t = now - d.t0;
    if (t < 0 && d.kind === 'arrive') return null;
    if (t >= length(d.moments)) return undefined;
    return along(d.moments, Math.max(0, t));
  }

  /** The drives shown, a picture each, while there are any; the shadows now and then. */
  function run() {
    if (loop.current) return;
    let shadow = 0;
    const tick = (ms) => {
      const more = drives.current.size > 0;
      const moved = !more || ms - shadow > 150;
      if (moved) shadow = ms;
      latest.current?.(moved);
      loop.current = more ? requestAnimationFrame(tick) : 0;
    };
    loop.current = requestAnimationFrame(tick);
  }

  // the people at work: their rounds from the yard and the staff, walked about some thirty
  // times a second while the page shows (standing still when the animations are off)
  useEffect(() => {
    const view = r.current;
    const s = scene.current;
    crowd.current = 0;
    if (!view || !s || !LEVELS[level].staff) return undefined;
    const list = rounds(s, p.staff, p.colour);
    crowd.current = list.length;
    if (!list.length) return undefined;
    const show = (t) => {
      const { rest, figures } = people(list, t, (role) => view.figureModel(role));
      view.setPeople(rest, t);
      view.setFigures(figures);
    };
    // each role's figure asked for: drawn from the next picture on (at once when they stand)
    let gone = false;
    for (const role of rolesOf(list))
      figure(role).then((m) => {
        if (!m || gone || r.current !== view) return;
        view.setFigureModel(role, m);
        if (still()) show(0);
      });
    let frame = 0;
    let last = 0;
    const t0 = performance.now();
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 32) return;
      last = now;
      const t = (now - t0) / 1000;
      show(t);
    };
    if (still()) show(0);
    else frame = requestAnimationFrame(tick);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
    };
  }, [key, rendererKey, skins]);

  // the buses' own models, as they come
  useEffect(() => buses(true), [skins]);

  // (the labels drawn again: a picture puts them where they belong)
  useEffect(() => r.current?.invalidate());

  // the picked bus and the one under the pointer
  useEffect(() => buses(false), [selected, under]);

  /** The buses to the renderer: each as its own model where that is there (asked for where it
   * is not: `skins.js`), else as the plain one. */
  function buses(moved) {
    const view = r.current;
    const s = scene.current;
    if (!view || !view.ok || !s) return;
    const come = modelReady.current;
    const own = new Map();
    // (each where it is now: on its way, in its place, or not on the yard - out on its tours)
    const now = performance.now() / 1000;
    const list = [];
    for (const b of s.buses) {
      const d = drives.current.get(b.id);
      const pose = d ? poseOf(d, now) : undefined;
      // (its drive done: where it stands, or gone out on its tours)
      if (d && pose === undefined) drives.current.delete(b.id);
      if (pose) list.push({ ...b, ...pose });
      else if (pose === undefined && !b.out) list.push(b);
    }
    // Only the vehicles actually drawn require GPU resources. Vehicles out on their
    // duties must not load dozens of unused models into the depot's WebGL context.
    const wanted=new Set(mode==='plain'?[]:list.map(b=>skinKey(b.file,b.paint)));
    view.pruneSkins(wanted);
    for (const b of list) {
      const k = skin(b.file, b.paint, come, mode);
      if (!k) continue;
      const key = skinKey(b.file, b.paint);
      if(!view.setSkin(key, k.model, k.image)) {if(!view.ok)return;continue;}
      b.len = k.model.length;
      b.height = k.model.height;
      b.width = k.model.width;
      own.set(b.id, key);
    }
    shown.current = list;
    const states = { picked: selected, hover: under };
    view.setBuses(instances(list, rgb01(p.colour), { ...states, own: (b) => own.has(b.id) }), moved);
    view.setSkinned(skinned(list, (b) => own.get(b.id), states), moved);
  }
  latest.current = buses;

  // (and again on a new renderer: another graphics level starts unlit)
  useEffect(() => r.current?.highlight(AREAS[hover] || 0), [hover, rendererKey]);

  // 2D: the yard from straight above (and back to the view from the corner)
  useEffect(() => {
    if (r.current) r.current.aim(flat ? { yaw: 0, pitch: 1.48 } : { yaw: VIEW.yaw, pitch: VIEW.pitch }, still());
  }, [flat, rendererKey]);

  // the build mode: the grid and every lane on, the ghost following the pointer; R turns it,
  // Escape stops
  useEffect(() => {
    const view = r.current;
    if (!view) return undefined;
    setSel(null);
    setGhost(null);
    view.setOverlay('ghost', null);
    view.setOverlay('gizmo', null);
    if (!placing) {
      preview.current=null;
      view.setOverlay('grid', null);
      return undefined;
    }
    setRot(placing.rot || 0);
    view.setOverlay('grid', gridMesh(p.layout, pal), [1, 1, 1, 0.3], 0.35);
    // (the ghost at once where the pointer is, if it is over the yard)
    if(placing.precise){
      const m=p.layout.modules.find(m=>m.id===placing.move);
      if(m){const q=preview.current?.id===m.id?preview.current:{id:m.id,x:m.x,y:m.y,rot:m.rot};setRot(q.rot);updateTransform(q.x,q.y,q.rot);}
    }else if (pointer.current) aimGhost(pointer.current);
    // (before the page's own keys: Escape here stops the build mode, it does not go back)
    const onKey = (e) => {
      if (e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'Escape') onPlaced?.();
      else if(placing.precise && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};nudge(...steps[e.key]);}
      else if (e.key === 'r' || e.key === 'R') {if(placing.precise)nudge(0,0,1);else setRot((k) => (k + 1) % 4);}
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [placing?.area, placing?.move, placing?.precise, key, rendererKey]);

  useEffect(() => {
    if (placing && !placing.precise && pointer.current) aimGhost(pointer.current);
  }, [rot]);

  /** The ghost where the pointer is: its cells on the grid, whether it fits. The pointer holds
   * it by its middle - the module with its lanes, halfway up it (a tall hall seen from the
   * corner stands over the ground the pointer is on, not beside it). */
  function ghostAt(e) {
    const view = r.current;
    const sc = scene.current;
    const L = p.layout;
    if (!view || !sc || !placing) return;
    const [px, py] = at(e);
    const hit = view.ground(px, py, ghostHeight(placing.area) / 2) || view.ground(px, py);
    if (!hit) return;
    const b = sc.bounds;
    const gx0 = hit[0] + (b.x0 + b.x1) / 2;
    const gz0 = hit[1] + (b.z0 + b.z1) / 2;
    const all = [rectOf(L, placing.area, 0, 0, rot), ...apronsOf(L, placing.area, 0, 0, rot)];
    const x0 = Math.min(...all.map((a) => a.x));
    const y0 = Math.min(...all.map((a) => a.y));
    const cx = (x0 + Math.max(...all.map((a) => a.x + a.w))) / 2;
    const cy = (y0 + Math.max(...all.map((a) => a.y + a.h))) / 2;
    const x = Math.round(gx0 / L.cell - cx);
    const y = Math.round(gz0 / L.cell - cy);
    const why = whyNot(L, placing.area, x, y, rot, placing.move ?? null);
    return {x,y,rot,why};
  }
  function aimGhost(e) {
    const next=ghostAt(e),view=r.current;
    if(!next||!view)return;
    const {x,y,rot,why}=next;
    if (ghost && ghost.x === x && ghost.y === y && ghost.rot === rot) return;
    setGhost(next);
    view.setOverlay('ghost', ghostMesh(p.layout, placing.area, x, y, rot, pal, placing.zone, placing.design), why ? RED : GREEN, 0.6);
  }

  function updateTransform(x,y,turn) {
    if(!placing?.precise||!r.current||!Number.isInteger(x)||!Number.isInteger(y))return;
    const why=whyNot(p.layout,placing.area,x,y,turn,placing.move);
    preview.current={id:placing.move,x,y,rot:turn,why,area:placing.area,cell:p.layout.cell,shape:p.layout.shapes[placing.area]};
    setGhost({x,y,rot:turn,why});
    r.current.setOverlay('ghost',ghostMesh(p.layout,placing.area,x,y,turn,pal,placing.zone,placing.design),why?RED:GREEN,.6);
    r.current.setOverlay('gizmo',transformGizmo(p.layout,placing.area,x,y,turn),[1,1,1,0],.95);
  }
  function nudge(dx,dy,dr=0){const q=preview.current;if(!q)return;const next=(q.rot+dr+4)%4;setRot(next);updateTransform(q.x+dx,q.y+dy,next);}
  function axisDown(e,axis){
    const q=preview.current,view=r.current;if(!q||!view||e.button!==0)return;
    const hit=view.ground(...at(e),ghostHeight(q.area)+1.4);if(!hit)return;
    e.stopPropagation();e.preventDefault();e.currentTarget.setPointerCapture?.(e.pointerId);
    axisDrag.current={axis,hit,x:q.x,y:q.y,rot:q.rot};
  }
  function axisMove(e){
    const d=axisDrag.current,q=preview.current,view=r.current;if(!d||!q||!view)return;
    e.stopPropagation();const hit=view.ground(...at(e),ghostHeight(q.area)+1.4);if(!hit)return;
    const n=d.axis==='x'?0:1,delta=Math.round((hit[n]-d.hit[n])/q.cell);
    updateTransform(d.x+(n===0?delta:0),d.y+(n===1?delta:0),d.rot);
  }
  function axisUp(e){e.stopPropagation();axisDrag.current=null;}
  async function confirmTransform(){
    const q=preview.current;if(!q||q.why||applying.current)return;
    applying.current=true;
    try {const done=await actMore('depot_move',{id:placing.move,x:q.x,y:q.y,rot:q.rot});if(done?.ok)onPlaced?.();}finally{applying.current=false;}
  }

  async function putDown(e) {
    const next=ghostAt(e);
    if (!next || next.why) return;
    const args = { x: next.x, y: next.y, rot: next.rot };
    const done = placing.move ? await actMore('depot_move', { id: placing.move, ...args }) : await actMore('depot_build_at', { area: placing.area, ...args, zone:placing.zone, design:placing.design });
    if (done?.ok) onPlaced?.();
  }

  /** The module under a point of the canvas. */
  function moduleAt(e) {
    const view = r.current;
    const sc = scene.current;
    if (!view || !sc) return null;
    const [px, py] = at(e);
    const {o,d} = view.ray(px,py);
    let best=null, nearest=Infinity;
    for (const p of sc.picks) {
      const t=rayBox(o,d,[p.x0,0,p.z0],[p.x1,ghostHeight(p.area),p.z1]);
      if(t<nearest){nearest=t;best=p;}
    }
    return best;
  }

  /** The labels over what they name, where the camera now shows it. */
  function placeTags(vp, cw, ch) {
    const box = tags.current;
    const s = scene.current;
    if (!box || !s) return;
    [...box.children].forEach((el, k) => {
      const t = s.labels[k];
      if (!t) return;
      const q = project(vp, t.pos);
      const on = !walkActive.current && q[3] > 0 && q[0] > -1.1 && q[0] < 1.1 && q[1] > -1.1 && q[1] < 1.1;
      el.style.display = on ? '' : 'none';
      if (!on) return;
      // (kept inside the view: a label by its edge was cut off by it - its words and its icon)
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const x = Math.max(4, Math.min(cw - w - 4, (q[0] * 0.5 + 0.5) * cw - w / 2));
      const y = Math.max(4, Math.min(ch - h - 4, (0.5 - q[1] * 0.5) * ch - h));
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    });
    const q=preview.current;
    if(handles.current&&q?.shape){
      const {x,y,rot,cell,shape}=q,cx=(x+(rot%2?shape.h:shape.w)/2)*cell,cz=(y+(rot%2?shape.w:shape.h)/2)*cell,h=ghostHeight(q.area)+1.4;
      const positions=[[cx+8,h,cz],[cx,h,cz+8]];
      [...handles.current.children].forEach((el,k)=>{const a=project(vp,positions[k]);el.style.visibility=a[3]>0&&Math.abs(a[0])<1.02&&Math.abs(a[1])<1.02?'visible':'hidden';el.style.left=`${(a[0]*.5+.5)*cw}px`;el.style.top=`${(.5-a[1]*.5)*ch}px`;});
    }
  }

  const keep = () => {
    clearTimeout(keep.t);
    keep.t = setTimeout(() => r.current && setUi('depot', { cam: { ...r.current.goal } }), 400);
  };

  const at = (e) => {
    const b = canvas.current.getBoundingClientRect();
    return pointerPixels(b,r.current.size,e.clientX,e.clientY);
  };
  const busAt = (e) => {
    const view = r.current;
    const s = scene.current;
    if (!view || !s) return null;
    const [x, y] = at(e);
    const { o, d } = view.ray(x, y);
    const list = shown.current;
    const k = pickBus(list, o, d);
    return k < 0 ? null : list[k];
  };

  const down = (e) => {
    if (!r.current) return;
    if(walk){
      if(e.button!==0||walkModal())return;
      canvas.current.focus({preventScroll:true});
      lookDrag.current={x:e.clientX,y:e.clientY};
      try{canvas.current.setPointerCapture?.(e.pointerId);}catch{}
      // WebView implementations without pointer lock still support click-drag looking.
      try{const locked=canvas.current.requestPointerLock?.();locked?.catch?.(()=>{});}catch{}
      return;
    }
    canvas.current.setPointerCapture?.(e.pointerId);
    const [x,y]=at(e);
    drag.current = { x, y, moved: 0, pan: e.button === 2 || e.button === 1 || e.shiftKey };
  };
  const move = (e) => {
    const view = r.current;
    if (!view) return;
    if(walk){const d=lookDrag.current;if(d&&e.buttons&&document.pointerLockElement!==canvas.current&&walkPose.current){syncWalk(lookWalk(walkPose.current,e.clientX-d.x,e.clientY-d.y));lookDrag.current={x:e.clientX,y:e.clientY};}return;}
    // (no button held, no drag: one let go where the canvas did not hear it is over)
    if (drag.current && e.buttons === 0) drag.current = null;
    const g = drag.current;
    pointer.current = { clientX: e.clientX, clientY: e.clientY };
    if (!g && placing) {
      if(!placing.precise)aimGhost(e);
      return;
    }
    if (!g) {
      const b = busAt(e);
      const id = b ? b.id : null;
      if (id !== under) setUnder(id);
      return;
    }
    const [x,y]=at(e);
    const dx = x - g.x;
    const dy = y - g.y;
    g.x = x;
    g.y = y;
    g.moved += Math.abs(dx) + Math.abs(dy);
    if (g.moved < 4) return;
    const c = view.goal;
    if (g.pan || flat) {
      const k = view.matrices().dist * 0.0016;
      const right = [Math.cos(c.yaw), -Math.sin(c.yaw)];
      const away = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
      view.aim({ tx: c.tx - right[0] * dx * k + away[0] * dy * k, tz: c.tz - right[1] * dx * k + away[1] * dy * k }, true);
    } else view.aim({ yaw: c.yaw - dx * 0.008, pitch: c.pitch + dy * 0.006 }, true);
    if (under !== null) setUnder(null);
  };
  useEffect(() => {
    if (!moving) return;
    const cancel = (e) => { if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();onCancelMove?.();} };
    window.addEventListener("keydown",cancel,true);
    return ()=>window.removeEventListener("keydown",cancel,true);
  },[moving]);
  const up = (e) => {
    if(walk){lookDrag.current=null;return;}
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    if (g.moved < 4 && moving && !placing) {
      if(e.button===2){onCancelMove?.();return;}
      if(e.button!==0)return;
      const sc=scene.current,view=r.current; if(!sc||!view)return;
      const bus=busAt(e);
      let slot=bus && sc.parkingSlots.find(p=>p.vehicle===bus.id);
      if(!slot){const hit=view.ground(...at(e)); if(hit){const b=sc.bounds,x=hit[0]+(b.x0+b.x1)/2,z=hit[1]+(b.z0+b.z1)/2;slot=sc.parkingSlots.find(p=>{const dx=x-p.x,dz=z-p.z,c=Math.cos(p.heading),s=Math.sin(p.heading);return Math.abs(c*dx-s*dz)<=p.halfWidth && Math.abs(s*dx+c*dz)<=p.halfDepth;});}}
      if(slot && slot.vehicle!==selected) onMove?.(slot);
      return;
    }
    if (g.moved < 4 && placing) {
      if (e.button === 2) onPlaced?.();
      else if (e.button === 0) {if(placing.precise){const q=ghostAt(e);if(q)updateTransform(q.x,q.y,preview.current?.rot??q.rot);}else putDown(e);}
    } else if (g.moved < 4 && e.button === 0) {
      const b = busAt(e);
      if (b) {
        onPick?.(b.id);
        setSel(null);
      } else {
        const o = moduleAt(e);
        setSel(o && o.id !== sel ? o.id : null);
        setSure(false);
      }
    } else keep();
  };

  const aim = (patch) => {
    r.current?.aim(patch, still());
    keep();
  };
  const s = scene.current;
  const tagFor = (t) => {
    const k = t.key;
    const n = { icon: ICONS[k], label: k === 'land' ? tr('More land') : t.head, ...names[k], ...(t.custom ? {label:t.head} : {}) };
    const lit = hover && t.key === hover;
    if (t.works) return html`<div class=${'dp-tag works' + (lit ? ' lit' : '')}><${Icon} name="construction" size=${13} /><span>${n.label}<small>${t.works}</small></span></div>`;
    if (!t.built) return html`<div class=${'dp-tag plot' + (lit ? ' lit' : '')}><${Icon} name="add" size=${13} /><span>${n.label}</span></div>`;
    return html`<div class=${'dp-tag' + (lit ? ' lit' : '')}><${Icon} name=${n.icon || 'info'} size=${13} /><span>${n.label}</span></div>`;
  };
  const tip = under && s?.buses.find((b) => b.id === under);
  const modelState = tip && skinState(tip.file,tip.paint);
  const classicCount=mode==='plain'?0:shown.current.filter(b=>skinState(b.file,b.paint)?.kind==='classic').length;
  const failedCount=shown.current.filter(b=>skinState(b.file,b.paint)?.state==='failed').length;
  const modeName=mode==='plain'?'Simple models':'Classic models';
  const card = sel && s?.picks.find((o) => o.id === sel);
  const hint = moving ? tr("Click a parking space or another bus to swap places") : placing ? tr('Click to put it down, R to turn it, Esc to stop') : flat ? tr('Drag to move, scroll to zoom') : tr('Drag to turn, right-drag to move, scroll to zoom');
  return html`<div ref=${root} class=${'cm-plan cm-plan3d'+(walk?' dp-walking':'')} data-walk=${walk?'yes':'no'} data-buses=${s ? s.buses.length : 0} data-people=${crowd.current} data-mode=${mode} data-classic=${classicCount} data-fallback=${failedCount} style=${`width:${w}px;height:${h}px`}>
    <canvas key=${rendererKey} ref=${canvas} tabindex=${walk?0:-1} class=${under || moving ? 'on-bus' : ''} style=${`width:${w}px;height:${h}px`} onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${()=>{lookDrag.current=null;drag.current=null;}} onPointerLeave=${() => {
      pointer.current = null;
      if (!drag.current && under !== null) setUnder(null);
    }} onContextMenu=${(e) => e.preventDefault()}></canvas>
    <div class="dp-tags" ref=${tags}>${s?.labels.map(tagFor)}</div>
    ${placing?.precise&&html`<div class="dp-gizmo-handles" ref=${handles}>${['x','z'].map(axis=>html`<button type="button" class=${'dp-gizmo-'+axis} aria-label=${tr('Drag along axis')+' '+axis.toUpperCase()} title=${tr('Drag along axis')+' '+axis.toUpperCase()} onPointerDown=${e=>axisDown(e,axis)} onPointerMove=${axisMove} onPointerUp=${axisUp} onPointerCancel=${axisUp}>${axis.toUpperCase()}</button>`)}</div>`}
    ${!walk&&tip && !placing && html`<div class="dp-tip">${tip.tip}<div style="font-size:11px;opacity:.85">${mode==='plain'?tr('Simple models'):modelState?.state==='ready'?tr('Classic models'):modelState?.state==='failed'?tr('Simple models'):tr('Loading classic model')}</div></div>`}
    ${placing?.precise && html`<div class="dp-transform" data-ready=${ghost?'yes':'no'} data-x=${ghost?.x} data-z=${ghost?.y}>
      <div class="dp-config-header"><b>${tr('Edit position in 3D')}</b><span>${tr('Click the yard or use the arrows')}</span></div>
      <div class="dp-transform-axes"><label class="axis-x">X <button type="button" disabled=${!ghost} title="X −" onClick=${()=>nudge(-1,0)}>−</button><input aria-label="X" disabled=${!ghost} type="number" step=${p.layout.cell} value=${(ghost?.x||0)*p.layout.cell} onChange=${e=>{const q=preview.current;if(q)updateTransform(Math.round(Number(e.currentTarget.value)/p.layout.cell),q.y,q.rot);}}/><button type="button" disabled=${!ghost} title="X +" onClick=${()=>nudge(1,0)}>+</button></label>
      <label class="axis-z">Z <button type="button" disabled=${!ghost} title="Z −" onClick=${()=>nudge(0,-1)}>−</button><input aria-label="Z" disabled=${!ghost} type="number" step=${p.layout.cell} value=${(ghost?.y||0)*p.layout.cell} onChange=${e=>{const q=preview.current;if(q)updateTransform(q.x,Math.round(Number(e.currentTarget.value)/p.layout.cell),q.rot);}}/><button type="button" disabled=${!ghost} title="Z +" onClick=${()=>nudge(0,1)}>+</button></label>
      <label>${tr('Rotation')}<button type="button" onClick=${()=>nudge(0,0,-1)}>↶</button><b>${(ghost?.rot||0)*90}°</b><button type="button" onClick=${()=>nudge(0,0,1)}>↷</button></label></div>
      <small class=${ghost?.why?'t-danger':'t-ok'}>${ghost?.why?tr(WHY[ghost.why]):tr('Move it where it fits: it costs nothing.')}</small>
      <div class="dp-transform-actions"><${Btn} kind="ghost" label=${tr('Cancel')} onClick=${()=>onPlaced?.()}/><${Btn} kind="primary" disabled=${!ghost||!!ghost.why} label=${tr('Apply position')} onClick=${confirmTransform}/></div>
    </div>`}
    ${placing && !placing.precise && html`<div class="dp-place">
      <span class=${'dp-why' + (ghost?.why ? ' no' : '')}>${ghost?.why ? tr(WHY[ghost.why]) : placing.move ? tr('Move it where it fits: it costs nothing.') : tr('Put it down where it fits, its lane kept free.')}${!placing.move && placing.cost ? ` · ${placing.cost}`:''}</span>
      <${Btn} kind="ghost" icon="refresh" label=${tr('Turn')} onClick=${() => setRot((k) => (k + 1) % 4)} />
      <${Btn} kind="ghost" icon="close" label=${tr('Stop')} onClick=${() => onPlaced?.()} />
    </div>`}
    ${!walk&&card && !placing && !moving && html`<div class="dp-card">
      <b>${card.title}</b>
      <span>${card.works || card.what}</span>
      ${!card.building && html`<div class="row">
        <${Btn} kind="ghost" icon="open_with" label=${tr('Edit position in 3D')} onClick=${() => setUi('depot', { placing: { area: card.area, move: card.id, rot: card.rot, precise:true, zone:card.zone, design:card.design } })} />
        <${Btn} kind=${sure ? 'danger' : 'ghost'} icon="close" label=${sure ? tr('Sure? Pull it down') : tr('Pull down')} onClick=${async () => {
          if (!sure) return setSure(true);
          const done = await actMore('depot_demolish', { id: card.id });
          if (done?.ok) setSel(null);
          setSure(false);
        }} />
      </div>`}
      ${!card.building && html`<${Btn} kind="ghost" icon="tune" label=${tr('Customize module')} onClick=${()=>{setUi('depot',{catalog:{module:card.id},placing:null});requestAnimationFrame(()=>document.querySelector('.dp-catalog')?.scrollIntoView({block:'start'}));}} />`}
    </div>`}
    ${walk?html`<div class="dp-walk-crosshair" aria-hidden="true"></div><div class="dp-walk-help"><b>${tr('Walk around the depot')}</b><span><kbd>W A S D</kbd> ${tr('Move')} · <kbd>Shift</kbd> ${tr('Run')} · <kbd>Esc</kbd> ${tr('Return to overhead view')}</span><span>${locked?tr('Move the mouse to look around'):tr('Click the view to look around; drag if the mouse is not captured.')}</span></div>
      ${nearby&&html`<div class="dp-walk-inspect"><kbd>E</kbd><button type="button" onClick=${inspectWalk}>${tr('Inspect bus')} ${nearby.number}</button></div>`}
      <div class="dp-walk-actions"><${Btn} kind="ghost" icon="restart_alt" label=${tr('Return to entrance')} onClick=${resetWalk}/><${Btn} kind="ghost" icon="north" label=${tr('Return to overhead view')} onClick=${()=>{releaseLook();onExitWalk?.();}}/></div>`:html`<div class="dp-tools">
      <${IconBtn} icon="zoom_in" size=${17} title=${tr('Zoom in')} onClick=${() => aim({ zoom: (r.current?.goal.zoom || 1) / 1.35 })} />
      <${IconBtn} icon="zoom_out" size=${17} title=${tr('Zoom out')} onClick=${() => aim({ zoom: (r.current?.goal.zoom || 1) * 1.35 })} />
      <${IconBtn} icon="north" size=${17} title=${tr('From above')} onClick=${() => aim({ yaw: 0, pitch: 1.48 })} />
      <${IconBtn} icon="restart_alt" size=${17} title=${tr('Reset the view')} onClick=${() => aim({ ...VIEW })} />
      <${IconBtn} icon="tune" size=${17} title=${tr('Graphics')} onClick=${() => setMenu(!menu)} />
    </div>`}
    ${!walk&&menu && html`<div class="dp-menu" role="menu">
      <div class="co-caps">${tr('Graphics')}</div>
      ${QUALITY.map(([q, label, under]) => html`<button type="button" role="menuitemradio" aria-checked=${q === quality} class=${q === quality ? 'on' : ''} onClick=${() => {
        chooseQuality(q);
        setQuality(q);
        setLevel(levelOf(q));
        setMenu(false);
      }}><span>${tr(label)}<small>${q === 'auto' ? tr(NAMES[level]) : tr(under)}</small></span>${q === quality && html`<${Icon} name="check" size=${16} />`}</button>`)}
    </div>`}
    ${!placing && html`<div class="dp-hint">${hint} · ${tr(modeName)} ${mode==='classic'?`${classicCount}/${shown.current.length}`:''}${failedCount?` · ${tr('Simple models')} ${failedCount}`:''}</div>`}
  </div>`;
}
