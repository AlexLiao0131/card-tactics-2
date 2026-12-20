import test from 'node:test';
import assert from 'node:assert/strict';
import {attachRosterTextureRecovery,attachRosterLoadRecoveryBarrier,attachRosterImagePool,RosterRenderPilot} from '../../js/roster-render-pilot.js';
const nap=()=>new Promise(r=>setTimeout(r,2));
async function until(pred){for(let i=0;i<100&&!pred();i++)await nap();assert.ok(pred(),'condition did not settle');}
class Obs{
 hooks=new Set();
 add(fn){this.hooks.add(fn);return fn;}
 addOnce(fn){const cb=()=>{this.hooks.delete(cb);fn();};return this.add(cb);}
 remove(fn){this.hooks.delete(fn);}
 fire(){for(const f of [...this.hooks])f();}
}
// Model the relevant 9.40.0 contract: _rebuild() is invoked from a copy of
// the engine cache, createTexture inserts an owned proxy, _swapAndDie
// transfers its hardware and removes the proxy, and dispose releases once.
function fixture(t,n=13,version='9.40.0',mode='async'){
 const originals=[],cache=[],calls=[],dirty=[],events=[];
 let contextLost=false,serial=0;
 class Texture{
  constructor(i){Object.assign(this,{source:1,onRebuildCallback:null,isReady:true,
   _buffer:new Uint8Array([1]),url:'data:ct2-roster-image/1/'+i+'#image0',width:1024,height:1024,
   _hardwareTexture:{underlyingResource:{id:++serial}},nativeRebuilds:0,disposals:0});}
  _rebuild(){this.nativeRebuilds++;this.isReady=false;}
  dispose(){this.disposals++;const i=cache.indexOf(this);if(i>=0)cache.splice(i,1);this._hardwareTexture=null;}
  _swapAndDie(target,all){assert.equal(all,false);assert.equal(this.disposals,0);assert.ok(cache.includes(this));
   target._hardwareTexture=this._hardwareTexture;target.proxy=this;
   cache.splice(cache.indexOf(this),1);if(!cache.includes(target))cache.push(target);}
 }
 for(let i=0;i<n;i++){const texture=new Texture(i);originals.push(texture);cache.push(texture);}
 const engine={_gl:{isContextLost:()=>contextLost},onContextLostObservable:new Obs(),onContextRestoredObservable:new Obs(),
  getLoadedTexturesCache:()=>cache,
  createTexture(...args){
   const proxy=new Texture('proxy-'+calls.length);proxy.url=args[0];proxy.isReady=false;cache.push(proxy);
   const call={load:()=>{proxy.isReady=true;args[5](proxy);},err:()=>args[6]('decoder error'),proxy,url:args[0]};calls.push(call);
   if(mode==='sync')call.load();if(mode==='sync-error')call.err();return proxy;
  },wipeCaches(){}};
 const scene={onDisposeObservable:new Obs(),onBeforeRenderObservable:new Obs(),onAfterRenderObservable:new Obs(),getEngine:()=>engine,
  markAllMaterialsAsDirty:flag=>dirty.push(flag)};
 const previous=globalThis.CardTacticsDiagnostics;
 globalThis.CardTacticsDiagnostics={push:(type,data)=>events.push({type,...data})};
 t.after(()=>{scene.onDisposeObservable.fire();globalThis.CardTacticsDiagnostics=previous;});
 const recovery=attachRosterTextureRecovery(scene,version,1);
 function lose(){contextLost=true;engine.onContextLostObservable.fire();}
 function rebuild(){for(const texture of [...cache])texture._rebuild();contextLost=false;engine.onContextRestoredObservable.fire();}
 function draw(){scene.onBeforeRenderObservable.fire();scene.onAfterRenderObservable.fire();}
 return {originals,cache,calls,dirty,events,scene,engine,recovery,lose,rebuild,draw,Texture};
}
test('normal paths untouched; six active uploads maximum and native ownership preserved',async t=>{
 const f=fixture(t);assert.equal(f.calls.length,0);assert.ok(f.originals.every(x=>!Object.hasOwn(x,'_rebuild')));
 f.lose();assert.equal(f.recovery.isBusy(),true);f.rebuild();assert.equal(f.calls.length,0);
 await until(()=>f.calls.length===6);
 for(let i=0;i<13;i++){await until(()=>f.calls.length>i);f.calls[i].load();}
 await until(()=>!f.recovery.isBusy());f.draw();
 assert.equal(f.cache.length,13);assert.ok(f.originals.every((x,i)=>x.isReady&&x.proxy===f.calls[i].proxy));
 assert.ok(f.calls.every(c=>c.proxy.disposals===0));assert.deepEqual(f.dirty,[1]);
 assert.equal(f.events.find(e=>e.type==='ROSTER_TEXTURE_RECOVERY_END').completed,13);
});
test('unrelated texture formats, custom hooks and unsupported versions remain native',t=>{
 const f=fixture(t,3);f.originals[0].url='data:EnvironmentBRDFTexture0';f.originals[1].source=4;
 const hook=()=>{};f.originals[2].onRebuildCallback=hook;f.lose();f.rebuild();
 assert.ok(f.originals.every(x=>x.nativeRebuilds===1&&!Object.hasOwn(x,'_rebuild')));
 assert.equal(f.originals[2].onRebuildCallback,hook);assert.equal(f.calls.length,0);
 const g=fixture(t,2,'future');g.lose();g.rebuild();assert.equal(g.recovery,undefined);assert.ok(g.originals.every(x=>x.nativeRebuilds===1));
});
test('second context loss cancels six active and one queued job, releases old proxies and ignores late callbacks',async t=>{
 const f=fixture(t,7);f.lose();f.rebuild();await until(()=>f.calls.length===6);
 const old=[...f.calls];f.lose();assert.equal(f.cache.length,7);assert.ok(old.every(x=>x.proxy.disposals===1));
 assert.equal(f.events.find(e=>e.type==='ROSTER_TEXTURE_RECOVERY_ABORTED').canceled,7);
 f.rebuild();await until(()=>f.calls.length===12);old.forEach(c=>c.load());
 assert.ok(f.originals.every(x=>!x.isReady));assert.ok(old.every(x=>x.proxy.disposals===1));
 for(let i=6;i<13;i++){await until(()=>f.calls.length>i);f.calls[i].load();}
 await until(()=>!f.recovery.isBusy());assert.equal(f.cache.length,7);assert.ok(f.originals.every(x=>x.isReady));
 assert.ok(f.originals.every(x=>!old.some(c=>c.proxy===x.proxy)));
});
test('loss before engine rebuild restores the original method; repeated loss does not stack wrappers',t=>{
 const f=fixture(t,1),texture=f.originals[0],native=texture._rebuild;
 f.lose();const first=texture._rebuild;f.lose();assert.notEqual(texture._rebuild,first);f.rebuild();assert.equal(texture._rebuild,native);
 assert.equal(Object.hasOwn(texture,'_rebuild'),false);
});
test('scene disposal cancels all work, restores hooks, releases active proxies and unregisters observers',async t=>{
 const f=fixture(t);f.lose();f.rebuild();await until(()=>f.calls.length===6);f.scene.onDisposeObservable.fire();
 f.calls.forEach(c=>c.load());await nap();assert.equal(f.calls.length,6);assert.ok(f.calls.every(c=>c.proxy.disposals===1));
 assert.equal(f.cache.length,13);assert.equal(f.recovery.isBusy(),false);assert.equal(f.engine.onContextRestoredObservable.hooks.size,0);
 assert.equal(f.engine.onContextLostObservable.hooks.size,0);assert.equal(f.scene.onBeforeRenderObservable.hooks.size,0);
});
test('decoder error retries once and failed proxy is disposed before retry',async t=>{
 const f=fixture(t,1);f.lose();f.rebuild();await until(()=>f.calls.length===1);f.calls[0].err();
 assert.equal(f.calls[0].proxy.disposals,1);await until(()=>f.calls.length===2);f.calls[1].load();
 assert.equal(f.originals[0].isReady,true);assert.equal(f.cache.length,1);assert.equal(f.recovery.isBusy(),false);
});
test('two failures terminate the job, dispose both proxies, leave original unready, and release model gate',async t=>{
 const f=fixture(t,1),held=[];attachRosterLoadRecoveryBarrier(f.scene,x=>held.push(x),f.recovery);
 f.lose();f.rebuild();f.draw();assert.deepEqual(held,[true]);
 await until(()=>f.calls.length===1);f.calls[0].err();await until(()=>f.calls.length===2);f.calls[1].err();
 assert.equal(f.recovery.isBusy(),false);assert.equal(f.originals[0].isReady,false);assert.equal(f.cache.length,1);
 assert.ok(f.calls.every(c=>c.proxy.disposals===1));assert.deepEqual(held,[true]);f.draw();assert.deepEqual(held,[true,false]);
 assert.equal(f.events.find(e=>e.type==='ROSTER_TEXTURE_RECOVERY_END').failed,1);
});
test('lost owner while upload is active cannot be resurrected',async t=>{
 const f=fixture(t,1);f.lose();f.rebuild();await until(()=>f.calls.length===1);f.originals[0].dispose();f.calls[0].load();
 assert.equal(f.cache.length,0);assert.equal(f.calls[0].proxy.disposals,1);assert.equal(f.recovery.isBusy(),false);
});
test('synchronous createTexture success does not leak or double-dispose',async t=>{
 const f=fixture(t,2,'9.40.0','sync');f.lose();f.rebuild();await until(()=>!f.recovery.isBusy());
 assert.equal(f.cache.length,2);assert.ok(f.originals.every(x=>x.isReady));assert.ok(f.calls.every(x=>x.proxy.disposals===0));
});
test('synchronous createTexture errors clean up the returned proxy',async t=>{
 const f=fixture(t,1,'9.40.0','sync-error');f.lose();f.rebuild();await until(()=>!f.recovery.isBusy());
 assert.equal(f.calls.length,2);assert.equal(f.cache.length,1);assert.ok(f.calls.every(x=>x.proxy.disposals===1));
});
test('callback-less decoder times out without starting another decode',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=fixture(t,1);f.lose();f.rebuild();
 t.mock.timers.tick(1);assert.equal(f.calls.length,1);t.mock.timers.tick(10000);
 assert.equal(f.recovery.isBusy(),false);assert.equal(f.calls.length,1);assert.equal(f.cache.length,1);assert.equal(f.calls[0].proxy.disposals,1);
 f.calls[0].load();assert.equal(f.calls[0].proxy.disposals,1);assert.equal(f.originals[0].isReady,false);
});
test('rebind waits for both actor uploads and the lighting lookup, then runs once',async t=>{
 const f=fixture(t,1);const light=new f.Texture('BRDF');light.url='data:EnvironmentBRDFTexture0';f.cache.push(light);
 f.lose();f.rebuild();light.isReady=false;f.draw();assert.deepEqual(f.dirty,[]);
 await until(()=>f.calls.length===1);f.calls[0].load();f.draw();assert.deepEqual(f.dirty,[]);
 light.isReady=true;f.draw();f.draw();assert.deepEqual(f.dirty,[1]);
});
test('model gate remains held until texture work drains and a later completed draw',async t=>{
 const f=fixture(t,1),held=[];attachRosterLoadRecoveryBarrier(f.scene,x=>held.push(x),f.recovery);
 f.lose();f.rebuild();f.draw();assert.deepEqual(held,[true]);await until(()=>f.calls.length===1);f.calls[0].load();
 assert.deepEqual(held,[true]);f.draw();assert.deepEqual(held,[true,false]);f.draw();assert.deepEqual(held,[true,false]);
});
const makePilot=()=>Object.assign(Object.create(RosterRenderPilot.prototype),{enabled:true,mobileFogCache:true,graphicsProfile:{id:'performance'},
 pending:[],running:0,weatherModelAttaches:[],cache:new Map(),holdingNewModelLoads:false});
const tick=()=>new Promise(r=>setImmediate(r));
test('non-XL pending model attachments never publish during recovery and resume one per draw',async()=>{
 const p=makePilot(),seen=[];p.holdingNewModelLoads=true;
 const a=p.stageWeatherModelAttach(()=>seen.push('a')),b=p.stageWeatherModelAttach(()=>seen.push('b'));
 p.finishWeatherModelFrame();assert.deepEqual(seen,[]);p.holdingNewModelLoads=false;
 p.finishWeatherModelFrame();await a;assert.deepEqual(seen,['a']);p.finishWeatherModelFrame();await b;assert.deepEqual(seen,['a','b']);
 p.finishWeatherModelFrame();assert.equal(p.weatherModelCooling,false);
});
test('queued GPU job is not started when loss lands between scheduling and its microtask',async()=>{
 const p=makePilot(),seen=[];const a=p.schedule(()=>seen.push('a')),b=p.schedule(()=>seen.push('b'));p.holdingNewModelLoads=true;
 await tick();assert.deepEqual(seen,[]);assert.equal(p.running,0);assert.equal(p.pending.length,2);
 p.holdingNewModelLoads=false;p.flush();await Promise.all([a,b]);assert.deepEqual(seen,['a','b']);
});
test('mobile failed model attach retires an unused template even below cache limit',async()=>{
 const p=makePilot();let released=0;const rec={users:1,settled:true,promise:Promise.resolve({dispose(){released++;}})};
 p.cache.set('hero',rec);p.drop({rosterPilot:{id:'hero',cacheRec:rec}},false);await tick();
 assert.equal(rec.users,0);assert.equal(p.cache.size,0);assert.equal(released,1);
});
test('visible template remains leased while another unit drops',async()=>{
 const p=makePilot();let released=0;const rec={users:2,settled:true,promise:Promise.resolve({dispose(){released++;}})};
 p.cache.set('hero',rec);p.drop({rosterPilot:{id:'hero',cacheRec:rec}},false);await tick();assert.equal(rec.users,1);assert.equal(p.cache.size,1);assert.equal(released,0);
});
test('GPU upload retry waits for recovery rather than launching a second load',async()=>{
 const p=makePilot();p.holdingNewModelLoads=true;let resumed=false;const waiting=p.waitForModelRecovery().then(()=>{resumed=true;});
 await tick();assert.equal(resumed,false);p.holdingNewModelLoads=false;for(const w of p.recoveryWaiters.splice(0))w.resolve();await waiting;assert.equal(resumed,true);
});
test('scene closure rejects waiting model uploads instead of leaving a promise behind',async()=>{
 const disposed=new Obs(),p=new RosterRenderPilot({scene:{onDisposeObservable:disposed}});
 p.holdingNewModelLoads=true;const waiting=p.waitForModelRecovery();
 const rejection=assert.rejects(waiting,/Battle scene closed/);disposed.fire();await rejection;
 assert.equal(p.recoveryWaiters.length,0);assert.equal(p.closed,true);
});
test('geometry sharing failure releases the loaded container',async t=>{
 const p=makePilot();let disposed=0;const previous=globalThis.document;
 globalThis.document={createElement:()=>({}),head:{append:script=>queueMicrotask(()=>script.onload())}};
 t.after(()=>{globalThis.document=previous;});
 p.scene={};p.loadRosterAsset=async()=>({get meshes(){throw Error('geometry sharing failed');},dispose(){disposed++;}});
 const rec=p.assetRecord('test-geometry');rec.users++;
 await assert.rejects(rec.promise,/geometry sharing failed/);assert.equal(disposed,1);
});
test('canceled model owner does not begin a GLB load after the recovery barrier opens',async()=>{
 const p=makePilot();p.holdingNewModelLoads=true;p.scene={getEngine:()=>({getCaps:()=>({astc:true})})};p.compressedTexturePolicy='mobile';
 const before=globalThis.BABYLON;let uploads=0;globalThis.BABYLON={SceneLoader:{LoadAssetContainerAsync(){uploads++;return {};}}};
 try{
  let needed=true;const result=p.loadRosterAsset('magda',()=>needed);const rejection=assert.rejects(result,/No current actor/);
  await tick();needed=false;p.holdingNewModelLoads=false;for(const w of p.recoveryWaiters.splice(0))w.resolve();
  await rejection;assert.equal(uploads,0);assert.equal(p.failed512Roster,undefined);
 }finally{globalThis.BABYLON=before;}
});
test('ordinary map loader retains two concurrent jobs outside recovery',async()=>{
 const p=makePilot(),started=[],done=[];const jobs=Array.from({length:3},(_,i)=>p.schedule(()=>new Promise(r=>{started.push(i);done.push(r);} )));
 await tick();assert.deepEqual(started,[0,1]);done.splice(0).forEach(r=>r());await tick();assert.deepEqual(started,[0,1,2]);
 done.splice(0).forEach(r=>r());await Promise.all(jobs);
});
test('XL loader retains completed-frame and attachment ordering after normal failure',async()=>{
 const p=makePilot(),seen=[];p.configureMapLoadPressure(704);
 const a=p.schedule(()=>{seen.push('a');throw Error('test failure');}).catch(()=>{});
 const b=p.schedule(()=>seen.push('b')).then(()=>p.stageWeatherModelAttach(()=>seen.push('attach b')));
 const c=p.schedule(()=>seen.push('c'));await tick();assert.deepEqual(seen,[]);
 p.finishWeatherModelFrame();await a;await tick();assert.deepEqual(seen,['a']);
 p.finishWeatherModelFrame();await tick();assert.deepEqual(seen,['a','b']);
 p.finishWeatherModelFrame();await b;await tick();assert.deepEqual(seen,['a','b','attach b']);
 p.finishWeatherModelFrame();await c;assert.deepEqual(seen,['a','b','attach b','c']);
});


test('mixed ready URL textures share the same bounded queue, including external and unpooled GLB images',async t=>{
 const f=fixture(t,90);
 for(let i=0;i<f.originals.length;i++){
  const x=f.originals[i];
  if(i%3===0){x.url='https://assets.example/map-'+i+'.png';x._buffer=null;}
  else if(i%3===1){x.url='data:some-model.glb#image'+i;x._buffer=new Uint8Array([i]);x._extension='.ktx2';}
 }
 f.lose();f.rebuild();await until(()=>f.calls.length===6);
 assert.equal(f.events.find(e=>e.type==='ROSTER_TEXTURE_RECOVERY_BEGIN').scheduled,90);
 assert.equal(f.events.find(e=>e.type==='ROSTER_TEXTURE_RECOVERY_BEGIN').otherURL,60);
 assert.ok(f.originals.every(x=>x.nativeRebuilds===0));
 for(let i=0;i<90;i++){
  await until(()=>f.calls.length>i);assert.ok(f.cache.length<=96);f.calls[i].load();
 }
 await until(()=>!f.recovery.isBusy());f.draw();
 assert.equal(f.cache.length,90);assert.ok(f.originals.every(x=>x.isReady));
});
test('unpooled URL and KTX2 proxies are disposed on a repeated loss; old callbacks cannot publish',async t=>{
 const f=fixture(t,8);
 for(let i=0;i<8;i++){const x=f.originals[i];x.url=i%2?'data:raw.glb#image'+i:'/map/'+i+'.png';if(i%2===0)x._buffer=null;else x._extension='.ktx2';}
 f.lose();f.rebuild();await until(()=>f.calls.length===6);
 const first=f.calls.slice();f.lose();assert.equal(f.cache.length,8);assert.ok(first.every(x=>x.proxy.disposals===1));
 f.rebuild();await until(()=>f.calls.length===12);first.forEach(x=>x.load());assert.ok(f.originals.every(x=>!x.isReady));
 for(let i=6;i<14;i++){await until(()=>f.calls.length>i);f.calls[i].load();}
 await until(()=>!f.recovery.isBusy());assert.equal(f.cache.length,8);
});
test('unfinished and non-reproducible URL textures keep their original loading ownership',async t=>{
 const f=fixture(t,4);f.originals[0].isReady=false;
 f.originals[1].url='blob:expired';f.originals[1]._buffer=null;
 f.originals[2].url='data:unbacked#image0';f.originals[2]._buffer=null;
 f.originals[3].url='data:image/png;base64,AA==';f.originals[3]._buffer=null;
 f.lose();f.rebuild();await until(()=>f.calls.length===1);
 assert.deepEqual(f.originals.map(x=>x.nativeRebuilds),[1,1,1,0]);
 const e=f.events.find(e=>e.type==='ROSTER_TEXTURE_RECOVERY_BEGIN');assert.equal(e.pendingURL,1);assert.equal(e.unmanagedURL,2);
 f.calls[0].load();assert.equal(f.cache.length,4);
});
function imagePoolFixture(t){
 const cache=[],activation=new Obs(),loaded=new Obs(),disposed=new Obs();
 const engine={getLoadedTexturesCache:()=>cache};const scene={getEngine:()=>engine,onDisposeObservable:disposed};
 const loader={onTextureLoadedObservable:loaded,onDisposeObservable:new Obs()};
 attachRosterImagePool(scene,activation);activation.hooks.forEach(fn=>fn(loader));t.after(()=>disposed.fire());
 function texture(mime){return {getScene:()=>scene,_mimeType:mime,updateURL(url,bytes){
  this.url=url;this.bytes=bytes;this.internal=cache.find(x=>x.url===url);
  if(!this.internal){this.internal={url,isReady:true,_buffer:bytes};cache.push(this.internal);}
 },getInternalTexture(){return this.internal;}};}
 const publish=(obj,url,bytes)=>{loaded.hooks.forEach(fn=>fn(obj));obj.updateURL(url,bytes);};
 return {texture,publish,cache};
}
test('unpooled PNG GLB image retains only the exact image bytes, not its parent GLB allocation',t=>{
 const f=imagePoolFixture(t),parent=new Uint8Array(1048576),view=parent.subarray(500,516);view.set([137,80,78,71]);
 const x=f.texture('image/png');f.publish(x,'data:model.glb#image3',view);
 assert.deepEqual(x.bytes,view);assert.equal(x.bytes.buffer.byteLength,16);assert.notEqual(x.bytes.buffer,parent.buffer);
 assert.equal(x.internal._buffer,x.bytes);assert.equal(x.url,'data:model.glb#image3');
});
test('pooled KTX2 images share compact bytes and retain their exact encoded image',t=>{
 const f=imagePoolFixture(t),parent=new Uint8Array(1048576),view=parent.subarray(100,180);
 view.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
 const x=f.texture('image/ktx2'),y=f.texture('image/ktx2');
 f.publish(x,'data:first.glb#image1',view);f.publish(y,'data:second.glb#image2',new Uint8Array(view));
 assert.deepEqual(x.bytes,view);assert.equal(x.bytes.buffer.byteLength,80);assert.notEqual(x.bytes.buffer,parent.buffer);
 assert.equal(x.bytes,y.bytes);assert.equal(x.internal,y.internal);assert.equal(f.cache.length,1);
});
test('already independently owned image bytes are not copied',t=>{
 const f=imagePoolFixture(t),bytes=new Uint8Array([137,80,78,71]);const x=f.texture('image/png');
 f.publish(x,'data:model.glb#image4',bytes);assert.equal(x.bytes,bytes);
});

// Exercise the actual engine-loop contract separately from older queue-only mocks.
function gateFixture(t){
 let now=10,draws=0,busy=false,ready=true,complete=true,lossOnDraw=false,invalidateOnDraw=false;
 t.mock.method(performance,'now',()=>now);
 const held=[],events=[],cache=[],loops=[];
 const old=globalThis.CardTacticsDiagnostics;globalThis.CardTacticsDiagnostics={push:(type,detail)=>events.push({type,...detail})};
 const canvas={style:{visibility:''}},lost=new Obs(),restored=new Obs(),after=new Obs(),disposed=new Obs();
 const engine={activeRenderLoops:loops,onContextLostObservable:lost,onContextRestoredObservable:restored,_contextWasLost:false,
  _gl:{isContextLost:()=>engine._contextWasLost},getLoadedTexturesCache:()=>cache,getRenderingCanvas:()=>canvas,
  stopRenderLoop(fn){const i=loops.indexOf(fn);if(i>=0)loops.splice(i,1);},runRenderLoop(fn){if(!loops.includes(fn))loops.push(fn);}};
 const scene={getEngine:()=>engine,onAfterRenderObservable:after,onDisposeObservable:disposed,isReady:check=>{assert.equal(check,true);return ready;}};
 const original=()=>{draws++;if(complete)after.fire();if(invalidateOnDraw){invalidateOnDraw=false;ready=false;}if(lossOnDraw){lossOnDraw=false;lose();}};
 engine.runRenderLoop(original);
 const recovery={isBusy:()=>busy,prepareFrame:()=>!busy};
 const texture={source:1,isReady:true,_hardwareTexture:{underlyingResource:{}}};cache.push(texture);
 attachRosterLoadRecoveryBarrier(scene,v=>held.push(v),recovery);
 function lose(){engine._contextWasLost=true;lost.fire();}
 function restore(){restored.fire();engine._contextWasLost=false;}
 function tick(){now+=101;if(!engine._contextWasLost)for(const cb of [...loops])cb();}
 t.after(()=>{disposed.fire();globalThis.CardTacticsDiagnostics=old;});
 return {engine,canvas,cache,texture,held,events,loops,original,lose,restore,tick,
  get draws(){return draws;},set busy(v){busy=v;},set ready(v){ready=v;},set complete(v){complete=v;},set lossOnDraw(v){lossOnDraw=v;},set invalidateOnDraw(v){invalidateOnDraw=v;},dispose:()=>disposed.fire()};
}
test('full draw gate holds original battle callback while queue, resident texture or shader is unready',t=>{
 const f=gateFixture(t);f.tick();assert.equal(f.draws,1);f.lose();assert.equal(f.canvas.style.visibility,'hidden');
 assert.equal(f.loops.length,1);assert.notEqual(f.loops[0],f.original);f.restore();
 f.busy=true;f.tick();assert.equal(f.draws,1);f.busy=false;f.texture.isReady=false;f.tick();assert.equal(f.draws,1);
 f.texture.isReady=true;f.texture._hardwareTexture.underlyingResource=null;f.tick();assert.equal(f.draws,1);
 f.texture._hardwareTexture.underlyingResource={};f.ready=false;f.tick();assert.equal(f.draws,1);
 f.ready=true;f.tick();assert.equal(f.draws,2);assert.deepEqual(f.held,[true,false]);assert.equal(f.canvas.style.visibility,'');
 f.tick();assert.equal(f.draws,3);assert.equal(f.loops.length,1);
});
test('an inactive battle callback that returns without a draw cannot release the gate',t=>{
 const f=gateFixture(t);f.lose();f.restore();f.complete=false;f.tick();assert.deepEqual(f.held,[true]);
 f.complete=true;f.tick();assert.deepEqual(f.held,[true,false]);
});
test('a repeated context loss during a completed frame never exposes that frame',t=>{
 const f=gateFixture(t);f.lose();f.restore();f.lossOnDraw=true;f.tick();assert.deepEqual(f.held,[true,true]);
 assert.equal(f.canvas.style.visibility,'hidden');assert.equal(f.loops.length,1);f.restore();f.tick();assert.deepEqual(f.held,[true,true,false]);
});
test('a not-ready original remains required across repeated losses; retired texture does not strand recovery',t=>{
 const f=gateFixture(t);f.lose();f.texture.isReady=false;f.restore();f.tick();f.lose();f.restore();f.tick();assert.equal(f.draws,0);
 f.cache.splice(0);f.tick();assert.equal(f.draws,1);assert.deepEqual(f.held,[true,true,false]);
});
test('stalled recovery reports the reason without forcing an unsafe draw; disposal removes the guard',t=>{
 const f=gateFixture(t);f.lose();f.restore();f.ready=false;for(let i=0;i<102;i++)f.tick();
 assert.equal(f.draws,0);assert.equal(f.events.filter(e=>e.type==='WEBGL_DRAW_GATE_STALLED').length,1);
 f.dispose();assert.equal(f.loops.length,0);assert.equal(f.canvas.style.visibility,'');
});
test('the material rebind can complete before the scene draw without waiting on onBeforeRender',async t=>{
 const f=fixture(t,1);f.lose();f.rebuild();await until(()=>f.calls.length===1);
 assert.equal(f.recovery.prepareFrame(),false);f.calls[0].load();assert.equal(f.recovery.prepareFrame(),true);
 assert.deepEqual(f.dirty,[1]);assert.equal(f.recovery.prepareFrame(),true);f.draw();assert.deepEqual(f.dirty,[1]);
});

test('a new snapshot invalidating readiness on the recovery frame is not exposed',t=>{
 const f=gateFixture(t);f.lose();f.restore();f.invalidateOnDraw=true;f.tick();
 assert.equal(f.draws,1);assert.deepEqual(f.held,[true]);assert.equal(f.canvas.style.visibility,'hidden');
 f.ready=true;f.tick();assert.deepEqual(f.held,[true,false]);assert.equal(f.canvas.style.visibility,'');
});
