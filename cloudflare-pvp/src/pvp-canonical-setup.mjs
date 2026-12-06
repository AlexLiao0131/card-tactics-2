/**
 * Official browser + Worker battle initialization. NO parallel environment rules.
 * Server seed and submitted decks come from the Durable Object, never from peers.
 * All gameplay state is built by the same js/BattleSetupEngine used by single-player.
 */
import '../../js/terrain-database.js';
import '../../js/environment-object-engine.js';
import '../../js/map-database.js';
import '../../js/hydrology-engine.js';
import '../../js/mass-flow-engine.js';
import '../../js/climate-engine.js';
import '../../js/environment-resolver.js';
import '../../js/map-generator.js';
import '../../js/conductivity-engine.js';
import '../../js/environment-engine.js';
import '../../js/stage-database.js';
import '../../js/skill-database.js';
import '../../js/equipment-database.js';
import '../../js/companion-database.js';
import '../../js/character-database.js';
import '../../js/card-database.js';
import '../../js/item-database.js';
import '../../js/item-inventory-engine.js';
import '../../js/item-runtime-engine.js';
import '../../js/loadout-database.js';
import '../../js/pack-database.js';
import '../../js/deck-engine.js';
import {DeploymentEngine} from '../../js/deployment-engine.js';
import '../../js/card-phase-engine.js';
import '../../js/battle-engine.js';
import '../../js/effect-engine.js';
import '../../js/burial-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import '../../js/vertical-mobility-engine.js';
import {createUnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import '../../js/stage-engine.js';
import '../../js/monster-database.js';
import { BattleSetupEngine } from '../../js/battle-setup-engine.js';
import { StageDatabase,VOLCANIC_CONTEST } from '../../js/stage-database.js';
import { PvpCommandError } from '../../shared/pvp-command-contract.mjs';
import { PVP_BATTLEFIELD_SCHEMA, PVP_STAGE_ID } from './pvp-battlefield.mjs';

// LCG is used only to supply the pre-existing DeckEngine.shuffle random callback;
// nothing about cards, combat values, map geometry or climate is reimplemented.
const nextRandom = state => () => {
  state.value=(Math.imul(state.value,1664525)+1013904223)>>>0;
  return state.value/4294967296;
};

const coord=(x,y)=>`${x},${y}`;
const directions=[[1,0],[-1,0],[0,1],[0,-1]];
const less=(a,b)=>{
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]<b[i];
  return false;
};
const overlaps=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;

// Neither deck influences where a neutral encounter spawns. One canonical
// ordinary ground unit serves as an identical route probe for both seats.
export function choosePvpEcology({map,units,stage,createUnit,groups}){
  const eligible=groups.filter(g=>g.tiles.length);
  // Currently there are exactly two singleton natural encounters; do not
  // accidentally override the placement of future authored groups/waves.
  if(!eligible.length||eligible.length>2||eligible.some(g=>g.count!==1))return new Map();
  const origins=['PLAYER','ENEMY'].map(owner=>DeploymentEngine.area(stage,owner)
    .filter(({x,y})=>DeploymentEngine.canDeploy({stage,map,units,owner,x,y})));
  if(origins.some(list=>!list.length))return new Map();
  const travel=origins.map((list,i)=>{
    const origin=list[0];
    const probe=createUnit(`route_probe_${i}`,i===0?'P':'E','imperial_swordsman',origin.x,origin.y);
    return TacticalEngine.movementDistances(map,units,probe,list);
  });
  if(travel.some(d=>!d.size))return new Map();
  const owned=new Set(origins.flat().map(({x,y})=>coord(x,y)));
  const normalized=eligible.map(({id,tiles,footprint:{width:w,height:h}})=>({id,rows:tiles.map(({x,y},i)=>{
    const perimeter=new Set(); let insideHome=0;
    for(let dx=0;dx<w;dx++)for(let dy=0;dy<h;dy++){
      if(owned.has(coord(x+dx,y+dy)))insideHome++;
      for(const [ox,oy] of directions) {
        const nx=dx+ox,ny=dy+oy;
        if(nx<0||ny<0||nx>=w||ny>=h)perimeter.add(coord(x+nx,y+ny));
      }
    }
    const [left,right]=travel.map(d=>Math.min(...[...perimeter].map(k=>d.get(k)??Infinity)));
    const unreachable=Number(!Number.isFinite(left))+Number(!Number.isFinite(right));
    const half=Math.sign(2*x+w-1-(map.width-1));
    return {x,y,w,h,insideHome,unreachable,half,i,
      bias:unreachable?0:left-right,cost:unreachable?Math.min(left,right):left+right};
  })}));
  const a=normalized[0],b=normalized[1];
  if(!b){
    let best=null,score=null;
    for(const t of a.rows){
      const value=[t.insideHome,t.unreachable,Math.abs(t.bias),t.cost,Math.abs(2*t.x+t.w-map.width),t.i];
      if(!score||less(value,score)){score=value;best=t;}
    }
    return new Map([[a.id,best]]);
  }
  let best=null,score=null;
  for(const x of a.rows)for(const y of b.rows){
    if(overlaps(x,y))continue;
    const sameApproach=Math.sign(x.bias)!==0&&Math.sign(x.bias)===Math.sign(y.bias);
    const sameHalf=x.half!==0&&x.half===y.half;
    // Protect deployment; favour mutual access, then distribute pressure.
    // Among equally fair pairs retain the habitat's own priority ordering.
    const value=[x.insideHome+y.insideHome,x.unreachable+y.unreachable,
      Number(sameApproach),Number(sameHalf),Math.max(Math.abs(x.bias),Math.abs(y.bias)),
      Math.abs(x.bias+y.bias),x.i+y.i,x.cost+y.cost,x.i,y.i];
    if(!score||less(value,score)){score=value;best=[x,y];}
  }
  // If habitat makes every pair overlap, let the original sequential rules
  // keep whichever legal encounters fit. Never flatten land or add water.
  return best?new Map([[a.id,best[0]],[b.id,best[1]]]):new Map();
}

export function initializeCanonicalWorld({seed,mapSize,decks,scenario=null}) {
  if(!Number.isSafeInteger(seed) || seed<0 || seed>0xffffffff)
    throw new PvpCommandError('SERVER_SEED_REQUIRED');
  const sizes=globalThis.MapGenerator.SIZE_PRESETS;
  if(!Object.hasOwn(sizes,mapSize))throw new PvpCommandError('INVALID_MAP_SIZE');
  if(!Array.isArray(decks)||decks.length!==2||!decks.every(Array.isArray))
    throw new PvpCommandError('TWO_VALID_DECKS_REQUIRED');
  // Stage source of truth validates stage type and existing Core rules.
  const stage=StageDatabase.get(PVP_STAGE_ID);
  if(stage?.mode!=='VERSUS'||stage.ruleset!=='CORE_CAPTURE')
    throw new PvpCommandError('OFFICIAL_STAGE_UNAVAILABLE');
  // Random callback is scoped to this invocation, no Math.random override.
  const rng={value:seed>>>0};
  const setup=BattleSetupEngine.create({stageId:PVP_STAGE_ID,
    battleSetup:{seed,mapSize,scenario,deck:decks[0],enemyDeck:decks[1]},
    TEAM:{PLAYER:'P',ENEMY:'E'},random:nextRandom(rng),unitRuntime:createUnitRuntimeEngine(),
    selectInitialEcology:choosePvpEcology});
  if(setup?.stage?.generatedBattlefield?.validation!=='PASS' ||
      setup?.map?.tiles?.length!==sizes[mapSize].width*sizes[mapSize].height ||
      setup?.cores?.length!==(setup.stage.competitiveObjective===VOLCANIC_CONTEST?0:2) ||
      !Array.isArray(setup.stage.deploymentPoints) ||
      !setup.environmentState || !setup.cardState || !setup.enemyCardState) {
    throw new PvpCommandError('CANONICAL_BATTLE_SETUP_FAILED');
  }
  // Persistent initial World state, including the existing Hydrology and Climate state.
  // We do not save the RNG state after setup because the opening GameCore owns
  // the continuing random-state stream separately.
  const {stage:fullStage,map,cores,stageState,environmentState}=setup;
  const battlefield={schema:PVP_BATTLEFIELD_SCHEMA,stageId:PVP_STAGE_ID,
    map,cores,deploymentPoints:fullStage.deploymentPoints,
    meta:fullStage.generatedBattlefield};
  const world={battlefield,stage:fullStage,stageState,environmentState,
    units:(setup.units||[]).map(({_runtimeMap,...unit})=>unit)};
  structuredClone(world); // No nonserializable values may enter the Durable Object.
  return world;
}
