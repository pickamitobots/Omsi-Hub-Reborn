// Native outside geometry from the installed bus. Keep original UVs, textures, material
// groups, repaint swaps and the game's rest pose. Nothing here reconstructs a bus from photos.
import { readPack, inView } from '../../hub/bus3d/draw.js';

const INNER = /interior|inside|innen|sitz|seat|cockpit|dashboard|lenkrad|steering|handrail|halt(?:e)?stang|haltegriff|ticket(?:machine|printer|_stamper)|ticketdruck|entwerter|fahrgast|passenger|fahrerraum|driver(?:seat|cab)|innenlicht|pax|polster|fahrersitz|bodenbelag|flooring|fu[ßs]boden|saloon|assento|banco(?:s)?(?:[_. -]|$)|interieur|clipboard|zahltisch|ceiling|(?:^|[_. -])(?:cab|schedule|bars|bar_joints)(?:[_. -]|[A-Z]|$)/i;
const OUTER = /fenster|windschutz|scheib|window|glass|glas|spiegel|mirror|reifen|tyre|tire|wheel|rad(?:[_. -]|$)|felg|kaross|carro[cç]aria|body|exterior|aussen|außen|outer|dach|roof|stoß|stoss|bumper|scheinwerfer|headlight|taillight|door|tuer|tür|porta|gelenk|bellows|faltbalg|display|matrix|nummernschild|plate|kennzeichen/i;
const GLASS = /fenster|windschutz|scheib|window|glass|glas|vitre|vidro/i;
const isInterior = (name = '') => INNER.test(name) && !GLASS.test(name);

function bytesOf(bytes) {
  return new Uint8Array(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength);
}
function packedFloat(tail, offset, length) {
  if (offset < 0 || offset + length * 4 > tail.length) throw new Error('incomplete vertex data');
  const at = tail.byteOffset + offset;
  return at % 4 === 0 ? new Float32Array(tail.buffer, at, length) : new Float32Array(tail.slice(offset, offset + length * 4).buffer);
}
function packedIndex(tail, piece) {
  const offset = piece.idx.off, end = offset + piece.idx.len;
  if (offset < 0 || end > tail.length || ![2,4].includes(piece.wide) || piece.idx.len % piece.wide) throw new Error('incomplete index data');
  const at = tail.byteOffset + offset;
  const T = piece.wide === 2 ? Uint16Array : Uint32Array;
  return at % piece.wide === 0 ? new T(tail.buffer, at, piece.idx.len / piece.wide) : new T(tail.slice(offset, end).buffer);
}
function transformVertices(source, part, matrix) {
  const verts = new Float32Array(source.length);
  const sign = part?.turned ? -1 : 1, off = part?.offset || [0,0,0];
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (let i=0; i<source.length; i+=8) {
    let x=source[i],y=source[i+1],z=source[i+2],nx=source[i+3],ny=source[i+4],nz=source[i+5];
    if (matrix?.length === 16) {
      const m=matrix;
      [x,y,z]=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
      [nx,ny,nz]=[m[0]*nx+m[4]*ny+m[8]*nz,m[1]*nx+m[5]*ny+m[9]*nz,m[2]*nx+m[6]*ny+m[10]*nz];
    }
    const p=[-x*sign-off[0],y+off[1],z*sign+off[2]];
    const norm=Math.hypot(nx,ny,nz)||1;
    verts.set([p[0],p[1],p[2],-nx*sign/norm,ny/norm,nz*sign/norm,source[i+6],source[i+7]],i);
    for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}
  }
  return {verts,min,max};
}

// The innermost region is a conservative second filter for unnamed internal components.
// A body, window, door, wheel etc. cannot be removed by this test solely because of its bounds.
function enclosed(bounds, worldMin, worldMax) {
  const size=worldMax.map((n,k)=>n-worldMin[k]);
  const inset=[0.26,0.23,0.10];
  return size.every((n,k)=>n>0 && bounds.min[k]>worldMin[k]+n*inset[k] && bounds.max[k]<worldMax[k]-n*inset[k]);
}

export function exteriorModel(manifest, look, bytes) {
  const {head,tail}=readPack(bytesOf(bytes));
  if(!manifest?.min?.every(Number.isFinite)||!manifest?.max?.every(Number.isFinite)) throw new Error('invalid bus bounds');
  const worldMin=[-manifest.max[0],manifest.min[1],manifest.min[2]], worldMax=[-manifest.min[0],manifest.max[1],manifest.max[2]];
  const textures=(manifest.textures||[]).map(t=>({...t}));
  for(const [slot,tex] of look?.textures||[]) if(textures[slot]) textures[slot]={...textures[slot],...tex};
  const groups=new Map(), required=new Map(), seen=new Set(), vertexParts=[];
  const low=[Infinity,Infinity,Infinity], high=[-Infinity,-Infinity,-Infinity];
  let vertexCount=0, excluded=0, triangleCount=0;
  const materialOf=(entry,slot,m,file)=>{
    if(!m)return null;
    const key=entry*4096+slot, item=look?.items?.[key]||0, stand=m.items?.[item-1]||m;
    const t=textures[stand.tex];
    if(isInterior(t?.name))return null;
    const alpha=look?.alpha?.[key]??1;
    if(stand.alpha>0&&alpha<=0.01)return null;
    const glass=GLASS.test(file)||GLASS.test(t?.name||'')||(stand.alpha===2&&!!stand.env);
    // Windows remain opaque/tinted because the depot does not render their cabin.
    const tint=(stand.d||[1,1,1,1]).slice(0,3).map(n=>Number.isFinite(n)?Math.min(1,Math.max(0,n)):1);
    const mask=textures[stand.trans?.tex];
    const cutoff=!glass&&stand.alpha>0?0.34:0;
    const tex=t?.id||null, maskId=cutoff?mask?.id||null:null;
    return {tex,mask:maskId,maskAlpha:!!mask?.alpha,tint,cutoff,alpha:Math.max(0,Math.min(1,alpha*(stand.d?.[3]??1))),glass,clamp:!!m.clamp};
  };
  head.entries.forEach((entry,i)=>{
    const piece=head.pieces[entry.piece];
    if(!piece||entry.blob||!inView(entry,'outside')||look?.visible?.[i]==='0'||isInterior(piece.file)){excluded++;return;}
    if(piece.n<=0||piece.n>2_000_000||piece.verts.len!==piece.n*32)return;
    const source=packedFloat(tail,piece.verts.off,piece.n*8);
    const ix=packedIndex(tail,piece);
    const bounds=transformVertices(source,manifest.parts?.[piece.part]||manifest.parts?.[0],look?.xf?.[i]);
    if(!bounds.min.every(Number.isFinite)||!bounds.max.every(Number.isFinite))return;
    // Some OMSI scripts hide an unused mesh by moving it far away (e.g. a clipboard
    // 1000 m from the bus, or a ticket tray below ground). Those are not exterior parts.
    // The vehicle box can omit the wheels, mirrors or roof equipment, so allow margins.
    const margin=[1.6,1.5,Math.max(2,(worldMax[2]-worldMin[2])*0.14)];
    if(margin.some((m,k)=>bounds.max[k]<worldMin[k]-m||bounds.min[k]>worldMax[k]+m)){excluded++;return;}
    if(!OUTER.test(piece.file||'')&&enclosed(bounds,worldMin,worldMax)){excluded++;return;}
    let used=false;
    const base=vertexCount;
    for(const g of piece.groups||[]){
      const mat=materialOf(i,g.mat,entry.mats?.[g.mat],piece.file);
      if(!mat||!g.count||g.count%3||g.first<0||g.first+g.count>ix.length)continue;
      const key=JSON.stringify(mat);
      const duplicate=JSON.stringify([entry.piece,g.first,g.count,look?.xf?.[i],key]);
      if(seen.has(duplicate))continue;
      seen.add(duplicate);
      const valid=ix.subarray(g.first,g.first+g.count);
      if(valid.some(n=>n>=piece.n))continue;
      let group=groups.get(key);
      if(!group){group={...mat,runs:[],count:0};groups.set(key,group);}
      const indices=new Uint32Array(valid.length);
      for(let j=0;j<indices.length;j++)indices[j]=base+valid[j];
      group.runs.push(indices); group.count+=indices.length;triangleCount+=indices.length/3;
      for(const id of [mat.tex,mat.mask]) if(id&&!required.has(id)){
        const tex=textures.find(t=>t.id===id);if(tex)required.set(id,tex);
      }
      used=true;
    }
    if(!used)return;
    vertexParts.push(bounds.verts);vertexCount+=piece.n;
    for(let k=0;k<3;k++){low[k]=Math.min(low[k],bounds.min[k]);high[k]=Math.max(high[k],bounds.max[k]);}
  });
  const sizes=high.map((n,k)=>n-low[k]), full=worldMax.map((n,k)=>n-worldMin[k]);
  if(!triangleCount||!sizes.every((n,k)=>Number.isFinite(n)&&full[k]>0&&n>=Math.max(Math.min([0.8,1,2][k],full[k]*0.55),full[k]*0.45)&&n<=Math.max(full[k]*1.8,[4,5,30][k])))throw new Error('the installed exterior is incomplete');
  const result=new Float32Array(vertexCount*8);
  const center=[(low[0]+high[0])/2,low[1],(low[2]+high[2])/2];
  let offset=0;
  for(const part of vertexParts){
    for(let i=0;i<part.length;i+=8){part[i]-=center[0];part[i+1]-=center[1];part[i+2]-=center[2];}
    result.set(part,offset);offset+=part.length;
  }
  const indices=new Uint32Array(triangleCount*3), draws=[];
  let at=0;
  for(const group of groups.values()){
    const {runs,count,...mat}=group;draws.push({...mat,first:at,count});
    for(const run of runs){indices.set(run,at);at+=run.length;}
  }
  return {native:true,verts:result,indices,groups:draws,textures:required,length:sizes[2],width:sizes[0],height:sizes[1],triangleCount,excluded};
}
