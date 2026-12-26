// Native installed exteriors first, the original atlas-and-hull depot as a fallback.
// A single queue avoids opening dozens of models (or bake contexts) simultaneously.
import { S } from '../../store.js';
import { nativeSkin, clearNativeTextureCache } from './native.js';
import { classicSkin } from './classic.js';
import { preferredSkin } from './fallback.js';

const skins=new Map(), queue=[];
let loading=0,currentMode='native',generation=0;
const LIMIT=1;
export const skinKey=(file,paint)=>`${file}|${paint||''}`;
export function skinState(file,paint){return skins.get(skinKey(file,paint));}

// Do not keep native geometry or start old pending jobs after a context failure.
export function selectSkinMode(mode){
  if(mode===currentMode)return;
  currentMode=mode;generation++;
  for(const s of skins.values()){s.listeners.clear();s.image?.close?.();}
  skins.clear();queue.length=0;clearNativeTextureCache();
}
export function skin(file,paint,ready,mode='native'){
  if(!file||mode==='plain')return null;
  selectSkinMode(mode);
  const key=skinKey(file,paint);
  let s=skins.get(key);
  if(s?.state==='ready')return s;
  if(s?.state==='loading'){s.listeners.add(ready);return null;}
  if(s?.state==='failed'&&Date.now()-s.at<300000)return null;
  s={state:'loading',listeners:new Set([ready])};
  skins.set(key,s);
  queue.push({file,paint:paint||'',s,mode,generation});pump();return null;
}
function pump(){
  while(loading<LIMIT&&queue.length){
    const job=queue.shift();
    if(job.generation!==generation)continue;
    loading++;load(job).finally(()=>{loading--;pump();});
  }
}
async function load({file,paint,s,mode,generation:epoch}){
  try{
    if(S.boot?.selftest&&S.boot.selftest!=='full')throw new Error('not loaded in quick self-check');
    const alive=()=>{if(epoch!==generation)throw new Error('depot mode changed');};
    const result=await preferredSkin(mode,async()=>{alive();const m=await nativeSkin(file,paint);alive();return m;},async()=>{alive();return classicSkin(file,paint);});
    if(epoch!==generation){result?.image?.close?.();return;}
    if(!result)throw new Error('no model');
    Object.assign(s,{state:'ready',...result});
    console.info('Depot:',result.kind,file,paint,result.model.triangleCount||result.model.verts.length/24,'triangles');
  }catch(e){
    if(epoch!==generation)return;
    Object.assign(s,{state:'failed',at:Date.now(),error:e?.message||String(e)});
    if(!S.boot?.selftest)console.warn('Depot: model unavailable',file,paint,s.error);
  }finally{
    if(epoch===generation)for(const f of s.listeners)f?.();
    s.listeners.clear();
  }
}
