/** Generic AI execution policy for resource-driven neutral control effects.
 * Legal attacks, range, visibility, and path validation remain in shared
 * TacticalEngine and UnitRuntimeEngine; no second combat resolution.
 */
import {UnitTraitEngine} from './unit-trait-engine.js';
import {VOLCANO} from './map-database.js';
import {TerrainMaterial} from './terrain-database.js';
import {BossEncounter,MonsterDatabase} from './monster-database.js';
const isUncontrolled=UnitTraitEngine.isUncontrolled;
// A registered encounter monster can act autonomously on team N; uncontrolled
// heroes retain their separate controlOverride lifecycle and random policy.
const isAutonomousNeutral=unit=>unit?.team==='N'&&
  (isUncontrolled(unit)||!!MonsterDatabase.get(unit.monsterId)||
    !!MonsterDatabase.forCharacter(unit?.character?.id));
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function territoryContains(unit,point){const t=unit?.encounterTerritory;return !t||Math.abs(t.x-point.x)+Math.abs(t.y-point.y)<=t.radius;}
const usesCoopThreat=unit=>globalThis.EffectEngine?.cooperativeThreat===true&&!unit?.controlOverride&&
  !unit?.hallucination&&!!(unit?.boss||MonsterDatabase.get(unit?.monsterId));
const THREAT_SWITCH_RATIO=1.10;
function locallyVisible(map,unit,target,environmentState){
  if(!usesCoopThreat(unit))return true;
  if(!TacticalEngine.canSee(map,unit,target,environmentState))return false;
  if(unit.encounterRoute?.kind!=='PATROL'||target.id===unit.currentThreatTargetId)return true;
  return TacticalEngine.distanceBetween(unit,target)<=1||TacticalEngine.relativeArc(unit,target)!=='BACK';
}
function rankedThreats(unit,targets){
  const sorted=[...targets].sort((a,b)=>BossEncounter.threat(unit,b)-BossEncounter.threat(unit,a)||
    TacticalEngine.distanceBetween(unit,a)-TacticalEngine.distanceBetween(unit,b)||String(a.id).localeCompare(String(b.id)));
  const incumbent=sorted.find(t=>t.id===unit.currentThreatTargetId);
  if(incumbent&&BossEncounter.threat(unit,sorted[0])<=BossEncounter.threat(unit,incumbent)*THREAT_SWITCH_RATIO)
    sorted.unshift(...sorted.splice(sorted.indexOf(incumbent),1));
  return sorted;
}
function rememberVisibleTarget(unit,target){
  if(!usesCoopThreat(unit)||unit.encounterRoute?.kind!=='PATROL'||!target)return;
  unit.lastSeenThreat={x:target.x,y:target.y};
}
function visibleThreats({map,units,unit,environmentState=null}){
  return (units||[]).filter(other=>other?.alive&&other.team!=="N"&&other.occupiesTile!==false&&territoryContains(unit,other)&&locallyVisible(map,unit,other,environmentState)&&(!globalThis.TacticalEngine?.actorCanTrackTarget||TacticalEngine.actorCanTrackTarget(map,units,unit,other,environmentState,{map,units,environmentState})));
}
function nearbyRocks(map,unit){
  const cells=globalThis.TacticalEngine?.occupiedCells?.(unit)||[unit];
  return (map?.objects||[]).filter(o=>!o.destroyed&&!o.carriedBy&&globalThis.EnvironmentObjectEngine?.normalizeType?.(o.type)==="BOULDER"&&territoryContains(unit,o)).map(object=>({object,distance:Math.min(...cells.map(c=>Math.abs(c.x-object.x)+Math.abs(c.y-object.y)))})).sort((a,b)=>a.distance-b.distance||String(a.object.id).localeCompare(String(b.object.id)));
}
function tryPickup({map,units,unit,environmentState=null}={}){
  if(!isAutonomousNeutral(unit)||!unit.alive||unit.boss?.profile?.terrainTactics||!MonsterDatabase.get(unit.monsterId)?.traits?.includes("BOULDER_CARRIER"))return null;
  const threats=visibleThreats({map,units,unit,environmentState});if(!threats.length||threats.some(t=>TacticalEngine.distanceBetween(unit,t)<=1))return null;
  return globalThis.EnvironmentObjectEngine?.pickupAdjacentObject?.(map,unit,"BOULDER",{allow:object=>territoryContains(unit,object)})||null;
}
function chooseAttack({map,units,unit,runtime,random=Math.random,environmentState=null,excludeSkills=[]}={}){
  if(!isAutonomousNeutral(unit)||!unit.alive)return null;
  const skills=(unit.character?.skills||[]).map(id=>globalThis.SkillDatabase?.get?.(id)).filter(s=>
    s&&!excludeSkills.includes(s.id)&&s.target==='ENEMY'&&(!s.targetType||s.targetType==='SINGLE')&&
    s.weapon&&!s.utilityAction&&(!unit.boss||!BossEncounter.skillDisabled(unit,s.id))&&runtime?.canUseSkill?.(unit,s));
  const valid=[];
  for(const skill of skills){
    const active=runtime.skillForUnit(unit,skill);
    for(const target of units||[]){
      if(!target.alive||target.id===unit.id||target.team==='N'||!territoryContains(unit,target)||!locallyVisible(map,unit,target,environmentState))continue;
      if(globalThis.TacticalEngine?.canTarget?.(map,unit,target,active,environmentState)&&
        (!globalThis.TacticalEngine.actorCanTrackTarget||
          globalThis.TacticalEngine.actorCanTrackTarget(map,units,unit,target,environmentState,{map,units,environmentState})))
        valid.push({skill:active,target});
    }
  }
  if(!valid.length)return null;
  if(usesCoopThreat(unit)){
    const target=rankedThreats(unit,new Set(valid.map(a=>a.target)))[0];
    const options=valid.filter(a=>a.target===target);
    if(unit.boss){
      const phase=BossEncounter.phase(unit);
      return options.sort((a,b)=>Number(phase.telegraphSkills.includes(b.skill.id))-Number(phase.telegraphSkills.includes(a.skill.id)))[0];
    }
    return options[Math.floor(clamp(random(),0,.999999)*options.length)];
  }
  if(unit.boss){
    const p=BossEncounter.phase(unit);
    return valid.sort((a,b)=>BossEncounter.threat(unit,b.target)-BossEncounter.threat(unit,a.target)||
      Number(p.telegraphSkills.includes(b.skill.id))-Number(p.telegraphSkills.includes(a.skill.id))||
      String(a.target.id).localeCompare(String(b.target.id)))[0];
  }
  if(MonsterDatabase.get(unit.monsterId)?.traits?.includes("BOULDER_CARRIER")){
    // Melee contact takes priority; otherwise spend the actually held stone.
    valid.sort((a,b)=>Number(b.skill.range?.max===1)-Number(a.skill.range?.max===1)||Number(!!b.skill.carriedObjectType)-Number(!!a.skill.carriedObjectType)||Number(a.target.hp)-Number(b.target.hp)||String(a.target.id).localeCompare(String(b.target.id)));
    return valid[0];
  }
  if(unit.controlOverride?.behavior==='PREDATOR'){
    // Ferality hunts the wounded. All candidates already passed canonical LOS,
    // range, and public identity. Former allies are not exempt.
    const bleeding=target=>(target.effects||[]).some(e=>
      e.id==='BLEEDING'||e.id==='BLEED'||e.type==='BLEEDING');
    valid.sort((a,b)=>Number(bleeding(b.target))-Number(bleeding(a.target))||
      Number(a.target.hp||0)-Number(b.target.hp||0)||
      (globalThis.TacticalEngine?.distanceBetween?.(unit,a.target)||0)-
      (globalThis.TacticalEngine?.distanceBetween?.(unit,b.target)||0)||
      String(a.target.id).localeCompare(String(b.target.id)));
    return valid[0];
  }
  return valid[Math.min(valid.length-1,Math.floor(clamp(random(),0,.999999)*valid.length))];
}
/** A berserk actor's policy first chooses a RANDOM legal target among both
 * former allies and enemies; when none are in range, use the unchanged
 * TacticalEngine pathfinder for exactly one normal movement allowance. */
function patrolMove(map,units,unit,tactical,environmentState){
  const route=unit.encounterRoute,points=route?.points;
  if(!Array.isArray(points)||points.length<2)return[];
  const index=route.index%points.length;
  const target=points[index];
  if(unit.x===target.x&&unit.y===target.y)route.index=(index+1)%points.length;
  const safe=point=>tactical.occupiedCells(unit,point).every(({x,y})=>{
    const tile=tactical.tile(map,x,y);
    return tile&&territoryContains(unit,{x,y})&&!(Number(tile.lavaDepth)>0)&&
      !globalThis.EnvironmentEngine?.isBurning?.(environmentState,x,y);
  });
  const landing=tactical.strategicDestination(map,units,unit,[points[route.index]],
    tactical.reachable(map,units,unit),{allowStep:safe});
  if(!landing)return[];
  const path=tactical.pathTo(map,units,unit,landing.x,landing.y)||[];
  return path.every(step=>safe(step)&&(!step.shieldTransit?.via||safe(step.shieldTransit.via)))?path:[];
}
function chooseMove({map,units,unit,random=Math.random,environmentState=null}={}){
  if(!map||!unit?.alive||!isAutonomousNeutral(unit))return[];
  const tactical=globalThis.TacticalEngine;
  if(!tactical?.reachable||!tactical?.pathTo)return[];
  const route=!unit.controlOverride&&!unit.boss?unit.encounterRoute:null;
  if(route?.kind==="GUARD")return[];
  const observers=(units||[]).filter(other=>other?.alive&&other.id!==unit.id&&
    other.team!=='N'&&other.occupiesTile!==false&&territoryContains(unit,other)&&
    locallyVisible(map,unit,other,environmentState)&&
    (!tactical.actorCanTrackTarget||tactical.actorCanTrackTarget(map,units,unit,other,environmentState)));
  if(!observers.length){
    if(route?.kind!=="PATROL")return[];
    const last=unit.lastSeenThreat;
    if(last){
      const within=point=>territoryContains(unit,point);
      const landing=within(last)&&tactical.strategicDestination(map,units,unit,[last],
        tactical.reachable(map,units,unit),{allowStep:within});
      const search=landing?(tactical.pathTo(map,units,unit,landing.x,landing.y)||[]):[];
      if(search.length&&search.every(step=>within(step)&&(!step.shieldTransit?.via||within(step.shieldTransit.via))))return search;
      delete unit.lastSeenThreat;
      delete unit.currentThreatTargetId;
    }
    return patrolMove(map,units,unit,tactical,environmentState);
  }
  if(MonsterDatabase.get(unit.monsterId)?.traits?.includes("BOULDER_CARRIER")&&!globalThis.EnvironmentObjectEngine?.carriedObjects?.(map,unit.id)?.length){
    const rocks=nearbyRocks(map,unit),reachable=tactical.reachable(map,units,unit),options=[];
    for(const [key,cost] of reachable){const [x,y]=key.split(",").map(Number);if(!territoryContains(unit,{x,y}))continue;
      const probe={...unit,x,y};for(const r of nearbyRocks(map,probe)){
        if(r.distance!==1||!tactical.occupiedCells(probe).some(c=>Math.abs(c.x-r.object.x)+Math.abs(c.y-r.object.y)===1&&tactical.canTraverseElevation(tactical.tile(map,c.x,c.y),tactical.tile(map,r.object.x,r.object.y),probe)))continue;
        options.push({x,y,cost,rock:r.object.id});
      }
    }
    options.sort((a,b)=>a.cost-b.cost||a.y-b.y||a.x-b.x||String(a.rock).localeCompare(String(b.rock)));
    if(options.length){const landing=options[0];return tactical.pathTo(map,units,unit,landing.x,landing.y)||[];}
  }
  if(usesCoopThreat(unit)){
    const reachable=tactical.reachable(map,units,unit),within=point=>territoryContains(unit,point);
    for(const target of rankedThreats(unit,observers)){
      const start=tactical.distanceBetween(unit,target);
      const options=[...reachable].map(([key,cost])=>{
        const [x,y]=key.split(',').map(Number);
        return {x,y,cost,distance:tactical.distanceBetween({...unit,x,y},target)};
      }).filter(cell=>within(cell)&&cell.distance<start)
        .sort((a,b)=>a.distance-b.distance||a.cost-b.cost||a.y-b.y||a.x-b.x);
      for(const cell of options){
        const path=tactical.pathTo(map,units,unit,cell.x,cell.y)||[];
        if(path.length&&path.every(step=>within(step)&&(!step.shieldTransit?.via||within(step.shieldTransit.via)))){
          rememberVisibleTarget(unit,target);
          return path;
        }
      }
    }
    return [];
  }
  const target=unit.boss?observers.slice().sort((a,b)=>
    BossEncounter.threat(unit,b)-BossEncounter.threat(unit,a)||String(a.id).localeCompare(String(b.id)))[0]:
    unit.controlOverride?.behavior==='PREDATOR'?observers.slice().sort((a,b)=>
    Number((b.effects||[]).some(e=>e.id==='BLEEDING'||e.id==='BLEED'))-
    Number((a.effects||[]).some(e=>e.id==='BLEEDING'||e.id==='BLEED'))||
    Number(a.hp||0)-Number(b.hp||0)||String(a.id).localeCompare(String(b.id)))[0]:
    observers[Math.floor(clamp(random(),0,.999999)*observers.length)];
  const locations=[...tactical.reachable(map,units,unit)].map(([key,cost])=>{
    const [x,y]=key.split(',').map(Number);
    return{x,y,cost,distance:tactical.distanceBetween?.({...unit,x,y},target)??Math.abs(x-target.x)+Math.abs(y-target.y)};
  }).filter(cell=>territoryContains(unit,cell)&&cell.distance<(tactical.distanceBetween?.(unit,target)??Math.abs(target.x-unit.x)+Math.abs(target.y-unit.y)));
  if(!locations.length)return[];
  const best=Math.min(...locations.map(v=>v.distance));
  const eligible=locations.filter(v=>v.distance===best);
  const landing=eligible[Math.floor(clamp(random(),0,.999999)*eligible.length)];
  return tactical.pathTo(map,units,unit,landing.x,landing.y)||[];
}

/** The canonical water predator decides its own vertical pose at the start
 * of its neutral turn. It surfaces to strike a visible target within its
 * existing skill range; when idle it submerges only if the ENTIRE 2x2 water
 * footprint has enough depth. Both browser and PvP call this same policy. */
function chooseAquaticStance({map,units,unit,environmentState=null}={}){
  if(!map||!unit?.alive||unit.team!=='N'||
    unit.monsterId!=='water_lurker'&&unit.character?.id!=='water_lurker')return null;
  const vertical=globalThis.VerticalMobilityEngine;
  const tactical=globalThis.TacticalEngine;
  if(!vertical?.describe||!vertical?.setMode||!tactical?.tile)return null;
  const origin=tactical.tile(map,unit.x,unit.y);
  if(!origin)return null;
  if(vertical.hasAquaticFooting&&!vertical.hasAquaticFooting(unit,origin,map))return null;
  const activeSkill=(unit.character?.skills||[]).map(id=>globalThis.SkillDatabase?.get?.(id))
    .find(skill=>skill?.target==='ENEMY'&&skill?.weapon&&
      skill?.range&&Number.isFinite(Number(skill.range.max)));
  const threat=!!activeSkill&&(units||[]).some(other=>{
    if(!other?.alive||other.id===unit.id||other.team==='N')return false;
    const distance=tactical.distanceBetween?.(unit,other);
    if(!Number.isFinite(distance)||distance>Number(activeSkill.range.max))return false;
    return !tactical.actorCanTrackTarget||tactical.actorCanTrackTarget(
      map,units,unit,other,environmentState,{map,units,environmentState});
  });
  const cells=tactical.occupiedCells?.(unit)||[{x:unit.x,y:unit.y}];
  const canSubmerge=vertical.capabilities?.(unit)?.canDive&&cells.every(cell=>{
    const tile=tactical.tile(map,cell.x,cell.y);
    return tile&&vertical.waterDepth(tile)>=vertical.bodyHeight(unit)&&
      !globalThis.ClimateEngine?.isSolidIce?.(tile);
  });
  const desired=threat||!canSubmerge?'SWIMMING':'DIVING';
  const before=vertical.describe(unit,origin).mode;
  if(before===desired)return null;
  const changed=vertical.setMode(unit,origin,desired);
  return changed?.ok&&changed.state?.mode===desired?
    {unitId:unit.id,from:before,to:desired}:null;
}

function flightCycleSlot(unit,round){
  const s=unit?.boss,c=s?.profile?.flightCycle;
  if(!c||!Number.isInteger(round))return -1;
  s.firstTurn??=round;
  const elapsed=round-s.firstTurn+1-c.first;
  return elapsed>=0&&elapsed%c.every<c.duration?elapsed%c.every:-1;
}
function raidWaypoints(map,unit,home){
  const f=TacticalEngine.footprintOf(unit),bounds=map.volcano.raidBounds;
  const west=bounds.left,east=bounds.right-f.width+1,north=0,south=map.height-f.height;
  const first=unit.boss.arenaSortie%2===0?west:east, opposite=first===west?east:west;
  return [{x:first,y:home.y},{x:first,y:north},{x:opposite,y:north},
    {x:opposite,y:south},{x:first,y:south},{x:first,y:home.y},home];
}
function raidFlightPath(map,units,unit,destination){
  const flyer={...unit};
  return TacticalEngine.pathTo(map,units,flyer,destination.x,destination.y,
    {budget:map.width+map.height});
}
function raidSweepCells(map,unit,path,skill){
  const f=TacticalEngine.footprintOf(unit),bounds=map.volcano.raidBounds;
  const hits=new Map();
  for(const step of path){
    const center={x:step.x+Math.floor(f.width/2),y:step.y+Math.floor(f.height/2)};
    for(const tile of TacticalEngine.aoeTiles(map,center,skill.radius)){
      if(tile.x<bounds.left||tile.x>bounds.right||tile.terrain==="WALL"||tile.coveredPassage||tile.core||tile.captureZone)continue;
      hits.set(`${tile.x},${tile.y}`,{x:tile.x,y:tile.y});
    }
  }
  return [...hits.values()];
}
// Only the persistent melt product is narrowed. The saved, warned breath
// footprint still deals instant damage on every original ground contact.
function raidMeltCells(map,unit,warning){
  const footprint=TacticalEngine.footprintOf(unit);
  const x0=Math.floor(footprint.width/2),y0=Math.floor(footprint.height/2);
  const key=(x,y)=>`${x},${y}`;
  const lake=new Set((map.volcano?.lake||[]).map(p=>key(p.x,p.y)));
  const covered=new Set((warning.cells||[]).map(p=>key(p.x,p.y)));
  const route=warning.raidPath||[],selected=new Map(),manhattan=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const eligible=(x,y)=>{
    const id=key(x,y),tile=covered.has(id)&&!lake.has(id)?TacticalEngine.tile(map,x,y):null;
    return tile?.basalt&&!tile.coveredPassage&&!tile.passageMouth&&!tile.volcanicRidge&&
      !tile.surfaceDisruption?.lavaCrossing&&!tile.core&&!tile.captureZone&&TerrainMaterial.isRock(tile)&&
      !(map.objects||[]).some(o=>o.x===x&&o.y===y&&!o.destroyed&&["CORE","EXPEDITION_PORTAL"].includes(o.type))?tile:null;
  };
  const rank=(tile,offset)=>{
    // Stable tie-break on the same authoritative map, not local VFX RNG.
    const seed=Number(map.seed)||0;
    const wave=(Math.imul(tile.x+11,3266489917)^Math.imul(tile.y+7,668265263)^seed)>>>0;
    return (Number(tile.elevation||0)+Number(tile.lavaDepth||0))*.4+Math.abs(offset)*.03+(wave%97)/97*.37;
  };
  let previous=null;
  for(let i=0;i<route.length;i++){
    const point=route[i],from=i?route[i-1]:warning.origin;
    const x=point.x+x0,y=point.y+y0;
    const crossX=from?.y!==point.y,crossY=!crossX;
    const choices=[0,-1,1].flatMap(offset=>{
      const tile=eligible(x+Number(crossX)*offset,y+Number(crossY)*offset);
      return tile?[{tile,rank:rank(tile,offset)}]:[];
    }).sort((a,b)=>a.rank-b.rank);
    const next=choices[0]?.tile;
    if(!next){previous=null;continue;}
    // Keep one narrow trace with occasional real corner connectors. If the
    // shoulder/roof/ford excludes the connector, leave a visible dry break.
    if(previous&&manhattan(previous,next)===2){
      const bridges=[eligible(previous.x,next.y),eligible(next.x,previous.y)]
        .filter(Boolean).sort((a,b)=>rank(a,0)-rank(b,0));
      if(bridges.length)selected.set(key(bridges[0].x,bridges[0].y),bridges[0]);
    }
    selected.set(key(next.x,next.y),next);
    previous=next;
  }
  return [...selected.values()].map(({x,y})=>({x,y}));
}

function warnRaidLeg({map,units,unit,round,runtime}){
  const s=unit.boss,lap=s.arenaLap,skillId=s.profile.flightCycle.skillId;
  if(!lap||lap.index>=lap.waypoints.length)return null;
  const goal=lap.waypoints[lap.index],f=TacticalEngine.footprintOf(unit);
  let target=goal,path=raidFlightPath(map,units,unit,goal);
  if(!path.length&&(goal.x!==unit.x||goal.y!==unit.y)){
    const distance=p=>Math.abs(p.x-goal.x)+Math.abs(p.y-goal.y);
    const close=[...TacticalEngine.movementDistances(map,units,unit,[unit],map.width+map.height)]
      .map(([key,cost])=>{const [x,y]=key.split(",").map(Number);return{x,y,cost};})
      .filter(p=>distance(p)<=Math.max(f.width,f.height)).sort((a,b)=>distance(a)-distance(b)||a.cost-b.cost)[0];
    if(close){target=close;path=raidFlightPath(map,units,unit,target);}
  }
  const base=globalThis.SkillDatabase.get(skillId);
  // A broken head stops fire without grounding an otherwise intact dragon.
  const skill=base&&!BossEncounter.skillDisabled(unit,skillId)&&runtime.canUseSkill(unit,base)?runtime.skillForUnit(unit,base):null;
  const cells=skill?raidSweepCells(map,unit,path,skill):[];
  const {width,height}=TacticalEngine.footprintOf(unit);
  s.warning={x:target.x+Math.floor(width/2),y:target.y+Math.floor(height/2),cells,skillId,
    resolveRound:round+1,raidGoal:{x:target.x,y:target.y},raidPath:path.map(({x,y})=>({x,y})),origin:{x:unit.x,y:unit.y}};
  return cells.length?{type:"WARNING",warning:s.warning}:null;
}
function resolveRaidLeg({map,units,unit,round,runtime}){
  const s=unit.boss,lap=s.arenaLap,warning=s.warning;
  if(s.raidResolvedRound===round||!lap||lap.index>=lap.waypoints.length)return {type:"WAITING"};
  if(!warning?.raidPath)return warnRaidLeg({map,units,unit,round,runtime})??{type:"WAITING"};
  if(round<warning.resolveRound)return {type:"WAITING"};
  const end=warning.raidPath.at(-1),waypoint=warning.raidGoal??lap.waypoints[lap.index];
  const reached=end&&unit.x===end.x&&unit.y===end.y;
  if(unit.x===waypoint.x&&unit.y===waypoint.y)lap.index++;
  s.warning=null;s.raidResolvedRound=round;
  warnRaidLeg({map,units,unit,round,runtime});
  if(!reached||!warning.cells.length)return s.warning?.cells.length?{type:"WARNING",warning:s.warning}:{type:"WAITING"};
  const base=globalThis.SkillDatabase.get(warning.skillId);
  if(!base||BossEncounter.skillDisabled(unit,base.id)||!runtime.canUseSkill(unit,base))return {type:"WAITING"};
  const skill={...runtime.skillForUnit(unit,base),arenaSweep:true,environmentForces:["FIRE"],
    volcanicMeltCells:raidMeltCells(map,unit,warning),
    volcanicMeltEnergy:(VOLCANO.geology.blockingDepth+VOLCANO.rockRelease*VOLCANO.transferNumerator/VOLCANO.transferDenominator)/2};
  return {type:"AREA",skill,center:TacticalEngine.tile(map,warning.x,warning.y),warning};
}
function raidStep({map,units,unit,round}){
  const s=unit.boss,w=s.warning;
  if(!s.arenaLap||s.repositionRound===round||!w?.raidPath||round<w.resolveRound||
      unit.x!==w.origin.x||unit.y!==w.origin.y)return[];
  const path=[];let from=TacticalEngine.tile(map,unit.x,unit.y);
  for(const step of w.raidPath){
    if(!TacticalEngine.canOccupyFootprint(map,units,unit,step.x,step.y,{from}))return [];
    from=TacticalEngine.tile(map,step.x,step.y);path.push(from);
  }
  if(path.length){
    s.repositionRound=round;
    unit.facing=TacticalEngine.facingToward(unit,path[0],unit.facing);
  }
  return path;
}
function prepareArenaLanding({map,units,unit,traverse}){
  const s=unit.boss,grounded={...unit,verticalMode:"GROUND",
    verticalState:{...unit.verticalState,requestedMode:"GROUND",mode:"GROUND"}};
  const home=s.launchAnchor??map.volcano?.summit;
  const safe=point=>{
    const cells=TacticalEngine.occupiedCells(grounded,point);
    const heights=cells.map(p=>TacticalEngine.tile(map,p.x,p.y)?.elevation);
    return heights.every(Number.isFinite)&&Math.max(...heights)-Math.min(...heights)<=1&&
      TacticalEngine.canOccupyFootprint(map,units,grounded,point.x,point.y,{ignoreElevation:true});
  };
  const distance=point=>home?Math.abs(home.x-point.x)+Math.abs(home.y-point.y):0;
  if(safe(unit)&&(!home||distance(unit)===0))return true;
  if(traverse){
    const points=[...TacticalEngine.movementDistances(map,units,unit,[unit],map.width+map.height)]
      .map(([key,cost])=>{const [x,y]=key.split(",").map(Number);return{x,y,cost};})
      .filter(safe).sort((a,b)=>distance(a)-distance(b)||a.cost-b.cost);
    const next=points[0];
    if(next&&(!safe(unit)||distance(next)<distance(unit)))traverse(raidFlightPath(map,units,unit,next));
  }
  return unit.alive&&safe(unit);
}
function syncBossFlight({map,units,unit,round,traverse}){
  if(!unit?.boss)return null;
  const s=unit.boss,phase=BossEncounter.phase(unit),v=globalThis.VerticalMobilityEngine,t=globalThis.TacticalEngine;
  if(!v?.capabilities(unit)?.canFly)return null;
  let origin=t.tile(map,unit.x,unit.y);
  const current=v.describe(unit,origin).mode;
  const cycle=s.profile.flightCycle,slot=flightCycleSlot(unit,round);
  const flight=cycle?(slot>=0?cycle:null):phase.flight;
  const wingsIntact=!s.parts.some(part=>part.id===cycle?.disabledBy&&part.hp<=0);
  const arena=!!(s.arenaPatrol&&cycle&&map.volcano?.raidBounds);
  const due=arena&&(current==="FLYING"&&s.arenaLap?s.arenaLap.index<s.arenaLap.waypoints.length:
    current!=="FLYING"&&round>=(s.nextArenaSortie??s.firstTurn+cycle.first-1));
  const wantsFlight=arena?due&&wingsIntact:!!flight&&!s.parts.some(part=>part.id===flight.disabledBy&&part.hp<=0);
  const desired=wantsFlight?"FLYING":"GROUND";
  if(!origin||current===desired)return null;
  // A landing must be legal for all occupied tiles, not just the anchor.
  if(desired==="GROUND"){
    if(s.arenaPatrol){
      if(!prepareArenaLanding({map,units,unit,traverse}))return null;
      s.repositionRound=round;
      origin=t.tile(map,unit.x,unit.y);
    }
    const grounded={...unit,verticalMode:"GROUND",
      verticalState:{...unit.verticalState,requestedMode:"GROUND",mode:"GROUND"}};
    if(!t.canOccupyFootprint(map,units,grounded,unit.x,unit.y,{ignoreElevation:true}))return null;
  }
  const prior=v.describe(unit,origin);
  const result=v.setMode(unit,origin,desired,(arena?cycle:flight)?.altitude?{altitude:(arena?cycle:flight).altitude}:{});
  if(!result.ok||result.state.mode===current)return null;
  if(cycle&&desired==="FLYING"&&s.warning?.skillId!==cycle.skillId)s.warning=null;
  if(arena&&desired==="FLYING"){
    s.launchAnchor??={x:unit.x,y:unit.y};
    s.arenaSortie=(s.arenaSortie??-1)+1;
    s.arenaLap={index:0,waypoints:raidWaypoints(map,unit,s.launchAnchor)};
    s.warning=null;
  }else if(arena&&desired==="GROUND"){
    s.warning=null;delete s.arenaLap;s.nextArenaSortie=round+cycle.every-cycle.duration;
  }
  const point=z=>({x:unit.x,y:unit.y,z});
  globalThis.UnitAnimationEngine?.emitMove?.({...unit,z:result.state.renderZ},
    {from:point(prior.renderZ),path:[point(result.state.renderZ)],kind:desired==="GROUND"&&s.profile.heavySteps?"BOSS_LAND":"BOSS_TAKEOFF",duration:560});
  return result.state.mode;
}
function bossAreaAim(map,unit,center,skill,environmentState){
  return !!center&&TacticalEngine.isAreaAimSkill(skill)&&TacticalEngine.canTarget(map,unit,
    {x:center.x,y:center.y,id:null,alive:true},{...skill,target:"TILE"},environmentState);
}
function chooseBossArea({map,units,unit,runtime,environmentState}){
  const p=BossEncounter.phase(unit),visible=visibleThreats({map,units,unit,environmentState});
  const candidates=usesCoopThreat(unit)?rankedThreats(unit,visible):visible
    .sort((a,b)=>BossEncounter.threat(unit,b)-BossEncounter.threat(unit,a)||String(a.id).localeCompare(String(b.id)));
  for(const target of candidates)for(const id of p.telegraphSkills){
    const base=globalThis.SkillDatabase.get(id);
    if(!TacticalEngine.isAreaAimSkill(base)||!runtime.canUseSkill(unit,base))continue;
    const skill=runtime.skillForUnit(unit,base);
    const center=TacticalEngine.targetContactCells(unit,target)
      .map(cell=>TacticalEngine.tile(map,cell.x,cell.y)).find(cell=>bossAreaAim(map,unit,cell,skill,environmentState));
    if(!center)continue;
    const cells=TacticalEngine.areaImpactTiles(map,unit,center,skill).map(({x,y})=>({x,y}));
    if(cells.length)return {skill,center,cells,target};
  }
  return null;
}

// Shared terrain-boss policy. Fetching is one entire neutral action, not a
// pre-attack step. There is no secret damage or movement outside the usual
// command, terrain traversal and BattleResolution pipelines.
function terrainBossPlan({map,units,unit,round,runtime,random,environmentState}){
  const state=unit.boss,p=state.profile.terrainTactics;
  if(!p)return null;
  state.firstTurn??=round;
  const n=round-state.firstTurn+1;
  const phase=BossEncounter.phase(unit);
  const phaseQuake=phase?.opener===p.quake&&state.phaseOpener!==phase.id;
  const scheduledQuake=n>=p.firstWarning&&(n-p.firstWarning)%p.every===0;
  // A warning resolves on the next round. Let ordinary terrain tactics have
  // the authored recovery slot before another warning can preempt them.
  const firstFreeWarning=(state.lastQuakeWarning??-Infinity)+2+(p.recoveryRounds??0);
  if(scheduledQuake&&round<firstFreeWarning)state.deferredQuakeRound=firstFreeWarning;
  const deferredQuake=Number.isSafeInteger(state.deferredQuakeRound)&&round>=state.deferredQuakeRound;
  if(round>=firstFreeWarning&&(phaseQuake||scheduledQuake||deferredQuake)){
    const skill=runtime.skillForUnit(unit,globalThis.SkillDatabase.get(p.quake));
    const center=TacticalEngine.tile(map,unit.x,unit.y);
    if(skill&&runtime.canUseSkill(unit,skill)&&bossAreaAim(map,unit,center,skill,environmentState)){
      const cells=TacticalEngine.areaImpactTiles(map,unit,center,skill).map(({x,y})=>({x,y}));
      state.lastQuakeWarning=round;
      delete state.deferredQuakeRound;
      state.warning={x:center.x,y:center.y,cells,skillId:p.quake,resolveRound:round+1};
      return {type:"WARNING",warning:state.warning};
    }
  }
  const rockUsable=!BossEncounter.skillDisabled(unit,p.throwRock);
  const held=rockUsable&&globalThis.EnvironmentObjectEngine.carriedObjects(map,unit.id)
    .some(o=>EnvironmentObjectEngine.normalizeType(o.type)==="BOULDER");
  if(rockUsable&&!held){
    const rocks=nearbyRocks(map,unit);
    const adjacent=(actor,rock)=>TacticalEngine.occupiedCells(actor).some(c=>
      Math.abs(c.x-rock.x)+Math.abs(c.y-rock.y)===1&&
      TacticalEngine.canTraverseElevation(TacticalEngine.tile(map,c.x,c.y),TacticalEngine.tile(map,rock.x,rock.y),actor));
    const current=rocks.find(r=>adjacent(unit,r.object));
    if(current)return {type:"FETCH_BOULDER",objectId:current.object.id,path:[]};
    const destinations=new Set();
    // A location next to a stone must fit the whole giant, not just its anchor.
    for(const {object} of rocks)for(let dy=-unit.footprint.height;dy<=1;dy++)for(let dx=-unit.footprint.width;dx<=1;dx++){
      const x=object.x+dx,y=object.y+dy,probe={...unit,x,y};
      if(adjacent(probe,object)&&TacticalEngine.canOccupyFootprint(map,units,probe,x,y,{ignoreElevation:true}))
        destinations.add(`${x},${y}`);
    }
    const goals=[...destinations].map(key=>{const[x,y]=key.split(",").map(Number);return{x,y};});
    const progress=TacticalEngine.strategicDestination(map,units,unit,goals,
      TacticalEngine.reachable(map,units,unit));
    if(progress){
      const path=TacticalEngine.pathTo(map,units,unit,progress.x,progress.y);
      if(path.length){
        const final=rocks.find(r=>adjacent({...unit,...progress},r.object));
        return {type:"FETCH_BOULDER",objectId:final?.object.id||null,path};
      }
    }
  }
  const threats=visibleThreats({map,units,unit,environmentState}).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const options=(held?[p.throwRock,p.stoneSmash]:[p.throwActor,p.smash]).flatMap(id=>{
    if(BossEncounter.skillDisabled(unit,id))return [];
    const skill=runtime.skillForUnit(unit,globalThis.SkillDatabase.get(id));
    if(!skill||!runtime.canUseSkill(unit,skill))return [];
    const targets=threats.filter(t=>TacticalEngine.canTarget(map,unit,t,skill,environmentState));
    return targets.length?[{skill,targets}]:[];
  });
  if(options.length){
    const choose=choices=>choices[Math.floor(clamp(random?.()??0,0,.999999)*choices.length)];
    const attack=choose(options);
    // The encounter authors expressly randomize whom the grab picks.
    // Threat still prioritizes legal targets for the other direct attacks.
    const target=usesCoopThreat(unit)&&attack.skill.id!==p.throwActor
      ?rankedThreats(unit,attack.targets)[0]:choose(attack.targets);
    return {type:"ATTACK",skill:attack.skill,target};
  }
  const path=chooseMove({map,units,unit,random,environmentState});
  return path.length?{type:"TERRAIN_BOSS_MOVE",path}:{type:"WAITING"};
}
function commitBossPositioning({map,unit,plan,traverse}){
  if(!unit?.alive||!["FETCH_BOULDER","TERRAIN_BOSS_MOVE"].includes(plan?.type))return null;
  const movement=plan.path?.length?traverse?.(plan.path):null;
  if(plan.type!=="FETCH_BOULDER"||!plan.objectId||!unit.alive||movement?.completed===false)
    return {movement,object:null};
  const object=globalThis.EnvironmentObjectEngine.pickupAdjacentObject(map,unit,"BOULDER",
    {allow:candidate=>candidate.id===plan.objectId});
  return {movement,object};
}

// A telegraph is an authoritative one-round warning for the actual occupied
// cell. Normal range/visibility/cost checks run again when it resolves. No
// target ID survives in the warning, and no skill or mana is spent on wind-up.
function planBossAction({map,units,unit,round,runtime,random,environmentState}){
  if(!unit?.alive||!unit.boss)return null;
  const s=unit.boss,warning=s.warning,cycle=s.profile.flightCycle;
  const flying=!!(cycle&&globalThis.VerticalMobilityEngine?.isAirborne?.(unit));
  const slot=flightCycleSlot(unit,round);
  if(flying&&s.arenaLap)return resolveRaidLeg({map,units,unit,round,runtime});
  if(flying&&warning?.skillId!==cycle.skillId&&slot===0){
    if(s.aerialWarningRound===round)return {type:"WAITING"};
    s.aerialWarningRound=round;
    const base=globalThis.SkillDatabase.get(cycle.skillId);
    if(!base||!runtime.canUseSkill(unit,base))return {type:"WAITING"};
    const skill=runtime.skillForUnit(unit,base);
    const candidates=(map.tiles||[]).filter(tile=>tile.terrain!=="WALL"&&bossAreaAim(map,unit,tile,skill,environmentState));
    const ground=visibleThreats({map,units,unit,environmentState}).filter(t=>!VerticalMobilityEngine.isAirborne(t));
    const near=candidates.filter(tile=>ground.some(t=>TacticalEngine.distanceBetween(t,tile)<=skill.radius));
    const pool=near.length?near:candidates;
    if(!pool.length)return {type:"WAITING"};
    const center=pool[Math.floor(clamp(random?.()??0,0,.999999)*pool.length)];
    const cells=TacticalEngine.areaImpactTiles(map,unit,center,skill).map(({x,y})=>({x,y}));
    s.warning={x:center.x,y:center.y,cells,skillId:skill.id,resolveRound:round+1};
    TacticalEngine.faceToward(unit,center);
    return {type:"WARNING",warning:s.warning};
  }
  if(flying&&!warning)return {type:"WAITING"};
  if(warning){
    if(round<warning.resolveRound){
      if(flying)return {type:"WAITING"};
      // Extra action slots may use their ordinary skills. The warned skill
      // itself cannot be used without waiting out its telegraph.
      const fallback=chooseAttack({map,units,unit,runtime,random,environmentState,
        excludeSkills:[warning.skillId,...BossEncounter.phase(unit).telegraphSkills]});
      return fallback?{type:"ATTACK",...fallback}:{type:"WAITING"};
    }
    s.warning=null;
    const tile=globalThis.TacticalEngine.tile(map,warning.x,warning.y);
    const target=tile&&TacticalEngine.occupantAt(units,warning.x,warning.y);
    const base=globalThis.SkillDatabase.get(warning.skillId);
    const skill=base&&runtime.canUseSkill(unit,base)?runtime.skillForUnit(unit,base):null;
    if(warning.cells){
      if(!skill||(cycle&&warning.skillId===cycle.skillId&&!flying)||!bossAreaAim(map,unit,tile,skill,environmentState))
        return {type:"MISSED",warning};
      const p=BossEncounter.phase(unit);
      if(warning.skillId===p?.opener)s.phaseOpener=p.id;
      return {type:"AREA",skill,center:tile,warning};
    }
    if(target?.alive&&target.team!=="N"&&skill&&!BossEncounter.skillDisabled(unit,base.id)&&
       territoryContains(unit,target)&&locallyVisible(map,unit,target,environmentState)&&TacticalEngine.actorCanTrackTarget(map,units,unit,target,environmentState)&&
       TacticalEngine.canTarget(map,unit,target,skill,environmentState))
      return {type:"ATTACK",skill,target};
    return {type:"MISSED",warning};
  }
  if(s.profile.terrainTactics)return terrainBossPlan({map,units,unit,round,runtime,random,environmentState});
  const p=BossEncounter.phase(unit),opener=p.opener;
  if(opener&&s.phaseOpener!==p.id){
    const base=globalThis.SkillDatabase.get(opener),center=TacticalEngine.tile(map,unit.x,unit.y);
    if(base&&runtime.canUseSkill(unit,base)&&bossAreaAim(map,unit,center,base,environmentState)){
      const skill=runtime.skillForUnit(unit,base);
      const cells=TacticalEngine.areaImpactTiles(map,unit,center,skill).map(({x,y})=>({x,y}));
      s.warning={x:center.x,y:center.y,cells,skillId:opener,resolveRound:round+1};
      return {type:"WARNING",warning:s.warning};
    }
  }
  const area=chooseBossArea({map,units,unit,runtime,environmentState});
  if(area){
    s.warning={x:area.center.x,y:area.center.y,cells:area.cells,skillId:area.skill.id,resolveRound:round+1};
    TacticalEngine.faceToward(unit,area.center);
    return {type:"WARNING",warning:s.warning};
  }
  const action=chooseAttack({map,units,unit,runtime,random,environmentState});
  if(!action)return null;
  if(!BossEncounter.phase(unit).telegraphSkills.includes(action.skill.id))return {type:"ATTACK",...action};
  s.warning={x:action.target.x,y:action.target.y,skillId:action.skill.id,resolveRound:round+1};
  return {type:"WARNING",warning:s.warning};
}

function bossOpeningStep({map,units,unit,round,random,environmentState,runtime}){
  const b=unit?.boss,p=BossEncounter.phase(unit);
  if(b?.arenaLap&&globalThis.VerticalMobilityEngine?.isAirborne?.(unit))
    return raidStep({map,units,unit,round});
  if(!b?.profile?.heavySteps||b.profile.terrainTactics||b.warning||b.repositionRound===round)return[];
  if(globalThis.VerticalMobilityEngine?.isAirborne?.(unit)){
    if(!b.profile.flightCycle||flightCycleSlot(unit,round)!==0)return[];
    const ground={...unit,verticalMode:"GROUND",verticalState:{...unit.verticalState,mode:"GROUND",requestedMode:"GROUND"}};
    const orbit=[[1,0],[0,1],[-1,0],[0,-1]].flatMap(([dx,dy])=>{
      const x=unit.x+dx,y=unit.y+dy;
      if(!TacticalEngine.canOccupyFootprint(map,units,ground,x,y,{ignoreElevation:true}))return[];
      const path=TacticalEngine.pathTo(map,units,unit,x,y);
      return path.length===1?[path]:[];
    });
    if(!orbit.length)return[];
    b.repositionRound=round;
    return orbit[Math.floor(clamp(random?.()??0,0,.999999)*orbit.length)];
  }
  if(p?.opener&&b.phaseOpener!==p.id)return[];
  if(usesCoopThreat(unit)&&runtime&&chooseAttack({map,units,unit,runtime,random:()=>0,environmentState}))return[];
  const enemies=visibleThreats({map,units,unit,environmentState});
  if(!enemies.length||enemies.some(t=>TacticalEngine.distanceBetween(t,unit)<=1))return[];
  const path=chooseMove({map,units,unit,random,environmentState});
  if(path.length)b.repositionRound=round;
  return path.slice(0,1);
}
function beginAction(unit){
  if(unit?.boss){unit.moved=false;unit.acted=false;unit.waited=false;}
}
function availableActors(units,round){
  return(units||[]).filter(u=>u?.alive&&isAutonomousNeutral(u)&&
    (isUncontrolled(u)?u.controlOverride.startedRound<=round&&
      u.controlOverride.actionDoneRound!==round:u.boss?!BossEncounter.exhausted(u,round):u.neutralActionRound!==round));
}
function markActed(unit,round){
  if(!isAutonomousNeutral(unit))return false;
  if(isUncontrolled(unit))unit.controlOverride.actionDoneRound=round;
  else if(!unit.boss||BossEncounter.spend(unit,round))unit.neutralActionRound=round;
  return true;
}
function finishAction(unit,round,queue){
  markActed(unit,round);
  if(unit.alive&&unit.boss&&!isUncontrolled(unit)&&!BossEncounter.exhausted(unit,round))queue.push(unit);
}
export const NeutralActorEngine=Object.freeze({chooseAttack,chooseMove,tryPickup,chooseAquaticStance,
  beginAction,planBossAction,rememberVisibleTarget,commitBossPositioning,bossOpeningStep,syncBossFlight,availableActors,markActed,finishAction,isUncontrolled,isAutonomousNeutral});
globalThis.NeutralActorEngine=NeutralActorEngine;
