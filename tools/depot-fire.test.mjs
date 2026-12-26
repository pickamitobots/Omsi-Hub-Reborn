import {test} from 'node:test';
import assert from 'node:assert/strict';
import {instances, skinned, INSTANCE, SKINNED, pickBus} from '../ui/js/company/depot3d/bus.js';
import {buildScene, ghostMesh, transformGizmo} from '../ui/js/company/depot3d/scene.js';
import {palette} from '../ui/js/company/depot3d/palette.js';

globalThis.document = {documentElement:{dataset:{theme:'light'}}};
globalThis.getComputedStyle = () => ({getPropertyValue:()=> '#2277dd'});

test('fire seed travels to both depot renderers without changing their model key', () => {
    const buses=[{id:1,x:0,z:0,heading:0,len:12,height:3,fire:321},{id:2,x:4,z:0,heading:0,len:12,height:3,fire:123}];
    const plain=instances(buses,[1,1,1],{});
    assert.equal(plain.length,2*INSTANCE);
    assert.equal(plain[INSTANCE-1],321);
    assert.equal(plain[2*INSTANCE-1],123);
    const model=skinned(buses,()=> 'same-atlas',{});
    assert.deepEqual([...model.get('same-atlas')],[0,0,0,0,321,4,0,0,0,123]);
    assert.equal(model.get('same-atlas').length,2*SKINNED);
});

test('diagonal parks align vehicle headings and retain the saved texture after redraw', () => {
    const p={layout:{cell:2,cols:40,rows:30,max_cols:40,gate:{x:14,w:4},modules:[
      {id:7,area:'parking',x:2,y:2,w:24,h:10,rot:0,zone:{diagonal:true,parts:true,surface:'gravel',name:'Donors'},title:'Parking'}
    ],shapes:{parking:{w:24,h:10}}},parking:{per:12,chargers:0},in_ws:[],parked:[
      {id:1,size:'articulated',number:'103',fire:321,file:'bus.bus',paint:'Blue'}
    ],upgrades:[]};
    const s=buildScene(p,palette(),{trees:false,town:0});
    assert.equal(s.parkingSlots.length,12);
    const b=s.buses.find(b=>b.id===1);
    assert.equal(b.fire,321);
    assert.equal(b.heading,Math.PI/6);
    assert.equal(s.parkingSlots[0].heading,b.heading);
    assert.equal(s.parkingSlots[0].parts,true);
    assert.equal(pickBus(s.buses,[b.x,10,b.z],[0,-1,0]),0);
    assert.equal(buildScene(p,palette(),{trees:false,town:0}).buses[0].fire,321);
});

test('construction previews and building style variants have different 3D geometry',()=>{
    const L={cell:2,cols:40,rows:30,max_cols:40,gate:{x:14,w:4},shapes:{parking:{w:24,h:10},wash:{w:6,h:14}}};
    const pal=palette();
    const straight=ghostMesh(L,'parking',0,0,0,pal,{diagonal:false,parts:false,surface:'asphalt'});
    const diagonal=ghostMesh(L,'parking',0,0,0,pal,{diagonal:true,parts:true,surface:'gravel'});
    assert.notDeepEqual(straight.data,diagonal.data);
    const modern=ghostMesh(L,'wash',0,0,0,pal,null,{style:'modern',look:{finish:'plaster'}});
    const traditional=ghostMesh(L,'wash',0,0,0,pal,null,{style:'traditional',look:{finish:'brick'}});
    assert.notDeepEqual(modern.data,traditional.data);
    const a=transformGizmo(L,'parking',2,3,0),b=transformGizmo(L,'parking',3,3,0);
    assert.ok(a.count>0 && a.count===b.count);
    assert.notDeepEqual(a.data,b.data);
});
