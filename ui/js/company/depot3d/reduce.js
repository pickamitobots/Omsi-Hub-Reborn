// Depot-scale LOD from the installed mesh: collapse nearby vertices only within
// the same material, UV neighbourhood and normal direction. Keep actual source
// vertices, UVs and index triangles; never substitute a reconstructed bus hull.
function clustered(model, cell, uvCell, normalBins) {
  const src=model.verts, indices=model.indices;
  const verts=[], out=[],groups=[];
  for(const g of model.groups){
    const first=out.length, map=new Map(), snapped=new Map(), triangles=new Set();
    const at=i=>{
      const had=map.get(i);if(had!==undefined)return had;
      const o=i*8;
      const key=[Math.round(src[o]/cell),Math.round(src[o+1]/cell),Math.round(src[o+2]/cell),
        Math.round(src[o+3]*normalBins),Math.round(src[o+4]*normalBins),Math.round(src[o+5]*normalBins),
        Math.round(src[o+6]/uvCell),Math.round(src[o+7]/uvCell)].join('/');
      let n=snapped.get(key);
      if(n===undefined){n=verts.length/8;snapped.set(key,n);for(let j=0;j<8;j++)verts.push(src[o+j]);}
      map.set(i,n);return n;
    };
    for(let i=g.first;i<g.first+g.count;i+=3){
      const a=at(indices[i]),b=at(indices[i+1]),c=at(indices[i+2]);
      if(a===b||b===c||a===c)continue;
      const key=a<b&&a<c?`${a}/${b}/${c}`:b<c?`${b}/${c}/${a}`:`${c}/${a}/${b}`;
      if(triangles.has(key))continue;
      triangles.add(key);out.push(a,b,c);
    }
    if(out.length>first)groups.push({...g,first,count:out.length-first});
  }
  if(!out.length)return model;
  // Compact again: collapsed or discarded triangles may leave unused vertices.
  const remap=new Map(), kept=[];
  for(let i=0;i<out.length;i++){
    const old=out[i];let n=remap.get(old);
    if(n===undefined){n=kept.length/8;remap.set(old,n);for(let j=0;j<8;j++)kept.push(verts[old*8+j]);}
    out[i]=n;
  }
  const used=new Set(groups.flatMap(g=>[g.tex,g.mask]).filter(Boolean));
  return {...model,verts:new Float32Array(kept),indices:new Uint32Array(out),groups,
    textures:new Map([...model.textures].filter(([id])=>used.has(id))),triangleCount:out.length/3,sourceTriangles:model.sourceTriangles||model.triangleCount};
}

export function reduceExterior(model,target=30_000) {
  if(model.triangleCount<=target)return model;
  let best=model;
  // Keep the near-original exterior as closely as possible; progressively coarser
  // clusters only on high-poly source meshes. UV seams and materials stay separate.
  for(const [cell,uv,normal] of [[.06,1/96,3],[.12,1/48,2],[.24,1/24,2],[.4,1/12,1]]){
    const next=clustered(model,cell,uv,normal);
    if(next.triangleCount<best.triangleCount)best=next;
    if(best.triangleCount<=target)break;
  }
  return best;
}
