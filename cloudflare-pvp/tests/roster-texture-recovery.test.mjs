
import test from 'node:test';
import assert from 'node:assert/strict';
import {attachRosterTextureRecovery} from '../../js/roster-render-pilot.js';
const nap=()=>new Promise(r=>setTimeout(r,10));
class Obs{
 hooks=new Set();
 add(fn){this.hooks.add(fn);return fn;}
 addOnce(fn){const cb=()=>{this.hooks.delete(cb);fn();};return this.add(cb);}
 remove(fn){this.hooks.delete(fn);}
 fire(){for(const f of [...this.hooks])f();}
}
function fixture(n=13,version='9.40.0'){
 const textures=Array.from({length:n},(_,i)=>({source:1, onRebuildCallback:null,isReady:true,_buffer:new Uint8Array([1]),url:'data:ct2-roster-image/1/'+i+'#image0',width:1024,height:1024}));
 const calls=[],engine={
  onContextLostObservable:new Obs(),onContextRestoredObservable:new Obs(), getLoadedTexturesCache:()=>textures,
  createTexture(...args){const proxy={disposed:false,dispose(){this.disposed=true;}};calls.push({load:args[5],err:args[6],proxy,url:args[0]});return proxy;}
 };
 const dirty=[];const scene={onDisposeObservable:new Obs(),onBeforeRenderObservable:new Obs(),getEngine:()=>engine,markAllMaterialsAsDirty:flag=>dirty.push(flag)};
 attachRosterTextureRecovery(scene,version,1);
 function rebuild(){
  const requests=textures.map(t=>{
   if(!t.onRebuildCallback)return null;
   const x=t.onRebuildCallback(t);t.isReady=false;
   x.proxy.then(result=>{t.isReady=x.isReady;t.proxy=result;});
   return x;
  });
  engine.onContextRestoredObservable.fire();
  return requests;
 }
 return {textures,calls,engine,scene,rebuild,dirty};
}
test('warm paths untouched, backs six at a time, and resolves original wrappers',async()=>{
 const f=fixture();assert.equal(f.calls.length,0);
 assert.ok(f.textures.every(t=>t.onRebuildCallback===null));
 f.engine.onContextLostObservable.fire();const actions=f.rebuild();
 assert.equal(f.calls.length,6);
 for(let i=0;i<13;i++){
  if(!f.calls[i])await nap();
  f.calls[i].load(f.calls[i].proxy);
 }
 await Promise.all(actions.map(x=>x.proxy));
 assert.equal(f.calls.length,13);
 assert.ok(f.textures.every((t,i)=>t.isReady&&t.proxy===f.calls[i].proxy));
});
test('ignores unrelated formats and hooks and unsupported engine versions',()=>{
 const f=fixture(3);
 f.textures[0].url='https://other.example/map.png';
 f.textures[1].source=4;
 const hook=()=>{};f.textures[2].onRebuildCallback=hook;
 f.engine.onContextLostObservable.fire();
 assert.deepEqual(f.textures.map(x=>x.onRebuildCallback),[null,null,hook]);
 const g=fixture(2,'future');g.engine.onContextLostObservable.fire();
 assert.ok(g.textures.every(t=>t.onRebuildCallback===null));
});
test('second loss never lets stale hardware swap into the new generation',async()=>{
 const f=fixture(1);
 f.engine.onContextLostObservable.fire();f.rebuild();
 const old=f.calls[0];
 f.engine.onContextLostObservable.fire();f.rebuild();
 old.load(old.proxy);await nap();
 assert.equal(old.proxy.disposed,true);assert.equal(f.textures[0].isReady,false);
 f.calls[1].load(f.calls[1].proxy);await nap();
 assert.equal(f.textures[0].proxy,f.calls[1].proxy);
});
test('scene disposal cancels pending work and disposes late hardware',async()=>{
 const f=fixture();
 f.engine.onContextLostObservable.fire();f.rebuild();f.scene.onDisposeObservable.fire();
 for(const call of f.calls)call.load(call.proxy);
 await nap();
 assert.equal(f.calls.length,6);assert.ok(f.calls.every(c=>c.proxy.disposed));
 assert.equal(f.engine.onContextRestoredObservable.hooks.size,0);
});
test('transient decoder error retries exactly once before unblocking queue',async()=>{
 const f=fixture(1);f.engine.onContextLostObservable.fire();f.rebuild();
 f.calls[0].err('transient');await nap();
 assert.equal(f.calls.length,2);f.calls[1].load(f.calls[1].proxy);await nap();
 assert.equal(f.textures[0].isReady,true);
});


test('rebind waits for both actor uploads and the lighting lookup, then runs once',async()=>{
 const f=fixture(1);
 const light={source:1,isReady:true,onRebuildCallback:null,url:'data:EnvironmentBRDFTexture0',_hardwareTexture:{underlyingResource:{}}};
 f.textures.push(light);
 f.engine.onContextLostObservable.fire();f.rebuild();light.isReady=false;
 f.scene.onBeforeRenderObservable.fire();
 assert.deepEqual(f.dirty,[]);
 f.calls[0].load(f.calls[0].proxy);await nap();
 f.scene.onBeforeRenderObservable.fire();assert.deepEqual(f.dirty,[]);
 light.isReady=true;f.scene.onBeforeRenderObservable.fire();f.scene.onBeforeRenderObservable.fire();
 assert.deepEqual(f.dirty,[1]);
});
