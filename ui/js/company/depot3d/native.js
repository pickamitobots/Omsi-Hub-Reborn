// Load original, installed texture pixels for the native exterior model. No photo baking.
import { call, waitNoMore } from '../../api.js';
import { fetchBytes } from '../../hub/bus3d/urls.js';
import { exteriorModel } from './exterior.js';
import { reduceExterior } from './reduce.js';

const textures=new Map();
const MAX_TEXTURES=96;
export function clearNativeTextureCache(){textures.clear();}
function sourceTexture(t) {
  // A depot bus occupies tens of screen pixels, not the full game viewport.
  // Keep repaint detail but avoid thousands of full-size vehicle textures in VRAM.
  const limit=t.ctc?512:128;
  const skip=Math.max(0,Math.ceil(Math.log2(Math.max(t.w||1,t.h||1)/limit)));
  const key=t.id;
  let p=textures.get(key);
  if(p){
    textures.delete(key);textures.set(key,p);
    return p;
  }
  p=fetchBytes('b3d_tex',{id:t.id,skip}).then(buf=>{
    if(buf.byteLength<8)throw new Error('texture is incomplete');
    const header=new DataView(buf,0,8),w=header.getUint32(0,true),h=header.getUint32(4,true);
    if(!w||!h||w*h>1024*1024||buf.byteLength!==8+w*h*4)throw new Error('texture has invalid dimensions');
    return {w,h,pixels:new Uint8Array(buf,8,w*h*4)};
  }).catch(err=>{textures.delete(key);throw err;});
  textures.set(key,p);
  if(textures.size>MAX_TEXTURES)textures.delete(textures.keys().next().value);
  return p;
}

export async function nativeSkin(file,paint) {
  const open=call('b3d_open',{bus:file,paint});
  waitNoMore(open);
  const {manifest,look}=await open;
  if(!manifest?.pack)throw new Error('no installed bus model');
  const bytes=await fetchBytes('b3d_pack',{id:manifest.pack});
  const model=reduceExterior(exteriorModel(manifest,look,bytes));
  const sources=[...model.textures];
  model.textures=new Map();
  let missing=0, missingRepaint=0;
  // Bound I/O when a depot has dozens of different installed buses.
  for(let i=0;i<sources.length;i+=4){
    await Promise.all(sources.slice(i,i+4).map(async([id,tex])=>{
      try{model.textures.set(id,await sourceTexture(tex));}
      catch(_){missing++;if(tex.ctc)missingRepaint++;}
    }));
  }
  if(missingRepaint||sources.length>0&&missing===sources.length)throw new Error("installed paint textures unavailable");
  model.missingTextures=missing;
  return model;
}
