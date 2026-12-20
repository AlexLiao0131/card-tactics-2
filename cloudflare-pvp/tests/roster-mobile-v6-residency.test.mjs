import test from 'node:test';
import assert from 'node:assert/strict';
import {measureMobileSceneResources,mobileIdlePhase,attachMobileRenderBudget,createMobileRenderBudget} from '../../js/graphics-profile.js';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
const wait=()=>new Promise(r=>setImmediate(r));
function obs(){const s=new Set();return {add(f){s.add(f);return f},addOnce(f){const w=()=>{s.delete(w);f()};s.add(w);return w},remove(f){s.delete(f)},fire(){for(const f of [...s])f()}}}
function sceneFixture(){let now=0,scale=1;const engine={getHardwareScalingLevel:()=>scale,setHardwareScalingLevel:v=>scale=v,onEndFrameObservable:obs(),onContextLostObservable:obs(),onContextRestoredObservable:obs()};const scene={getEngine:()=>engine,onAfterRenderObservable:obs(),onDisposeObservable:obs()};const budget=attachMobileRenderBudget(scene,{now:()=>now,doc:{hidden:false}});return {scene,budget,engine,tick(n){for(let i=0;i<n;i++){now+=50;scene.onAfterRenderObservable.fire();engine.onEndFrameObservable.fire()}}}}
function pilot(scene,mobile=true){return Object.assign(Object.create(RosterRenderPilot.prototype),{scene,enabled:true,mobileFogCache:mobile,graphicsProfile:{id:'performance'},mobileLargeMapSerial:false,pending:[],running:0,weatherModelAttaches:[],cache:new Map(),owner:{entries:new Map()}})}
test('shared geometry and internal textures counted once, visible clones counted separately',()=>{
 const geometry={},sk1={bones:Array(65)},sk2={bones:Array(65)},texture={width:256,height:128,generateMipMaps:false};const mesh=(s,visible=true)=>({geometry,skeleton:s,isVisible:visible,getTotalVertices:()=>100,subMeshes:[{},{}]});
 const scene={meshes:[mesh(sk1),mesh(sk2),mesh(sk1,false)],skeletons:[sk1,sk2],textures:[{getInternalTexture:()=>texture},{getInternalTexture:()=>texture}],getEngine:()=>({getLoadedTexturesCache:()=>[texture]})};const a=measureMobileSceneResources(scene);
 assert.equal(a.geometries,1);assert.equal(a.residentVertices,100);assert.equal(a.drawVertices,200);assert.equal(a.drawPrimitives,4);assert.equal(a.skinnedVertices,200);assert.equal(a.bones,130);assert.equal(a.textures,1);assert.equal(a.textureRGBA8Bytes,256*128*4);
});
test('RGBA equivalent accounts for mipmaps and cube faces, unknown sizes separate',()=>{
 const a=measureMobileSceneResources({textures:[{width:4,height:4,isCube:true,generateMipMaps:true},{}]});assert.equal(a.textureRGBA8Bytes,(16+4+1)*4*6);assert.equal(a.unknownTextureSizes,1);
});
test('high pressure holds a static idle phase; lower levels keep motion',()=>{
 const b=createMobileRenderBudget();assert.notEqual(mobileIdlePhase(.7,b),0);b.observe(100,5000);b.observe(100,5000);assert.notEqual(mobileIdlePhase(.7,b),0);b.observe(100,5000);b.observe(100,5000);assert.equal(mobileIdlePhase(.7,b),0);assert.equal(mobileIdlePhase(1,b),0);
});
test('completed frames collect residency without polling hidden or lost contexts',()=>{
 const f=sceneFixture();f.budget.setRosterWorkload(()=>({running:0}));f.tick(105);assert.equal(f.budget.lastResources.roster.running,0);const prev=f.budget.lastResources;f.engine.onContextLostObservable.fire();f.tick(300);assert.equal(f.budget.lastResources,prev);f.scene.onDisposeObservable.fire();
});
test('normal-size mobile map admits one import, then one attach per completed draw',async()=>{
 const f=sceneFixture(),p=pilot(f.scene);const calls=[];let release;
 const a=p.schedule(()=>{calls.push('a');return new Promise(r=>release=r)}),b=p.schedule(()=>{calls.push('b');return 'b'});await wait();assert.deepEqual(calls,[]);p.finishWeatherModelFrame();await wait();assert.deepEqual(calls,['a']);assert.equal(p.running,1);release('a');await a;await wait();assert.deepEqual(calls,['a']);
 const at=p.stageWeatherModelAttach(()=>calls.push('attach-a'));p.finishWeatherModelFrame();await at;assert.deepEqual(calls,['a','attach-a']);p.finishWeatherModelFrame();await b;await wait();assert.deepEqual(calls,['a','attach-a','b']);f.scene.onDisposeObservable.fire();
});
test('recovery holds queued imports until completed draw resumes',async()=>{
 const f=sceneFixture(),p=pilot(f.scene);let ran=false;const job=p.schedule(()=>{ran=true;return 1});p.holdingNewModelLoads=true;p.finishWeatherModelFrame();await wait();assert.equal(ran,false);p.holdingNewModelLoads=false;p.finishWeatherModelFrame();assert.equal(await job,1);f.scene.onDisposeObservable.fire();
});
test('high-quality/desktop queue keeps original two simultaneous imports',async()=>{
 const p=pilot({},false);let a,b;const x=p.schedule(()=>new Promise(r=>a=r)),y=p.schedule(()=>new Promise(r=>b=r));await wait();assert.equal(p.running,2);a(1);b(2);assert.deepEqual(await Promise.all([x,y]),[1,2]);
});
test('unused settled mobile template retired, visible and warm templates protected',async()=>{
 const f=sceneFixture(),p=pilot(f.scene);const disposed=[];const rec=(id,users,settled=true)=>({users,settled,promise:Promise.resolve({dispose(){disposed.push(id)}})});const idle=rec('idle',0),visible=rec('visible',1),warm=rec('warm',0),pending=rec('pending',0,false);p.cache=new Map([['idle',idle],['visible',visible],['warm',warm],['pending',pending]]);p.warming={rec:warm};p.prune();await wait();assert.deepEqual([...p.cache.keys()],['visible','warm','pending']);assert.deepEqual(disposed,['idle']);f.scene.onDisposeObservable.fire();
});
