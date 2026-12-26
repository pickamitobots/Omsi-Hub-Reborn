import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reduceExterior} from '../ui/js/company/depot3d/reduce.js';

test('reduces indexed source geometry and retains source positions, UVs and material',()=>{
  const verts=[],indices=[],n=100;
  for(let z=0;z<=n;z++)for(let x=0;x<=n;x++)verts.push(x/n*2,3,z/n*4,0,1,0,x/n,z/n);
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const a=z*(n+1)+x;indices.push(a,a+1,a+n+1,a+1,a+n+2,a+n+1);
  }
  const original={native:true,verts:new Float32Array(verts),indices:new Uint32Array(indices),groups:[{first:0,count:indices.length,tex:'company',mask:'glass'}],textures:new Map([['company',{id:'company'}],['glass',{id:'glass'}]]),triangleCount:indices.length/3,length:4,width:2,height:3};
  const reduced=reduceExterior(original,4000);
  assert.ok(reduced.triangleCount<original.triangleCount);
  assert.ok(reduced.triangleCount>0);
  assert.deepEqual(reduced.groups.map(x=>[x.tex,x.mask]),[['company','glass']]);
  assert.deepEqual([...reduced.textures.keys()],['company','glass']);
  assert.equal(reduced.indices.length,reduced.triangleCount*3);
  assert.ok(reduced.indices.every(i=>i<reduced.verts.length/8));
  const rows=new Set();for(let i=0;i<original.verts.length;i+=8)rows.add([...original.verts.slice(i,i+8)].join(','));
  for(let i=0;i<reduced.verts.length;i+=8)assert.ok(rows.has([...reduced.verts.slice(i,i+8)].join(',')));
  assert.equal(reduced.length,original.length);
});
