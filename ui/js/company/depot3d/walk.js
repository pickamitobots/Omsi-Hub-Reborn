// First-person pedestrian camera, in the same world metres as the depot and its buses.
import { lookAt, mul, perspective } from '../../hub/bus3d/math.js';

export const EYE_HEIGHT=1.72;
export const WALK_RADIUS=.32;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export function forward(pose) {
  const c=Math.cos(pose.pitch);
  return [Math.sin(pose.yaw)*c,Math.sin(pose.pitch),-Math.cos(pose.yaw)*c];
}

export function lookWalk(pose,dx,dy) {
  return {...pose,yaw:((pose.yaw+dx*.003+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI,
    pitch:clamp(pose.pitch-dy*.003,-Math.PI*.44,Math.PI*.44)};
}

export function walkMatrices(pose,aspect,far=600) {
  const eye=[pose.x,pose.height??EYE_HEIGHT,pose.z], dir=forward(pose);
  const target=eye.map((v,k)=>v+dir[k]);
  return {eye,target,dist:1,vp:mul(perspective(70*Math.PI/180,Math.max(.05,aspect),.08,Math.max(30,far)),lookAt(eye,target))};
}

const rectHit=(x,z,x0,z0,x1,z1,r)=>Math.hypot(x-clamp(x,x0,x1),z-clamp(z,z0,z1))<r;
export function walkBlocked(scene,x,z,buses=[]) {
  const yard=scene?.yard;if(!yard||!Number.isFinite(x)||!Number.isFinite(z))return true;
  const r=WALK_RADIUS;
  if(x<r||z<r||x>yard.w-r||z>yard.d-r)return true;
  for(const b of scene.walkObstacles||[])
    if(rectHit(x,z,b.x0,b.z0,b.x1,b.z1,r))return true;
  for(const b of buses){
    if(b.out||!Number.isFinite(b.x)||!Number.isFinite(b.z))continue;
    const dx=x-b.x,dz=z-b.z,c=Math.cos(b.heading||0),s=Math.sin(b.heading||0);
    const w=(b.width||2.55)/2,l=(b.len||12)/2;
    if(rectHit(c*dx-s*dz,s*dx+c*dz,-w,-l,w,l,r))return true;
  }
  return false;
}

/** Start on the entrance lane, looking into the depot; find another safe spot if occupied. */
export function spawnWalk(scene,buses=[]) {
  if(!scene?.yard)return null;
  const {w,d}=scene.yard,x0=scene.gate?((scene.gate.x0+scene.gate.x1)/2):w/2,z0=d-5;
  const make=(x,z)=>({x,z,yaw:0,pitch:0,height:EYE_HEIGHT});
  for(let dz=0;dz<Math.min(d-1,36);dz+=2){
    for(let dx=0;dx<Math.min(w,30);dx+=2)for(const x of dx?[x0+dx,x0-dx]:[x0])
      if(!walkBlocked(scene,x,z0-dz,buses))return make(x,z0-dz);
  }
  for(let z=1;z<d;z+=2)for(let x=1;x<w;x+=2)if(!walkBlocked(scene,x,z,buses))return make(x,z);
  return null;
}

/** Time-based WASD movement with diagonal normalisation, wall sliding and swept small steps. */
export function stepWalk(pose,keys,dt,scene,buses=[]) {
  const f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0);
  const r=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0);
  const turn=(keys.has('ArrowRight')?1:0)-(keys.has('ArrowLeft')?1:0);
  dt=clamp(Number(dt)||0,0,.1);
  if(!f&&!r&&!turn)return pose;
  const p={...pose,yaw:pose.yaw+turn*dt*1.65};
  const norm=Math.hypot(f,r)||1, speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?5:2.6;
  const dx=(Math.sin(p.yaw)*f+Math.cos(p.yaw)*r)*speed*dt/norm;
  const dz=(-Math.cos(p.yaw)*f+Math.sin(p.yaw)*r)*speed*dt/norm;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.14));
  for(let i=0;i<steps;i++){
    if(!walkBlocked(scene,p.x+dx/steps,p.z,buses))p.x+=dx/steps;
    if(!walkBlocked(scene,p.x,p.z+dz/steps,buses))p.z+=dz/steps;
  }
  return p;
}
