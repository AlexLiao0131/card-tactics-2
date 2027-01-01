import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeCanonicalWorld} from '../src/pvp-canonical-setup.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {EnvironmentRenderer} from '../../js/environment-renderer.js';
import {NatureGrowthVfx} from '../../js/nature-growth-vfx.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {cooperativeTacticalCore,initializeCooperativeBattle} from '../src/pvp-coop-room-core.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {rendererEnvelopeForSeat} from '../src/pvp-render-snapshot-transport.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';

const deck=Array(20).fill('imperial_swordsman_card');
const getTile=(snapshot,x,y)=>snapshot.map.tiles.find(t=>t.x===x&&t.y===y);
const source=(snapshot,id)=>snapshot.map.objects.find(t=>t.id===id);
const key=({x,y})=>x+','+y;
const control=(tile,visual)=>!!tile.activeFields?.some(f=>f.visual===visual);

function fixture(run){
  const game=initializeCanonicalWorld({seed:1234,mapSize:'SMALL',decks:[deck,deck]});
  const map=game.battlefield.map;
  game.randomState=5; game.round=4; game.stageId=game.battlefield.stageId;
  game.cards=[{zones:{hand:[],deck:[]}},{zones:{hand:[],deck:[]}}];
  game.battlefield.cores=[];game.battlefield.deploymentPoints=[];
  game.environmentState=EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});
  map.objects=[];
  for(const tile of map.tiles)Object.assign(tile,{terrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
  return withCanonicalEngines(game,engine=>{
    const spawn=(id,characterId,team,x,y)=>engine.unitRuntime.create({id,characterId,team,x,y,map});
    const p=spawn('observer-p','imperial_swordsman','P',1,2);
    const e=spawn('observer-e','imperial_swordsman','E',10,2);
    game.units=[p,e];game.fieldState={smokeFields:[],persistentAreas:[],sanctuaries:[]};
    const stage={mode:'VERSUS',intelMode:'DYNAMIC_INTEL',deploymentPoints:[]};
    const world=()=>({map,units:game.units,cores:[],stage,fieldState:game.fieldState,round:game.round,phase:'PLAYER_TACTICAL_PHASE',mode:'idle',environmentState:game.environmentState});
    const local=(viewerTeam='P')=>globalThis.BattlePresentationController.create({viewerTeam,PHASE:{PLAYER:'PLAYER_TACTICAL_PHASE'},state:world,unitAt:(x,y)=>TacticalEngine.occupantAt(game.units,x,y),coreAt:()=>null});
    const pvp=seat=>projectCanonicalRendererSnapshot(game,seat,1);
    return run({game,map,p,e,spawn,local,pvp});
  });
}
function sourceMeshConsumer(){
 const vfx=Object.create(NatureGrowthVfx.prototype);
 Object.assign(vfx,{auras:new Map(),prepare:()=>{},terrainY:()=>0,
   soulSourceAura:()=>({root:{position:{set(){}},dispose(){}}}),
   pruneStatuses:wanted=>{for(const k of vfx.auras.keys())if(!wanted.has(k))vfx.auras.delete(k);}});
 return vfx;
}
test('forest soul marker comes from the viewer snapshot, not from the visible enemy Ophi',()=>fixture(({game,map,p,e,spawn,local,pvp})=>{
  e.x=5;p.x=2;
  const plant={id:'green',type:'BUSH',x:4,y:2,ophiForestSoul:{amount:1,respawnRound:null}};
  map.objects=[plant];
  game.units.push(spawn('ophi-e','ophi','E',5,3));
  const left=local().battleSnapshot();
  assert.ok(left.units.some(u=>u.id==='ophi-e'),'even an identified enemy must not enable the marker');
  for(const a of [left,pvp(0)]){
    assert.equal(source(a,'green').forestSoulSource,undefined);
    assert.equal(source(a,'green').ophiForestSoul,undefined);
  }
  for(const a of [local('E').battleSnapshot(),pvp(1)])
    assert.equal(source(a,'green').forestSoulSource,true);
  const vfx=sourceMeshConsumer();vfx.sync(pvp(1));assert.equal(vfx.auras.has('SOURCE:green'),true);
  vfx.sync(pvp(0));assert.equal(vfx.auras.has('SOURCE:green'),false);
  const ally=spawn('ophi-p','ophi','P',2,3);game.units.push(ally);
  assert.equal(source(local().battleSnapshot(),'green').forestSoulSource,true);
  assert.equal(source(pvp(0),'green').forestSoulSource,true);
  assert.equal(source(pvp(1),'green').forestSoulSource,true);
  ally.alive=false;
  assert.equal(source(local().battleSnapshot(),'green').forestSoulSource,undefined);
  assert.deepEqual(plant.ophiForestSoul,{amount:1,respawnRound:null});
}));
test('depleted, destroyed, neutral-only and hidden plant sources do not create green markers',()=>fixture(({game,map,spawn,local})=>{
  const observer=spawn('ophi-p','ophi','P',1,3);observer.character={...observer.character,passives:[]};game.units.push(observer,spawn('ophi-n','ophi','N',10,3));
  map.objects=[
    {id:'depleted',x:0,y:3,type:'TREE',ophiForestSoul:{amount:0}},
    {id:'destroyed',x:1,y:4,type:'TREE',destroyed:true,ophiForestSoul:{amount:1}},
    {id:'neutral',x:10,y:4,type:'TREE',ophiForestSoul:{amount:1}},
    {id:'hidden',x:5,y:3,type:'TREE',ophiForestSoul:{amount:1}}
  ];
  for(let y=0;y<map.height;y++)Object.assign(TacticalEngine.tile(map,3,y),{terrain:'WALL',elevation:20});
  const snapshot=local().battleSnapshot();
  assert.equal(getTile(snapshot,5,3).atmosphericVisible,false);
  assert.ok(snapshot.map.objects.every(o=>o.forestSoulSource===undefined&&o.ophiForestSoul===undefined));
}));
for(const owner of ['E','P'])test(`skill smoke and rift use the same projected area for both seats (owner ${owner})`,()=>fixture(({game,map,local,pvp})=>{
  const y=2,x=owner==='P'?1:10,own=owner==='P'?0:1,foe=1-own;
  const coord={x,y},k=key(coord);
  map.spatialDistortions=[{team:owner,expireRound:6,cells:[coord]}];
  game.fieldState.smokeFields=[{team:owner,expiresRound:6,cells:[k]}];
  EnvironmentEngine.syncSkillSmoke(game.environmentState,[k]);
  const base=local(owner==='P'?'E':'P').battleSnapshot();
  const ally=local(owner).battleSnapshot();
  for(const a of [base,pvp(foe)]){
    const t=getTile(a,x,y);
    assert.equal(t.atmosphericVisible,false);
    assert.equal(control(t,'SKILL_SMOKE'),false);
    assert.equal(control(t,'SPATIAL_DISTORTION'),false);
    assert.equal(t.spatialDistortion,false);
    assert.equal(t.effects.includes('SKILL_SMOKE'),false);
    assert.equal(t.visionBlocked,false);
  }
  for(const a of [ally,pvp(own)]){
    const t=getTile(a,x,y);
    assert.equal(control(t,'SKILL_SMOKE'),true);
    assert.equal(control(t,'SPATIAL_DISTORTION'),true);
    assert.equal(t.spatialDistortion,true);
    assert.equal(t.effects.includes('SKILL_SMOKE'),true);
    assert.equal(t.visionBlocked,true);
  }
  assert.equal(EnvironmentEngine.visionModifier(game.environmentState,x,y).blocked,true);
  const renderer=Object.create(EnvironmentRenderer.prototype);
  assert.equal(renderer.gasTiles(base).some(r=>key(r.tile)===k),false);
  assert.equal(renderer.gasTiles(ally).filter(r=>key(r.tile)===k).length,1);
  EnvironmentEngine.syncSkillSmoke(game.environmentState,[]);
  game.round=6;
  const expired=getTile(pvp(own),x,y);
  assert.equal(expired.spatialDistortion,false);
  assert.equal(expired.effects.includes('SKILL_SMOKE'),false);
}));
test('opponent still sees the rift and skill smoke once their cells are in shared sight',()=>fixture(({game,map,p,pvp})=>{
  p.x=8;p.y=2;
  const coord={x:9,y:2},k=key(coord);
  map.spatialDistortions=[{team:'E',expireRound:6,cells:[coord]}];
  game.fieldState.smokeFields=[{team:'E',expiresRound:6,cells:[k]}];
  EnvironmentEngine.syncSkillSmoke(game.environmentState,[k]);
  const t=getTile(pvp(0),coord.x,coord.y);
  assert.equal(t.atmosphericVisible,true);
  assert.equal(control(t,'SKILL_SMOKE'),true);
  assert.equal(control(t,'SPATIAL_DISTORTION'),true);
  assert.equal(t.spatialDistortion,true);
  assert.equal(t.effects.includes('SKILL_SMOKE'),true);
}));
test('hiding enemy skill smoke keeps unrelated public steam and volcanic ash',()=>fixture(({game,pvp})=>{
  const x=10,y=2,k=key({x,y});
  game.fieldState.smokeFields=[{team:'E',expiresRound:6,cells:[k]}];
  game.environmentState.effects.set(k,[{type:'SMOKE',source:'VOLCANIC_ASH',intensity:.8},{type:'STEAM'}]);
  EnvironmentEngine.syncSkillSmoke(game.environmentState,[k]);
  const snapshot=pvp(0),t=getTile(snapshot,x,y);
  assert.equal(t.atmosphericVisible,false);
  assert.deepEqual(t.effects,['SMOKE','STEAM']);
  assert.equal(t.visionBlocked,true);
  const renderer=Object.create(EnvironmentRenderer.prototype);
  assert.deepEqual(renderer.gasTiles(snapshot).filter(r=>key(r.tile)===k).map(r=>r.type),['VOLCANIC_ASH','STEAM']);
}));
test('cooperative seats share the same party Ophi source, independent of the active seat',()=>{
  const core=cooperativeTacticalCore;
  const initialState=initializeCooperativeBattle({
    scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:2},
    serverSeed:2112,partyCards:['colin_card','ophi_card']
  });
  const init=createAuthoritySession({initialState,core});
  const session=commitAuthorityCommand({session:init,core,seat:0,envelope:{
    protocol:PVP_COMMAND_PROTOCOL,baseRevision:0,commandId:'board-visual-begin',action:{type:'BEGIN_BATTLE'}
  }}).nextSession;
  const ophi=session.state.units.find(u=>u.character.id==='ophi');
  assert.equal(ophi.team,'P');
  const planted={id:'party_test_plant',type:'BUSH',x:ophi.x,y:ophi.y,ophiForestSoul:{amount:1}};
  session.state.battlefield.map.objects.push(planted);
  for(const seat of [0,1]){
    const {snapshot}=rendererEnvelopeForSeat({session,seat,matchId:'ABCDEFGH'});
    assert.equal(source(snapshot,planted.id).forestSoulSource,true);
    assert.equal(source(snapshot,planted.id).ophiForestSoul,undefined);
  }
});

test('water ink projects only the authorized water field, never aerial smoke or unseen opponent location',()=>fixture(({game,map,p,e,local,pvp})=>{
 const x=1,y=2,k=key({x,y});Object.assign(TacticalEngine.tile(map,x,y),{terrain:'WATER',waterDepth:2,waterSurfaceZ:2});
 game.environmentState=EnvironmentEngine.create({weather:'FOG',timeOfDay:'DAY'});
 for(let y=0;y<map.height;y++)Object.assign(TacticalEngine.tile(map,5,y),{terrain:'WALL',elevation:20});
 game.fieldState.smokeFields=[{team:'P',waterOnly:true,expiresRound:6,cells:[k]}];
 for(const a of [local('E').battleSnapshot(),pvp(1)]){
  const t=getTile(a,x,y);assert.equal(t.atmosphericVisible,false);assert.equal(control(t,'WATER_INK'),false);assert.equal(t.effects.includes('WATER_INK'),false);
 }
 for(const a of [local('P').battleSnapshot(),pvp(0)]){
  const t=getTile(a,x,y);assert.equal(control(t,'WATER_INK'),true);assert.equal(t.effects.includes('WATER_INK'),true);assert.equal(t.effects.includes('SKILL_SMOKE'),false);assert.equal(t.visionBlocked,false);
 }
 e.x=2;e.y=2;const seen=getTile(pvp(1),x,y);assert.equal(seen.atmosphericVisible,true);assert.equal(seen.effects.includes('WATER_INK'),true);
 game.round=6;assert.equal(getTile(pvp(0),x,y).effects.includes('WATER_INK'),false);
}));