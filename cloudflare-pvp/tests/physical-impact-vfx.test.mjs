import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {VfxDatabase} from '../../js/vfx-database.js';
import {PhysicalImpactVfx} from '../../js/physical-impact-vfx.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');

function mockBabylon(){
  class Vec{
    constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
    copyFrom(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;}
    subtract(v){return new Vec(this.x-v.x,this.y-v.y,this.z-v.z);}
    set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}
    static Lerp(a,b,t){return new Vec(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t);}
  }
  class Node{
    constructor(name){this.name=name;this.position=new Vec();this.rotation=new Vec();this.scaling={value:1,setAll(v){this.value=v}};this.visibility=1;this.disposed=false;this.metadata={};}
    dispose(){this.disposed=true;}
  }
  class Material{constructor(name){this.name=name;}dispose(){} }
  const create=name=>(n)=>new Node(n||name);
  return {Vector3:Vec,Color3:class{constructor(r,g,b){Object.assign(this,{r,g,b});}},TransformNode:Node,
    StandardMaterial:Material,Engine:{ALPHA_ADD:1},MeshBuilder:{CreateTorus:create('torus'),CreateSphere:create('sphere'),CreateBox:create('box'),CreateTube:create('tube'),CreateCylinder:create('cylinder')}};
}

function fixture(){
  globalThis.BABYLON=mockBabylon();
  let time=8000;
  const orig=globalThis.performance;
  globalThis.performance={now:()=>time};
  const callbacks=[];
  const scene={activeCamera:{targetScreenOffset:{x:1,y:2}},
    onDisposeObservable:{addOnce:()=>{}},
    onAfterRenderObservable:{addOnce(fn){callbacks.push(fn)}}};
  const units={entries:new Map([['magda',{kind:'FIGURE'}]]),activeAnimations:new Map(),animationQueues:new Map()};
  const effect=new PhysicalImpactVfx(scene,{units});
  const snapshot={map:{id:'test-battle',tiles:[{x:2,y:2,elevation:1},{x:3,y:2,elevation:1}]},round:4,
    units:[{id:'magda',characterId:'magda',alive:true,x:2,y:2,z:1}]};
  let serial=200;
  const action=skillId=>({type:'UNIT_ANIMATION',sequence:++serial,skillId,unitId:'magda',
    state:skillId==='magda_leap_quake'?'CAST':'ATTACK',x:2,y:2,targetX:3,targetY:2,
    targetKind:skillId==='magda_leap_quake'?'MAP':'UNIT'});
  return {effect,scene,units,snapshot,action,callbacks,
    advance(t){time=t;effect.updateFrame(time);},
    restore(){effect.dispose();globalThis.performance=orig;}};
}

test('all four official skills route through one reusable physical impact module',()=>{
  const expected={magda_rage_slash:'RAGE_SLASH',magda_leap_quake:'QUAKE',
    magda_breaking_cleave:'CLEAVE',magda_execution:'EXECUTION'};
  for(const [skill,role] of Object.entries(expected)){
    assert.equal(VfxDatabase.roleFor('physical-impact',skill),role);
    assert.deepEqual(VfxDatabase.routeSkill(skill),['physical-impact']);
  }
  const manager=fs.readFileSync(path.join(root,'js/vfx-manager.js'),'utf8');
  assert.match(manager,/import\s*\{PhysicalImpactVfx\}\s*from\s*['"]\.\/physical-impact-vfx\.js['"]/);
  assert.match(manager,/'physical-impact':\(scene,ctx\)=>new PhysicalImpactVfx\(scene,\{units:ctx\.units,particlePool:ctx\.particlePool\}\)/);
  assert.equal((manager.match(/new SharedMagicParticlePool\(/g)||[]).length,1,'one scene-owned source particle pool');
});

test('quake cannot spawn in midair: it awaits the real CAST after LEAP',()=>{
  const f=fixture();
  try{
    const event=f.action('magda_leap_quake');
    f.units.activeAnimations.set('magda',{event:{type:'UNIT_ANIMATION',sequence:event.sequence-1,kind:'LEAP',state:'WALK'}});
    f.units.animationQueues.set('magda',[event]);
    f.effect.sync(f.snapshot,[event]);
    f.advance(8100);
    assert.equal(f.effect.active.length,0,'no premature earthquake before landing');
    assert.equal(f.effect.pending.size,1);
    f.units.activeAnimations.set('magda',{event});f.units.animationQueues.delete('magda');
    f.advance(8200);
    assert.equal(f.effect.pending.size,0);
    assert.equal(f.effect.active.length,1);
    assert.equal(f.effect.active[0].role,'QUAKE');
    assert.equal(f.effect.active[0].cracks.length,9);
    assert.equal(f.effect.active[0].rocks.length,8);
    assert.equal(f.effect.active[0].dust.length,6);
    assert.equal(f.effect.active[0].root.position.y,.8+.055,'terrain elevation follows official map');
    f.advance(8250);
    assert(f.callbacks.length>0,'quaking camera uses the existing frame callback');
    for(const cb of f.callbacks.splice(0))cb();
    assert.equal(f.scene.activeCamera.targetScreenOffset.x,1,'camera pan restored after render');
    assert.equal(f.scene.activeCamera.targetScreenOffset.y,2,'camera pan restored after render');
    f.advance(9500);
    assert.equal(f.effect.active.length,0,'all short-lived VFX disposed after lifetime');
  }finally{f.restore()}
});

test('rage, cleave and execution create different render-only blade behaviors',()=>{
  const f=fixture();
  try{
    for(const id of ['magda_rage_slash','magda_breaking_cleave','magda_execution']){
      const e=f.action(id);f.units.activeAnimations.set('magda',{event:e});
      f.effect.sync(f.snapshot,[e]);f.advance(8050);
      assert(f.effect.active.some(fx=>fx.event.skillId===id));
    }
    const roles=f.effect.active.map(fx=>fx.role);
    assert.deepEqual(roles,['RAGE_SLASH','CLEAVE','EXECUTION']);
    const [rage,cleave,execution]=f.effect.active;
    assert(rage.charge,'rage slash glow');
    assert(cleave.impact,'heavy cleave impact');
    assert(execution.bursts.length>cleave.bursts.length,'execution larger but not another damage roll');
  }finally{f.restore()}
});

test('the same presented event is idempotent and map changes clear stale effects',()=>{
  const f=fixture();
  try{
    const e=f.action('magda_leap_quake');
    f.units.activeAnimations.set('magda',{event:e});
    f.effect.sync(f.snapshot,[e]);f.advance(8000);
    f.effect.sync(f.snapshot,[e]);f.advance(8001);
    assert.equal(f.effect.active.length,1);
    f.effect.sync({...f.snapshot,map:{...f.snapshot.map,id:'another-map'}},[]);
    assert.equal(f.effect.active.length,0);
    assert.equal(f.effect.pending.size,0);
  }finally{f.restore()}
});

test('camera sync replacement is never undone as if it were the old quake jitter',()=>{
  const f=fixture();
  try{
    const e=f.action('magda_leap_quake');
    f.units.activeAnimations.set('magda',{event:e});f.effect.sync(f.snapshot,[e]);
    f.advance(8000);f.advance(8070);
    assert(f.callbacks.length>0);
    f.scene.activeCamera.targetScreenOffset.x=42;
    f.scene.activeCamera.targetScreenOffset.y=31;
    for(const cb of f.callbacks.splice(0))cb();
    assert.equal(f.scene.activeCamera.targetScreenOffset.x,42);
    assert.equal(f.scene.activeCamera.targetScreenOffset.y,31);
  }finally{f.restore()}
});

test('boss footfalls and landings share one reversible camera vibration, not takeoff',async()=>{
  const {vfxRoutesForEvent}=await import('../../js/vfx-manager.js');
  const f=fixture();
  try{
    const event={type:'UNIT_ANIMATION',state:'WALK',kind:'BOSS_HEAVY_STEP',sequence:333,
      unitId:'magda',x:2,y:2,path:[{x:2,y:2,z:1},{x:3,y:2,z:1}]};
    assert.deepEqual(vfxRoutesForEvent(event),['physical-impact']);
    assert.deepEqual(vfxRoutesForEvent({...event,kind:'BOSS_TAKEOFF'}),[]);
    assert.deepEqual(vfxRoutesForEvent({...event,kind:'BOSS_LAND'}),['physical-impact']);
    f.effect.sync(f.snapshot,[event]);
    f.advance(8010);
    assert.equal(f.effect.active.length,0);
    f.units.activeAnimations.set('magda',{event});
    f.advance(8020);
    assert.equal(f.effect.active[0].role,'HEAVY_STEP');
    f.advance(8140);
    assert.notDeepEqual(f.scene.activeCamera.targetScreenOffset,{x:1,y:2});
    for(const callback of f.callbacks.splice(0))callback();
    assert.deepEqual(f.scene.activeCamera.targetScreenOffset,{x:1,y:2});
  }finally{f.restore();}
});

test('cancelled impact queues and departed actors release snapshots without losing late receipts',()=>{
  const f=fixture();
  try{
    const events=Array.from({length:24},()=>f.action('magda_leap_quake'));
    f.units.animationQueues.set('magda',events);
    for(const event of events)f.effect.sync({...f.snapshot},[event]);
    f.advance(8001);
    assert.equal(f.effect.pending.size,24);
    f.units.animationQueues.clear();
    f.advance(8002);
    assert.equal(f.effect.pending.size,0);
    const late=f.action('magda_execution');
    f.effect.sync(f.snapshot,[late]);f.advance(8003);
    assert.equal(f.effect.pending.size,1);
    f.units.entries.clear();f.advance(8004);
    assert.equal(f.effect.pending.size,0);
    assert.equal(f.effect.active.length,0);
  }finally{f.restore()}
});

test('skipped draws share one shake observer and map reset detaches it',()=>{
  const f=fixture();
  const live=new Set();
  f.scene.onAfterRenderObservable={
    addOnce(fn){live.add(fn);return fn;},
    remove(fn){live.delete(fn);}
  };
  try{
    const event=f.action('magda_leap_quake');
    f.units.activeAnimations.set('magda',{event});
    f.effect.sync(f.snapshot,[event]);f.advance(8000);
    for(let i=0;i<20;i++)f.advance(8240+i*4);
    assert.equal(live.size,1);
    for(const fn of live){live.delete(fn);fn();}
    assert.deepEqual(f.scene.activeCamera.targetScreenOffset,{x:1,y:2});
    f.advance(8330);assert.equal(live.size,1);
    f.effect.sync({...f.snapshot,round:1},[]);
    assert.equal(live.size,0);
    assert.deepEqual(f.scene.activeCamera.targetScreenOffset,{x:1,y:2});
  }finally{f.restore()}
});

test('receipt before first model and queue survives delayed publication and plays once',async()=>{
  const {UnitRenderer}=await import('../../js/unit-renderer.js');
  const f=fixture();
  try{
    const renderer=Object.assign(Object.create(UnitRenderer.prototype),f.units);
    const ids=new Set(['magda']);
    const e=f.action('magda_leap_quake');
    renderer.entries.clear();
    f.effect.sync(f.snapshot,[e]);f.advance(8100);
    assert.equal(f.effect.pending.size,1);
    renderer.entries.set('magda',{rosterPilot:{status:'loading'}});
    f.advance(8500);
    renderer.enqueueEvents([e],ids,ids);
    f.advance(22000); // grace expires, but the real queue still owns the receipt
    assert.equal(f.effect.pending.size,1);
    assert.equal(f.effect.active.length,0);
    renderer.entries.clear(); // temporary model replacement with queue intact
    f.advance(22005);
    assert.equal(f.effect.pending.size,1);
    renderer.entries.set('magda',{rosterPilot:{status:'loaded'}});
    renderer.startNext('magda',22010);
    f.advance(22010);f.advance(22011);
    assert.equal(f.effect.pending.size,0);
    assert.equal(f.effect.active.length,1);
    assert.equal(f.effect.active[0].started,22010);
  }finally{f.restore()}
});

test('concealment retires a withdrawn action and reveal does not replay it',async()=>{
  const {UnitRenderer}=await import('../../js/unit-renderer.js');
  const f=fixture();
  try{
    const renderer=Object.assign(Object.create(UnitRenderer.prototype),f.units);
    const ids=new Set(['magda']);
    const e=f.action('magda_leap_quake');
    renderer.enqueueEvents([e],ids,ids);
    f.effect.sync(f.snapshot,[e]);f.advance(8100);
    renderer.entries.clear();renderer.animationQueues.clear();
    f.effect.sync({...f.snapshot,units:[]},[]);f.advance(8200);
    assert.equal(f.effect.pending.size,0);
    renderer.entries.set('magda',{kind:'FIGURE'});
    renderer.enqueueEvents([e],ids,new Set());
    f.effect.sync(f.snapshot,[e]);f.advance(8300);
    assert.equal(renderer.startNext('magda',8300),null);
    assert.equal(f.effect.active.length,0);
  }finally{f.restore()}
});

test('unmatched early receipts still expire, including boss landings',()=>{
  const f=fixture();
  try{
    f.units.entries.clear();
    const e={...f.action('magda_leap_quake'),state:'WALK',kind:'BOSS_LAND',path:[{x:2,y:2}]};
    f.effect.sync(f.snapshot,[e]);f.advance(9000);
    assert.equal(f.effect.pending.size,1);
    f.advance(20001);
    assert.equal(f.effect.pending.size,0);
    assert.equal(f.effect.active.length,0);
  }finally{f.restore()}
});
