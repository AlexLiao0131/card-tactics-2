import test from 'node:test';
import assert from 'node:assert/strict';
import {createMobileRenderBudget,quantizeIdlePhase,attachMobileRenderBudget,setSceneGraphicsProfile,getSceneMobileRenderBudget} from '../../js/graphics-profile.js';
function obs(){const s=new Set();return {add(f){s.add(f);return f},addOnce(f){const w=()=>{s.delete(w);f()};s.add(w);return w},remove(f){s.delete(f)},fire(){for(const f of [...s])f()},get size(){return s.size}}}
function fixture(){let t=0,scale=1;const scales=[];const engine={getHardwareScalingLevel:()=>scale,setHardwareScalingLevel(v){scale=v;scales.push(v)},onEndFrameObservable:obs(),onContextLostObservable:obs(),onContextRestoredObservable:obs()};const scene={getEngine:()=>engine,onAfterRenderObservable:obs(),onDisposeObservable:obs()};const doc={hidden:false,addEventListener(){},removeEventListener(){}};const tick=(n,step=50,draw=true)=>{for(let i=0;i<n;i++){t+=step;if(draw)scene.onAfterRenderObservable.fire();engine.onEndFrameObservable.fire()}};return {scene,engine,doc,tick,scales,now:()=>t}}
test('budget only degrades after two slow windows, capped at 65 percent',()=>{const b=createMobileRenderBudget();assert.equal(b.scale,.85);assert.equal(b.observe(100,5000),false);assert.equal(b.observe(100,5000),true);assert.equal(b.scale,.75);assert.equal(b.observe(100,5000),false);assert.equal(b.observe(100,5000),true);assert.equal(b.scale,.65);for(let i=0;i<6;i++)assert.equal(b.observe(50,5000),false)});
test('normal windows interrupt a slow sequence',()=>{const b=createMobileRenderBudget();b.observe(100,5000);b.observe(160,5000);assert.equal(b.observe(100,5000),false);b.resetWindow();assert.equal(b.observe(100,5000),false)});
test('completed draws drive resolution changes only at end frame',()=>{const f=fixture();const b=attachMobileRenderBudget(f.scene,f);assert.equal(f.scales[0],1/.85);assert.equal(attachMobileRenderBudget(f.scene,f),b);f.tick(205);assert.equal(b.level,1);assert.equal(f.scales.at(-1),1/.75);f.tick(205);assert.equal(b.level,2);assert.equal(f.scales.at(-1),1/.65);f.tick(205);assert.equal(f.scales.length,3)});
test('context loss, recovery hold, and inactive render frames reset pressure',()=>{const f=fixture(),b=attachMobileRenderBudget(f.scene,f);f.tick(102);f.engine.onContextLostObservable.fire();f.tick(300);assert.equal(b.level,0);f.engine.onContextRestoredObservable.fire();b.setRecoveryHeld(true);f.tick(300);assert.equal(b.level,0);b.setRecoveryHeld(false);f.tick(102);assert.equal(b.level,0);f.tick(50,50,false);f.tick(102);assert.equal(b.level,0);f.tick(102);assert.equal(b.level,1)});
test('hidden document and scene disposal prevent resizing',()=>{const f=fixture(),b=attachMobileRenderBudget(f.scene,f);f.doc.hidden=true;f.tick(300);assert.equal(b.level,0);f.doc.hidden=false;f.tick(102);f.scene.onDisposeObservable.fire();f.tick(300);assert.equal(f.scales.length,1);assert.equal(f.engine.onEndFrameObservable.size,0);assert.equal(getSceneMobileRenderBudget(f.scene),null)});
test('desktop and explicit high retain original shadows and do not install budget',()=>{for(const [nav,pref,shadow] of [[{userAgent:'Desktop'},'performance',512],[{userAgent:'iPhone'},'high',2048]]){const f=fixture();const p=setSceneGraphicsProfile(f.scene,{nav,storage:{getItem:()=>pref}});assert.equal(p.shadowSize,shadow);assert.equal(f.scales.length,0)}const f=fixture();assert.equal(setSceneGraphicsProfile(f.scene,{nav:{userAgent:'iPhone'},storage:{getItem:()=>null}}).shadowSize,256);assert.equal(f.scales.length,1);f.scene.onDisposeObservable.fire()});
test('idle pose quantization retains same sample within bucket',()=>{assert.equal(quantizeIdlePhase(.1,12),quantizeIdlePhase(.15,12));assert.notEqual(quantizeIdlePhase(.15,12),quantizeIdlePhase(.2,12));assert.equal(quantizeIdlePhase(1,12),1);assert.equal(quantizeIdlePhase(.13,0),.13)});
test('mobile performance uses 256 shadow target; desktop performance remains 512',()=>{
 const a=fixture(),b=fixture();
 const phone=setSceneGraphicsProfile(a.scene,{nav:{userAgent:'iPhone'},storage:{getItem:()=> 'performance'}});
 const desktop=setSceneGraphicsProfile(b.scene,{nav:{userAgent:'Desktop'},storage:{getItem:()=> 'performance'}});
 assert.equal(phone.shadowSize,256);assert.equal(desktop.shadowSize,512);
 assert.equal(phone.id,desktop.id);assert.equal(a.scales.length,1);assert.equal(b.scales.length,0);
});
test('roster recovery guard can be registered and prevents quality transitions',()=>{
 const f=fixture(),b=attachMobileRenderBudget(f.scene,f);let held=true;b.setRecoveryGuard(()=>held);
 f.tick(400);assert.equal(b.level,0);held=false;f.tick(205);assert.equal(b.level,1);
});

test('quality restores one level only after cooldown and four sustained headroom windows',()=>{
 const b=createMobileRenderBudget(),fast={allowRestore:true,allowSharp:true,sharpFits:true,longestGapMs:32};
 for(let i=0;i<4;i++)b.observe(100,5000);
 assert.equal(b.scale,.65);
 for(let i=0;i<8;i++)assert.equal(b.observe(300,5000,fast),false);
 assert.equal(b.observe(300,5000,fast),true);assert.equal(b.scale,.75);
 assert.equal(b.maxConcurrentLoads,1);
 for(let i=0;i<8;i++)assert.equal(b.observe(300,5000,fast),false);
 assert.equal(b.observe(300,5000,fast),true);assert.equal(b.scale,.85);
 for(let i=0;i<8;i++)assert.equal(b.observe(300,5000,fast),false);
 assert.equal(b.observe(300,5000,fast),true);assert.equal(b.scale,1);
 assert.equal(b.level,0);
 assert.equal(b.observe(100,5000,fast),false);
 assert.equal(b.observe(100,5000,fast),true);assert.equal(b.scale,.85);
});
test('recovery cannot be earned on weak margin, long frame stalls, interrupted draws, or unresolved loads',()=>{
 const b=createMobileRenderBudget(),fast={allowRestore:true,allowSharp:true,sharpFits:true,longestGapMs:32};
 b.observe(100,5000);b.observe(100,5000);
 for(let i=0;i<16;i++)assert.equal(b.observe(160,5000,fast),false);
 for(let i=0;i<5;i++)assert.equal(b.observe(300,5000,{...fast,longestGapMs:100}),false);
 for(let i=0;i<5;i++)assert.equal(b.observe(300,5000,{...fast,allowRestore:false}),false);
 for(let i=0;i<3;i++)assert.equal(b.observe(300,5000,fast),false);
 b.resetWindow();assert.equal(b.observe(300,5000,fast),false);assert.equal(b.scale,.75);
});
test('optional CSS sharp tier retreats when viewport pixel cap is exceeded',()=>{
 const b=createMobileRenderBudget(),fast={allowRestore:true,allowSharp:true,sharpFits:true,longestGapMs:32};
 for(let i=0;i<8;i++)assert.equal(b.observe(300,5000,{...fast,sharpFits:false}),false);
 for(let i=0;i<3;i++)assert.equal(b.observe(300,5000,fast),false);
 assert.equal(b.observe(300,5000,fast),true);assert.equal(b.scale,1);
 assert.equal(b.observe(300,5000,{...fast,sharpFits:false}),true);assert.equal(b.scale,.85);
});
test('real observation wiring requires stable resident metrics and a quiet roster for the CSS tier',()=>{
 const f=fixture(),canvas={clientWidth:390,clientHeight:844};f.engine.getRenderingCanvas=()=>canvas;
 const b=attachMobileRenderBudget(f.scene,f);
 let roster={pending:1,running:0,waitingAttaches:0,restDraws:0};
 b.setRosterWorkload(()=>roster);
 f.tick(2000,17);assert.equal(b.scale,.85);
 roster={...roster,pending:0};
 f.tick(886,17); // < 4 quiet completed windows
 assert.equal(b.scale,.85);
 f.tick(592,17);assert.equal(b.scale,1);
 canvas.clientWidth=900;canvas.clientHeight=700;
 f.tick(300,17);assert.equal(b.scale,.85);
 f.scene.onDisposeObservable.fire();
});

test('existing user profile selection separates spectacle and detail budgets, not rules',()=>{
 const pc=fixture(),phone=fixture(),explicit=fixture();
 const config=(x,nav,pref)=>setSceneGraphicsProfile(x.scene,{nav:{userAgent:nav},storage:{getItem:()=>pref}});
 const keys=x=>[x.detailTextureSize,x.magicParticleSystems,x.magicParticlesPerSystem,x.tsunamiSprayMax];
 assert.deepEqual(keys(config(pc,'Desktop','auto')),[512,4,24,18]);
 assert.deepEqual(keys(config(phone,'iPhone','auto')),[128,2,12,8]);
 assert.deepEqual(keys(config(explicit,'iPhone','high')),[512,4,24,18]);
 assert.equal(pc.scales.length,0);assert.equal(explicit.scales.length,0);assert.equal(phone.scales.length,1);
});
