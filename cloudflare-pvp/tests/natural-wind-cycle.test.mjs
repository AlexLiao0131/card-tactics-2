import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeCanonicalWorld } from '../src/pvp-canonical-setup.mjs';
import { createCanonicalEnvironmentController } from '../src/pvp-environment-controller.mjs';
import { EnvironmentEngine as E } from '../../js/environment-engine.js';
import { BattleSetupEngine as B } from '../../js/battle-setup-engine.js';
import { StageDatabase as S } from '../../js/stage-database.js';
import { HydrologyEngine as H } from '../../js/hydrology-engine.js';
const stage=()=>S.get('versus_core_battle');
const state=seed=>E.create(B.resolveEnvironment(stage(),{seed}).environment);
const map=(seed,water=false)=>{const m={id:'weather-test',seed,width:8,height:4,tiles:Array.from({length:32},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:water?'WATER':'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:water?1:0})),objects:[]};H.initializeMap(m);return m;};
const tick=(m,s)=>E.advanceEnvironmentTurn(m,s);
const pick=(weather,turn)=>{for(let i=1;i<10000;i++)if(E.naturalWeather({seed:i},turn,true)===weather)return i;throw Error('missing');};
test('10000 real opening seeds and 50000 natural dates: typhoon rare and clear strong wind',()=>{
 const opening={},natural={},dirs={},tiers={};let clearStrong=0,clear=0;
 for(let seed=1;seed<=10000;seed++){
  const current=B.resolveEnvironment(stage(),{seed}),legacyStage=stage();legacyStage.environment.naturalWindProfile=false;
  const previous=B.resolveEnvironment(legacyStage,{seed}),before=previous.meta.selectedPrecipitation,after=current.meta.selectedPrecipitation;
  if(Number(after.thunder||0)>=1.2)assert.equal(before.type,'NONE');
  else assert.deepEqual({...after,weight:before.weight},before);
  const ss=E.create(current.environment),w=E.windAt(ss);opening[ss.weather]=(opening[ss.weather]||0)+1;
  dirs[w.direction]=(dirs[w.direction]||0)+1;tiers[E.windTier(w).level]=(tiers[E.windTier(w).level]||0)+1;
  if(ss.weather==='CLEAR'){clear++;if(w.strength>=2.5)clearStrong++;}
  if(ss.weather==='TYPHOON')assert.equal(w.strength,5.8);
  for(let t=5;t<=25;t+=5){const w=E.naturalWeather({seed},t,true),old=E.naturalWeather({seed},t,false);if(w==='TYPHOON')assert.equal(old,'CLEAR');else assert.equal(w,old);natural[w]=(natural[w]||0)+1;}
 }
 console.log({opening,natural,dirs,tiers,clearStrong,clear});
 assert.ok(opening.TYPHOON>250&&opening.TYPHOON<350);
 assert.ok(natural.TYPHOON>1300&&natural.TYPHOON<1700);
 assert.ok(clearStrong/clear>.20&&clearStrong/clear<.30);
 assert.equal(Object.keys(dirs).length,9);
});
test('natural schedule, card precedence across cycle, clone and recovery',()=>{
 const seed=pick('TYPHOON',5),m=map(seed),s=state(seed);
 for(let i=0;i<4;i++)tick(m,s);
 const old=s.climate.wind;
 E.setWeather(s,'FOG',m,{duration:3,applyPulse:false,source:'CARD'});
 tick(m,s);assert.equal(s.naturalWeather,'TYPHOON');assert.equal(s.weather,'FOG');assert.deepEqual(s.climate.wind,old);
 const c=structuredClone(s),mc=structuredClone(m);
 for(let i=0;i<3;i++){assert.deepEqual(tick(m,s),tick(mc,c));assert.deepEqual(s,c);}
 assert.equal(s.climate.turn,8);assert.equal(s.weather,'TYPHOON');assert.equal(E.windAt(s).strength,5.8);
 assert.equal(s.naturalWindSchedule.appliedTurn,5);assert.deepEqual(s.climate.wind,E.naturalWind(s.naturalWindSchedule.seed,5,'TYPHOON'));
 for(let i=0;i<2;i++)tick(m,s);
 assert.notEqual(s.naturalWindSchedule.appliedTurn,5);
});
test('explicit authored wind, debug wind, volcano remain prevailing',()=>{
 const e=stage();e.environment.wind={direction:'W',strength:.8};
 const explicit=E.create(B.resolveEnvironment(e,{seed:10}).environment);assert.equal(explicit.naturalWindSchedule,undefined);
 const m=map(10),s=state(10);E.setWind(s,{direction:'S',strength:1.3});
 for(let i=0;i<10;i++)tick(m,s);
 assert.equal(s.climate.wind.direction,'S');assert.equal(s.climate.wind.strength,1.3);
 const v=stage();v.environment={...v.environment,weather:'VOLCANIC',climatePool:null};assert.equal(E.create(B.resolveEnvironment(v,{seed:10}).environment).naturalWindSchedule,undefined);
});
test('natural typhoon through canonical physical basin and shallow dry control',()=>{
 const seed=pick('TYPHOON',5),s=state(seed),m=map(seed,true),dry=map(seed,false),c=structuredClone(s);
 for(let i=0;i<4;i++){tick(m,s);tick(dry,c);} for(const [model,where] of [['DEAD_TREE',dry],['TREE',dry]])globalThis.EnvironmentObjectEngine.spawn(where,{type:model,x:model==='TREE'?2:1,y:1});
 const ev=tick(m,s),dryEvents=tick(dry,c);
 assert.equal(s.weather,'TYPHOON');assert.equal(E.windAt(s).strength,5.8);
 const waves=ev.filter(e=>e.type==='ROGUE_WAVE');console.log('waves',waves.length,'events', [...new Set(ev.map(e=>e.type))]);
 assert.ok(waves.length>0);
 assert.ok(dryEvents.some(e=>e.type==='WIND_VEGETATION_FAILURE'&&e.objectType==='DEAD_TREE'&&e.source==='TYPHOON_WIND'));
 assert.ok(ev.some(e=>e.type==='WATER_FLOW'));
 const budget=ev.find(e=>e.type==='HYDROLOGY_CYCLE_BALANCE');assert.ok(budget);assert.equal(budget.transportSteps,1);assert.ok(Math.abs(budget.unattributedDelta)<1e-8);console.log('actual balance',budget);assert.ok(waves.every(e=>e.derivedFromWind&&e.cells.length>0));
 assert.equal(E.windDrivenWaterEvents(dry,c,[]).filter(e=>e.type==='ROGUE_WAVE').length,0);
});
test('actual Worker initialization and shared solo resolver match opening and five-step environment',()=>{
 for(const seed of [1234,pick('TYPHOON',5)]){
 const deck=Array(20).fill('imperial_swordsman_card');
 const w=initializeCanonicalWorld({seed,mapSize:'SMALL',decks:[deck,deck]});
 const expected=E.create(B.resolveEnvironment(stage(),{seed}).environment);
 assert.deepEqual(w.environmentState,expected);
 // Same real environment controller as solo, with the official Worker bridge.
 const solo=structuredClone(w);const cb={damageUnitFlat:()=>{},handleDefeated:()=>{},stageEvent:()=>{},pushLog:()=>{},random:()=>.99};
 const ctrl=createCanonicalEnvironmentController(w,cb),ctrl2=globalThis.BattleEnvironmentController.create({
 TEAM:{PLAYER:'P',ENEMY:'E'},state:()=>({map:solo.battlefield.map,environmentState:solo.environmentState,units:solo.units,stage:solo.stage,stageState:solo.stageState,round:solo.round}),...cb
 });
 for(let r=1;r<=5;r++){w.round=solo.round=r;ctrl.applyEnvironmentHazards();ctrl2.applyEnvironmentHazards();assert.deepEqual(w.environmentState,solo.environmentState);}
 }
});