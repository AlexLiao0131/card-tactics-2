import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {createOfficialBattlefield} from '../src/pvp-battlefield.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {HydrologyEngine} from '../../js/hydrology-engine.js';
import '../../js/battle-environment-controller.js';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {UnitAnimationEngine} from '../../js/unit-animation-engine.js';
import {isCanonicalImmediateMapSkill} from '../src/pvp-headless-map-skills.mjs';
const skill=SkillDatabase.get('sea_cataclysm_tsunami');
const deck=Array(20).fill('sea_tide_mage_card');
function setup(count=5,{xl=false}={}){
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 if(xl)g.battlefield.map=createOfficialBattlefield({serverSeed:1234,mapSize:'XLARGE'}).map;
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const make=(id,team,x,y,characterId='sea_tide_mage',facing='E')=>{
  const u=UnitRuntimeEngine.create({id,team,characterId,x,y,map});
  Object.assign(u,{z:0,facing,acted:false,waited:false,moved:false});g.units.push(u);return u;
 };
 const mages=Array.from({length:count},(_,i)=>make('m'+i,'P',3,i+1));
 return {g,map,mages,make};
}
const plan=w=>TacticalEngine.tsunamiFormationPlan(w.map,w.g.units,w.mages[0],skill,w.g.environmentState,{canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s)});
const cast=w=>resolveCanonicalPlayerCommand(w.g,{type:'CAST_MAP_SKILL',unitId:'m0',skillId:skill.id,x:3,y:1},0);
const volume=map=>map.tiles.reduce((sum,t)=>sum+Number(t.waterDepth||0),0);
test('requires five distinct contiguous ready same-team same-facing mages; exact group selected',()=>{
 const w=setup(4);assert.equal(plan(w),null);
 const fifth=w.make('m4','P',3,5);w.mages.push(fifth);
 assert.equal(plan(w).members.length,5);
 const sixth=w.make('m5','P',3,6);assert.equal(plan(w).members.length,5);assert.ok(!plan(w).members.includes(sixth));
 for(const [key,bad,good] of [['facing','W','E'],['acted',true,false],['waited',true,false],['team','E','P'],['z',1,0],['mana',29,fifth.mana]]){
  fifth[key]=bad;assert.equal(plan(w),null,key);fifth[key]=good;
 }
 fifth.y=7;sixth.y=8;assert.equal(plan(w),null);
});
test('incomplete formation is rejected before mana or map changes',()=>{
 const w=setup(4),before=w.mages.map(u=>u.mana),v=volume(w.map);
 assert.throws(()=>cast(w));assert.deepEqual(w.mages.map(u=>u.mana),before);assert.equal(volume(w.map),v);
 assert.ok(w.mages.every(u=>!u.acted&&!u.waited));assert.equal(w.g.environmentState.formationTsunamiUsed,undefined);
});
test('real Worker command spends exactly 30 MP per caster, commits all five, one match use survives cloned state',()=>{
 const w=setup(5),before=w.mages.map(u=>u.mana),v=volume(w.map);
 const enemy=w.make('enemy','E',6,2,'imperial_swordsman','W');
 UnitAnimationEngine.clear();assert.equal(isCanonicalImmediateMapSkill(skill),true);
 assert.ok(w.mages[0].character.skills.includes(skill.id));
 assert.ok(!SkillDatabase.inspect(skill).description.includes('undefined'));assert.ok(!SkillDatabase.inspect(skill).description.includes('水盾'));
 assert.equal(cast(w).accepted,true);
 assert.ok(w.mages.every((u,i)=>u.mana===before[i]-30&&u.acted&&u.waited&&u.moved));
 assert.ok(volume(w.map)>v);assert.ok(enemy.x>6||enemy.waterInteraction?.state);
 const events=UnitAnimationEngine.drain();assert.equal(events.filter(e=>e.type==='ROGUE_WAVE'&&e.fullMap).length,1);assert.equal(events.filter(e=>e.skillId===skill.id&&e.state==='CAST').length,5);
 const wave=events.find(e=>e.type==='ROGUE_WAVE'&&e.fullMap),force=events.find(e=>e.unitId===enemy.id&&e.kind==='FORCED_MOVE'),caster=events.find(e=>e.unitId==='m0'&&e.state==='CAST');
 assert.ok(force&&caster);assert.equal(force.waveContactSequence,wave.sequence);assert.equal(force.afterSequence,caster.sequence);assert.equal(force.waveSweep,undefined,'tsunami retains passive force, not rogue wave roll');
 w.g.lastPresentation={revision:7,events,visibleBefore:[w.mages.map(u=>u.id),[]]};
 for(const seat of [0,1]){
   const snap=projectCanonicalRendererSnapshot(w.g,seat,7);
   const publicWaves=snap.presentation.battleEvents.filter(e=>e.type==='ROGUE_WAVE'&&e.fullMap);
   assert.equal(publicWaves.length,1);assert.equal(publicWaves[0].cells.length,w.map.tiles.length);
   assert.ok(!('sourceUnitId' in publicWaves[0])&&!('unitId' in publicWaves[0]));
 }
 assert.equal(w.g.environmentState.formationTsunamiUsed.P,true);
 const cloned=structuredClone(w.g.environmentState);assert.equal(cloned.formationTsunamiUsed.P,true);
 for(const u of w.mages)Object.assign(u,{acted:false,waited:false,moved:false,mana:100});
 assert.equal(plan(w),null);assert.throws(()=>cast(w));
});
test('actual maps: dynamic edge-to-edge footprint, absolute volume, preserved real hydrology',()=>{
 for(const size of ['SMALL','MEDIUM','LARGE','XLARGE']){
  const map=createOfficialBattlefield({serverSeed:1234,mapSize:size}).map;HydrologyEngine.initializeMap(map);
  for(const facing of ['E','W','N','S']){
   const p=EnvironmentEngine.planTsunami(map,{x:3,y:3,facing},{x:3,y:3},{...skill.tsunamiWave,surfaceRise:1});
   assert.equal(p.visualCells.length,map.width*map.height);assert.equal(p.width,['E','W'].includes(facing)?map.height:map.width);
   const first=p.visualCells[0];assert.equal(['E','W'].includes(facing)?first.x:first.y,facing==='W'?map.width-1:facing==='N'?map.height-1:0,facing);
  }
  const p=EnvironmentEngine.planTsunami(map,{x:3,y:3,facing:'E'},{x:3,y:3},{...skill.tsunamiWave,surfaceRise:1});
  const expected=p.cells.reduce((s,t)=>s+Math.max(0,p.targetSurface-HydrologyEngine.elevation(t)-HydrologyEngine.waterDepth(t)),0);
  const start=performance.now(),events=HydrologyEngine.floodArea(map,p.cells,{absoluteSurface:p.targetSurface,compactReceipt:true,source:skill.id});
  const receipt=events.find(e=>e.type==='FLOOD_AREA_RESOLVED');assert.ok(Math.abs(receipt.injectedVolume-expected)<1e-6);
  assert.ok(receipt.tiles.every(t=>Object.keys(t).length===2));
  assert.ok(p.cells.every(t=>HydrologyEngine.waterDepth(t)>0));
  console.log(size,JSON.stringify({cells:p.cells.length,volume:receipt.injectedVolume,ms:Math.round(performance.now()-start),wet:p.cells.filter(t=>HydrologyEngine.waterDepth(t)>0).length}));
 }
});
test('XL Worker cast with 40 living actors: one hydrology pulse, bounded event and five actions',()=>{
 const w=setup(5,{xl:true});
 for(let i=0;i<35;i++)w.make('u'+i,i%2?'P':'E',8+(i%7)*3,2+Math.floor(i/7)*3,i%2?'sea_merfolk_spearman':'imperial_swordsman');
 assert.equal(w.map.tiles.length,704);assert.equal(w.g.units.length,40);
 UnitAnimationEngine.clear();
 const before=process.memoryUsage(),start=performance.now();
 assert.equal(cast(w).accepted,true);
 const elapsed=performance.now()-start,after=process.memoryUsage();
 assert.ok(w.mages.every(u=>u.acted&&u.waited));
 assert.ok(w.map.tiles.every(t=>HydrologyEngine.waterDepth(t)>0));
 console.log('XL 40 actors',JSON.stringify({ms:Math.round(elapsed),heapDelta:after.heapUsed-before.heapUsed,rssDelta:after.rss-before.rss,wet:w.map.tiles.filter(t=>HydrologyEngine.waterDepth(t)>0).length}));
});

test('large 2x2 octopus is one contact, not four; carried and flying figures do not get swept',()=>{
 const w=setup(5),octopus=w.make('octopus','P',6,4,'water_lurker');
 const carried=w.make('carried','P',6,4);carried.occupiesTile=false;carried.carriedByUnitId='octopus';
 const flying=w.make('fly','P',6,5);flying.verticalState={mode:'FLYING'};
 const ctl=globalThis.BattleEnvironmentController.create({state:()=>({map:w.map,units:[octopus,carried,flying],environmentState:w.g.environmentState}),pushLog:()=>{},handleDefeated:()=>{},stageEvent:()=>{}});
 assert.equal(TacticalEngine.occupiedCells(octopus).length,4);
 assert.equal(ctl.resolveTsunamiWave({sourceTeam:'P',sourceUnitId:'m0',fullMap:true,fronts:[[{x:6,y:4},{x:6,y:5}],[{x:7,y:4},{x:7,y:5}]],cells:[],dx:1,dy:0,shieldHp:0}),1);
});
