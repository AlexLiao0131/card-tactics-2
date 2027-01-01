import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../../js/',import.meta.url);
class Vec{
  constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
  copyFrom(v){if(!v)throw new Error('missing vector');this.x=v.x;this.y=v.y;this.z=v.z;return this;}
  set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}
  setAll(x){return this.set(x,x,x)}
  clone(){return new Vec(this.x,this.y,this.z)}
  add(v){return new Vec(this.x+v.x,this.y+v.y,this.z+v.z)}
  subtract(v){return new Vec(this.x-v.x,this.y-v.y,this.z-v.z)}
  subtractInPlace(v){this.x-=v.x;this.y-=v.y;this.z-=v.z;return this}
  scale(n){return new Vec(this.x*n,this.y*n,this.z*n)}
  length(){return Math.hypot(this.x,this.y,this.z)}
  lookAt(){return this}
  static Lerp(a,b,t){return a.add(b.subtract(a).scale(t))}
  static Distance(a,b){return a.subtract(b).length()}
}
class Node{
  constructor(name){this.name=name;this.position=new Vec();this.rotation=new Vec();this.scaling=new Vec(1,1,1);this.visibility=1;this.parent=null;this.children=[];this.enabled=true;this.disposed=false;}
  setEnabled(x){this.enabled=x}
  dispose(){this.disposed=true;for(const c of this.children)c.dispose?.()}
  lookAt(){}
  getChildMeshes(){return this.children}
}
class Mat{constructor(name){this.name=name;this.disposed=false;this.alpha=1;}dispose(){this.disposed=true}}
class Color{constructor(r,g,b){Object.assign(this,{r,g,b})}}
const builder={};for(const name of ['CreateBox','CreateSphere','CreateTorus','CreateTube','CreateCylinder','CreatePlane','CreateLines'])builder[name]=(id)=>new Node(id);
globalThis.BABYLON={TransformNode:Node,MeshBuilder:builder,StandardMaterial:Mat,Color3:Color,Vector3:Vec,Engine:{ALPHA_ADD:1}};
const {VfxDatabase}=await import(new URL('vfx-database.js',root));
const {SkillDatabase}=await import(new URL('skill-database.js',root));
const {HolyRitualVfx}=await import(new URL('holy-ritual-vfx.js',root));
const {AquaticMagicVfx}=await import(new URL('aquatic-magic-vfx.js',root));
const {BladeStealthVfx}=await import(new URL('blade-stealth-vfx.js',root));
const {BloodRitualVfx}=await import(new URL('blood-ritual-vfx.js',root));
const {VfxManager,vfxRoutesForEvent}=await import(new URL('vfx-manager.js',root));
const {setSceneGraphicsProfile}=await import(new URL('graphics-profile.js',root));
const scene=(quality='performance')=>{const s={onDisposeObservable:{addOnce(){}},materials:[],meshes:[]};setSceneGraphicsProfile(s,{nav:{userAgent:'Desktop'},storage:{getItem:()=>quality}});return s;};
const actor=(id='caster')=>({id,x:2,y:2,z:0,renderZ:0,alive:true,friendlyToViewer:true,stealthed:false,effects:[],characterId:id});
const target=(id='target')=>({...actor(id),x:4,y:2,friendlyToViewer:false});
const tile=(x,y)=>({x,y,elevation:0,terrain:'PLAIN',waterDepth:0});
const snapshot=(round=5,others=[])=>({map:{id:'arena',tiles:Array.from({length:25},(_,i)=>tile(i%5,Math.floor(i/5)))},round,revision:round,units:[actor(),target(),...others],presentation:{}});
const event=(skillId,sequence=1,extra={})=>({type:'UNIT_ANIMATION',skillId,sequence,unitId:'caster',targetId:'target',targetKind:'UNIT',x:2,y:2,targetX:4,targetY:2,...extra});
const behaviors=[['holy-ritual',HolyRitualVfx],['aquatic-magic',AquaticMagicVfx],['blade-stealth',BladeStealthVfx]];

test('all mapped hero and shared aquatic skills are routed by reusable behavior recipes',()=>{
 const ids=behaviors.flatMap(([name])=>VfxDatabase.skillIds(name));
 assert.equal(new Set(ids).size,ids.length,'each skill has one recipe owner');
 assert.ok(ids.includes("avreshi_whirlpool"));assert.ok(ids.includes("avreshi_press"));
 for(const id of ids){assert.ok(SkillDatabase.get(id),`canonical skill exists ${id}`);assert.equal(vfxRoutesForEvent(event(id))[0],behaviors.find(([module])=>VfxDatabase.skillIds(module).includes(id))[0]);}
});
test('existing Verdict, holy rain, fire burst, smoke, waves and whirlpool keep their original render owners',()=>{
 assert.deepEqual(VfxDatabase.routeSkill('templar_verdict'),['holy-blade']);
 assert.deepEqual(VfxDatabase.routeSkill('angel_holy_arrow_rain'),['holy-volley']);
 assert.equal(VfxDatabase.hasEvent('aquatic-magic','TSUNAMI_WAVE'),false);
 assert.equal(VfxDatabase.hasEvent('blade-stealth','SMOKE'),false);
 assert.ok(!VfxDatabase.routeSkill('nereia_tsunami').includes('holy-blade'));
});
for(const [name,Klass] of behaviors){
 const roles=VfxDatabase.skillIds(name);
 test(`${name}: every mapped skill creates scene objects without game-state mutations`,()=>{
  const fx=new Klass(scene());const world=snapshot();const before=JSON.stringify(world);
  for(let i=0;i<roles.length;i++){
   const s=roles[i];const opts=s==='saint_sanctuary'?{sanctuaryMode:'HEALING',targetKind:'MAP'}:s==='nereia_tsunami'||s==='nereia_whirlpool'?{targetKind:'MAP'}:{};
   fx.sync(world,[event(s,i+1,opts)]);
   assert.ok(fx.active.length,`${s} has an animation`);
   fx.updateFrame(performance.now()+140);
  }
  assert.equal(JSON.stringify(world),before,'visual component did not modify snapshot');
  fx.dispose();assert.equal(fx.active.length,0);
 });
 test(`${name}: invisible caster or hidden target does not spawn an animation`,()=>{
  const fx=new Klass(scene()),original=roles[0],world=snapshot();
  world.units.shift();fx.sync(world,[event(original,1)]);assert.equal(fx.active.length,0);
  world.units.unshift(actor());world.units=world.units.filter(u=>u.id!=='target');
  fx.sync(world,[event(original,2)]);assert.equal(fx.active.length,0);
  fx.dispose();
 });
 test(`${name}: repeated event sequence and map reset are idempotent`,()=>{
  const fx=new Klass(scene()),role=roles[0],e=event(role,42),world=snapshot();
  fx.sync(world,[e]);const count=fx.active.length;
  fx.sync(world,[e]);assert.equal(fx.active.length,count);
  const newMap={...world,map:{...world.map,id:'other-map'},round:1};
  fx.sync(newMap,[]);assert.equal(fx.active.length,0);
  fx.dispose();
 });
}
test('saint sanctuary anchors persist for exactly official duration rounds, distinguish modes',()=>{
 const fx=new HolyRitualVfx(scene());const s=snapshot(7);
 fx.sync(s,[event('saint_sanctuary',71,{sanctuaryMode:'HEALING',targetKind:'MAP',targetId:null})]);
 assert.equal(fx.fields.size,1);
 assert.equal([...fx.fields.values()][0].mode,'HEALING');
 const expires=[...fx.fields.values()][0].expiresRound;
 assert.equal(expires,7+SkillDatabase.get('saint_sanctuary').sanctuary.duration);
 fx.sync(snapshot(expires-1),[]);assert.equal(fx.fields.size,1);
 fx.sync(snapshot(expires),[]);assert.equal(fx.fields.size,0);
 fx.sync(snapshot(expires),[event('saint_sanctuary',72,{sanctuaryMode:'PUNISHMENT',targetKind:'MAP',targetId:null})]);
 assert.equal([...fx.fields.values()][0].mode,'PUNISHMENT');fx.dispose();
});
test('holy wards, blessings, grace and HP link follow actual projected effect IDs',()=>{
 const fx=new HolyRitualVfx(scene());const world=snapshot();
 world.units[0].effects=['HOLY_SHIELD','GRACE','ROYAL_BLESSING','TEMPLAR_HP_LINK','SAINT_OVERHEAL_SHIELD'].map(id=>({id,type:id==='SAINT_OVERHEAL_SHIELD'?'SHIELD':'BUFF'}));
 fx.sync(world,[]);assert.equal(fx.auras.size,5);
 world.units[0].effects=[];fx.sync(world,[]);assert.equal(fx.auras.size,0);
 fx.dispose();
});
test('water shield only appears for official shield state, not for standing in water',()=>{
 const fx=new AquaticMagicVfx(scene());const world=snapshot();
 world.map.tiles[12].waterDepth=3;fx.sync(world,[]);assert.equal(fx.auras.size,0);
 world.units[1].effects=[{id:'NEREIA_TSUNAMI_WATER_SHIELD',type:'SHIELD'}];fx.sync(world,[]);
 assert.equal(fx.auras.size,1);world.units[1].effects=[];fx.sync(world,[]);
 assert.equal(fx.auras.size,0);fx.dispose();
});
test('poison status and stealth only follow visible viewer projection',()=>{
 const fx=new BladeStealthVfx(scene()),world=snapshot();world.units[1].effects=[{id:'POISON',type:'DAMAGE_OVER_TIME'}];
 world.units[0].stealthed=true;fx.sync(world,[]);
 assert.equal(fx.auras.size,2);
 world.units[1].effects=[];world.units[0].stealthed=false;fx.sync(world,[]);assert.equal(fx.auras.size,0);
 fx.dispose();
});
test('manager registers all behavior modules once and keeps a single shared frame loop',()=>{
 const manager=new VfxManager(scene());
 assert.equal(manager.instances.size,VfxDatabase.modules().length);
 for(const [name] of behaviors)assert.ok(manager.get(name));
 manager.sync(snapshot(),[event('cat_backstab',1)]);
 assert.equal(manager.get('blade-stealth').active.length,1);
 manager.updateFrame();manager.dispose();assert.equal(manager.instances.size,0);
});
test('successful pickpocket and stealth emit scene events without exposing stolen item payload',()=>{
 const code=readFileSync(new URL('tactical-action-controller.js',root),'utf8');
 const stealth=code.slice(code.indexOf('if(action.type==="ENTER_STEALTH")'),code.indexOf('if(action.type==="STEAL_LOOT")'));
 assert.match(stealth,/UnitAnimationEngine\?\.emitAction\?\.\(attacker,attacker,skill/);
 const loot=code.slice(code.indexOf('if(action.type==="STEAL_LOOT")'),code.indexOf('if(action.type==="SCHEDULE_TURN_SIMULATION")'));
 assert.ok(loot.indexOf('stealLoot(attacker,target)')<loot.indexOf('emitAction?.(attacker,target,skill'));
 assert.ok(loot.indexOf('emitAction?.(attacker,target,skill')<loot.indexOf('const itemName'));
 assert.ok(!loot.includes('stolenItemId:'));
});
test('sanctuary presentation carries authoritative mode without modifying faith or area-field rules',()=>{
 const code=readFileSync(new URL('tactical-action-controller.js',root),'utf8');
 const pos=code.indexOf('if(skill?.sanctuary)');const section=code.slice(pos,pos+1330);
 assert.match(section,/sanctuaryMode:mode/);
 assert.ok(section.indexOf('sanctuaryMode:mode')<section.indexOf('ctx.activateSanctuary'));
});
test('sanctuary refuses to invent healing versus punishment if authoritative mode is absent',()=>{
 const fx=new HolyRitualVfx(scene());
 fx.sync(snapshot(),[event('saint_sanctuary',115,{targetKind:'MAP',targetId:null})]);
 assert.equal(fx.fields.size,0,'do not guess mode from drained faith');
 fx.dispose();
});
test('water shield uses exact canon ID and type, not vaguely matching status names',()=>{
 const fx=new AquaticMagicVfx(scene()),world=snapshot();
 world.units[1].effects=[{id:'FAKE_WATER_SHIELD',type:'BUFF'}];
 fx.sync(world,[]);assert.equal(fx.auras.size,0);
 world.units[1].effects=[{id:'NEREIA_TSUNAMI_WATER_SHIELD',type:'SHIELD'}];
 fx.sync(world,[]);assert.equal(fx.auras.size,1);
 fx.dispose();
});
test('deep drag uses a visible tube connection, not another displacement rule',()=>{
 const fx=new AquaticMagicVfx(scene());fx.sync(snapshot(),[event('nereia_deep_drag',104)]);
 assert.ok(fx.active[0].current?.name.includes('deep-drag-current'));
 assert.equal(fx.active[0].bubbles.length,4);
 fx.dispose();
});
test('smoke cast shows only the tossed canister, no extra smoke cloud engine',()=>{
 const fx=new BladeStealthVfx(scene());fx.sync(snapshot(),[event('cat_smoke_bomb',105,{targetKind:'SELF',targetId:'caster',targetX:2,targetY:2})]);
 assert.ok(fx.active[0].canister);
 assert.equal('particleSystem' in fx,false);
 fx.dispose();
});
test('successful pickpocket has neutral visual glint without loot payload',()=>{
 const fx=new BladeStealthVfx(scene());fx.sync(snapshot(),[event('cat_pickpocket',106)]);
 assert.ok(fx.active[0].sleight);
 assert.equal(fx.active[0].event.itemId,undefined);
 assert.equal(fx.active[0].event.gold,undefined);
 fx.dispose();
});
test('every entry in the four hero skill loadouts is covered exactly once including existing Verdict',()=>{
 const roleIds=new Set([...behaviors.flatMap(([m])=>VfxDatabase.skillIds(m)),'templar_verdict']);
 const official={saint:['saint_judgement','saint_hero_heal','saint_hero_dispel','saint_hero_blessing','saint_sanctuary'],
  templar:['templar_holy_slash','templar_charge','templar_holy_shield','templar_healing','templar_verdict'],
  nereia:['nereia_trident_thrust','nereia_trident_throw','nereia_water_bullet','nereia_whirlpool','nereia_tsunami','nereia_deep_drag'],
  cat:['cat_dual_slash','cat_backstab','cat_poison_knife','cat_smoke_bomb','cat_pickpocket','cat_hide']};
 for(const [name,skills] of Object.entries(official))for(const skill of skills){
   assert.ok(roleIds.has(skill),`${name} ${skill} is covered`);
   assert.ok(SkillDatabase.get(skill));
 }
 assert.equal(roleIds.size,behaviors.flatMap(([m])=>VfxDatabase.skillIds(m)).length+1);
});

test('missing authoritative sanctuary mode does not allocate a field anchor',()=>{
 const handler=new HolyRitualVfx(scene());
 const anchors=[],node=handler.node.bind(handler);
 handler.node=(name,p)=>{if(name.startsWith('sanctuary-anchor-'))anchors.push(name);return node(name,p)};
 handler.sync(snapshot(),[event('saint_sanctuary',1024)]);
 assert.deepEqual(anchors,[]);
 handler.sync(snapshot(),[event('saint_sanctuary',1025,{sanctuaryMode:'HEALING'})]);
 assert.equal(anchors.length,1);
 handler.dispose();
});
test('unused shared skill colors do not allocate Babylon materials', async()=>{
 const {HeroCombatVfxBase}=await import(new URL('hero-combat-vfx-common.js',root));
 const handler=new HeroCombatVfxBase(scene(),{name:'fixture',colors:{unused:[[1,0,0],.7],seen:[[0,1,0],.5]}});
 assert.equal(handler.diagnostics().materials,0);
 const rootNode=handler.node('root');
 const one=handler.orb(rootNode,'one',1,'seen'),two=handler.orb(rootNode,'two',1,'seen');
 assert.strictEqual(one.material,two.material);
 assert.equal(handler.diagnostics().materials,1);
 assert.equal(one.material.alpha,.5);
 handler.dispose();
 assert.equal(one.material.disposed,true);
});

test('blood mage needle and HP offering use bounded actual target VFX, once per receipt',()=>{
 const fx=new BloodRitualVfx(scene()),world=snapshot(),before=JSON.stringify(world);
 const a=event('vampire_blood_needle',901),b=event('vampire_blood_sacrifice',902);
 fx.sync(world,[a,b,a,b]);assert.equal(fx.active.length,2);
 assert.equal(fx.active.find(e=>e.kind==='NEEDLE').motes.length,1);
 assert.equal(fx.active.find(e=>e.kind==='OFFERING').motes.length,3);
 fx.updateFrame(performance.now()+300);assert.equal(JSON.stringify(world),before);
 fx.updateFrame(performance.now()+1500);assert.equal(fx.active.length,0);fx.dispose();
});

test('ordinary holy spells share existing cast geometry with measured compact mesh budget and lifecycle',()=>{
 const world=snapshot(),before=JSON.stringify(world);
 const count=(skill,i)=>{
  const fx=new HolyRitualVfx(scene());
  const action=event(skill,i);
  fx.sync(world,[action]);
  assert.equal(fx.active.length,1,skill);
  const cast=fx.active[0];
  const meshes=2+cast.motes.length+(cast.missile?1:0)+(cast.edge?2:0);
  const root=cast.root;
  fx.sync(world,[action]);assert.equal(fx.active.length,1,'same receipt cannot duplicate');
  fx.updateFrame(cast.started+cast.duration+10);
  assert.equal(fx.active.length,0);assert.equal(root.disposed,true);
  fx.dispose();return meshes;
 };
 const rows=[
  ['saint_hero_heal','angel_heal',7,4],
  ['saint_hero_heal','church_bishop_heal',7,4],
  ['saint_hero_dispel','church_bishop_dispel',7,4],
  ['saint_judgement','angel_soulkeeper_bolt',8,5],
  ['saint_judgement','church_holy_bolt',8,5]
 ];
 for(let i=0;i<rows.length;i++){
  const [reference,skill,baseline,candidate]=rows[i];
  assert.equal(count(reference,10+i),baseline);
  assert.equal(count(skill,30+i),candidate);
  assert.ok(VfxDatabase.isCompactSkill('holy-ritual',skill));
 }
 assert.equal(JSON.stringify(world),before);
});

test('actual scene particle adapter: borrowed texture, finite burst and two-system cap, reuse and cleanup',()=>{
 const previousPS=BABYLON.ParticleSystem,previousColor4=BABYLON.Color4,records=[];
 class Particles{
  static BLENDMODE_ADD=1;
  constructor(name,capacity){Object.assign(this,{name,capacity,starts:0,stops:0,resets:0});records.push(this);}
  start(){this.starts++;this.emitted=this.manualEmitCount}
  stop(){this.stops++}
  reset(){this.resets++}
  dispose(disposeTexture=true){this.disposed=true;this.disposeTexture=disposeTexture;}
 }
 BABYLON.ParticleSystem=Particles;
 BABYLON.Color4=class{constructor(r,g,b,a){Object.assign(this,{r,g,b,a})}};
 const texture={width:48,height:48};
 try{
  const fx=new HolyRitualVfx(scene(),{particleTexture:texture}),s=snapshot(),before=JSON.stringify(s);
  // Hero cast leaves original geometry unchanged; new ordinary casts use
  // two geometry meshes + one borrowed-texture particle draw (3 vs 7).
  fx.sync(s,[event('saint_hero_heal',201)]);const hero=fx.active[0];
  assert.equal(hero.motes.length,5);assert.equal(records.length,0);
  fx.sync(s,[event('angel_heal',202),event('church_bishop_heal',203),event('church_bishop_dispel',204)]);
  const ordinary=fx.active.filter(a=>a.particleRecipe);
  assert.equal(ordinary.length,3);assert.ok(ordinary.every(a=>a.motes.length===0));
  assert.equal(records.length,0,'lazy pool allocation after approved animation starts');
  const start=Math.max(...fx.active.map(a=>a.started));fx.updateFrame(start+300);
  assert.equal(records.length,2,'third simultaneous cast cannot allocate');
  assert.ok(records.every(p=>p.capacity===12&&p.emitted===12&&p.emitRate===0&&p.particleTexture===texture));
  assert.equal(fx.diagnostics().activeParticleSystems,2);
  assert.equal(fx.diagnostics().particleCapacity,24);
  fx.updateFrame(start+1500);assert.equal(fx.active.length,0);
  assert.equal(fx.diagnostics().activeParticleSystems,0);
  assert.ok(records.every(p=>p.resets===1&&p.stops===1));
  fx.sync(s,[event('angel_soulkeeper_bolt',205)]);
  const bolt=fx.active[0];assert.equal(bolt.motes.length,0);assert.ok(bolt.missile);
  fx.updateFrame(bolt.started+100);assert.equal(fx.diagnostics().activeParticleSystems,0,'projectile impact not emitted prematurely');
  fx.updateFrame(bolt.started+600);assert.equal(records.length,2);assert.equal(fx.diagnostics().activeParticleSystems,1);
  assert.equal(records.reduce((n,p)=>n+p.starts,0),3,'pool slot reused');
  fx.sync({...s,map:{...s.map,id:'next'},round:1},[]);
  assert.equal(fx.active.length,0);assert.equal(fx.diagnostics().activeParticleSystems,0);
  fx.dispose();
  assert.ok(records.every(p=>p.disposed&&p.disposeTexture===false),'shared weather texture must not be disposed');
  assert.equal(JSON.stringify(s),before);
 }finally{BABYLON.ParticleSystem=previousPS;BABYLON.Color4=previousColor4;}
});

test('four actual VFX modules share the same two particle slots; dark dispel, lunar prayer and blood offering stay distinct',()=>{
 const previousPS=BABYLON.ParticleSystem,previousColor4=BABYLON.Color4,records=[];
 class Particles{
  static BLENDMODE_ADD=1;
  constructor(name,capacity){Object.assign(this,{name,capacity});records.push(this);}
  start(){this.emitted=this.manualEmitCount}
  stop(){}
  reset(){}
  dispose(texture){this.disposed=true;this.disposeTexture=texture;}
 }
 BABYLON.ParticleSystem=Particles;BABYLON.Color4=class{constructor(r,g,b,a){Object.assign(this,{r,g,b,a})}};
 try{
  const manager=new VfxManager(scene(),{particleTexture:{width:48,height:48}}),world=snapshot(),before=JSON.stringify(world);
  const actions=[event('angel_heal',301),event('darkelf_unbind',302),
    event('beast_moon_prayer',303,{targetId:'caster',targetX:2,targetY:2}),
    event('vampire_blood_sacrifice',304)];
  manager.sync(world,actions);
  const [holy,arcane,wild,blood]=['holy-ritual','arcane','wild-magic','blood-ritual'].map(name=>manager.get(name));
  assert.equal(holy.particles,manager.particlePool);assert.equal(arcane.particles,manager.particlePool);
  assert.equal(wild.particles,manager.particlePool);assert.equal(blood.particles,manager.particlePool);
  assert.equal(holy.active[0].motes.length,0);
  assert.equal(arcane.active[0].shards.length,0);
  assert.equal(wild.active[0].kind,'PRAYER');
  assert.ok(wild.active[0].prayerHalo&&!wild.active[0].beamShell);
  assert.equal(blood.active[0].motes.length,1,'keep the visual blood transfer projectile');
  assert.equal(VfxDatabase.routeSkill('darkelf_unbind')[0],'arcane');
  assert.equal(VfxDatabase.routeSkill('beast_moon_prayer')[0],'wild-magic');
  const uniqueColors=new Set(actions.map(e=>{
    const route=VfxDatabase.routeSkill(e.skillId)[0];return JSON.stringify(VfxDatabase.particleRecipe(route,e.skillId).rgb);
  }));
  assert.equal(uniqueColors.size,4);
  const castTime=Math.max(holy.active[0].started,arcane.active[0].start,wild.active[0].started,blood.active[0].started);
  manager.updateFrame(castTime+620);
  assert.equal(records.length,2);assert.ok(records.every(p=>p.emitted===12));
  assert.equal(manager.diagnostics().particlePool.activeParticleSystems,2);
  manager.updateFrame(castTime+1600);assert.equal(manager.diagnostics().particlePool.activeParticleSystems,0);
  manager.dispose();assert.ok(records.every(p=>p.disposed&&p.disposeTexture===false));
  assert.equal(JSON.stringify(world),before);
 }finally{BABYLON.ParticleSystem=previousPS;BABYLON.Color4=previousColor4;}
});

test('high profile permits all four simultaneous spell bursts without changing authoritative events',()=>{
 const previousPS=BABYLON.ParticleSystem,previousColor4=BABYLON.Color4,records=[];
 class Particles{
  static BLENDMODE_ADD=1;
  constructor(name,capacity){Object.assign(this,{name,capacity});records.push(this);}
  start(){this.emitted=this.manualEmitCount}
  stop(){}
  reset(){}
  dispose(texture){this.disposed=true;this.disposeTexture=texture;}
 }
 BABYLON.ParticleSystem=Particles;BABYLON.Color4=class{constructor(r,g,b,a){Object.assign(this,{r,g,b,a})}};
 try{
  const manager=new VfxManager(scene('high'),{particleTexture:{width:48,height:48}}),world=snapshot(),before=JSON.stringify(world);
  const actions=[event('angel_heal',301),event('darkelf_unbind',302),
    event('beast_moon_prayer',303,{targetId:'caster',targetX:2,targetY:2}),
    event('vampire_blood_sacrifice',304)];
  manager.sync(world,actions);
  const [holy,arcane,wild,blood]=['holy-ritual','arcane','wild-magic','blood-ritual'].map(name=>manager.get(name));
  assert.equal(holy.particles,manager.particlePool);assert.equal(arcane.particles,manager.particlePool);
  assert.equal(wild.particles,manager.particlePool);assert.equal(blood.particles,manager.particlePool);
  assert.equal(holy.active[0].motes.length,0);
  assert.equal(arcane.active[0].shards.length,0);
  assert.equal(wild.active[0].kind,'PRAYER');
  assert.ok(wild.active[0].prayerHalo&&!wild.active[0].beamShell);
  assert.equal(blood.active[0].motes.length,1,'keep the visual blood transfer projectile');
  assert.equal(VfxDatabase.routeSkill('darkelf_unbind')[0],'arcane');
  assert.equal(VfxDatabase.routeSkill('beast_moon_prayer')[0],'wild-magic');
  const uniqueColors=new Set(actions.map(e=>{
    const route=VfxDatabase.routeSkill(e.skillId)[0];return JSON.stringify(VfxDatabase.particleRecipe(route,e.skillId).rgb);
  }));
  assert.equal(uniqueColors.size,4);
  const castTime=Math.max(holy.active[0].started,arcane.active[0].start,wild.active[0].started,blood.active[0].started);
  manager.updateFrame(castTime+620);
  assert.equal(records.length,4);assert.ok(records.every(p=>p.emitted===24&&p.capacity===24));
  assert.equal(manager.diagnostics().particlePool.activeParticleSystems,4);
  manager.updateFrame(castTime+1600);assert.equal(manager.diagnostics().particlePool.activeParticleSystems,0);
  manager.dispose();assert.ok(records.every(p=>p.disposed&&p.disposeTexture===false));
  assert.equal(JSON.stringify(world),before);
 }finally{BABYLON.ParticleSystem=previousPS;BABYLON.Color4=previousColor4;}
});

test('poison knife and smoke release wait for their actual visible receipt, capture the real socket only once, and restore the sampled pose',()=>{
 const seq=913;const e=event('cat_poison_knife',seq),frames=[];
 const joint={name:'roster-caster-beast_poison_throwing_knife stowed',computeWorldMatrix(){},getAbsolutePosition:()=>new Vec(3.2,1.7,4)};
 const clip={from:0,to:60,targetedAnimations:[{target:joint}],goToFrame:f=>frames.push(f)};
 const marker={status:'loaded',show:true,clipName:'KnifeRelease',lastPhase:.8,groups:new Map([['KnifeRelease',clip]])};
 const units={entries:new Map([['caster',{rosterPilot:marker}]]),activeAnimations:new Map(),animationQueues:new Map([['caster',[e]]])};
 const fx=new BladeStealthVfx(scene(),{units});
 fx.sync(snapshot(),[e]);assert.equal(fx.diagnostics().pending,1);assert.equal(fx.active.length,0);
 fx.updateFrame(10);assert.equal(fx.active.length,0);
 units.animationQueues.clear();units.activeAnimations.set('caster',{event:e,startedAt:20,duration:100});
 fx.updateFrame(69);assert.equal(fx.active.length,0);
 fx.updateFrame(70);assert.equal(fx.active.length,1);assert.equal(fx.pendingRelease.size,0);
 assert.deepEqual(frames,[30,48]);assert.deepEqual(fx.active[0].from,new Vec(3.2,1.7,4));
 fx.updateFrame(71);assert.equal(fx.active.length,1);assert.equal(frames.length,2);
 const smoke=event('cat_smoke_bomb',seq+1);fx.sync(snapshot(),[smoke]);
 units.activeAnimations.clear();fx.updateFrame(100);assert.equal(fx.pendingRelease.size,0);
 assert.equal(fx.active.length,1,'cancelled unseen release never allocates');
 fx.clear();assert.equal(fx.active.length,0);
});

test('fold rings wait for the exact CAST receipt and share its real playback clock',async()=>{
 const {DimensionalRiftVfx}=await import(new URL('dimensional-rift-vfx.js',root));
 const cast=event('velsa_space_fold',71,{targetKind:'MAP',targetId:null,state:'CAST',kind:'TELEPORT',transitCommitted:true,duration:480,path:[{x:2,y:2,z:0},{x:4,y:2,z:0}]});
 const units={activeAnimations:new Map(),animationQueues:new Map([['caster',[cast]]])};
 const v=new DimensionalRiftVfx(scene(),{units});
 v.sync(snapshot(),[cast]);assert.equal(v.active.length,1);const f=v.active[0];
 assert.equal(f.pendingFold,true);v.updateFrame(10000);assert.equal(f.pendingFold,true);
 units.animationQueues.set('caster',[]);units.activeAnimations.set('caster',{event:cast,startedAt:10000,duration:480});
 v.updateFrame(10240);assert.equal(f.pendingFold,false);assert.equal(f.started,10000);assert.equal(f.duration,480);
 assert.ok(f.sourceRings[0].scaling.x>.9&&f.targetRings[0].scaling.x>.9);
 v.updateFrame(10481);assert.equal(v.active.length,0);
});

test('source cure is a lazy additive atlas with exact shared slot limit, visible target, timeline and disposal',()=>{
 const saved={SpriteManager:BABYLON.SpriteManager,Sprite:BABYLON.Sprite,ParticleSystem:BABYLON.ParticleSystem,Color4:BABYLON.Color4};
 const managers=[],sprites=[],systems=[];
 let ready=true;
 BABYLON.SpriteManager=class{
  constructor(name,url,capacity,cellSize){Object.assign(this,{name,url,capacity,cellSize,texture:{isReady:()=>ready},sprites:[]});managers.push(this);}
  dispose(){this.disposed=true;}
 };
 BABYLON.Sprite=class{
  constructor(name,manager){this.name=name;this.manager=manager;this.position=new Vec();manager.sprites.push(this);sprites.push(this);}
  dispose(){this.disposed=true;this.manager.sprites=this.manager.sprites.filter(s=>s!==this);}
 };
 BABYLON.ParticleSystem=class{
  static BLENDMODE_ADD=1;
  constructor(name,capacity){this.name=name;this.capacity=capacity;systems.push(this);}
  start(){this.started=true;}
  stop(){this.stopped=true;}
  reset(){this.resetDone=true;}
  dispose(texture){this.disposed=true;this.disposeTexture=texture;}
 };
 BABYLON.Color4=class{constructor(r,g,b,a){Object.assign(this,{r,g,b,a})}};
 try{
  const manager=new VfxManager(scene(),{particleTexture:{borrowed:true}}),s=snapshot(),before=JSON.stringify(s);
  const hidden={...s,units:s.units.filter(u=>u.id!=='target')};
  manager.sync(hidden,[event('angel_heal',990)]);
  assert.equal(managers.length,0,'invisible receipt never requests atlas');
  const deployed={...s,units:s.units.map(u=>u.id==='caster'?{...u,characterId:'church_bishop'}:u)};
  manager.sync(deployed,[]);
  assert.equal(managers.length,1,'warm one atlas when an eligible caster is visible, before any cast');
  assert.equal(sprites.length,0,'no effect until receipt');
  manager.sync(s,[event('angel_heal',991),event('church_bishop_heal',992)]);
  assert.equal(managers.length,1);assert.equal(managers[0].url,'assets/vfx/source/holy-bless-v1-performance.webp');
  assert.equal(managers[0].capacity,2);assert.equal(managers[0].cellSize,128);
  assert.equal(managers[0].blendMode,BABYLON.Engine.ALPHA_ADD);assert.equal(managers[0].disableDepthWrite,true);
  assert.equal(sprites.length,0);
  const holy=manager.get('holy-ritual'),start=Math.max(...holy.active.map(a=>a.started));
  manager.updateFrame(start+250);assert.equal(sprites.length,2);assert.equal(systems.length,0);
  assert.ok(sprites.every(q=>q.position.x===8&&q.position.z===4&&q.cellIndex>0&&q.cellIndex<22&&!q.isPickable));
  const frame=sprites[0].cellIndex;manager.updateFrame(start+700);assert.ok(sprites[0].cellIndex>frame);
  assert.equal(manager.particlePool.start(VfxDatabase.particleRecipe('holy-ritual','church_bishop_dispel'),new Vec()),null);
  manager.updateFrame(start+1300);assert.ok(sprites.every(q=>q.disposed));assert.equal(manager.particlePool.diagnostics().activeBursts,0);
  manager.dispose();assert.ok(managers[0].disposed);assert.equal(JSON.stringify(s),before);
  // An unavailable texture uses only the original particles, never doubles a cast.
  ready=false;
  const hi=new VfxManager(scene('high'),{particleTexture:{borrowed:true}});
  hi.sync(s,[event('angel_heal',993)]);
  const recipe=VfxDatabase.particleRecipe('holy-ritual','angel_heal');assert.equal(hi.particlePool.sourcePending(recipe),true);assert.equal(hi.particlePool.sourcePending(VfxDatabase.explosionRecipe()),false);
  const start2=hi.get('holy-ritual').active[0].started;
  hi.updateFrame(start2+200);assert.equal(systems.length,1);assert.equal(systems[0].capacity,24);
  assert.equal(managers[1].url,'assets/vfx/source/holy-bless-v1-high.webp');assert.equal(managers[1].cellSize,256);
  ready=true;assert.equal(hi.particlePool.sourcePending(recipe),false);hi.updateFrame(start2+500);assert.equal(sprites.length,2);
  hi.updateFrame(start2+1300);assert.equal(hi.particlePool.diagnostics().activeBursts,0);
  hi.dispose();assert.equal(systems[0].disposeTexture,false);assert.ok(managers[1].disposed);
 }finally{Object.assign(BABYLON,saved);}
});

test('authored light and dark reuse one bounded atlas and preserve old fallback on overlap',()=>{
 const saved={SpriteManager:BABYLON.SpriteManager,Sprite:BABYLON.Sprite,ParticleSystem:BABYLON.ParticleSystem,Color4:BABYLON.Color4};
 const managers=[],sprites=[],systems=[];
 BABYLON.SpriteManager=class{constructor(name,url,capacity,cellSize){Object.assign(this,{name,url,capacity,cellSize,texture:{isReady:()=>true}});managers.push(this);}dispose(){this.disposed=true;}};
 BABYLON.Sprite=class{constructor(name,manager){this.name=name;this.manager=manager;this.position=new Vec();sprites.push(this);}dispose(){this.disposed=true;}};
 BABYLON.ParticleSystem=class{static BLENDMODE_ADD=1;constructor(name,capacity){Object.assign(this,{name,capacity});systems.push(this);}start(){}stop(){}reset(){}dispose(){}};
 BABYLON.Color4=class{constructor(r,g,b,a){Object.assign(this,{r,g,b,a})}};
 try{
  const manager=new VfxManager(scene(),{particleTexture:{borrowed:true}}),world=snapshot(),before=JSON.stringify(world);
  manager.sync(world,[event('church_holy_bolt',1001)]);
  const holy=manager.get('holy-ritual'),start=holy.active[0].started;
  assert.equal(managers.length,1);assert.ok(managers[0].url.endsWith('holy-bless-v1-performance.webp'));
  manager.updateFrame(start+600);assert.equal(sprites.length,1);assert.ok(sprites[0].cellIndex>=22&&sprites[0].cellIndex<38);
  const lit=VfxDatabase.particleRecipe('arcane','darkelf_unbind');
  assert.ok(lit.atlas.id==='dark'&&lit.atlas.frames===28);
  const other=manager.particlePool.start(lit,new Vec());assert.ok(other&&!other.sprite&&other.system,'different source during active sprite uses bounded fallback');
  assert.equal(managers.length,1);assert.equal(systems.length,1);manager.particlePool.release(other);
  manager.updateFrame(start+1500);assert.equal(manager.particlePool.diagnostics().activeBursts,0);
  manager.sync(world,[event('darkelf_unbind',1002)]);
  assert.equal(managers.length,2);assert.equal(managers[0].disposed,true);assert.ok(managers[1].url.endsWith('dark-performance.webp'));
  const arcane=manager.get('arcane'),t=arcane.active[0].start;manager.updateFrame(t+650);
  assert.equal(sprites.length,2);assert.ok(sprites[1].cellIndex>0&&sprites[1].cellIndex<28);
  manager.updateFrame(t+1550);assert.equal(manager.particlePool.diagnostics().activeBursts,0);
  manager.sync(world,[event('saint_hero_blessing',1003)]);
  const bless=VfxDatabase.particleRecipe('holy-ritual','saint_hero_blessing');assert.equal(bless.atlas.id,'holy-bless-v1');assert.equal(bless.atlas.frames,26);
  assert.equal(managers.length,3);assert.ok(managers[1].disposed);assert.ok(managers[2].url.endsWith('holy-bless-v1-performance.webp'));
  const holyBless=manager.get('holy-ritual'),bt=holyBless.active[0].started;manager.updateFrame(bt+350);assert.equal(sprites.length,3);assert.ok(sprites[2].cellIndex>=38&&sprites[2].cellIndex<64);
  manager.updateFrame(bt+1500);assert.equal(manager.particlePool.diagnostics().activeBursts,0);
  manager.dispose();assert.ok(managers[2].disposed);assert.equal(JSON.stringify(world),before);
 }finally{Object.assign(BABYLON,saved);}
});


test('physical contact art follows exact official contact and perceived target, never miss or shield blood',()=>{
 const saved={SpriteManager:BABYLON.SpriteManager,Sprite:BABYLON.Sprite,ParticleSystem:BABYLON.ParticleSystem,Color4:BABYLON.Color4,combine:BABYLON.Engine.ALPHA_COMBINE};
 const managers=[],sprites=[];
 BABYLON.Engine.ALPHA_COMBINE=2;
 BABYLON.SpriteManager=class{constructor(name,url,capacity,cellSize){Object.assign(this,{name,url,capacity,cellSize,texture:{isReady:()=>true}});managers.push(this);}dispose(){this.disposed=true;}};
 BABYLON.Sprite=class{constructor(name,manager){this.name=name;this.position=new Vec();sprites.push(this);}dispose(){this.disposed=true;}};
 BABYLON.ParticleSystem=class{constructor(){throw Error('contact must not allocate fallback particle systems')}};
 try{
  const units={entries:new Map(),activeAnimations:new Map(),animationQueues:new Map()}, manager=new VfxManager(scene(),{units,particleTexture:{borrowed:true}});
  const impact=manager.get('physical-impact'),world=snapshot();world.units[0].characterId='imperial_swordsman';world.units[1].characterId='imperial_archer';
  let seq=500;
  const attack=()=>event('slash',seq++,{state:'ATTACK',duration:1000});
  const result=(a,kind='PHYSICAL_DAMAGE',extra={})=>({type:'UNIT_FLOAT_TEXT',sequence:seq++,unitId:'target',x:4,y:2,renderZ:0,kind,value:45,skillId:'slash',actionSequence:a.sequence,contactIndex:0,contactCount:1,...extra});
  const hurt=(a)=>({type:'UNIT_ANIMATION',sequence:seq++,state:'HURT',unitId:'target',afterSequence:a.sequence,afterProgress:.6});
  const go=(a)=>{units.animationQueues.set('caster',[a]);units.activeAnimations.set('caster',{event:a,startedAt:10000,duration:1000});};
  const close=()=>{manager.updateFrame(11400);units.activeAnimations.clear();units.animationQueues.clear();};
  const a=attack(),e=result(a),h=hurt(a),before=JSON.stringify(world);go(a);manager.sync(world,[a,e,h]);
  assert.equal(manager.particlePool.diagnostics().activeBursts,0);assert.equal(managers[0].url,'assets/vfx/source/contact-performance.webp');assert.equal(managers[0].blendMode,2);
  manager.updateFrame(10599);assert.equal(sprites.length,0);manager.updateFrame(10600);assert.equal(sprites.length,1);assert.equal(sprites[0].cellIndex,0);assert.equal(sprites[0].position.x,8);assert.equal(sprites[0].position.z,4);
  manager.sync(world,[a,e,h]);manager.updateFrame(10760);assert.ok(sprites[0].cellIndex>0&&sprites[0].cellIndex<12);assert.equal(sprites.length,1);close();assert.ok(sprites[0].disposed);assert.equal(impact.diagnostics().contactBursts,0);assert.equal(JSON.stringify(world),before);
  const b=attack();go(b);manager.sync(world,[b,result(b),result(b,'BLOCK')]);manager.updateFrame(10600);assert.equal(sprites.length,2);assert.equal(sprites[1].cellIndex,24);close();
  world.units[1].characterId='vampire_gargoyle';const c=attack();go(c);manager.sync(world,[c,result(c)]);manager.updateFrame(10600);assert.equal(sprites.length,3);assert.equal(sprites[2].cellIndex,12);close();
  const d=attack();go(d);manager.sync(world,[d,result(d,'MISS'),result(d,'MAGIC_DAMAGE'),result(d,'PHYSICAL_DAMAGE',{value:0}),result(d,'DOT')]);manager.updateFrame(10700);assert.equal(sprites.length,3);close();
  const hidden={...world,units:[world.units[0]]};manager.sync(hidden,[]);const f=attack();go(f);manager.sync(hidden,[f,result(f)]);manager.updateFrame(10700);assert.equal(sprites.length,3);close();
  // A new map clears prior visibility and delayed contacts; no fog leak.
  const g=attack();go(g);manager.sync(world,[g,result(g)]);manager.sync({...world,map:{...world.map,id:'new'}},[]);manager.updateFrame(10700);assert.equal(sprites.length,3);assert.equal(impact.diagnostics().contactPending,0);
  manager.dispose();assert.ok(managers[0].disposed);
 }finally{BABYLON.SpriteManager=saved.SpriteManager;BABYLON.Sprite=saved.Sprite;BABYLON.ParticleSystem=saved.ParticleSystem;BABYLON.Color4=saved.Color4;BABYLON.Engine.ALPHA_COMBINE=saved.combine;}
});

test('Lion Flash sword trail update retains actual traversal and does not access block-scoped move',()=>{
 const manager=new VfxManager(scene()),world=snapshot();manager.sync(world,[event('lion_flash',777,{state:'ATTACK',landingX:4,landingY:2})]);
 const fx=manager.get('swordsmanship');assert.equal(fx.active.length,1);manager.updateFrame(fx.active[0].started+320);assert.equal(manager.errors.has('swordsmanship'),false);manager.dispose();
});

test('authored fire burst waits for real projectile arrival and replaces rather than doubles ember meshes',async()=>{
 const {FireBowExplosionVfx}=await import(new URL('fire-bow-explosion-vfx.js',root));const world=snapshot();let pending=true,arrival=0,ready=true;const calls=[];
 const pool={available:true,prepare:r=>calls.push(['prepare',r]),start:(r,p)=>{calls.push(['start',r,p]);return ready?{id:1}:null;},advance:(s,p)=>calls.push(['advance',s,p]),release:s=>calls.push(['release',s])};
 const v=new FireBowExplosionVfx(scene(),{projectiles:{impactPending:()=>pending,impactTime:()=>arrival},particlePool:pool});
 const e={type:'FIRE_BOW_EXPLOSION',sequence:921,x:2,y:2,radius:1,sourceId:'caster'};v.sync(world,[e]);assert.equal(v.active[0].embers.length,0);assert.equal(calls[0][0],'prepare');v.updateFrame(1000);assert.equal(calls.filter(c=>c[0]==='start').length,0);
 pending=false;arrival=1200;v.updateFrame(1100);assert.equal(calls.filter(c=>c[0]==='start').length,0);v.updateFrame(1200);assert.equal(calls.filter(c=>c[0]==='start').length,1);assert.equal(v.active[0].embers.length,0);assert.ok(v.active[0].sourceSlot);v.updateFrame(2000);assert.equal(v.active.length,0);assert.equal(calls.filter(c=>c[0]==='release').length,1);
 ready=false;arrival=0;v.sync(world,[{...e,sequence:922}]);v.updateFrame(v.active[0].started+40);assert.equal(v.active[0].embers.length,6);assert.equal(v.active[0].sourceSlot,null);v.dispose();
});

test('authored explosion keeps its measured ground anchor under camera change and disposes it',()=>{
 const saved={SpriteManager:BABYLON.SpriteManager,Sprite:BABYLON.Sprite,ParticleSystem:BABYLON.ParticleSystem};
 BABYLON.SpriteManager=class{constructor(){this.texture={isReady:()=>true}}dispose(){}};
 BABYLON.Sprite=class{constructor(){this.position=new Vec()}dispose(){this.disposed=true}};
 BABYLON.ParticleSystem=class{};
 try{
  const sc=scene();let up=new Vec(0,.6,.8);sc.activeCamera={getDirectionToRef:(_unit,ref)=>ref.copyFrom(up)};
  const v=new VfxManager(sc,{particleTexture:{borrowed:true}}),point=new Vec(10,2,4),recipe=VfxDatabase.explosionRecipe();
  const slot=v.particlePool.start(recipe,point);assert.ok(slot.sprite);assert.equal(recipe.atlas.groundAnchor,.9);
  assert.ok(Math.abs(slot.sprite.position.y-3.2)<1e-8);assert.ok(Math.abs(slot.sprite.position.z-5.6)<1e-8);assert.equal(slot.sprite.position.x,10);
  up=new Vec(0,1,0);v.particlePool.advance(slot,.4);assert.equal(slot.sprite.position.y,4);assert.equal(slot.sprite.position.z,4);assert.equal(point.y,2);
  v.particlePool.release(slot);assert.equal(slot.groundPoint,null);assert.equal(slot.sprite,null);v.dispose();
 }finally{Object.assign(BABYLON,saved);}
});
test('fiery meteor uses shared burst only at existing impact clock and releases on finish or map clear',async()=>{
 const {EnvironmentRenderer}=await import(new URL('environment-renderer.js',root));let calls=[];const pool={start:(r,p)=>{calls.push(['start',r,p]);return{id:9,sprite:{}}},advance:(s,p)=>calls.push(['advance',s,p]),release:s=>calls.push(['release',s])};
 const v=Object.create(EnvironmentRenderer.prototype);v.particlePool=pool;
 const puff=new Node('dust');puff.metadata={angle:0,reach:1};
 const entry={startedAt:performance.now()-100,fallDuration:.65,impactDuration:.7,root:new Node('meteor'),body:new Node('body'),tails:[],start:new Vec(0,8,0),target:new Vec(0,0,0),blast:new Node('blast'),ring:new Node('ring'),impactRoot:new Node('impact'),flash:{dispose(){this.disposed=true}},dust:[puff],debris:[],innerRadius:1,shockwaveRadius:2,impacted:false,sourceRecipe:VfxDatabase.explosionRecipe()};
 v.meteorBursts=[entry];v.updateMeteor(.016);assert.equal(calls.length,0);assert.equal(entry.impacted,false);entry.startedAt=performance.now()-700;v.updateMeteor(.016);assert.equal(entry.impacted,true);assert.equal(calls.filter(c=>c[0]==='start').length,1);assert.equal(entry.blast.visibility,0);assert.ok(entry.ring.visibility>0);assert.equal(puff.visibility,0,'authored plume replaces redundant dust sphere');entry.sourceSlot={id:9,system:{}};v.updateMeteor(.016);assert.ok(puff.visibility>0,'legacy dust remains on bounded particle fallback');entry.impactStartedAt=performance.now()-800;v.updateMeteor(.016);assert.equal(v.meteorBursts.length,0);assert.equal(calls.filter(c=>c[0]==='release').length,1);assert.ok(entry.flash.disposed&&entry.root.disposed&&entry.impactRoot.disposed);
 v.meteorBursts=[{...entry,sourceSlot:{id:10}}];v.clearMeteorBursts();assert.equal(v.meteorBursts.length,0);assert.equal(calls.filter(c=>c[0]==='release').length,2);
});

test('meteor source loading has bounded visual grace without rewinding or delaying a ready impact',async()=>{
 const {EnvironmentRenderer}=await import(new URL('environment-renderer.js',root));
 let pending=true,starts=0;const v=Object.create(EnvironmentRenderer.prototype);
 v.particlePool={sourcePending:()=>pending,start:()=>{starts++;return null;},advance(){},release(){}};
 const entry=()=>({startedAt:performance.now()-700,fallDuration:.65,impactDuration:.7,root:new Node('meteor'),body:new Node('body'),tails:[],start:new Vec(0,8,0),target:new Vec(0,0,0),blast:new Node('blast'),ring:new Node('ring'),impactRoot:new Node('impact'),flash:{dispose(){}},dust:[],debris:[],innerRadius:1,shockwaveRadius:2,impacted:false,sourceRecipe:VfxDatabase.explosionRecipe(),lastFallProgress:.98});
 const a=entry();v.meteorBursts=[a];v.updateMeteor(.016);assert.equal(a.impacted,false);assert.equal(starts,0);assert.ok(a.lastFallProgress>=.98);assert.equal(a.root.enabled,true);
 pending=false;v.updateMeteor(.016);assert.equal(a.impacted,true);assert.equal(starts,1);assert.equal(a.root.enabled,false);
 pending=true;const b=entry();b.impactWaitStartedAt=performance.now()-351;v.meteorBursts=[b];v.updateMeteor(.016);assert.equal(b.impacted,true);assert.equal(starts,2,'late or failed source falls back after finite grace');
 pending=false;const c=entry();v.meteorBursts=[c];v.updateMeteor(.016);assert.equal(c.impacted,true);assert.equal(starts,3);assert.equal(c.impactWaitStartedAt,undefined);
});
test('one fire-arrow contact is owned by its actual explosion instead of competing for a generic atlas',async()=>{
 const {PhysicalImpactVfx}=await import(new URL('physical-impact-vfx.js',root));const world=snapshot();world.units[0].characterId='livia';world.units[1].characterId='imperial_archer';
 const requests=[];const v=new PhysicalImpactVfx(scene(),{particlePool:{available:true,prepare:r=>requests.push(r)}});
 const action=event('bow_shot',2001,{state:'ATTACK',duration:700}),hit={type:'UNIT_FLOAT_TEXT',sequence:2002,unitId:'target',x:4,y:2,kind:'PHYSICAL_DAMAGE',value:35,actionSequence:2001};
 const blast={type:'FIRE_BOW_EXPLOSION',sequence:2003,x:4,y:2,radius:1,sourceId:'caster'};v.sync(world,[hit,blast],{actions:new Map([[2001,action]]),receipts:[action,hit,blast]});assert.equal(v.contactQueue.size,0);assert.equal(requests.length,0);
 const other={...hit,sequence:2004,x:3,y:2};v.sync(world,[other,blast],{actions:new Map([[2001,action]]),receipts:[action,other,blast]});assert.equal(v.contactQueue.size,1);assert.equal(requests.length,1);v.dispose();
});
