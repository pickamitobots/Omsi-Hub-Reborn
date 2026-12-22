import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exteriorModel} from '../ui/js/company/depot3d/exterior.js';

// Small, deliberately asymmetric native meshes, not a reconstruction from photos.
function fixture() {
  const chunks=[],pieces=[],entries=[];
  let offset=0;
  const append=a=>{const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength);const block={off:offset,len:b.length};chunks.push(b);offset+=b.length;return block;};
  const material=(tex,opts={})=>({tex,d:[1,1,1,1],alpha:0,...opts});
  const add=(file,min,max,mat,opts={})=>{
    const v=[];
    for(let i=0;i<8;i++)v.push((i&1)?max[0]:min[0],(i&2)?max[1]:min[1],(i&4)?max[2]:min[2],0,1,0,0.125,0.75);
    const idx=new Uint16Array([0,2,1,1,2,3,4,5,6,5,7,6,0,1,4,1,5,4,2,6,3,3,6,7,0,4,2,2,4,6,1,3,5,3,7,5]);
    const piece=pieces.length;
    pieces.push({part:opts.part||0,file,n:8,verts:append(new Float32Array(v)),idx:append(idx),wide:2,groups:[{mat:0,first:0,count:idx.length}]});
    entries.push({piece,vp:opts.vp??0,blob:opts.blob||false,mats:[mat]});
  };
  add('body.o3d',[-1.2,0,-3],[1.2,3,3],material(0));
  add('window.o3d',[-1.2,1.4,-3],[1.2,2.7,3],material(1,{alpha:2,env:{k:0.6}}));
  add('Sitze.o3d',[-1,0.5,-2],[1,1.4,2],material(2));
  add('mesh_42.o3d',[-0.2,1,-1],[0.2,1.3,1],material(2));
  add('dashboard.o3d',[-1,1,2],[1,2,3],material(3),{vp:2});
  add('optional.o3d',[-1,0,-3],[1,3,3],material(3));
  add('rear_body.o3d',[-1.2,0,-2],[1.2,3,2],material(0),{part:1});
  add('mirror.o3d',[-1.4,2,2],[-1.2,2.5,2.4],material(3,{alpha:1,trans:{tex:4}}));
  add('hidden_prop.o3d',[999,1,1],[1000,1.1,1.2],material(3));
  add('below_ground.o3d',[-0.1,-3,-0.1],[0.1,-2.9,0.1],material(3));
  const head=Buffer.from(JSON.stringify({version:2,pieces,entries}));
  const pre=Buffer.alloc(8);pre.write('B3D2');pre.writeUInt32LE(head.length,4);
  return {bytes:Uint8Array.from(Buffer.concat([pre,head,...chunks])),manifest:{min:[-1.4,0,-8],max:[1.2,3,3],parts:[{offset:[0,0,0]},{offset:[0,0,-6],turned:true}],textures:[{id:'factory',name:'body.dds',ctc:'farbschema'},{id:'glass',name:'window.dds'},{id:'seat',name:'seat.dds'},{id:'detail',name:'detail.png'},{id:'mask',name:'mask.png',alpha:true}]},look:{visible:'11111011',textures:[[0,{id:'company',name:'company_repaint.dds'}]]}};
}

test('uses the installed native exterior, original UVs and chosen repaint, with no interior',()=>{
  const {manifest,look,bytes}=fixture();
  const m=exteriorModel(manifest,look,bytes);
  assert.equal(m.native,true);
  assert.equal(m.triangleCount,48);
  assert.equal(m.excluded,6);
  assert.equal(m.length,11);
  assert.equal(m.height,3);
  assert.ok(m.groups.some(g=>g.tex==='company'));
  assert.ok(m.groups.some(g=>g.tex==='glass'&&g.glass&&g.cutoff===0));
  assert.ok(m.groups.some(g=>g.tex==='detail'&&g.mask==='mask'&&g.maskAlpha&&g.cutoff>0));
  assert.ok(!m.textures.has('factory')&&!m.textures.has('seat'));
  assert.equal(m.verts[6],0.125);
  assert.equal(m.verts[7],0.75);
  assert.equal(m.indices.length,m.triangleCount*3);
  assert.ok(m.indices.every(i=>i<m.verts.length/8));
});

test('rejects missing geometry rather than calling a generated model native',()=>{
  const {manifest,look,bytes}=fixture();
  assert.throws(()=>exteriorModel(manifest,{...look,visible:'0000000000'},bytes),/incomplete/);
  assert.throws(()=>exteriorModel(manifest,look,bytes.subarray(0,7)),/B3D2/);
});
