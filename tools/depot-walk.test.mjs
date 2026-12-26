import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EYE_HEIGHT,walkMatrices,walkBlocked,stepWalk,spawnWalk,lookWalk,forward} from '../ui/js/company/depot3d/walk.js';
import {project} from '../ui/js/hub/bus3d/math.js';
import {buildScene} from '../ui/js/company/depot3d/scene.js';
import {palette} from '../ui/js/company/depot3d/palette.js';

globalThis.document={documentElement:{dataset:{theme:'light'}}};
globalThis.getComputedStyle=()=>({getPropertyValue:()=> '#2277dd'});
const scene={yard:{w:60,d:60},gate:{x0:24,x1:36},walkObstacles:[{x0:20,x1:40,z0:20,z1:30}]};
const key=(...names)=>new Set(names);
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} != ${b}`);

test('first-person view starts at eye height, looks in the correct direction and rotates',()=>{
  const p=spawnWalk(scene,[]);assert.ok(p);close(p.height,EYE_HEIGHT);close(p.x,30);close(p.z,55);
  const m=walkMatrices(p,16/9);assert.deepEqual(m.eye,[30,EYE_HEIGHT,55]);
  const a=project(m.vp,[30,EYE_HEIGHT,45]);close(a[0],0);close(a[1],0);assert.ok(a[3]>0);
  const turned=lookWalk(p,200,-200);assert.ok(turned.yaw>.5&&turned.pitch>.5);
  assert.ok(forward(turned)[0]>0);assert.ok(lookWalk(p,0,-1e6).pitch<Math.PI/2);
});

test('walking directions, sprint, normalised diagonal velocity and wall sliding',()=>{
  let p=spawnWalk(scene,[]),f=stepWalk(p,key('KeyW'),.1,scene),r=stepWalk(p,key('KeyD'),.1,scene);
  close(f.z,p.z-.26);close(r.x,p.x+.26);
  const diag=stepWalk(p,key('KeyW','KeyD'),.1,scene);close(Math.hypot(diag.x-p.x,diag.z-p.z),.26);
  assert.ok(stepWalk(p,key('KeyW','ShiftLeft'),.1,scene).z<f.z);
  p={x:30,z:30.35,yaw:0,pitch:0,height:EYE_HEIGHT};
  const stop=stepWalk(p,key('KeyW'),.1,scene);assert.ok(stop.z>=30.32);
  const slide=stepWalk(p,key('KeyW','KeyD'),.1,scene);assert.ok(slide.x>p.x);assert.ok(slide.z>=30.32);
  const edge={...p,x:.35,z:50};assert.ok(stepWalk(edge,key('KeyA'),.1,scene).x>=.32);
});

test('rotated and parked buses block the pedestrian; the parking surface itself does not',()=>{
  const bus={x:8,z:8,heading:Math.PI/2,width:2.55,len:12};
  assert.ok(walkBlocked(scene,13,8,[bus]));assert.ok(!walkBlocked(scene,8,11,[bus]));
  assert.ok(!walkBlocked(scene,13,8,[{...bus,out:true}]));
  const L={cell:2,cols:40,rows:30,max_cols:40,gate:{x:14,w:4},shapes:{parking:{w:24,h:10},workshop:{w:4,h:14}},modules:[
    {id:1,area:'parking',x:0,y:8,w:24,h:10,rot:0,zone:{diagonal:false,parts:false,surface:'asphalt'},title:'Parking'},
    {id:2,area:'workshop',x:25,y:0,w:4,h:14,rot:0,title:'Workshop'}
  ]};
  const p={layout:L,parking:{per:12,chargers:0},in_ws:[],parked:[],upgrades:[]};
  const built=buildScene(p,palette(),{trees:false,town:0});
  assert.ok(!walkBlocked(built,15,20,[])); // free parking strip
  assert.ok(walkBlocked(built,50.2,10,[])); // workshop side wall
  assert.ok(!walkBlocked(built,54,10,[])); // enter the workshop along the centre
});
