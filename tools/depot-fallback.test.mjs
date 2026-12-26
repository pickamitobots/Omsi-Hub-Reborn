import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preferredSkin,nextDepotMode} from '../ui/js/company/depot3d/fallback.js';
test('native success never invokes the old model generator',async()=>{
  const model={native:true};
  const r=await preferredSkin('native',async()=>model,()=>assert.fail('classic should not run'));
  assert.deepEqual(r,{model,kind:'native'});
});
test('one broken native model automatically falls back to the original atlas',async()=>{
  const model={verts:[1,2,3]},image={};
  const r=await preferredSkin('native',async()=>{throw Error('missing paint')},async()=>({model,image}));
  assert.deepEqual(r,{model,image,kind:'classic',nativeError:'missing paint'});
});
test('classic mode never asks for native models',async()=>{
  const model={};
  assert.deepEqual(await preferredSkin('classic',()=>assert.fail('native should not run'),async()=>({model})),{model,kind:'classic'});
});
test('plain mode does not request any models',async()=>{
  assert.equal(await preferredSkin('plain',()=>assert.fail(),()=>assert.fail()),null);
});
test('both failed model loaders return an error so plain bus stays visible',async()=>{
  await assert.rejects(preferredSkin('native',async()=>{throw Error('native fail')},async()=>{throw Error('classic fail')}),/Native: native fail; classic: classic fail/);
});
test('context failure progressively falls back native, classic, plain, then plan without a loop',()=>{
  assert.equal(nextDepotMode('native'),'classic');assert.equal(nextDepotMode('classic'),'plain');assert.equal(nextDepotMode('plain'),null);
});
import {DepotRenderer} from '../ui/js/company/depot3d/renderer.js';
test('a context or GPU upload failure is reported once, and never after intentional destruction',()=>{
  const reasons=[];
  const renderer=Object.create(DepotRenderer.prototype);
  Object.assign(renderer,{ok:true,gone:false,onLost:r=>reasons.push(r)});
  renderer.fail('out of memory');renderer.fail('context lost');
  assert.deepEqual(reasons,['out of memory']);assert.equal(renderer.ok,false);
  Object.assign(renderer,{ok:true,gone:true});renderer.fail('user left page');
  assert.deepEqual(reasons,['out of memory']);
});
