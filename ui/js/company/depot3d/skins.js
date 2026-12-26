// One native installed exterior per bus file and repaint. A small queue keeps models
// and their real textures loading without opening the whole fleet at once. The generic
// depot bus is only a placeholder while loading or if the installed content cannot be read.
import { S } from '../../store.js';
import { nativeSkin } from './native.js';

const skins=new Map();
const queue=[];
let loading=0;
const LIMIT=1;
export const skinKey=(file,paint)=>`${file}|${paint||''}`;
export function skinState(file,paint){return skins.get(skinKey(file,paint));}

export function skin(file,paint,ready) {
  if(!file)return null;
  const key=skinKey(file,paint);
  let s=skins.get(key);
  if(s?.state==='ready')return s;
  if(s?.state==='loading'){s.listeners.add(ready);return null;}
  if(s?.state==='failed'&&Date.now()-s.at<300000)return null;
  s={state:'loading',listeners:new Set([ready])};
  skins.set(key,s);
  queue.push({file,paint:paint||'',s});
  pump();
  return null;
}
function pump(){
  while(loading<LIMIT&&queue.length){
    const job=queue.shift();
    loading++;
    load(job).finally(()=>{loading--;pump();});
  }
}
async function load({file,paint,s}){
  try{
    if(S.boot?.selftest&&S.boot.selftest!=='full')throw new Error('not loaded in quick self-check');
    const model=await nativeSkin(file,paint);
    Object.assign(s,{state:'ready',model});
    console.info('Depot: installed exterior',file,paint,model.triangleCount,'triangles,',model.excluded,'interior/hidden meshes skipped,',model.missingTextures,'missing textures');
  }catch(e){
    Object.assign(s,{state:'failed',at:Date.now(),error:e?.message||String(e)});
    if(!S.boot?.selftest)console.warn('Depot: installed exterior unavailable',file,paint,s.error);
  }finally{
    for(const f of s.listeners)f?.();
    s.listeners.clear();
  }
}
