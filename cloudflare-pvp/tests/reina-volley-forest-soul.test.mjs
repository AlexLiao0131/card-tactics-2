import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-match-core.mjs';
import '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {createOfficialBattlefield} from '../src/pvp-battlefield.mjs';
import {createCardPhaseEngine} from '../../js/card-phase-engine.js';
import {DeathLifecycleEngine} from '../../js/death-lifecycle-engine.js';
import {castCanonicalMapSkill} from '../src/pvp-headless-map-skills.mjs';

function fixture(soul,fn){
 const world=createOfficialBattlefield({serverSeed:1234,mapSize:'SMALL'});
 const map=world.map;map.objects=[];
 for(const t of map.tiles){t.terrain='PLAIN';t.elevation=0;}
 const state={units:[],randomState:1,battlefield:world,round:1,phase:"PLAYER_TACTICAL_PHASE",activeSeat:0,environmentState:EnvironmentEngine.createState?.(map)||{}};
 return withCanonicalEngines(state,e=>{
  const spawn=(id,characterId,team,x,y)=>{const u=e.unitRuntime.create({id,characterId,team,x,y,map,cores:world.cores});assert.ok(u);state.units.push(u);return u;};
  const reina=spawn('reina','reina','P',2,2),ophi=spawn('ophi','ophi','P',2,3),enemy=spawn('enemy','imperial_swordsman','E',4,2),survivor=spawn('survivor','imperial_swordsman','E',4,3);
  e.unitRuntime.changeResource(ophi,'forestSoul',soul);
  assert.equal(ophi.character.weapons.elven_bow.inherentMagic,undefined);
  enemy.hp=1;enemy.cardId='imperial_swordsman_card';survivor.hp=survivor.character.combat.hp;
  const logs=[],events=[],cardState=createCardPhaseEngine().create();let renders=0;
  const death=DeathLifecycleEngine.create({stageEvent:event=>events.push(event),cardStateFor:()=>cardState,pushLog:msg=>logs.push(msg),allowRewards:()=>false});
  const skill=SkillDatabase.get('reina_command_shot');
  const controller=globalThis.TacticalActionController.create({
   TEAM:{PLAYER:'P',ENEMY:'E'},actionState:()=>({map,units:state.units,environmentState:null}),
   canUseSkill:e.unitRuntime.canUseSkill,consumeSkill:e.unitRuntime.consumeSkill,effectiveSkill:e.unitRuntime.applyResourceScaling,
   unitAt:(x,y)=>TacticalEngine.occupantAt(state.units,x,y),aoeTiles:(c,r)=>TacticalEngine.aoeTiles(map,c,r),
   pushLog:msg=>logs.push(msg),handleDefeated:death.finalize,random:()=>0,
   setSelectedSkill(){},setSelectedSkillVariant(){},setMode(){},checkMatchEnd:()=>false,maybeAutoEndPlayerTurn:()=>false,render:()=>renders++
  });
  const visuals=globalThis.UnitAnimationEngine;visuals.clear();
  visuals.observe({units:state.units.map(u=>({...u,characterId:u.character.id}))});
  try{return fn({e,state,death,reina,ophi,enemy,survivor,skill,controller,map,logs,events,cardState,visuals,getRenders:()=>renders});}finally{visuals.clear();}
 });
}
for(const soul of [0,30])test(`actual shared engine volley with Ophi ${soul}/30: HP, log, death, graveyard, action and presentation`,()=>fixture(soul,t=>{
 const {reina,ophi,enemy,survivor,skill,controller,map,logs,events,cardState,visuals}=t;
 const before=reina.mana,prior=survivor.hp;
 const innate=t.e.battleResolution.previewInherentComponent(ophi,survivor,{...skill,weapon:'elven_bow'},{critical:false});
 if(soul===30){assert.equal(innate.element,'NATURE');assert.ok(innate.amount>0);}
 else assert.deepEqual(innate,{amount:0,element:null});
 const aim=TacticalEngine.tile(map,4,2);
 assert.ok(controller.mapTargetTiles(reina,skill).includes(aim));
 assert.equal(controller.executeMapSkill(reina,aim,skill),true);
 assert.equal(enemy.hp,0);assert.equal(enemy.alive,false);
 assert.ok(logs.some(s=>s.includes('集團齊射')&&s.includes(enemy.character.name)&&s.includes('HP 0')));
 assert.ok(logs.some(s=>s.includes('進入墓地')));
 assert.equal(events.filter(s=>s.type==='UNIT_DEFEATED'&&s.unitId===enemy.id).length,1);
 assert.equal(cardState.zones.graveyard.filter(x=>x===enemy.cardId).length,1);
 assert.equal(visuals.drain().filter(x=>x.state==='DEATH'&&x.unitId===enemy.id).length,1);
 assert.equal(TacticalEngine.occupantAt([enemy],enemy.x,enemy.y),null);
 assert.ok(survivor.hp<prior);
 assert.equal(reina.mana,before-skill.manaCost);
 for(const u of [reina,ophi])assert.deepEqual([u.moved,u.acted,u.waited],[true,true,true]);
 assert.equal(controller.executeMapSkill(reina,aim,skill),false);
 assert.equal(t.getRenders(),1);
}));

// Exercise the actual Worker map-skill adapter with the canonical engine and
// death lifecycle. Full room state cloning is a separate known baseline error.
test('Worker map command: full-soul volley completes with death and graveyard',()=>fixture(30,t=>{
 const {e,state,death,reina,ophi,enemy,logs,events,cardState,visuals}=t;
 const result=castCanonicalMapSkill(state,{type:'CAST_MAP_SKILL',unitId:reina.id,skillId:'reina_command_shot',x:4,y:2},0,e,{
  pushLog:msg=>logs.push(msg),handleDefeated:death.finalize,stageEvent:event=>events.push(event),
  damageUnitFlat(u,n){e.effect.applyDamage(u,n);if(u.hp<=0)death.finalize(u);},random:()=>0
 },()=>false);
 assert.equal(result.accepted,true);assert.equal(enemy.hp,0);assert.equal(enemy.alive,false);
 assert.ok(logs.some(s=>s.includes('集團齊射')&&s.includes('HP 0')));
 assert.equal(cardState.zones.graveyard.filter(x=>x===enemy.cardId).length,1);
 assert.equal(visuals.drain().filter(x=>x.state==='DEATH'&&x.unitId===enemy.id).length,1);
 assert.equal(TacticalEngine.occupantAt(state.units,enemy.x,enemy.y),null);
 for(const u of [reina,ophi])assert.deepEqual([u.moved,u.acted,u.waited],[true,true,true]);
}));

test('two archers pool one official volley per distinct enemy, not per occupied cell',()=>fixture(30,t=>{
 const {reina,ophi,enemy,survivor,skill,controller,map,logs,visuals}=t;
 survivor.footprint={width:2,height:2};
 survivor.character={...survivor.character,name:'多格目標'};
 survivor.hp=999;
 const aim=TacticalEngine.tile(map,4,2);
 assert.ok(TacticalEngine.aoeTiles(map,aim,skill.radius)
  .filter(tile=>TacticalEngine.occupiesCell(survivor,tile.x,tile.y)).length>=2);
 assert.equal(controller.executeMapSkill(reina,aim,skill),true);
 const receipts=logs.filter(text=>text.includes('｜集團齊射 → 多格目標｜'));
 assert.equal(receipts.length,1);
 assert.match(receipts[0],/物理 \d+＋魔法 [1-9]\d*｜/,'Ophi retains his distinct magical contribution');
 assert.ok(survivor.hp<999&&survivor.hp>0);
 assert.equal(enemy.alive,false,'a separate enemy is still affected');
 assert.match(logs.at(-1),/2 名弓手.*命中 2 名目標/);
 const action=visuals.drain().find(event=>event.skillId===skill.id&&event.projectileSources);
 assert.deepEqual(action.projectileSources,[reina.id,ophi.id]);
}));
import {ArrowProjectileVfx} from '../../js/arrow-projectile-vfx.js';
import {NATIVE_ROUTES} from '../../js/roster-native-factories.js';
import {MODEL_ROUTES,selectMotion,sampleMotionPhase} from '../../js/roster-battle-routes.js';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
import {readFileSync,readdirSync} from 'node:fs';

for(const size of [2,3])test(`actual canonical volley ${size} archers emits one committed body receipt and one arrow each without new attacks`,()=>fixture(30,t=>{
 const {reina,ophi,e,map,state,controller,skill,visuals,survivor,enemy}=t;
 const archers=[reina,ophi];
 if(size===3){
  const archer=e.unitRuntime.create({id:'archer3',characterId:'imperial_archer',team:'P',x:2,y:1,map,cores:state.battlefield.cores});
  assert.ok(archer);state.units.push(archer);archers.push(archer);
 }
 const before=reina.mana,prior=survivor.hp;
 assert.equal(controller.executeMapSkill(reina,TacticalEngine.tile(map,4,2),skill),true);
 const receipts=visuals.drain().filter(x=>x.type==='UNIT_ANIMATION'&&x.skillId===skill.id&&x.volleyPerSource);
 assert.deepEqual(receipts.map(x=>x.unitId),archers.map(x=>x.id));
 assert.deepEqual(receipts[0].projectileSources,archers.map(x=>x.id));
 assert.ok(receipts.slice(1).every(x=>!x.projectileSources));
 assert.equal(new Set(receipts.map(x=>x.sequence)).size,size);
 const clips=['Shot','Shot','Ranged_Bow_Release'];
 const pilot=Object.create(RosterRenderPilot.prototype),entries=new Map();
 for(let i=0;i<size;i++){
  const unit={characterId:archers[i].character.id,verticalMode:'GROUND'},ev=receipts[i];
  const spec=NATIVE_ROUTES[unit.characterId]??MODEL_ROUTES[unit.characterId];
  assert.equal(ev.state,'ATTACK');assert.equal(ev.hitCount,1);
  assert.equal(selectMotion(spec,unit,ev.state,ev),clips[i]);
  if(i<2)assert.equal(sampleMotionPhase(spec,ev.state,ev,.5),.63);
  entries.set(ev.unitId,{rosterPilot:{status:'loaded',spec,integratedBowSocket:()=>({x:i,y:1,z:2,clone(){return {x:i,y:1,z:2}}})}});
 }
 assert.equal(reina.mana,before-skill.manaCost);
 assert.ok(survivor.hp<prior);assert.equal(enemy.alive,false);
 for(const u of archers)assert.deepEqual([u.moved,u.acted,u.waited],[true,true,true]);
 const old=globalThis.BABYLON;
 class V{constructor(x,y,z){Object.assign(this,{x,y,z})}clone(){return new V(this.x,this.y,this.z)}static Distance(){return 2}}
 globalThis.BABYLON={Vector3:V};
 try{
  const vfx=new ArrowProjectileVfx({},{units:{entries,rosterPilot:pilot}});
  vfx.bowOrigin=u=>new V(u.x,1,u.y);vfx.impact=()=>new V(4,1,2);vfx.createArrow=()=>({});
  const snapshot={round:1,map:{id:'test'},units:archers};
  vfx.sync(snapshot,receipts);vfx.sync(snapshot,receipts);
  assert.equal(vfx.active.length,size);
  assert.equal(new Set(vfx.active.map(x=>x.sourceId)).size,size);
  assert.equal(vfx.active.filter(x=>x.release).length,2);
  for(let i=0;i<2;i++){
   const ev=receipts[i],entry=entries.get(ev.unitId),frames=[];
   const active={event:ev,startedAt:100,duration:600};
   Object.assign(entry.rosterPilot,{activeTicket:active,clipName:'Shot',active:{from:0,to:100,goToFrame(f){frames.push(f)}}});
   pilot.captureBowRelease(entry,active,400,1);
   const capture=pilot.bowReleaseCapture(entry,{sequence:ev.sequence,shotIndex:0});
   assert.deepEqual(capture.point,{x:i,y:1,z:2});assert.equal(capture.time,400);
   assert.deepEqual(frames,[63]);
  }
 }finally{globalThis.BABYLON=old;}
}));

test('Reina reference rig has actual draw-side socket at the calibrated release',async()=>{
 const base=new URL('../../assets/actors/native/reina/',import.meta.url);
 const {parseGLB,retarget}=await import(new URL('reference-model.js',base));
 const read=name=>{const bytes=readFileSync(new URL('reference-assets/'+name+'.glb',base));return parseGLB(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));};
 const rig=retarget(read('motion'),read('head')),duration=rig.clips.Shot.duration;
 const draw=rig.sample('Shot',duration*.60),release=rig.sample('Shot',duration*.63),recover=rig.sample('Shot',duration*.70);
 assert.ok(release.bowNock?.length===3&&release.bowNock.every(Number.isFinite));
 assert.deepEqual(release.bowNock,[.03341768280118249,-.5706769678885836,.04783283538404392]);
 for(const suffix of ['integrated.glb','integrated-mobile512.glb','integrated-mobile512-rgba.glb']){
  const bytes=readFileSync(new URL('../../assets/actors/pilot/reina-'+suffix,import.meta.url));
  const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  assert.ok(j.nodes.some(n=>n.name.endsWith('-Livia-bow-string')),suffix);
  assert.ok(j.animations.some(a=>a.name==='Shot'&&a.channels.length>0),suffix);
 }
 assert.notDeepEqual(draw.bowNock,recover.bowNock);
 assert.equal(rig.sample('Shot',duration*.90).bowNock,null);
 const source=readFileSync(new URL('reference-model.js',base),'utf8');
 assert.match(source,/props,bowNock:\(\)=>lastBowNock/);
});

test('all eligible bow contributors are accounted for: nine real clip routes, one missing authored asset',()=>{
 const cases=[['livia','Shot'],['kahn','Shot'],['darkelf_hexarcher','Ranged_Bow_Release'],['imperial_archer','Ranged_Bow_Release'],['reina','Shot'],['ophi','Shot'],['beast_centaur_archer','CT2_Centaur_BOW_Attack'],['angel_sentinel','Ranged_Bow_Release'],['angel_archer_hero','Ranged_Bow_Release']];
 const inventory=new URL('../../assets/actors/pilot/',import.meta.url);
 for(const [id,clip] of cases){
  const spec=NATIVE_ROUTES[id]??MODEL_ROUTES[id],base=(spec.assetId??id)+(NATIVE_ROUTES[id]?'-integrated':'');
  assert.equal(selectMotion(spec,{characterId:id,verticalMode:'GROUND'},'ATTACK',{type:'UNIT_ANIMATION',sequence:1,skillId:'reina_command_shot'}),clip);
  const files=readdirSync(inventory).filter(f=>f===base+'.glb'||f.startsWith(base+'-'));
  assert.ok(files.length>=2);
  for(const f of files){
   const buf=readFileSync(new URL(f,inventory)),json=JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)).toString());
   assert.ok(json.animations.some(a=>a.name===clip&&a.channels.length>0),f);
  }
 }
 assert.equal(selectMotion(MODEL_ROUTES.elf_ranger,{characterId:'elf_ranger',verticalMode:'GROUND'},'ATTACK',{type:'UNIT_ANIMATION',sequence:1,skillId:'reina_command_shot'}),null);
});
