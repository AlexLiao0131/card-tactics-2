import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import { EnvironmentEngine as gas } from '../../js/environment-engine.js';
import { createBattleAreaFieldEngine, createBattleAreaFieldState } from '../../js/battle-area-field-engine.js';
import { EnvironmentRenderer } from '../../js/environment-renderer.js';

const board=()=>({width:9,height:5,tiles:Array.from({length:45},(_,i)=>({x:i%9,y:Math.floor(i/9),elevation:0,terrain:'PLAIN'})),objects:[]});
const cells=(env,type)=>[...env.effects].filter(([,v])=>v.some(e=>e.type===type)).map(([k])=>k).sort();
const east={direction:'E',strength:1}, west={direction:'W',strength:1};

test('steam footprint follows each real wind reversal and retains its effect expiry',()=>{
 const map=board(),env=gas.create();
 gas.setWind(env,east);
 gas.addSteam(env,2,2,[],{duration:3});
 gas.addSteam(env,2,3,[],{duration:3});
 assert.deepEqual(cells(env,'STEAM'),['2,2','2,3']);
 assert.ok(gas.advanceSmoke(map,env).some(e=>e.type==='STEAM_ADVECTED'&&e.moved===2));
 assert.deepEqual(cells(env,'STEAM'),['3,2','3,3']);
 assert.equal(gas.visionModifier(env,2,2).blocked,false);
 assert.equal(gas.visionModifier(env,3,2).reason,'STEAM');
 gas.tick(env);gas.setWind(env,west);gas.advanceSmoke(map,env);
 assert.deepEqual(cells(env,'STEAM'),['2,2','2,3']);
 assert.equal(gas.effectAt(env,2,2)[0].duration,2);
 gas.tick(env);gas.tick(env);assert.deepEqual(cells(env,'STEAM'),[]);
});

test('gas shares the same transport as authored smoke and cannot jump through a wall',()=>{
 const map=board(),env=gas.create();
 gas.setWind(env,{direction:'E',strength:2});
 map.tiles.find(t=>t.x===3&&t.y===2).terrain='WALL';
 gas.addSteam(env,2,2,[]);
 gas.addSteam(env,2,3,[]);
 env.effects.set('2,3',[...gas.effectAt(env,2,3),{type:'SMOKE',intensity:1.5,source:'VOLCANIC_ASH',duration:3}]);
 gas.advanceSmoke(map,env);
 assert.deepEqual(cells(env,'STEAM'),['2,2','4,3']);
 assert.deepEqual(cells(env,'SMOKE'),['4,3']);
 assert.ok(gas.effectAt(env,4,3).some(e=>e.source==='VOLCANIC_ASH'));
});

test('skill cloud, common blocker grid and stealth move together once per round without deleting layered smoke',()=>{
 const map=board(),env=gas.create(),state=createBattleAreaFieldState();
 let round=1;
 const caster={id:'cat',team:'P',x:3,y:2,alive:true,character:{name:'cat'},effects:[]};
 const entering={id:'ally',team:'P',x:4,y:2,alive:true,effects:[]};
 const rules={state:u=>u.effects,applyStealth:(u,e)=>u.effects.push({...e,type:'STEALTH'}),resolveProximityReveal:()=>{},syncModifiers:()=>{}};
 const field=createBattleAreaFieldEngine({state,map:()=>map,units:()=>[caster,entering],round:()=>round,effect:()=>rules,pushLog:()=>{},handleDefeated:()=>{},environmentState:()=>env});
 const initial=field.activateSmoke(caster,{radius:0,smokeField:{duration:3}});
 assert.deepEqual(initial.cells,['3,2']);
 assert.equal(caster.effects.length,1);assert.equal(entering.effects.length,0);
 assert.equal(gas.visionModifier(env,3,2).reason,'SMOKE');
 env.effects.set('3,2',[...gas.effectAt(env,3,2),{type:'SMOKE',intensity:1,duration:3}]);
 round++;gas.setWind(env,east);field.expireSmoke();field.expireSmoke();
 assert.deepEqual(initial.cells,['4,2']);
 assert.deepEqual(cells(env,'SKILL_SMOKE'),['4,2']);
 assert.deepEqual(cells(env,'SMOKE'),['3,2']);
 assert.equal(caster.effects.length,0);assert.equal(entering.effects.length,1);
 round=4;field.expireSmoke();
 assert.deepEqual(cells(env,'SKILL_SMOKE'),[]);assert.deepEqual(cells(env,'SMOKE'),['3,2']);
 assert.equal(entering.effects.length,0);
});

test('real off-board wind may remove a skill smoke field before its nominal expiry',()=>{
 const map=board(),env=gas.create(),state=createBattleAreaFieldState();
 let round=1;
 const caster={id:'cat',team:'P',x:0,y:0,alive:true,character:{name:'cat'},effects:[]};
 const rules={state:u=>u.effects,applyStealth:(u,e)=>u.effects.push({...e,type:'STEALTH'}),resolveProximityReveal:()=>{},syncModifiers:()=>{}};
 const field=createBattleAreaFieldEngine({state,map:()=>map,units:()=>[caster],round:()=>round,effect:()=>rules,pushLog:()=>{},handleDefeated:()=>{},environmentState:()=>env});
 field.activateSmoke(caster,{radius:2,smokeField:{duration:2}});
 assert.equal(field.smokeFields.length,1);
 gas.setWind(env,{direction:'NW',strength:2});round++;field.expireSmoke();
 assert.equal(field.smokeFields.length,0);
 assert.deepEqual(cells(env,'SKILL_SMOKE'),[]);
 assert.equal(caster.effects.length,0);
});

test('renderer reads only published gas cells, keeping empty lanes and fogged cells out of the mesh input',()=>{
 const renderer=Object.create(EnvironmentRenderer.prototype);
 const state={map:{tiles:[
  {x:1,y:1,effects:['SMOKE'],effectDetails:[{type:'SMOKE',source:'VOLCANIC_ASH',intensity:.7}]},
  {x:2,y:1,effects:[]},
  {x:3,y:1,effects:['STEAM','SKILL_SMOKE']},
  {x:4,y:1,effects:['SMOKE'],fogged:true}
 ]}};
 assert.deepEqual(renderer.gasTiles(state).map(({tile,type})=>[tile.x,tile.y,type]),[[1,1,'VOLCANIC_ASH'],[3,1,'SMOKE'],[3,1,'STEAM']]);
 for(const tile of state.map.tiles)assert.equal(renderer.desiredNodeTypes(tile).size,0,'no overlapping legacy gas spheres or emitters');
});

test('local visual blockers agree with canonical optics under fog, blizzard and night',()=>{
 for(const weather of ['CLEAR','FOG','BLIZZARD'])for(const timeOfDay of ['DAY','NIGHT']){
  const env=gas.create({weather,timeOfDay});
  const smoke={type:'SMOKE',intensity:.45},skill={type:'SKILL_SMOKE',intensity:.44};
  for(const [effects,reason,blocked] of [
   [[],null,false],[[smoke],'SMOKE',true],[[smoke,skill],'SMOKE',false],
   [[skill,{type:'STEAM'}],'STEAM',true],
   [[smoke,{type:'STEAM'},{type:'SULFUR_GAS'}],'SULFUR_GAS',true]
  ]){
   env.effects.set('2,2',effects);
   const local=gas.effectVisionModifier(effects),full=gas.visionModifier(env,2,2);
   assert.equal(local?.reason??null,reason);
   assert.equal(full.blocked,blocked);
   if(local)assert.deepEqual(local,full);
  }
 }
});
