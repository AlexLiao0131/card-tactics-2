import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {validateOfficialDeck} from '../src/canonical-deck-rules.mjs';
import {isCanonicalDirectEffectSkill} from '../src/pvp-headless-effect-skills.mjs';
import {isCanonicalDirectAttackSkill} from '../src/pvp-headless-engagement.mjs';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {VerticalMobilityEngine} from '../../js/vertical-mobility-engine.js';
import {EffectEngine,createEffectEngine} from '../../js/effect-engine.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {VisualDatabase} from '../../js/visual-database.js';
import {resolveActor,MODEL_ROUTES,GROUND_GAIT,selectMotion} from '../../js/roster-battle-routes.js';
import {PackEngine} from '../../js/pack-engine.js';
import {DeathLifecycleEngine} from '../../js/death-lifecycle-engine.js';
const ids=['vampire_swordsman','vampire_assassin','vampire_gargoyle','vampire_blood_mage'];
const attacks=['vampire_bleeding_slash','vampire_night_blades','gargoyle_rend','vampire_blood_needle'];
const deck=['seraphina_card',...ids.flatMap((id,i)=>Array(i===3?4:5).fill(id+'_card'))];
const flat=()=>({id:'blood-fixture',width:14,height:12,objects:[],tiles:Array.from({length:168},(_,i)=>({x:i%14,y:Math.floor(i/14),terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null}))});
const add=(map,id,team,char,x,y)=>UnitRuntimeEngine.create({id,team,characterId:char,x,y,map});
const bleed={type:'DAMAGE_OVER_TIME',id:'BLEEDING',name:'流血',classification:'NEGATIVE',amount:12,duration:3};
const hooks=()=>({canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>u.alive=false});
const hit=(map,a,b,s)=>TacticalEngine.resolve(map,a,b,s,{forceHit:true,disableCrit:true}).result;
function setup(char='vampire_blood_mage'){
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const make=(id,team,c,x,y)=>{const u=add(map,id,team,c,x,y);Object.assign(u,{moved:false,acted:false,waited:false});g.units.push(u);return u};
 const actor=make('actor','P',char,3,4),ally=make('ally','P',ids[0],4,4),enemy=make('enemy','E','imperial_swordsman',6,4);
 const garg=make('garg','P',ids[2],4,5);return {g,map,actor,ally,enemy,garg,make};
}
test('four ordinary cards and one hero form an official 20-card deck; exact original stats and two mage skills',()=>{
 assert.equal(LoadoutDatabase.validate(),true);assert.equal(validateOfficialDeck(deck).valid,true);
 assert.equal(DeckEngine.validate(DeckEngine.autoBuild('VAMPIRE_SUPPLEMENT')).valid,true);
 assert.ok(DeckEngine.autoBuild('VAMPIRE_SUPPLEMENT').every(id=>CardDatabase.get(id).faction==='VAMPIRE'));
 assert.deepEqual(PackEngine.open('VAMPIRE_FIXED').cards,[...ids.map(id=>id+'_card'),'spell_vampire_blood_trace','spell_vampire_pact_ward']);
 for(let i=0;i<ids.length;i++){
  const c=LoadoutDatabase.resolveCharacter(ids[i]);assert.equal(c.faction,'VAMPIRE');assert.equal(CardDatabase.get(ids[i]+'_card').unitType,'UNIT');
  assert.equal(c.skills.length,i===3?2:1);assert.equal(VisualDatabase.characterBattle(c.visualId).kind,'FIGURE');
  assert.ok(c.passives.includes('BLOOD_PACT')&&c.passives.includes('BLOOD_HUNT'));
  assert.equal(isCanonicalDirectAttackSkill(SkillDatabase.get(attacks[i])),true);
  assert.equal(resolveActor({characterId:ids[i]}),ids[i]);
 }
 assert.equal(isCanonicalDirectEffectSkill(SkillDatabase.get('vampire_blood_sacrifice')),true);
 assert.deepEqual(LoadoutDatabase.resolveCharacter('vampire_gargoyle').armor.types,['HEAVY']);
});
test('Blood Pact is same-side hero presence, +3 each attribute, no healing/stacking/dispelling; hero death removes immediately',()=>{
 const map=flat(),units=ids.map((id,i)=>add(map,'u'+i,'P',id,3,i+1));
 const hero=add(map,'hero','P','seraphina',1,1),enemyHero=add(map,'enemyHero','E','seraphina',9,9);
 const baseline=units.map(u=>({...u.character.attributes,hp:u.hp,maxHp:u.character.combat.hp}));
 UnitRuntimeEngine.syncLiveRoster([...units,enemyHero],map);
 assert.ok(units.every((u,i)=>u.character.attributes.str===baseline[i].str));
 UnitRuntimeEngine.syncLiveRoster([...units,hero,enemyHero],map);
 for(let i=0;i<4;i++){
  for(const key of ['str','agi','int','wil','vit','luk'])assert.equal(units[i].character.attributes[key],baseline[i][key]+3);
  assert.equal(units[i].hp,baseline[i].hp);assert.ok(units[i].character.combat.hp>baseline[i].maxHp);
  assert.ok(!EffectEngine.positiveBuffChoices(units[i]).some(e=>e.id==='BLOOD_PACT_ACTIVE'));
 }
 const another=add(map,'hero2','P','seraphina',2,1);
 UnitRuntimeEngine.syncLiveRoster([...units,hero,another,enemyHero],map);
 assert.ok(units.every((u,i)=>u.character.attributes.str===baseline[i].str+3));
 another.alive=false;another.hp=0;hero.hp=0;
 const ctl=DeathLifecycleEngine.create({stageEvent:()=>{},pushLog:()=>{},round:()=>1,units:()=>[...units,hero,another,enemyHero],cardStateFor:()=>null});
 ctl.finalize(hero);assert.ok(units.every((u,i)=>u.character.attributes.str===baseline[i].str&&u.hp===baseline[i].hp));
 hero.alive=true;hero.hp=100;units[0].hp=100;UnitRuntimeEngine.syncLiveRoster([...units,hero],map);assert.equal(units[0].hp,100);
});
test('Night Hunt uses existing visibility and movement state; stealth belongs only to assassin, dawn clears both',()=>{
 const map=flat(),units=ids.map((id,i)=>add(map,'u'+i,'P',id,6,i+3));
 const base=units.map(u=>({move:u.character.combat.move,vision:TacticalEngine.effectiveVisionRange(u,{timeOfDay:'DAY'})}));
 EffectEngine.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map});
 assert.ok(units.every((u,i)=>u.character.combat.move===base[i].move+1&&TacticalEngine.effectiveVisionRange(u,{timeOfDay:'NIGHT'})===base[i].vision+2));
 assert.equal(EffectEngine.isStealthed(units[1]),true);assert.equal(EffectEngine.isStealthed(units[0]),false);
 EffectEngine.breakStealth(units[1],'ACTION');EffectEngine.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map});
 assert.equal(EffectEngine.isStealthed(units[1]),false);
 EffectEngine.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map,rearmTeam:'P'});assert.equal(EffectEngine.isStealthed(units[1]),true);
 EffectEngine.syncConditionalPassives(units,{timeOfDay:'DAY'},{map});assert.ok(units.every((u,i)=>u.character.combat.move===base[i].move&&!EffectEngine.isStealthed(u)));
});
test('each unit can inflict the same 12×3 bleeding, no blood from blocked hits, no stone bleeding',()=>{
 for(let i=0;i<4;i++){
  const map=flat(),a=add(map,'a','P',ids[i],3,4),b=add(map,'b','E','imperial_swordsman',i===3?5:4,4);
  const skill=SkillDatabase.get(attacks[i]);a.hp-=50;const hpBefore=a.hp,engine=createBattleResolution({random:()=>.4});
  const out=engine.resolve({map,units:[a,b],initiator:a,target:b,skill},hooks());
  assert.ok(out.results[0].result.damage>0,ids[i]);const e=b.effects.find(e=>e.id==='BLEEDING');assert.equal(e.amount,12);assert.equal(e.remaining,3);assert.equal(a.hp,hpBefore);
 }
 const m=flat(),a=add(m,'a','P',ids[0],3,4),b=add(m,'b','E','imperial_swordsman',4,4),stone=add(m,'stone','E',ids[2],6,4);
 EffectEngine.apply({source:b,target:b,effect:{id:'TEST_SHIELD',type:'SHIELD',classification:'POSITIVE',amount:1000,duration:2}});
 createBattleResolution({random:()=>.4}).resolve({map:m,units:[a,b],initiator:a,target:b,skill:SkillDatabase.get(attacks[0])},hooks());assert.ok(!EffectEngine.hasEffect(b,'BLEEDING'));
 assert.equal(EffectEngine.apply({source:a,target:stone,effect:bleed}).applied,false);
});
test('Bloodthirst +20% before contact and heal 25% of actual HP loss, including magic; gargoyle does neither',()=>{
 for(let i=0;i<4;i++){
  const m=flat(),a=add(m,'a','P',ids[i],3,4),b=add(m,'b','E','imperial_swordsman',i===3?5:4,4),s=SkillDatabase.get(attacks[i]);
  const normal=hit(m,a,b,s);EffectEngine.apply({source:a,target:b,effect:bleed});const marked=hit(m,a,b,s);
  if(i===2)assert.equal(marked.damage,normal.damage);else assert.equal(marked.targetDamageMultiplier,1.2);
  a.hp-=80;const hpBefore=a.hp;
  const out=createBattleResolution({random:()=>.4}).resolve({map:m,units:[a,b],initiator:a,target:b,skill:s},hooks());
  const damage=out.results[0].result.damage;assert.equal(a.hp-hpBefore,i===2?0:Math.round(damage*.25),ids[i]);
  assert.equal(b.effects.filter(e=>e.id==='BLEEDING').length,1);
 }
});
test('real Worker HP transfer pays exact life even with shield; heal caps, rejects self, stone, full and insufficient life',()=>{
 const w=setup();w.ally.hp-=100;w.garg.hp-=100;w.actor.hp-=10;
 const cast=target=>resolveCanonicalPlayerCommand(w.g,{type:'CAST_EFFECT_SKILL',unitId:'actor',skillId:'vampire_blood_sacrifice',targetId:target},0);
 const u=w.actor,b=w.ally;const aHP=u.hp,tHP=b.hp;
 EffectEngine.apply({source:u,target:u,effect:{id:'TEST_SHIELD',type:'SHIELD',classification:'POSITIVE',amount:100,duration:2}});
 assert.throws(()=>cast('actor'));assert.throws(()=>cast('garg'));assert.throws(()=>cast('enemy'));assert.equal(u.hp,aHP);
 u.hp=30;assert.throws(()=>cast('ally'));assert.equal(u.hp,30);u.hp=aHP;
 assert.equal(cast('ally').accepted,true);assert.equal(u.hp,aHP-30);assert.equal(b.hp,tHP+60);assert.equal(EffectEngine.shieldHp(u),100);assert.ok(u.acted&&u.waited);
 assert.throws(()=>cast('ally'));
});
test('gargoyle uses native flight control and ground defense bonus; repeated toggles do not stack',()=>{
 const w=setup(ids[2]),u=w.actor,base=u._effectBaseCombat.def;
 assert.equal(u.verticalState.mode,'GROUND');assert.equal(u.character.combat.def,Math.round(base*1.25));
 const adjust=steps=>resolveCanonicalPlayerCommand(w.g,{type:'ADJUST_FLIGHT_ALTITUDE',unitId:'actor',steps},0);
 assert.equal(adjust(1).accepted,true);assert.equal(u.verticalState.mode,'FLYING');assert.equal(u.character.combat.def,base);
 for(let i=0;i<5&&u.verticalState.mode==='FLYING';i++)adjust(-1);
 assert.equal(u.verticalState.mode,'GROUND');assert.equal(u.character.combat.def,Math.round(base*1.25));assert.ok(!u.acted&&!u.waited);
});
test('worker projection retains the two blood mage skills and valid target rule',()=>{
 const w=setup();w.ally.hp-=80;w.garg.hp-=80;
 const snap=tacticalDebugProjection(w.g,0),u=snap.units.find(u=>u.id==='actor');
 const aim=u.aimOptions.find(a=>a.skillId==='vampire_blood_sacrifice');
 assert.ok(aim.actionableTiles.some(t=>t.x===w.ally.x&&t.y===w.ally.y));
 assert.ok(!aim.actionableTiles.some(t=>t.x===w.garg.x&&t.y===w.garg.y));
});
test('canonical Worker direct attacks all four can inflict authored bleed; no parallel combat path',()=>{
 for(let i=0;i<4;i++){
  const w=setup(ids[i]);w.ally.x=1;w.garg.x=1;w.enemy.x=i===3?5:4;w.enemy.y=4;
  w.g.randomState=1;
  const res=resolveCanonicalPlayerCommand(w.g,{type:'DECLARE_ATTACK',attackerId:'actor',targetId:'enemy',skillId:attacks[i]},0);assert.equal(res.accepted,true);
  const done=resolveCanonicalPlayerCommand(w.g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);assert.equal(done.accepted,true);
  assert.ok(w.enemy.hp<w.enemy.character.combat.hp,ids[i]);assert.ok(w.enemy.effects.some(e=>e.id==='BLEEDING'),ids[i]);
 }
});
test('hero deployment immediately updates existing allies; Worker cloned state maintains and removes contract',()=>{
 const w=setup(ids[0]);const a=w.actor;
 const original=a.character.attributes.str;
 const hero=w.make('hero','P','seraphina',2,4);
 withCanonicalEngines(w.g,e=>e.unitRuntime.syncLiveRoster(w.g.units));
 assert.equal(a.character.attributes.str,original+3);
 const restored=structuredClone(w.g);
 withCanonicalEngines(restored,e=>e.unitRuntime.syncLiveRoster(restored.units));
 assert.equal(restored.units.find(u=>u.id==='actor').character.attributes.str,original+3);
 hero.hp=0;hero.alive=false;
 withCanonicalEngines(w.g,e=>e.unitRuntime.syncLiveRoster(w.g.units));
 assert.equal(a.character.attributes.str,original);
});
test('Blood sacrifice caps healing to missing HP and cannot target an uninjured ally',()=>{
 const w=setup();const before=w.actor.hp;
 const cast=()=>resolveCanonicalPlayerCommand(w.g,{type:'CAST_EFFECT_SKILL',unitId:'actor',skillId:'vampire_blood_sacrifice',targetId:'ally'},0);
 assert.throws(cast);assert.equal(w.actor.hp,before);
 w.ally.hp-=12;assert.equal(cast().accepted,true);
 assert.equal(w.actor.hp,before-30);assert.equal(w.ally.hp,w.ally.character.combat.hp);
});

test('independent blood GLBs preserve mobile routes, authored animation and normalized release card art',()=>{
 for(let i=0;i<ids.length;i++){
  const id=ids[i],actor=resolveActor({characterId:id}),spec=MODEL_ROUTES[actor];
  assert.equal(actor,id);const names=Object.values(spec.skills||{});
  for(const ext of id==='vampire_gargoyle'?['.glb','-mobile512-rgba.glb']:['.glb','-mobile512-rgba.glb','-mobile512.glb']){
   const path=new URL('../../assets/actors/pilot/'+actor+ext,import.meta.url);
   const bytes=fs.readFileSync(path);assert.equal(bytes.readUInt32LE(0),0x46546c67);
   const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
   const clips=new Set(json.animations.map(a=>a.name));
   for(const name of names)assert.ok(clips.has(name),actor+' '+name);
   assert.ok(clips.has(selectMotion(spec,{verticalMode:'GROUND'},'IDLE',{},GROUND_GAIT[actor])));
   if(id==='vampire_gargoyle')assert.ok(clips.has(selectMotion(spec,{verticalMode:'FLYING'},'IDLE',{},GROUND_GAIT[actor])));
   assert.ok(bytes.length>1000);
   if(ext==='-mobile512-rgba.glb'){
    const seen=new Set(),stack=[...json.scenes[json.scene??0].nodes];let triangles=0,draws=0;
    while(stack.length){const i=stack.pop();if(seen.has(i))continue;seen.add(i);const node=json.nodes[i];stack.push(...(node.children||[]));if(node.mesh!=null)for(const p of json.meshes[node.mesh].primitives){triangles+=json.accessors[p.indices??p.attributes.POSITION].count/3;draws++;}}
    assert.ok(triangles<(22000),id+' '+triangles);assert.ok(draws<=50,id+' '+draws);
   }
  }
  const art=fs.readFileSync(new URL('../../assets/images/cards/units/'+id+'.png',import.meta.url));
  assert.equal(art.subarray(0,8).toString('hex'),'89504e470d0a1a0a',id+' PNG signature');
  assert.equal(art.subarray(12,16).toString('ascii'),'IHDR');
  assert.equal(art.readUInt32BE(16),1024);
  assert.equal(art.readUInt32BE(20),1536);
  assert.equal(art[25],6,id+' RGBA card art');
  assert.ok(art.length>1000,id+' actual card asset');
 }
 assert.ok(!MODEL_ROUTES.angel_archer_hero.skills.gargoyle_rend,'ordinary prototype must not change hero route');
});

test('airborne gargoyle cannot use the native altitude control to land on a wall',()=>{
 const map=flat(),g=add(map,'g','P',ids[2],3,4),tile=TacticalEngine.tile(map,3,4);
 assert.equal(VerticalMobilityEngine.setMode(g,tile,'FLYING').ok,true);tile.terrain='WALL';
 assert.equal(VerticalMobilityEngine.setMode(g,tile,'GROUND').reason,'GROUND_FOOTING_BLOCKED');
 assert.equal(g.verticalState.mode,'FLYING');
 tile.terrain='PLAIN';assert.equal(VerticalMobilityEngine.setMode(g,tile,'GROUND').ok,true);
});
test('XL 40 ordinary units plus hero across night transitions, derived status is bounded and no stat drift',()=>{
 const map={id:'XL-blood',width:32,height:22,objects:[],tiles:Array.from({length:704},(_,i)=>({x:i%32,y:Math.floor(i/32),terrain:'PLAIN',elevation:0,waterDepth:0}))};
 const units=Array.from({length:40},(_,i)=>add(map,'m'+i,'P',ids[i%4],i%20,Math.floor(i/20)+2));
 const hero=add(map,'hero','P','seraphina',0,0);
 const base=units.map(u=>({attrs:{...u.character.attributes},hp:u.hp,move:u.character.combat.move}));
 UnitRuntimeEngine.syncLiveRoster([...units,hero],map);
 const start=performance.now();
 for(let n=0;n<16;n++){
  const night=n%2===0;
  EffectEngine.syncConditionalPassives([...units,hero],{timeOfDay:night?'NIGHT':'DAY'},{map,rearmTeam:'P'});
  UnitRuntimeEngine.syncLiveRoster([...units,hero],map);
  for(let i=0;i<40;i++){
   const u=units[i];assert.equal(u.character.attributes.str,base[i].attrs.str+3);
   assert.equal(u.character.combat.move,base[i].move+(night?1:0));assert.equal(u.hp,base[i].hp);
   assert.equal(u.effects.filter(e=>e.id==='BLOOD_PACT_ACTIVE').length,1);assert.ok(u.effects.length<=3);
  }
 }
 hero.alive=false;hero.hp=0;UnitRuntimeEngine.syncLiveRoster([...units,hero],map);
 assert.ok(units.every((u,i)=>u.character.attributes.str===base[i].attrs.str));
 console.log('XL 40+1 conditional lifecycle 16 transitions ms',Math.round(performance.now()-start));
});

test('nightshade detection ends the authored concealment globally; a second adjacent ally can attack normally',()=>{
 const map=flat(),a=add(map,'assassin','E','vampire_assassin',4,4),spot=add(map,'spot','P','imperial_swordsman',3,4),other=add(map,'other','P','imperial_swordsman',5,4),far=add(map,'far','P','imperial_swordsman',8,4),units=[a,spot,other,far],old=globalThis.EffectEngine;
 let draws=0;const E=createEffectEngine({random:()=>{draws++;return 0;}});globalThis.EffectEngine=E;
 try{
  E.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map});assert.equal(draws,1,'already-adjacent observer is checked when night begins');assert.equal(E.isStealthed(a),false);assert.equal(E.directTargetAllowed(other,a),true);
  const skill=SkillDatabase.get('slash');assert.ok(skill);assert.equal(TacticalEngine.canTarget(map,other,a,skill,{timeOfDay:'NIGHT'}),true);assert.equal(TacticalEngine.canTarget(map,far,a,skill,{timeOfDay:'NIGHT'}),false,'no range bypass');
  E.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map});assert.equal(draws,1,'no repeated RNG or immediate rearm after detection');
 }finally{globalThis.EffectEngine=old;}
});
test('failed nightshade contact remains concealed without a repeated same-contact roll; dawn clears it',()=>{
 const map=flat(),a=add(map,'assassin','E','vampire_assassin',4,4),spot=add(map,'spot','P','imperial_swordsman',3,4),units=[a,spot];let calls=0;const E=createEffectEngine({random:()=>{calls++;return .99;}});
 E.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map});assert.equal(calls,1);assert.equal(E.isStealthed(a),true);assert.equal(E.directTargetAllowed(spot,a),false);
 E.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map});E.resolveProximityReveal(spot,units);assert.equal(calls,1);assert.equal(E.isStealthed(a),true);
 E.syncConditionalPassives(units,{timeOfDay:'DAY'},{map});assert.equal(E.isStealthed(a),false);
});
test('old save with confirmed spotted nightshade is immediately revealed, without extra dice rolls',()=>{
 const map=flat(),a=add(map,'assassin','E','vampire_assassin',4,4),spot=add(map,'spot','P','imperial_swordsman',3,4),other=add(map,'other','P','imperial_swordsman',5,4),units=[a,spot,other];let calls=0;const E=createEffectEngine({random:()=>{calls++;return .99;}});
 E.applyStealth(a,{id:'VAMPIRE_NIGHT_STEALTH',detectionRange:1});a._nightStealthArmed=true;const e=a.effects.find(x=>x.id==='VAMPIRE_NIGHT_STEALTH');e.detectedBy=['spot'];e.checkedBy=['spot'];
 E.syncConditionalPassives(units,{timeOfDay:'NIGHT'},{map});assert.equal(calls,0);assert.equal(E.isStealthed(a),false);assert.equal(E.directTargetAllowed(other,a),true);
});
test('ordinary stealth retains observer-specific detection and does not globally break',()=>{
 const map=flat(),a=add(map,'thief','E','imperial_swordsman',4,4),spot=add(map,'spot','P','imperial_swordsman',3,4),other=add(map,'other','P','imperial_swordsman',5,4);const E=createEffectEngine({random:()=>0});
 E.applyStealth(a,{id:'STEALTH',detectionRange:1});E.resolveProximityReveal(spot,[a,spot]);assert.equal(E.isStealthed(a),true);assert.equal(E.directTargetAllowed(spot,a),true);assert.equal(E.directTargetAllowed(other,a),false);
});
test('Worker canonical effect scope also reveals the nightshade for the other legal attacker',()=>{
 const {g,map}=setup();g.units.length=0;const a=add(map,'assassin','E','vampire_assassin',4,4),spot=add(map,'spot','P','imperial_swordsman',3,4),other=add(map,'other','P','imperial_swordsman',5,4);g.units.push(a,spot,other);g.randomState=1972;g.environmentState={...g.environmentState,timeOfDay:'NIGHT'};
 withCanonicalEngines(g,({effect})=>{effect.syncConditionalPassives(g.units,g.environmentState,{map});assert.equal(effect.isStealthed(a),false);assert.equal(TacticalEngine.canTarget(map,other,a,SkillDatabase.get('slash'),g.environmentState),true);});
});
