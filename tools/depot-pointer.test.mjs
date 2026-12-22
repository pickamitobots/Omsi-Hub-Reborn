import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pointerPixels,rayBox} from '../ui/js/company/depot3d/pointer.js';

test('identical view coordinates at different launcher scale and screen offsets',()=>{
  for(const zoom of [0.6,0.8,1,1.25,1.5,2]){
    const r={left:223,top:142,width:1000*zoom,height:600*zoom};
    const size={w:1000,h:600};
    const point=pointerPixels(r,size,r.left+r.width*0.36,r.top+r.height*0.64);
    assert.ok(Math.abs(point[0]-360)<1e-8);
    assert.ok(Math.abs(point[1]-384)<1e-8);
  }
});

test('selects the actual building face rather than the ground behind it',()=>{
  const o=[0,10,10],d=[0,-1,-1];
  assert.equal(rayBox(o,d,[-1,0,2],[1,8,8]),2);
  assert.equal(rayBox(o,d,[-1,0,-1],[1,0.5,1]),9.5);
  assert.equal(rayBox(o,d,[2,0,2],[4,8,8]),Infinity);
});
