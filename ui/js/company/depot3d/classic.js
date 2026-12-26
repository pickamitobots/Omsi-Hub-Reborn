// The previous depot renderer baked five exterior views and a light hull, all locally.
// Reuse existing atlases first; only bake when there is no compatible cached copy.
import { call,callBytes } from '../../api.js';
import { bakeDepot } from '../../hub/bus3d/photo.js';
import { unpackModel } from '../../hub/bus3d/bake.js';

let noWebgl=false;
async function kept(file,paint){
  const has=await call('b3d_depot_has',{bus:file,paint});
  const m=has?.has&&unpackModel(has.model);
  return m?.verts.length&&[m.length,m.width,m.height].every(n=>Number.isFinite(n)&&n>0)?m:null;
}
export async function classicSkin(file,paint){
  let model=await kept(file,paint);
  if(!model){
    if(noWebgl)throw new Error('no WebGL2 for classic model');
    try{await bakeDepot(file,paint);}catch(e){if(e?.noWebgl)noWebgl=true;throw e;}
    model=await kept(file,paint);
    if(!model)throw new Error('classic model not kept');
  }
  const bytes=await callBytes('b3d_depot',{bus:file,paint});
  const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  return {model,image};
}
