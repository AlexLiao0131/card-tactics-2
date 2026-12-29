import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {validateOfficialDeck} from '../src/canonical-deck-rules.mjs';
import {canonicalTransportOptions,isCanonicalTransportSkill} from '../src/pvp-headless-transport.mjs';
import {isCanonicalDirectAttackSkill} from '../src/pvp-headless-engagement.mjs';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {VerticalMobilityEngine} from '../../js/vertical-mobility-engine.js';
import {EffectEngine} from '../../js/effect-engine.js';
import {ResourceEngine} from '../../js/resource-engine.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {VisualDatabase} from '../../js/visual-database.js';
const ids=['angel_penitent','angel_judicator','angel_sentinel','angel_soulkeeper'];
const deck=['angel_archer_hero_card',...ids.flatMap((id,i)=>Array(i===3?4:5).fill(id+'_card'))];
const flat=()=>({id:'angel-fixture',width:14,height:12,objects:[],tiles:Array.from({length:168},(_,i)=>({x:i%14,y:Math.floor(i/14),terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0}))});
const add=(map,id,team,characterId,x,y)=>UnitRuntimeEngine.create({id,team,characterId,x,y,map});
const hooks=()=>({canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s),onDefeated:u=>u.alive=false});
const skill=id=>SkillDatabase.get(id);
function setup(id='angel_soulkeeper',passengerId='imperial_archer'){
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1144});
 for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const make=(i,t,c,x,y)=>{const u=add(map,i,t,c,x,y);Object.assign(u,{moved:false,acted:false,waited:false});g.units.push(u);return u};
 const actor=make('actor','P',id,4,4),ally=make('ally','P',passengerId,5,4),enemy=make('enemy','E','vampire_gargoyle',8,4);
 return {g,map,actor,ally,enemy,make};
}
test('all five cards in official faction pack, legal diverse 20-card deck and distinct launch profiles',()=>{
 assert.equal(LoadoutDatabase.validate(),true);assert.ok(validateOfficialDeck(deck).valid);
 const auto=DeckEngine.autoBuild('ANGEL_SUPPLEMENT');
 assert.ok(DeckEngine.validate(auto).valid);assert.equal(new Set(auto).size,7);assert.ok(auto.every(x=>CardDatabase.get(x).faction==='ANGEL'));
 assert.deepEqual(PackDatabase.cards('ANGEL_SUPPLEMENT').map(c=>c.id),['angel_archer_hero_card',...ids.map(id=>id+'_card'),'spell_angel_last_mercy','spell_angel_sky_edict']);
 for(const id of ids){const c=LoadoutDatabase.resolveCharacter(id);assert.equal(c.race,'ANGEL');assert.equal(c.faction,'ANGEL');assert.equal(VisualDatabase.characterBattle(c.visualId).kind,'FIGURE');}
});
test('skywatch height increases only its vision; hero range and vision unchanged',()=>{
 const m=flat(),a=add(m,'a','P',ids[2],4,4),h=add(m,'h','P','angel_archer_hero',3,4),tile=TacticalEngine.tile(m,4,4);
 assert.equal(a.verticalState.mode,'FLYING');assert.equal(a.verticalState.altitude,2);
 const vision=TacticalEngine.effectiveVisionRange(a),old=TacticalEngine.effectiveVisionRange(h);
 assert.ok(VerticalMobilityEngine.setFlightAltitude(a,tile,3).ok);
 assert.equal(TacticalEngine.effectiveVisionRange(a),vision+1);
 assert.equal(TacticalEngine.effectiveVisionRange(h),old);
 assert.equal(skill('angel_sentinel_shot').range.max,4);assert.equal(skill('angel_bow_shot').range.max,5);
});
test('judgment damages actual gargoyle HP and reduces altitude one step; does not land',()=>{
 const map=flat(),a=add(map,'a','P',ids[1],4,4),b=add(map,'b','E','vampire_gargoyle',5,4),s=skill('angel_judicator_thrust');
 assert.ok(isCanonicalDirectAttackSkill(s));assert.ok(VerticalMobilityEngine.setFlightAltitude(b,TacticalEngine.tile(map,5,4),2).ok);
 const before=b.hp;assert.ok(TacticalEngine.canTarget(map,a,b,s));
 const out=createBattleResolution({random:()=>.1}).resolve({map,units:[a,b],initiator:a,target:b,skill:s},hooks());
 assert.ok(b.hp<before,JSON.stringify(out.results));assert.equal(b.verticalState.mode,'FLYING');assert.equal(b.verticalState.altitude,1);
});
test('judgment cannot force ground when target altitude is already minimum',()=>{
 const map=flat(),a=add(map,'a','P',ids[1],4,4),b=add(map,'b','E','vampire_gargoyle',5,4),s=skill('angel_judicator_thrust');
 const tile=TacticalEngine.tile(map,5,4),min=VerticalMobilityEngine.flightAltitudeRange(b).min;
 VerticalMobilityEngine.setFlightAltitude(b,tile,min);const hp=b.hp;
 createBattleResolution({random:()=>.1}).resolve({map,units:[a,b],initiator:a,target:b,skill:s},hooks());
 assert.ok(b.hp<hp);assert.equal(b.verticalState.mode,'FLYING');assert.equal(b.verticalState.altitude,min);
});
test('genuine guard interception earns one mark even with multi-hit; ordinary attacks do not',()=>{
 const map=flat(),p=add(map,'p','P',ids[0],5,5),ally=add(map,'ally','P','imperial_archer',4,5),enemy=add(map,'enemy','E','imperial_swordsman',3,5);
 const s={...skill(enemy.character.skills[0]),hitCount:2,power:.3};
 const b=createBattleResolution({random:()=>.1});UnitRuntimeEngine.syncLiveRoster([p,ally,enemy],map);
 assert.equal(p.verticalState.mode,'GROUND');assert.equal(VerticalMobilityEngine.capabilities(p).canFly,false);assert.equal(ResourceEngine.value(p,'redemption'),0);
 assert.equal(UnitRuntimeEngine.canUseSkill(p,skill('angel_redemption')),false);
 const guard=b.guardCandidates({map,units:[p,ally,enemy],target:ally,attacker:enemy,skill:s}).find(x=>x.guardian.id===p.id);
 assert.ok(guard);const shield=b.createGuardInterception(p,guard.profiles[0].id);
 const hp=p.hp;
 b.resolve({map,units:[p,ally,enemy],initiator:enemy,target:ally,skill:s,interception:shield,reaction:{type:'DEFENSE',methodId:guard.profiles[0].id}},hooks());
 assert.ok(p.hp<hp);assert.equal(ResourceEngine.value(p,'redemption'),1);
});
test('absolution requires three marks, keeps HP and statuses and grants low flight once through Worker',()=>{
 const w=setup('angel_penitent'),u=w.actor,cast=()=>resolveCanonicalPlayerCommand(w.g,{type:'CAST_SELF_UTILITY',unitId:'actor',skillId:'angel_redemption',variantId:null},0);
 assert.throws(cast);assert.equal(u.verticalState.mode,'GROUND');u.hp-=21;
 ResourceEngine.set(u,'redemption',3);const hp=u.hp;
 EffectEngine.apply({source:w.enemy,target:u,effect:{id:'TEST_BLEED',type:'DAMAGE_OVER_TIME',classification:'NEGATIVE',amount:2,duration:3}});
 assert.equal(cast().accepted,true);assert.equal(u.currentForm,'REDEEMED');assert.equal(u.verticalState.mode,'FLYING');assert.equal(u.verticalState.altitude,1);assert.equal(u.hp,hp);
 assert.ok(u.effects.some(e=>e.id==='TEST_BLEED'));assert.ok(u.acted&&u.waited);assert.equal(VerticalMobilityEngine.flightAltitudeRange(u).max,1);assert.throws(cast);
});
test('shared authoritative airlift rejects above-half health and heavy allies; legal near-death light ally is moved intact',()=>{
 const w=setup(),s=skill('angel_rescue_wounded'),u=w.actor,p=w.ally,heavy=w.make('heavy','P','angel_penitent',4,5);
 assert.ok(isCanonicalTransportSkill(s));heavy.hp=Math.floor(heavy.hp/3);
 const opts=()=>withCanonicalEngines(w.g,e=>canonicalTransportOptions(w.g,u,e));
 assert.ok(!opts().some(x=>x.targetId===p.id));assert.ok(!opts().some(x=>x.targetId===heavy.id));
 p.hp=Math.floor(p.character.combat.hp/2);const hp=p.hp;
 const option=opts().find(x=>x.skillId===s.id&&x.targetId===p.id);assert.ok(option);
 const dest=option.landingTiles.find(t=>t.x!==p.x||t.y!==p.y);assert.ok(dest);
 p.acted=true;p.waited=true;
 const response=resolveCanonicalPlayerCommand(w.g,{type:'CAST_TRANSPORT',unitId:u.id,skillId:s.id,targetId:p.id,x:dest.x,y:dest.y},0);
 assert.ok(response.accepted);assert.deepEqual([p.x,p.y],[dest.x,dest.y]);assert.equal(p.hp,hp);assert.ok(p.acted&&p.waited&&u.acted);
});
test('existing hero airlift remains legal at full HP',()=>{
 const w=setup('angel_archer_hero');
 assert.ok(withCanonicalEngines(w.g,e=>canonicalTransportOptions(w.g,w.actor,e)).some(x=>x.skillId==='angel_carry_ally'&&x.targetId===w.ally.id));
});


test('shield absorption, summoned attacker or protected summon never earns a redemption mark',()=>{
 for(const blocked of ['shield','attackerSummon','protectedSummon']){
  const map=flat(),p=add(map,'p','P',ids[0],5,5),ally=add(map,'ally','P','imperial_archer',4,5),enemy=add(map,'enemy','E','imperial_swordsman',3,5);
  const s={...skill(enemy.character.skills[0]),hitCount:2,power:.3};
  const b=createBattleResolution({random:()=>.1});UnitRuntimeEngine.syncLiveRoster([p,ally,enemy],map);
  if(blocked==='shield')EffectEngine.apply({source:p,target:p,effect:{id:'TEST_ABSORB',type:'SHIELD',classification:'POSITIVE',amount:99999,duration:2}});
  if(blocked==='attackerSummon')enemy.summonerId='summoner';
  if(blocked==='protectedSummon')ally.summonerId='summoner';
  const guard=b.guardCandidates({map,units:[p,ally,enemy],target:ally,attacker:enemy,skill:s}).find(x=>x.guardian.id===p.id);
  assert.ok(guard);const hp=p.hp;
  b.resolve({map,units:[p,ally,enemy],initiator:enemy,target:ally,skill:s,interception:b.createGuardInterception(p,guard.profiles[0].id),reaction:{type:'DEFENSE',methodId:guard.profiles[0].id}},hooks());
  if(blocked==='shield')assert.equal(p.hp,hp);else assert.ok(p.hp<hp);
  assert.equal(ResourceEngine.value(p,'redemption'),0,blocked);
 }
});
test('real Worker attack lowers the actual flying gargoyle without forced landing',()=>{
 const w=setup('angel_judicator');w.ally.x=1;w.ally.y=1;w.enemy.x=5;w.enemy.y=4;
 VerticalMobilityEngine.setFlightAltitude(w.enemy,TacticalEngine.tile(w.map,5,4),2);
 const hp=w.enemy.hp;w.g.randomState=1;
 const declare=resolveCanonicalPlayerCommand(w.g,{type:'DECLARE_ATTACK',attackerId:'actor',targetId:'enemy',skillId:'angel_judicator_thrust'},0);
 assert.equal(declare.accepted,true);const result=resolveCanonicalPlayerCommand(w.g,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
 assert.equal(result.accepted,true);assert.ok(w.enemy.hp<hp);assert.equal(w.enemy.verticalState.mode,'FLYING');assert.equal(w.enemy.verticalState.altitude,1);
});
test('Worker guard grants exactly one mark on committed redirected damage',()=>{
 const w=setup('imperial_swordsman');w.ally.x=1;w.ally.y=1;w.enemy.x=8;w.enemy.y=6;
 const target=w.make('target','E','imperial_archer',5,4),guardian=w.make('guardian','E','angel_penitent',5,5);
 const hp=guardian.hp,oldTargetHp=target.hp;w.g.randomState=1;
 const declare=resolveCanonicalPlayerCommand(w.g,{type:'DECLARE_ATTACK',attackerId:'actor',targetId:'target',skillId:'slash'},0);
 assert.ok(declare.accepted);
 const done=resolveCanonicalPlayerCommand(w.g,{type:'REACT_ATTACK',reaction:'GUARD',guardianId:'guardian',methodId:'angel_penitent_interception'},1);
 assert.ok(done.accepted);assert.equal(target.hp,oldTargetHp);assert.ok(guardian.hp<hp);assert.equal(ResourceEngine.value(guardian,'redemption'),1);
});
