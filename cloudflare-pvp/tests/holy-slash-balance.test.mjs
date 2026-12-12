import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand as call} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {officialEngagementForecast as forecast} from '../../js/battle-engagement-forecast.js';
function game(id,target,full=false,d=1,hymn=false){
 const deck=Array(20).fill('imperial_swordsman_card');
 let g=createOpeningGame({decks:[deck,deck],serverSeed:928931});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 const map=g.battlefield.map;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 map.objects=[];g.units.length=0;
 withCanonicalEngines(g,e=>{
  const a=e.unitRuntime.create({id:'attacker',characterId:id,team:'P',x:5,y:6,map}),
    b=e.unitRuntime.create({id:'defender',characterId:target,team:'E',x:5,y:6-d,map});
  if(full)e.unitRuntime.changeResource(a,'forestSoul',a.resources.forestSoul.max);
  a.facing='N';b.facing='S';delete a._runtimeMap;delete b._runtimeMap;g.units.push(a,b);
  if(hymn){const singer=e.unitRuntime.create({id:'singer',characterId:'angel_archer_hero',team:'P',x:5,y:7,map});delete singer._runtimeMap;g.units.push(singer);}
 });
 assert.equal(call(g,{type:'END_CARD_PHASE'},0).accepted,true);
 if(hymn)assert.equal(call(g,{type:'CAST_EFFECT_SKILL',unitId:'singer',targetId:'singer',skillId:'angel_hymn'},0).accepted,true);
 return g;
}
for (const [target,reaction,ward,ordinary,actual] of [
 ['livia','ACCEPT',0,183,183],['imperial_heavy_guard','ACCEPT',0,123,123],
 ['imperial_heavy_guard','DEFENSE',0,123,92],
 ['imperial_heavy_guard','ACCEPT',100,123,23],['imperial_heavy_guard','ACCEPT',300,123,0]
])test(`聖劍斬 ${target} ${reaction} ward=${ward}`,()=>{
 const g=game('church_templar_hero',target),[a,b]=g.units,before=b.hp;
 const p=withCanonicalEngines(g,e=>{
   if(ward)assert(e.effect.apply({source:b,target:b,effect:{type:'SHIELD',id:'audit',classification:'POSITIVE',duration:2,amount:ward}}).applied);
   const s=e.unitRuntime.skillForUnit(a,S.get('templar_holy_slash'));
   assert.equal(s.power,1.2);
   assert.equal(e.battleResolution.previewInherentBonus(a,b,s),66);
   assert.equal(e.battleResolution.previewInherentBonus(a,b,s,{critical:true}),98);
   const charge=e.unitRuntime.skillForUnit(a,S.get('templar_charge'));
   assert.equal(e.battleResolution.previewInherentBonus(a,b,charge),94);
   return forecast({map:g.battlefield.map,attacker:a,defender:b,units:g.units,skill:s,environmentState:g.environmentState,unitRuntime:e.unitRuntime,resolution:e.battleResolution});
 });
 assert.equal(p.normalDamage,ordinary);
 if(reaction==='DEFENSE')assert.equal(p.defenseMethods.find(m=>m.id==='large_shield_guard')?.damageIfBlocked,actual);
 assert(call(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:b.id,skillId:'templar_holy_slash'},0).accepted);
 g.randomState=3;
 const done=call(g,{type:'REACT_ATTACK',reaction,...(reaction==='DEFENSE'?{methodId:'large_shield_guard'}:{})},1);
 assert(done.accepted&&done.engagement[0].hit&&!done.engagement[0].crit);
 assert.equal(before-b.hp,actual);
 console.log(JSON.stringify({target,reaction,ward,ordinary,actual,hpAfter:b.hp}));
});
test('Fervor still grants exactly one follow-up and one Holy Power total',()=>{
 const g=game('church_templar_hero','imperial_heavy_guard'),[a,b]=g.units;
 b.hp=1000;
 const initial=a.resources.holyPower.value;
 assert(call(g,{type:'DECLARE_ATTACK',attackerId:a.id,targetId:b.id,skillId:'templar_holy_slash'},0).accepted);
 let found=null;
 for(let seed=1;seed<=500;seed++){
   const clone=structuredClone(g);clone.randomState=seed;
   const r=call(clone,{type:'REACT_ATTACK',reaction:'ACCEPT'},1);
   assert(r.accepted);
   if(r.engagement[0].crit){found={seed,r,clone};break;}
 }
 assert(found,'canonical state RNG produced a reproducible crit');
 const impacts=found.r.engagement.filter(q=>q.skillId==='templar_holy_slash');
 assert.equal(impacts.length,2);
 assert.equal(found.clone.units[0].resources.holyPower.value,initial+1);
 console.log(JSON.stringify({fervorSeed:found.seed,startingHolyPower:initial,finalHolyPower:found.clone.units[0].resources.holyPower.value,impacts:impacts.map(x=>({damage:x.damage,crit:x.crit}))}));
});

test('Core preview and local attack agree on 80% rider and existing physical damage',()=>{
 const g=game('church_templar_hero','livia'),[a,b]=g.units;
 const core={owner:'ENEMY',hp:600,defense:30};
 const target={id:'enemy-core',kind:'CORE',team:'E',alive:true,x:b.x,y:b.y,z:b.z,core};
 g.units.pop();
 withCanonicalEngines(g,e=>{
   const s=e.unitRuntime.skillForUnit(a,S.get('templar_holy_slash'));
   const ctx={effectiveSkill:(_u,skill)=>skill,consumeSkill:()=>true,
     actionState:()=>({map:g.battlefield.map,environmentState:g.environmentState}),
     damageCore:(_owner,amount)=>{core.hp-=amount;},
     setSelectedSkill:()=>{},setSelectedSkillVariant:()=>{},setMode:()=>{},render:()=>{}};
   const controller=globalThis.TacticalActionController.create(ctx);
   const physical=Math.round(a.character.combat.atk*1.2-core.defense);
   assert.equal(controller.previewCoreAttack(a,target,s),physical+66);
   assert.equal(controller.resolveDirectTargetAttack(a,target,s),true);
   assert.equal(600-core.hp,physical+66);
   console.log(JSON.stringify({corePhysical:physical,bonus:66,hpLoss:600-core.hp}));
 });
});
