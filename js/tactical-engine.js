import {attackWeaponFor} from './equipment-database.js';
import {isDeepVolcanicLava,VOLCANO} from "./map-database.js";
import {HIGH_GROUND_RANGED_ACCURACY} from "./terrain-database.js";
import {ColinShieldMobilityEngine} from "./colin-shield-mobility-engine.js";
export const TacticalEngine=(()=>{
  const K=(x,y)=>x+","+y,D=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const MAX_NORMAL_CLIMB=1,MAX_NORMAL_DROP=1;
  const BASE_VISION_RANGE=6,LOCAL_AWARENESS_RANGE=1;
  const FACINGS=["N","E","S","W"];
  // Read-only spatial index: references authoritative Grid tiles, never copies tile state.
  // Grid tiles keep their x/y coordinates; climate, height and water mutate on the same objects.
  const tileIndices=new WeakMap();
  function tile(m,x,y){
    if(!m?.tiles)return null;
    let index=tileIndices.get(m);
    if(!index||index.tiles!==m.tiles||index.length!==m.tiles.length){
      index={tiles:m.tiles,length:m.tiles.length,byKey:new Map(m.tiles.map(t=>[K(t.x,t.y),t]))};
      tileIndices.set(m,index);
    }
    return index.byKey.get(K(x,y))||null;
  }
  // Authored LINE movement geometry is shared by the original browser
  // TacticalActionController and the server headless authority.
  // Crossed occupants are valid hit targets; they must not block transit.
  function lineTiles(m,attacker,end){
    const dx=Math.sign(end.x-attacker.x),dy=Math.sign(end.y-attacker.y);
    if(dx&&dy||!dx&&!dy)return[];
    const out=[];let x=attacker.x+dx,y=attacker.y+dy;
    while(x!==end.x||y!==end.y){out.push(tile(m,x,y));x+=dx;y+=dy;}
    out.push(tile(m,end.x,end.y));return out.filter(Boolean);
  }
  function canTraverseMoveLine(m,attacker,end){
    const path=lineTiles(m,attacker,end);
    if(!path.length)return false;
    let previous=tile(m,attacker.x,attacker.y);
    for(const step of path){
      if(!step||!canOccupyFootprint(m,[],attacker,step.x,step.y,{from:previous}))return false;
      previous=step;
    }
    return true;
  }
  function objectAt(m,x,y){return (m?.objects||[]).find(o=>!o.destroyed&&o.type!=="HOLY_WING_BARRIER"&&o.x===x&&o.y===y)||null}
  // The only occupancy geometry for normal units and multi-cell monsters.
  // Stored in unit runtime/snapshots, not in duplicate phantom combatants.
  function footprintOf(unit){
    const direct=unit?.footprint||unit?.character?.footprint;
    const monster=!direct&&(globalThis.MonsterDatabase?.get?.(unit?.monsterId)||
      globalThis.MonsterDatabase?.forCharacter?.(unit?.character?.id||unit?.characterId));
    const spec=direct||monster?.footprint||{};
    const width=Math.min(4,Math.max(1,Math.trunc(Number(spec.width)||1)));
    const height=Math.min(4,Math.max(1,Math.trunc(Number(spec.height)||1)));
    return {width,height};
  }
  function occupiedCells(unit,origin=unit){
    const {width,height}=footprintOf(unit),out=[];
    for(let dy=0;dy<height;dy++)for(let dx=0;dx<width;dx++)
      out.push({x:Number(origin.x)+dx,y:Number(origin.y)+dy});
    return out;
  }
  function occupiesCell(unit,x,y){return !!unit?.alive&&unit.occupiesTile!==false&&
    occupiedCells(unit).some(cell=>cell.x===x&&cell.y===y)}
  function arenaOverflight(unit){
    return !!unit?.boss?.arenaPatrol&&globalThis.VerticalMobilityEngine?.isAirborne?.(unit);
  }
  function occupantAt(units,x,y,excludeId=null){
    let flyer=null;
    for(const u of units||[]){
      if(u?.id===excludeId||!occupiesCell(u,x,y))continue;
      if(!arenaOverflight(u))return u;
      flyer??=u;
    }
    return flyer;
  }
  function occupied(us,x,y,id){return !!occupantAt(us,x,y,id)}
  function distanceBetween(a,b){if(!a||!b)return Infinity;
    let result=Infinity;
    for(const from of occupiedCells(a))for(const to of occupiedCells(b))
      result=Math.min(result,D(from,to));
    return result;
  }
  function targetContactCells(actor,target){return occupiedCells(target)
    .sort((a,b)=>Math.min(...occupiedCells(actor).map(c=>D(c,a)))-
      Math.min(...occupiedCells(actor).map(c=>D(c,b)))||a.y-b.y||a.x-b.x)}
  function passageAt(map,point){
    return point&&!globalThis.VerticalMobilityEngine?.isAirborne?.(point)
      ?tile(map,point.x,point.y)?.coveredPassage??null:null;
  }
  // Concealment and incoming effects share the same roof partition. Merely
  // seeing the floor in the renderer does not make it a valid attack layer.
  function passageContact(map,source,target){
    const roof=passageAt(map,source),other=passageAt(map,target);
    return (!roof&&!other)||!!roof&&!!other&&roof.id===other.id;
  }
  function passageStep(from,to,unit){
    if(!from||!to||globalThis.VerticalMobilityEngine?.isAirborne?.(unit))return true;
    const a=from.coveredPassage,b=to.coveredPassage,roof=a??b;
    if(!roof)return true;
    if(from.x===to.x&&from.y===to.y)return true;
    const dx=Math.abs(from.x-to.x),dy=Math.abs(from.y-to.y);
    if(dx+dy!==1||roof.axis==="X"&&dy||roof.axis==="Y"&&dx)return false;
    return a&&b?a.id===b.id:(a?to:from).passageMouth===roof.id;
  }
  function canOccupyFootprint(map,units,unit,x,y,{from=null,ignoreElevation=false,forcedDrop=false}={}){
    const fromOrigin=from||unit,previous=occupiedCells(unit,fromOrigin);
    return occupiedCells(unit,{x,y}).every((c,i)=>{
      const t=tile(map,c.x,c.y),old=tile(map,previous[i].x,previous[i].y);
      // A hostile drop is a forced contact, not permission to walk into deep lava.
      const lavaImpact=forcedDrop&&isDeepVolcanicLava(t)&&TERRAINS[t?.terrain]?.passable===true;
      return !!t&&(!t.coveredPassage||globalThis.VerticalMobilityEngine?.isAirborne?.(unit)||
          (footprintOf(unit).width===1&&footprintOf(unit).height===1))&&
        (!old||passageStep(old,t,unit))&&(lavaImpact||canOccupyTerrain(unit,t))&&!isBlockedByObject(map,c.x,c.y,unit)&&
        !(units||[]).some(other=>other?.id!==unit.id&&occupiesCell(other,c.x,c.y)&&
          (!(arenaOverflight(unit)||arenaOverflight(other))||
           !!globalThis.VerticalMobilityEngine?.isAirborne?.(unit)===!!globalThis.VerticalMobilityEngine?.isAirborne?.(other)))&&
        (ignoreElevation||!!old&&canTraverseElevation(old,t,unit));
    });
  }
  function elevation(t){return Number(t?.elevation||0)}
  function terrainTraits(u){
    const set=new Set(u?.character?.terrainTraits||[]);
    for(const passive of globalThis.SkillDatabase?.passiveList?.(u?.character?.passives)||[])for(const trait of passive?.terrainTraits||[])set.add(trait);
    // Temporary movement traits from canonical effects belong to the same
    // terrain evaluator as permanent character and passive traits.
    for(const effect of globalThis.EffectEngine?.state?.(u)||[])for(const trait of effect?.terrainTraits||[])set.add(trait);
    return [...set];
  }
  function livingForest(m,t){
    if(!m||t?.terrain!=="FOREST")return false;
    return (m.objects||[]).some(o=>o.x===t.x&&o.y===t.y&&!o.destroyed&&!o.carriedBy&&
      String(o.type).toUpperCase()==="TREE");
  }
  // Use liquid depth rather than a WATER material label or wet film.
  function effectiveLiquidWater(t,min=.25){
    return !!t&&!globalThis.ClimateEngine?.isSolidIce?.(t)&&
      Number(globalThis.HydrologyEngine?.liquidDepth?.(t)||0)>=min;
  }
  function terrainPassiveModifiers(character,t,m=null,unit=null){
    const out={accuracy:0,evasion:0,crit:0,speed:0};
    if(!character||!t)return out;
    for(const passive of globalThis.SkillDatabase?.passiveList?.(character.passives)||[]){
      if(passive?.terrain&&passive.terrain!==t.terrain)continue;
      if(passive?.requiresLivingTree&&!livingForest(m,t))continue;
      if(passive?.requiresGroundContact&&unit&&(unit.carriedByUnitId||unit.shieldRidingOn||
        (globalThis.VerticalMobilityEngine?.effectiveMode?.(unit,t)||unit.verticalState?.mode||"GROUND")!=="GROUND"))continue;
      if(passive?.requiresLiquidWater){
        if(!effectiveLiquidWater(t,character.movementProfile?.minimumLiquidDepth??.25))continue;
        if(unit&&(unit.carriedByUnitId||unit.shieldRidingOn||
          !["WADING","SWIMMING","DIVING","SINKING"].includes(globalThis.VerticalMobilityEngine?.effectiveMode?.(unit,t)||unit.verticalState?.mode)))continue;
      }
      for(const key of Object.keys(out))out[key]+=Number(passive?.modifiers?.[key]||0);
    }
    return out;
  }
  // Shared conditional skill modifiers for actual combat, AI and previews.
  // Consume neither actions nor resources; the returned skill is a per-cast
  // snapshot, never a mutation of SkillDatabase. Repeated resolution is safe.
  function applyTerrainSkillModifiers(m,u,skill){
    if(!m||!u?.character||!skill||skill._terrainSkillScaled||skill.ambushActive)return skill;
    const t=tile(m,u.x,u.y),weapon=attackWeaponFor(u,skill);
    if(!t||!weapon)return skill;
    let power=1,speed=0,ambush=false;
    for(const passive of globalThis.SkillDatabase?.passiveList?.(u.character.passives)||[]){
      if(passive?.terrain!==t.terrain||passive?.weaponKind!==weapon.weaponKind||
        (passive.powerMultiplier==null&&passive.speedBonus==null))continue;
      power*=Number(passive.powerMultiplier??1);
      speed+=Number(passive.speedBonus??0);
      if(passive.id==="AMBUSH")ambush=true;
    }
    if(power===1&&speed===0)return skill;
    return {...skill,power:Number(skill.power||0)*power,speed:Number(skill.speed||0)+speed,
      modifiers:{...(skill.modifiers||{})},_terrainSkillScaled:true,...(ambush?{ambushActive:true}:{})};
  }
  function effectMovementRules(u){
    const out={};
    for(const effect of globalThis.EffectEngine?.state?.(u)||[]){
      if(effect?.id==="FULL_SHIELD_DEFENSE"&&ColinShieldMobilityEngine.shieldOccupied(u))continue;
      const rules=effect?.movementRules;if(!rules)continue;for(const[k,v]of Object.entries(rules))if(v!=null)out[k]=v;}
    return out;
  }
  function effectVisionBonus(u){return(globalThis.EffectEngine?.state?.(u)||[]).reduce((sum,effect)=>sum+Number(effect?.visionBonus||0),0)}
  function isAquatic(u){const traits=terrainTraits(u);return traits.includes("AQUATIC")&&!traits.includes("AMPHIBIOUS")}
  function isLiveWater(t){return !!globalThis.HydrologyEngine?.isWater?.(t)}
  function canOccupyTerrain(u,t){
    if(globalThis.VerticalMobilityEngine?.canOccupyTerrain)return VerticalMobilityEngine.canOccupyTerrain(u,t);
    if(!t||!TERRAINS[t.terrain]?.passable||isDeepVolcanicLava(t))return false;
    if(isAquatic(u))return isLiveWater(t);
    return true;
  }
  function traversalElevation(t,u=null){
    if(u&&globalThis.VerticalMobilityEngine?.traversalZ)return Number(VerticalMobilityEngine.traversalZ(u,t));
    if(isLiveWater(t)||globalThis.ClimateEngine?.isSolidIce?.(t)){const surface=globalThis.HydrologyEngine?.waterSurfaceZ?.(t);if(surface!=null)return Number(surface);}
    return elevation(t)
  }
  function elevationDelta(fromTile,toTile){return elevation(toTile)-elevation(fromTile)}
  function isMountainTile(t){return t?.terrain==="HIGH_GROUND"||Number(t?.elevation||0)>0}
  function isBlockedByObject(m,x,y,u=null){
    if(globalThis.AngelWingBarrierEngine?.blocksMovement?.(m,x,y,u))return true;
    const object=objectAt(m,x,y);
    if(!object?.blocksMovement)return false;
    if(u&&globalThis.VerticalMobilityEngine?.objectBlocks)return VerticalMobilityEngine.objectBlocks(u,tile(m,x,y),object);
    return true;
  }
  function defaultFacing(u){return u?.team==="E"?"S":"N"}
  function ensureFacing(u){if(u&&!FACINGS.includes(u.facing))u.facing=defaultFacing(u);return u?.facing||null}
  function setFacing(u,facing){const next=String(facing||"").toUpperCase();if(!u||!FACINGS.includes(next))return null;u.facing=next;return next}
  function rotateFacing(u,steps=1){if(!u)return null;const current=ensureFacing(u),index=FACINGS.indexOf(current),offset=Math.trunc(Number(steps)||0),next=FACINGS[(index+offset%FACINGS.length+FACINGS.length)%FACINGS.length];u.facing=next;return next}
  function facingToward(from,to,fallback=null){if(!from||!to)return fallback;const dx=Number(to.x)-Number(from.x),dy=Number(to.y)-Number(from.y);if(!dx&&!dy)return fallback;if(Math.abs(dx)>Math.abs(dy))return dx>0?"E":"W";if(Math.abs(dy)>Math.abs(dx))return dy>0?"S":"N";if(fallback&&FACINGS.includes(fallback)){if((fallback==="E"&&dx>0)||(fallback==="W"&&dx<0)||(fallback==="S"&&dy>0)||(fallback==="N"&&dy<0))return fallback;}return dy>0?"S":"N";}
  function faceToward(u,target){
    if(!u)return null;
    const f=footprintOf(u),center=u.boss?.profile?.rotateParts?{x:u.x+(f.width-1)/2,y:u.y+(f.height-1)/2}:u;
    u.facing=facingToward(center,target,ensureFacing(u));return u.facing;
  }
  function relativeArc(defender,source){const facing=ensureFacing(defender),incoming=facingToward(defender,source,facing);if(incoming===facing)return"FRONT";const opposite={N:"S",S:"N",E:"W",W:"E"};return incoming===opposite[facing]?"BACK":"SIDE";}
  function movementLimit(u,key,fallback){
    let value=Number(u?.character?.movementProfile?.[key]??fallback);
    for(const passive of globalThis.SkillDatabase?.passiveList?.(u?.character?.passives)||[]){const candidate=Number(passive?.movementRules?.[key]);if(Number.isFinite(candidate))value=Math.max(value,candidate);}
    const effect=Number(effectMovementRules(u)?.[key]);if(Number.isFinite(effect))value=Math.max(value,effect);
    return value;
  }
  // Swimming crosses connected water volume, not a land-style step measured
  // from the diver's current visual pose. The authoritative hydrology ground
  // and free surface must overlap vertically on BOTH adjacent wet tiles.
  // This is a general AQUATIC movement rule, shared by monsters and heroes;
  // dry banks, solid ice, collision objects and occupied cells remain blocked.
  function hasConnectedSwimColumn(fromTile,toTile,traits){
    if(!traits.includes("AQUATIC")||!isLiveWater(fromTile)||!isLiveWater(toTile))return false;
    if(globalThis.ClimateEngine?.isSolidIce?.(fromTile)||globalThis.ClimateEngine?.isSolidIce?.(toTile))return false;
    const surfaceA=globalThis.HydrologyEngine?.waterSurfaceZ?.(fromTile);
    const surfaceB=globalThis.HydrologyEngine?.waterSurfaceZ?.(toTile);
    if(surfaceA==null||surfaceB==null)return false;
    const sharedBottom=Math.max(elevation(fromTile),elevation(toTile));
    const sharedTop=Math.min(Number(surfaceA),Number(surfaceB));
    return Number.isFinite(sharedTop)&&sharedTop>sharedBottom+1e-4;
  }
  function canTraverseElevation(fromTile,toTile,u=null){
    if(!fromTile||!toTile)return false;
    if(u&&globalThis.VerticalMobilityEngine?.ignoresElevation?.(u))return true;
    const traits=terrainTraits(u);
    if(hasConnectedSwimColumn(fromTile,toTile,traits))return true;
    if(ColinShieldMobilityEngine.hasShield(u)&&
       ColinShieldMobilityEngine.modeAt(u,fromTile)==="BOAT"&&
       ColinShieldMobilityEngine.modeAt(u,toTile)==="BOAT"&&
       hasConnectedSwimColumn(fromTile,toTile,["AQUATIC"]))return true;
    const mountainWalk=traits.includes("MOUNTAIN_WALK")&&(isMountainTile(fromTile)||isMountainTile(toTile));
    // Boarding / leaving deep water is a shoreline transition, not climbing
    // a column of water as if it were a cliff. Use whichever legal support
    // route (bank elevation or adjacent free surface) is closer vertically.
    const fromBoat=ColinShieldMobilityEngine.modeAt(u,fromTile)==="BOAT";
    const toBoat=ColinShieldMobilityEngine.modeAt(u,toTile)==="BOAT";
    const freeSurfaceDelta=traversalElevation(toTile,u)-traversalElevation(fromTile,u);
    const terrainDelta=elevation(toTile)-elevation(fromTile);
    let delta=ColinShieldMobilityEngine.hasShield(u)&&fromBoat!==toBoat&&
      !globalThis.ClimateEngine?.isSolidIce?.(fromTile)&&!globalThis.ClimateEngine?.isSolidIce?.(toTile)&&
      Math.abs(terrainDelta)<Math.abs(freeSurfaceDelta)?terrainDelta:freeSurfaceDelta;
    // Amphibians enter/leave a WATER COLUMN, not a vertical solid face at
    // its free surface. Measure the shortest real vertical gap between the
    // dry bank and the wet column. Cliffs above/below that interval still
    // obey normal climbing/drop limits; solid ice remains a solid surface.
    const fromWet=isLiveWater(fromTile),toWet=isLiveWater(toTile);
    if(traits.includes("AQUATIC")&&traits.includes("AMPHIBIOUS")&&fromWet!==toWet&&
       !globalThis.ClimateEngine?.isSolidIce?.(fromTile)&&!globalThis.ClimateEngine?.isSolidIce?.(toTile)){
      const wet=fromWet?fromTile:toTile,bank=fromWet?toTile:fromTile;
      const bottom=elevation(wet),top=globalThis.HydrologyEngine?.waterSurfaceZ?.(wet),bankZ=elevation(bank);
      if(top!=null&&Number.isFinite(Number(top))&&Number(top)>=bottom){
        const support=Math.max(bottom,Math.min(Number(top),bankZ));
        delta=fromWet?bankZ-support:support-bankZ;
      }
    }
    const baseClimb=movementLimit(u,"maxClimb",MAX_NORMAL_CLIMB),baseDrop=movementLimit(u,"maxDrop",MAX_NORMAL_DROP),maxClimb=baseClimb+(mountainWalk?1:0),maxDrop=baseDrop+(mountainWalk?1:0);
    const mayJumpDown=traits.includes("UNRESTRICTED_DESCENT");
    return delta<=maxClimb&&(delta>=-maxDrop||delta<0&&mayJumpDown);
  }
  function canActiveMove(m,us,u,x,y,{ignoreElevation=false}={}){if(u?.shieldRidingOn)return false;if(globalThis.BurialEngine?.canMove&&!BurialEngine.canMove(u))return false;if(effectMovementRules(u).immobilized===true)return false;const from=tile(m,u.x,u.y),to=tile(m,x,y);if(!to||!canOccupyFootprint(m,us,u,x,y,{ignoreElevation}))return false;return ignoreElevation||canTraverseElevation(from,to,u);}
  // One atomic adjacency/terrain predicate for ally exchanges. Each participant
  // independently inherits their own real terrain and elevation restrictions.
  function canSwapAllies(m,units,actor,ally){
    if(actor?.shieldRidingOn||ally?.shieldRidingOn||footprintOf(actor).width*footprintOf(actor).height!==1||footprintOf(ally).width*footprintOf(ally).height!==1)return false;
    if(!actor?.alive||!ally?.alive||actor.id===ally.id||actor.team!==ally.team||
       actor.occupiesTile===false||ally.occupiesTile===false||
       actor.carriedByUnitId||ally.carriedByUnitId||actor.carryingUnitId||ally.carryingUnitId||
       Math.abs(actor.x-ally.x)+Math.abs(actor.y-ally.y)!==1)return false;
    if(effectMovementRules(actor).immobilized===true||effectMovementRules(ally).immobilized===true||
       globalThis.BurialEngine?.canMove?.(actor)===false||
       globalThis.BurialEngine?.canMove?.(ally)===false)return false;
    const from=tile(m,actor.x,actor.y),to=tile(m,ally.x,ally.y);
    if(!from||!to||!canOccupyTerrain(actor,to)||!canOccupyTerrain(ally,from)||
       isBlockedByObject(m,to.x,to.y,actor)||isBlockedByObject(m,from.x,from.y,ally)||
       !canTraverseElevation(from,to,actor)||!canTraverseElevation(to,from,ally))return false;
    // No third party may share either destination; the paired occupants are
    // exempt only from one another, never from real terrain or collisions.
    return !(units||[]).some(u=>u?.alive&&u.occupiesTile!==false&&
      u.id!==actor.id&&u.id!==ally.id&&
      (u.x===from.x&&u.y===from.y||u.x===to.x&&u.y===to.y));
  }
  function cost(u,t){
    const tr=terrainTraits(u),profile=u?.character?.movementProfile||{},effectRules=effectMovementRules(u);
    if(globalThis.ClimateEngine?.isSolidIce?.(t))return 1;
    if(isLiveWater(t)&&Number.isFinite(Number(effectRules.waterCost)))return Math.max(.1,Number(effectRules.waterCost));
    if(isLiveWater(t)&&(profile.minimumLiquidDepth==null||effectiveLiquidWater(t,profile.minimumLiquidDepth))&&Number.isFinite(Number(profile.waterCost)))return Math.max(.1,Number(profile.waterCost));
    if(isLiveWater(t)&&profile.minimumLiquidDepth!=null&&!effectiveLiquidWater(t,profile.minimumLiquidDepth))return 1;
    if(globalThis.VerticalMobilityEngine?.movementIgnoresTerrainCost?.(u))return 1;
    if(isAquatic(u)&&isLiveWater(t)||tr.includes("IGNORE_GROUND_TERRAIN")||t.terrain==="FOREST"&&tr.includes("FOREST_WALK")||t.terrain==="WATER"&&tr.includes("WATER_WALK")||isMountainTile(t)&&tr.includes("MOUNTAIN_WALK"))return 1;
    const override=profile.terrainCosts?.[t.terrain],base=override!=null&&Number.isFinite(Number(override))?Math.max(.1,Number(override)):Number(TERRAINS[t.terrain].moveCost||1),snow=Number(t?.snowDepth||0);return base+(snow>=1.5?2:snow>=.5?1:0);
  }
  function canStride(unit){
    const {width,height}=footprintOf(unit);
    return !unit?.boss&&(unit?.character?.id||unit?.characterId)==="ancient_treant"&&width===2&&height===2&&
      !globalThis.VerticalMobilityEngine?.ignoresElevation?.(unit);
  }
  // A two-cell body needs to move three anchor squares to put a full
  // footprint on the other bank of a one-cell ditch. Only the last two
  // columns are a landing; the intermediate footprint is not a stop.
  function strideEdge(map,units,unit,from,dx,dy){
    const fromCells=occupiedCells(unit,from);
    const nearBank=fromCells.filter(c=>!fromCells.some(q=>q.x===c.x+dx&&q.y===c.y+dy));
    const to=tile(map,from.x+dx*3,from.y+dy*3);
    if(!to||!canOccupyFootprint(map,units,unit,to.x,to.y,{from}))return null;
    const clear=({x,y})=>{
      const t=tile(map,x,y);
      return !!t&&!t.coveredPassage&&TERRAINS[t.terrain]?.passable===true&&
        !(Number(t.lavaDepth)>0)&&!isBlockedByObject(map,x,y,unit)&&!occupied(units,x,y,unit.id);
    };
    // Check the whole swept rectangle, even where traversal won't enter
    // or trigger ground effects. Never jump over blockers or characters.
    for(let step=1;step<=3;step++)
      if(!occupiedCells(unit,{x:from.x+dx*step,y:from.y+dy*step}).every(clear))return null;
    const ditch=nearBank.some(({x,y})=>{
      const a=tile(map,x,y),gap=tile(map,x+dx,y+dy),b=tile(map,x+dx*2,y+dy*2);
      if(!a||!gap||!b)return false;
      if(!canTraverseElevation(a,b,unit))return false;
      if(isLiveWater(gap))return !isLiveWater(a)&&!isLiveWater(b);
      return elevation(gap)<Math.min(elevation(a),elevation(b))&&
        (!canTraverseElevation(a,gap,unit)||!canTraverseElevation(gap,b,unit));
    });
    if(!ditch||!nearBank.every(({x,y})=>canTraverseElevation(tile(map,x,y),tile(map,x+dx*2,y+dy*2),unit)))return null;
    const landingCost=Math.max(...occupiedCells(unit,to).map(c=>cost(unit,tile(map,c.x,c.y))));
    return {to,spent:1+landingCost,shieldTransit:null,stride:true};
  }
  // Both the preview and the actual execution use this exact same set of
  // canonical edges. A shield transit is TWO paid steps with no stop on the
  // occupied intermediary; the actual movement event retains its real waypoint.
  function movementEdges(map,units,unit,from,{allowStride=true}={}){
    if(!from)return [];
    const edges=[];
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const x=from.x+dx,y=from.y+dy,to=tile(map,x,y);
      if(!to||!canOccupyFootprint(map,units,unit,x,y,{from}))continue;
      const regular=Math.max(...occupiedCells(unit,{x,y}).map(cell=>cost(unit,tile(map,cell.x,cell.y))));
      edges.push({to,spent:ColinShieldMobilityEngine.moveCost(unit,from,to,regular),shieldTransit:null});
    }
    for(const edge of footprintOf(unit).width*footprintOf(unit).height===1?ColinShieldMobilityEngine.transitions(map,units,unit,from):[]){
      const middle=tile(map,edge.shieldTransit.via.x,edge.shieldTransit.via.y);
      const spent=cost(unit,middle)+cost(unit,edge.tile);
      edges.push({to:edge.tile,spent,shieldTransit:edge.shieldTransit});
    }
    if(allowStride&&canStride(unit))for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const edge=strideEdge(map,units,unit,from,dx,dy);
      if(edge)edges.push(edge);
    }
    return edges;
  }
  // Same weighted movement graph for a one-turn preview and the setup-only
  // comparison of routes from both PVP deployment areas.
  function movementDistances(m,us,u,origins,max=Infinity,{allowStride=true}={}){
    if(!u?.alive||u.shieldRidingOn||effectMovementRules(u).immobilized===true)return new Map();
    const queue=origins.map(({x,y})=>({x,y,spent:0}));
    const best=new Map(queue.map(({x,y})=>[K(x,y),0]));
    while(queue.length){
      queue.sort((a,b)=>a.spent-b.spent);
      const step=queue.shift(),key=K(step.x,step.y);
      if(step.spent!==best.get(key))continue;
      const from=tile(m,step.x,step.y);
      for(const edge of movementEdges(m,us,u,from,{allowStride})){
        const next=step.spent+edge.spent,k=K(edge.to.x,edge.to.y);
        if(next<=max+1e-9&&(!best.has(k)||next<best.get(k))){
          best.set(k,next);queue.push({x:edge.to.x,y:edge.to.y,spent:next});
        }
      }
    }
    return best;
  }
  function reachable(m,us,u,{allowStride=true}={}){
    if(!u?.alive||u.shieldRidingOn||effectMovementRules(u).immobilized===true)return new Map();
    const max=globalThis.BurialEngine?.movementAllowance
      ?BurialEngine.movementAllowance(u,u.character.combat.move):u.character.combat.move;
    const best=movementDistances(m,us,u,[u],max,{allowStride});
    best.delete(K(u.x,u.y));
    // Single authoritative route constraint for charm: normal AI and Gemini
    // cannot choose a Core/capture objective over the actual lure source.
    const pursuit=globalThis.EffectEngine?.activePursuit?.(u,us);
    const focus=pursuit&&us?.find(other=>other.id===pursuit.sourceUnitId&&other.alive);
    if(focus){
      const current=D(u,focus);if(current<=1)return new Map();
      let minimum=Infinity;
      for(const key of best.keys()){const[x,y]=key.split(',').map(Number);
        minimum=Math.min(minimum,Math.abs(x-focus.x)+Math.abs(y-focus.y));}
      return new Map([...best].filter(([key])=>{
        const [x,y]=key.split(',').map(Number);
        return Math.abs(x-focus.x)+Math.abs(y-focus.y)===minimum;
      }));
    }
    return best;
  }
  function strideLandings(m,us,u,legal=reachable(m,us,u)){
    if(!canStride(u)||!legal.size)return new Set();
    const max=globalThis.BurialEngine?.movementAllowance
      ?BurialEngine.movementAllowance(u,u.character.combat.move):u.character.combat.move;
    const walk=movementDistances(m,us,u,[u],max,{allowStride:false});
    return new Set([...legal.keys()].filter(key=>!walk.has(key)));
  }
  function pathTo(m,us,u,endX,endY,{budget=u?.character?.combat?.move}={}){
    if(!u?.alive||u.shieldRidingOn||effectMovementRules(u).immobilized===true)return [];
    const start=K(u.x,u.y),goal=K(endX,endY),max=globalThis.BurialEngine?.movementAllowance
      ?BurialEngine.movementAllowance(u,budget):budget;
    const best=new Map([[start,0]]),previous=new Map(),queue=[{x:u.x,y:u.y,spent:0}];
    while(queue.length){
      queue.sort((a,b)=>a.spent-b.spent);
      const n=queue.shift(),nk=K(n.x,n.y);
      if(n.spent!==best.get(nk))continue;
      if(nk===goal)break;
      for(const edge of movementEdges(m,us,u,tile(m,n.x,n.y))){
        const next=n.spent+edge.spent,k=K(edge.to.x,edge.to.y);
        if(next<=max+1e-9&&(!best.has(k)||next<best.get(k))){
          best.set(k,next);previous.set(k,{prior:nk,shieldTransit:edge.shieldTransit,stride:edge.stride});
          queue.push({x:edge.to.x,y:edge.to.y,spent:next});
        }
      }
    }
    if(!best.has(goal)||goal===start)return[];
    const result=[];let k=goal;
    while(k!==start){
      const transition=previous.get(k);if(!transition)return[];
      const [x,y]=k.split(',').map(Number),ground=tile(m,x,y);
      result.push(transition.shieldTransit?{...ground,shieldTransit:transition.shieldTransit}:transition.stride?{...ground,stride:true}:ground);
      k=transition.prior;
    }
    result.reverse();
    if(result.length){const from=result.length>1?result.at(-2):u;
      u.facing=facingToward(from,result.at(-1),ensureFacing(u));}
    return result;
  }
  // Multi-turn route advice reuses the exact movement edges and costs. It
  // returns only a destination already admitted by this turn's reachable set.
  // No simulated move, visibility change, facing update or extended turn budget.
  function strategicDestination(map,units,unit,goals,legal,{goalRadius=0,allowStep=null}={}){
    if(!legal?.size||!goals?.length)return null;
    const start=K(unit.x,unit.y),best=new Map([[start,0]]),previous=new Map(),queue=[{x:unit.x,y:unit.y,spent:0}];
    let end=null;
    while(queue.length){
      queue.sort((a,b)=>a.spent-b.spent);const n=queue.shift(),nk=K(n.x,n.y);
      if(n.spent!==best.get(nk))continue;
      if(goals.some(g=>D(n,g)<=goalRadius)){end=nk;break;}
      for(const edge of movementEdges(map,units,unit,tile(map,n.x,n.y))){
        if(allowStep&&(!allowStep(edge.to)||(edge.shieldTransit?.via&&!allowStep(edge.shieldTransit.via))))continue;
        const k=K(edge.to.x,edge.to.y),spent=n.spent+edge.spent;
        if(!best.has(k)||spent<best.get(k)){best.set(k,spent);previous.set(k,nk);queue.push({x:edge.to.x,y:edge.to.y,spent});}
      }
    }
    // Farthest legally reachable point along this one connected route. If a
    // charm or other rule forbids its prefix, it is not a legal plan this turn.
    const route=[];for(let k=end;k&&k!==start;k=previous.get(k))route.push(k);
    if(!route.length)return null;
    for(const k of route){if(legal.has(k)){const[x,y]=k.split(',').map(Number);return{x,y};}}
    return null;
  }
  // Shared targeting geometry. Previously owned by tactical-game.js alone;
  // the authoritative server and browser now use exactly the same footprint.
  function aoeTiles(map,center,radius){
    const r=Number(radius||0);
    return map.tiles.filter(tile=>Math.abs(tile.x-center.x)+Math.abs(tile.y-center.y)<=r);
  }
  // A real wedge pointing toward the chosen aiming tile. These are ground
  // cells, not a circular AOE centered on the cursor; each cell is hit once.
  function frontThreeTiles(map,actor,aim){
    const dx=Number(aim.x)-Number(actor.x),dy=Number(aim.y)-Number(actor.y);
    if(Math.abs(dx)+Math.abs(dy)!==1)return [];
    return [-1,0,1].map(offset=>tile(map,actor.x+dx-dy*offset,actor.y+dy+dx*offset)).filter(Boolean);
  }
  function fanTiles(map,archer,aim,{length=4}={}){
    const dx=Number(aim.x)-Number(archer.x),dy=Number(aim.y)-Number(archer.y);
    if(!dx&&!dy)return[];
    const norm=Math.hypot(dx,dy),reach=Math.max(1,Math.floor(length));
    return(map?.tiles||[]).filter(tile=>{
      const rx=tile.x-archer.x,ry=tile.y-archer.y;
      const ahead=(rx*dx+ry*dy)/norm;
      const across=Math.abs(rx*dy-ry*dx)/norm;
      // Wedge rotates with the true aim vector, including diagonals.
      // Grid cells are tested once, without fabricating additional terrain.
      return ahead>=.75&&ahead<=reach+1e-8&&across<=ahead*.50+1e-8;
    });
  }
  // One read-only footprint for aimed area attacks. The execution controller
  // uses this same geometry for ordinary area impacts; no client damage model.
  function isAreaAimSkill(s){return !!s&&s.target==="TILE"&&s.targetType==="AOE"&&
    !s.utilityAction&&!s.terrainTargeting&&s.alchemyCast?.mode!=="TERRAIN"&&!s.dispelConstruct&&
    (!s.moveToTarget||s.shape==="LINE"||s.jumpShockwave)&&
    (!!s.tsunamiWave||!!s.fanShot||!!s.purifiedSlash||s.shape==="LINE"||Number(s.radius)>0);}
  // UI-only choice among already-authorized aims. Do not spend, rotate, or reveal units.
  function defaultAreaAim(actor,legalTiles,hasFootprint=()=>true){
    if(!actor)return null;
    const facing=FACINGS.includes(actor.facing)?actor.facing:defaultFacing(actor);
    const [fx,fy]=({N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]})[facing];
    const score=t=>{const dx=t.x-actor.x,dy=t.y-actor.y,front=dx*fx+dy*fy;
      return [front>0?0:1,Math.abs(dx)+Math.abs(dy),front<0?1:0,Math.abs(dx*fy-dy*fx),t.y,t.x];};
    return [...(legalTiles||[])].sort((a,b)=>{const x=score(a),y=score(b);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;}).find(hasFootprint)||null;
  }
  function isFixedAreaSkill(s){return !!s&&s.target==="SELF"&&!!(s.channel||s.sanctuary||s.smokeField||s.danceAura||s.deathDance||s.areaDamage?.footprint==="ADJACENT_8");}
  function areaImpactTiles(map,actor,center,s){
    return areaImpactFootprint(map,actor,center,s).filter(t=>passageContact(map,actor,t));
  }
  function areaImpactFootprint(map,actor,center,s){
    if(!map||!actor||!center||!s)return[];
    if(s.tsunamiWave)return globalThis.EnvironmentEngine?.planTsunami?.(map,actor,center,{...s.tsunamiWave,surfaceRise:s.hydrologyFlood?.surfaceRise})?.cells||[];
    if(s.purifiedSlash)return fanTiles(map,actor,center,{length:s.purifiedSlash.length});
    if(s.shape==="LINE")return lineTiles(map,actor,center);
    if(s.fanShot)return fanTiles(map,actor,center,s.fanShot);
    const origin=s.areaDamage?.edgeOrigin?targetContactCells(center,actor)[0]||actor:actor;
    if(s.areaDamage?.fan)return fanTiles(map,origin,center,s.areaDamage.fan);
    if(s.areaOrigin==="FOOTPRINT"){
      const cells=new Map();
      for(const part of occupiedCells(actor))for(const tile of aoeTiles(map,part,s.radius||0))
        cells.set(K(tile.x,tile.y),tile);
      return [...cells.values()];
    }
    if(s.areaDamage?.footprint==="OPPOSING_EDGES"){
      const cells=occupiedCells(actor),{width,height}=footprintOf(actor);
      const northSouth=Math.abs(center.y-(actor.y+(height-1)/2))>=Math.abs(center.x-(actor.x+(width-1)/2));
      return cells.flatMap(p=>northSouth?
        (p.y===actor.y?[tile(map,p.x,p.y-1)]:p.y===actor.y+height-1?[tile(map,p.x,p.y+1)]:[]):
        (p.x===actor.x?[tile(map,p.x-1,p.y)]:p.x===actor.x+width-1?[tile(map,p.x+1,p.y)]:[])
      ).filter(Boolean);
    }
    if(s.areaDamage?.footprint==="FRONT_3")return frontThreeTiles(map,origin,center);
    if(s.areaDamage?.footprint==="ADJACENT_8")return aoeTiles(map,center,Number(s.radius||0)*2).filter(t=>Math.max(Math.abs(t.x-center.x),Math.abs(t.y-center.y))<=Number(s.radius||0));
    return aoeTiles(map,center,s.radius||0);
  }
  function range(s){return s.range}
  function downhillRangeBonus(u,s){
    if(!u?.character||!s||s.target!=="ENEMY"||(s.targetType||"SINGLE")!=="SINGLE"||s.targeting?.mode==="INDIRECT_OBSERVED")return 0;
    return Math.max(0,...(globalThis.SkillDatabase?.passiveList?.(u.character.passives)||[])
      .map(p=>p.downhillRange).filter(r=>r&&attackType(u,s)===r.attackType&&
        String(attackWeaponFor(u,s)?.weaponKind||"").toUpperCase()===r.weaponKind).map(r=>Number(r.bonus)||0));
  }
  function rangeForTarget(m,u,target,s,bonus=downhillRangeBonus(u,s)){
    const r=range(s)||{min:0,max:0};
    if(!bonus||!m||!target)return r;
    const a=tile(m,u.x,u.y),b=tile(m,target.x,target.y);
    return a&&b&&elevation(a)>elevation(b)?{...r,max:Number(r.max)+bonus}:r;
  }
  function attackType(u,s){const w=attackWeaponFor(u,s);return s?.attackType==="INHERIT"?w?.attackType:s?.attackType;}
  function attackDelivery(u,s){
    const type=String(attackType(u,s)||"").toUpperCase();
    if(String(s?.attackClass||"").toUpperCase()==="RANGED")return"RANGED";
    if(String(s?.trajectory||"").toUpperCase()==="ARC"||type==="SHOT"||type==="MAGIC")return"RANGED";
    return"MELEE";
  }
  function attackVerticalReach(u,s){
    const weapon=attackWeaponFor(u,s),explicit=Number(s?.verticalReach??weapon?.verticalReach);
    if(Number.isFinite(explicit))return Math.max(0,explicit);
    if(attackDelivery(u,s)==="RANGED")return Infinity;
    const horizontal=Math.max(1,Number(s?.range?.max||1));
    return Math.min(1.5,Math.max(.75,horizontal*.75));
  }
  function verticalTargetAllowed(m,u,target,s){
    if(!target?.character||s?.target==="SELF"||attackDelivery(u,s)==="RANGED")return true;
    if(s?.affixes?.includes("SPACE_RIFT"))return true;
    if(!globalThis.VerticalMobilityEngine?.verticalSpan)return true;
    const from=tile(m,u.x,u.y),to=tile(m,target.x,target.y);if(!from||!to)return false;
    const a=VerticalMobilityEngine.verticalSpan(u,from),b=VerticalMobilityEngine.verticalSpan(target,to);
    const gap=b.bottom>a.top?b.bottom-a.top:a.bottom>b.top?a.bottom-b.top:0;
    return gap<=attackVerticalReach(u,s)+1e-9;
  }
  function lineCells(from,to){const cells=[],dx=to.x-from.x,dy=to.y-from.y,steps=Math.max(Math.abs(dx),Math.abs(dy));if(steps<=1)return cells;const seen=new Set();for(let i=1;i<steps;i++){const x=Math.round(from.x+dx*i/steps),y=Math.round(from.y+dy*i/steps),k=K(x,y);if(k!==K(from.x,from.y)&&k!==K(to.x,to.y)&&!seen.has(k)){seen.add(k);cells.push({x,y,t:i/steps})}}return cells;}
  function visionBlocked(environmentState,x,y){
    if(!environmentState)return false;const engine=globalThis.EnvironmentEngine;
    return engine?.localVisionBlocked?engine.localVisionBlocked(environmentState,x,y):!!engine?.visionModifier?.(environmentState,x,y)?.blocked;
  }
  function hasLocalOpticalOccluders(environmentState){
    const effects=environmentState?.effects;
    return !!effects?.values&&[...effects.values()].some(list=>(list||[]).some(e=>e?.type==="SMOKE"||e?.type==="STEAM"||e?.type==="SKILL_SMOKE"||e?.type==="SULFUR_GAS"));
  }
  // The physical optical ray is shared with FULL_VISIBILITY identification.
  // It uses the existing EnvironmentEngine threshold and near-contact rule.
  function opticalRayBlocked(environmentState,from,to){
    if(D(from,to)<=LOCAL_AWARENESS_RANGE)return false;
    return visionBlocked(environmentState,from.x,from.y)||visionBlocked(environmentState,to.x,to.y)||
      lineCells(from,to).some(p=>visionBlocked(environmentState,p.x,p.y));
  }
  // An aiming view is narrower than shared battlefield intelligence. Only
  // conceal contacts whose actual optical ray is obstructed and which have
  // no certified attack plan (including movement and indirect observation).
  // This projection cannot authorize an attack or reveal an unseen target.
  function aimOpticallyHiddenIds(map,actor,candidates,legalTargets,environmentState){
    if(!actor?.alive||!hasLocalOpticalOccluders(environmentState))return [];
    const legal=new Set((legalTargets||[]).map(t=>typeof t==="string"?t:t.id));
    const sources=occupiedCells(actor);
    return (candidates||[]).filter(target=>target?.alive&&target.team!==actor.team&&!legal.has(target.id)&&
      sources.every(source=>occupiedCells(target).every(destination=>{
        const a={...actor,...source},b={...target,...destination};
        return opticalRayBlocked(environmentState,a,b)&&!canSeeContact(map,a,b,environmentState);
      }))).map(t=>t.id);
  }
  // Render an anonymous outline only if the existing physical ray would
  // see a target with the local gas removed. Roofs, terrain, distance,
  // darkness, invisibility and underwater concealment still gate disclosure.
  function isWingedPublicBoss(unit){
    return unit?.team==="N"&&unit.boss?.profile?.publicInFlight===true&&
      unit.character?.verticalMobility?.canFly===true;
  }
  function opticalSilhouetteContacts(world,team,{environmentState=world?.environmentState,alreadyVisible=()=>false}={}){
    const map=world?.map;if(!map||!hasLocalOpticalOccluders(environmentState))return [];
    const query=createSightQuery(map,environmentState),clear={...query,blocked:()=>false};
    const observers=teamObservers(world.units,team,world);
    return (world.units||[]).filter(target=>{
      if(!target?.alive||target.team===team||target.hallucination||alreadyVisible(target))return false;
      const effects=globalThis.EffectEngine?.state?.(target)||target.effects||[];
      if(effects.some(e=>e.type==="STEALTH"&&e.id!=="SMOKE_COVER"))return false;
      // Skill smoke's own cover status describes this same visible gas, not
      // independent invisibility. Ignore only that status for the outline ray.
      return observers.some(observer=>targetContactCells(observer,target).some(cell=>{
        const contact={...target,...cell,effects:effects.filter(e=>e.id!=="SMOKE_COVER")};
        if(!opticalRayBlocked(environmentState,observer,contact))return false;
        if(isWingedPublicBoss(target)){
          // A large public boss is not a ground-level point. The visual-only
          // ray may see the upper part of its body through smoke over a lip;
          // it cannot see through terrain, roof cover, or beyond sight range.
          const ground=tile(map,cell.x,cell.y);
          const span=globalThis.VerticalMobilityEngine?.verticalSpan?.(contact,ground);
          if(Number.isFinite(span?.top))
            return canSeeContact(map,observer,contact,environmentState,null,clear,span.top);
        }
        return canSeeContact(map,observer,contact,environmentState,null,clear);
      }));
    });
  }
  function opticalOutlineDescriptor(unit,z=unit?.renderZ??unit?.z??0){
    if(!Number.isSafeInteger(unit?.x)||!Number.isSafeInteger(unit?.y))return null;
    const {width,height}=footprintOf(unit);
    return {x:unit.x,y:unit.y,z:Number.isFinite(z)?z:0,width,height,
      ...(isWingedPublicBoss(unit)?{contour:"WINGED_BOSS",bodyHeight:Math.max(.25,Number(unit.character?.collision?.height??2))}:{})};
  }
  function observationRules(observer){return SkillDatabase.passiveList(observer?.character?.passives||[]).flatMap(passive=>passive?.observationNetworks||[])}
  function observationModifier(observer,tag){
    const out={anchorRangeBonus:0,nodeVisionRangeBonus:0};
    for(const effect of globalThis.EffectEngine?.state?.(observer)||[]){const modifier=effect?.observationNetworkModifiers;if(!modifier||modifier.tag!==tag)continue;out.anchorRangeBonus+=Number(modifier.anchorRangeBonus||0);out.nodeVisionRangeBonus+=Number(modifier.nodeVisionRangeBonus||0);}
    return out;
  }
  const observationNodeCache=new WeakMap();
  function observationNodes(m,rule){
    if(!m)return[];
    const allowedKey=(rule?.objectTypes||[]).map(type=>String(type).toUpperCase()).sort().join("|");
    const revision=Number(m.plantObservationRevision||0),prior=observationNodeCache.get(m);
    if(prior&&prior.revision===revision&&prior.objects===m.objects&&prior.allowedKey===allowedKey)return prior.nodes;
    const allowed=new Set((rule?.objectTypes||[]).map(type=>String(type).toUpperCase())),seen=new Set(),out=[];
    for(const object of m?.objects||[]){if(object?.destroyed||object?.carriedBy)continue;const type=String(globalThis.EnvironmentObjectEngine?.normalizeType?.(object.type)||object.type||"").toUpperCase();if(allowed.size&&!allowed.has(type))continue;const key=K(object.x,object.y);if(seen.has(key))continue;seen.add(key);out.push({x:Number(object.x),y:Number(object.y),type});}
    observationNodeCache.set(m,{revision,objects:m.objects,allowedKey,nodes:out});
    return out;
  }
  function connectedObservationNodes(m,observer,rule){
    if(String(rule.connectivity||"").toUpperCase()==="INDEPENDENT")return{nodes:observationNodes(m,rule),nodeVisionRange:Math.max(0,Number(rule.nodeVisionRange||0)+observationModifier(observer,rule.tag).nodeVisionRangeBonus)};
    const modifier=observationModifier(observer,rule.tag),anchorRange=Math.max(0,Number(rule.anchorRange||0)+modifier.anchorRangeBonus),nodes=observationNodes(m,rule),byKey=new Map(nodes.map(node=>[K(node.x,node.y),node])),queue=nodes.filter(node=>D(observer,node)<=anchorRange),visited=new Set(queue.map(node=>K(node.x,node.y))),out=[];
    const dirs=String(rule.connectivity||"CARDINAL").toUpperCase()==="EIGHT"?[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]:[[1,0],[-1,0],[0,1],[0,-1]];
    while(queue.length){const node=queue.shift();out.push(node);for(const[dx,dy]of dirs){const key=K(node.x+dx,node.y+dy),next=byKey.get(key);if(next&&!visited.has(key)){visited.add(key);queue.push(next);}}}
    return{nodes:out,nodeVisionRange:Math.max(0,Number(rule.nodeVisionRange||0)+modifier.nodeVisionRangeBonus)};
  }
  function projectedPlantObservation(network,target,rule){
    const r=network.nodeVisionRange;
    if(rule.nodeDistance!=="CHEBYSHEV"||String(rule.connectivity||"").toUpperCase()!=="INDEPENDENT"||
      !Number.isSafeInteger(r)||r<0||r>2||!Number.isSafeInteger(target.x)||!Number.isSafeInteger(target.y)||
      Math.abs(target.x)>Number.MAX_SAFE_INTEGER-r||Math.abs(target.y)>Number.MAX_SAFE_INTEGER-r||
      network.nodes.length<=(2*r+1)**2)return null;
    // This index belongs only to one read-only sight projection.
    if(network.gridKeys===undefined){
      network.gridKeys=network.nodes.every(node=>Number.isSafeInteger(node.x)&&Number.isSafeInteger(node.y))
        ?new Set(network.nodes.map(node=>K(node.x,node.y))):null;
    }
    if(!network.gridKeys)return null;
    for(let y=target.y-r;y<=target.y+r;y++)for(let x=target.x-r;x<=target.x+r;x++)
      if(network.gridKeys.has(K(x,y)))return true;
    return false;
  }
  function observationNetworkCanObserve(m,observer,target,{revealStealth=false,tag=null}={},query=null){
    if(!m||!observer||!target)return false;
    const rules=query?query.profile(observer).rules:observationRules(observer);
    for(const rule of rules){if(tag&&String(rule?.tag||"")!==String(tag))continue;if(revealStealth&&rule.revealStealth!==true)continue;const network=query?query.network(observer,rule):connectedObservationNodes(m,observer,rule);const indexed=query?projectedPlantObservation(network,target,rule):null;if(indexed??network.nodes.some(node=>(rule.nodeDistance==="CHEBYSHEV"?Math.max(Math.abs(node.x-target.x),Math.abs(node.y-target.y)):D(node,target))<=network.nodeVisionRange))return true;}
    return false;
  }
  // Night sight is a data-driven passive property, never a character-name check.
  function nightVisionProfile(observer){
    return SkillDatabase.passiveList(observer?.character?.passives||[]).reduce((result,passive)=>{
      const rule=passive?.nightVision;
      return rule?{rangeBonus:Math.max(result.rangeBonus,Number(rule.rangeBonus||0)),maxRange:Math.max(result.maxRange,Number(rule.maxRange||0))}:result;
    },{rangeBonus:0,maxRange:0});
  }
  function effectiveVisionRange(observer,environmentState=null){
    const explicit=Number(observer?.character?.visionRange),base=Number.isFinite(explicit)?explicit:BASE_VISION_RANGE,bonus=effectVisionBonus(observer),equipmentBonus=Number(globalThis.EquipmentDatabase?.visionBonus?.(observer?.character)||0);
    const altitude=Math.max(0,Number(observer?.verticalState?.altitude||0)),perAltitude=Math.max(0,Number(observer?.character?.verticalMobility?.visionRangePerAltitude||0));
    const nightBonus=environmentState?.timeOfDay==="NIGHT"?nightVisionProfile(observer).rangeBonus:0;
    return Math.max(LOCAL_AWARENESS_RANGE,base+altitude*perAltitude+bonus+equipmentBonus+nightBonus);
  }
  function rawEnvironmentVisionRange(environmentState,observer){
    if(!environmentState||!globalThis.EnvironmentEngine?.visionRange)return Infinity;
    const maxRange=environmentState?.timeOfDay==="NIGHT"?nightVisionProfile(observer).maxRange:0;
    return Number(EnvironmentEngine.visionRange(environmentState,{nightVisionRange:maxRange}));
  }
  // Direct local spill from live molten cells: no light from terrain labels
  // or hidden units. Use the existing grid ray to respect ridges and walls.
  function volcanicRadianceAt(m,target){
    if(!m?.volcano||!target)return 0;
    const ground=tile(m,target.x,target.y);
    if(!ground||ground.terrain==="WALL")return 0;
    const radius=VOLCANO.nightLight.spillRadius,eye=elevation(ground)+1;
    let radiance=0;
    for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
      const distance=Math.abs(dx)+Math.abs(dy);if(distance>radius)continue;
      const source=tile(m,target.x+dx,target.y+dy);
      const depth=Math.max(0,Number(source?.lavaDepth||0));if(depth<=0||source.terrain==="WALL")continue;
      const sourceY=elevation(source)+depth+.8;
      if(distance&&elevation(ground)>=sourceY+1)continue;
      const energy=Math.min(1,depth/VOLCANO.geology.blockingDepth)*(1-distance/(radius+1));
      if(energy<=radiance)continue;
      if(lineCells(source,ground).some(p=>{
        const middle=tile(m,p.x,p.y);
        return !middle||middle.terrain==="WALL"||elevation(middle)>=sourceY+(eye-sourceY)*p.t;
      }))continue;
      radiance=energy;
    }
    return Math.round(radiance*1000)/1000;
  }
  function sightIllumination(m,environmentState,target,sources=null){
    const fire=Number(globalThis.EnvironmentEngine?.illuminationBonus?.(environmentState,target.x,target.y,sources)||0);
    const lava=environmentState?.timeOfDay==="NIGHT"?
      Math.round(volcanicRadianceAt(m,target)*VOLCANO.nightLight.maxSightBonus):0;
    return Math.max(fire,lava);
  }
  function environmentVisionLimit(environmentState,target=null,observer=null,query=null,map=null){
    const raw=query?query.profile(observer).environment:rawEnvironmentVisionRange(environmentState,observer);
    if(!Number.isFinite(raw))return Infinity;
    const lightBonus=target?(query?query.illumination(target):sightIllumination(map,environmentState,target)):0;
    return Math.max(LOCAL_AWARENESS_RANGE,raw+lightBonus);
  }
  // The EnvironmentEngine is the sole source for climate/night sight caps.
  // This optical limitation is shared by scene clarity and identity discovery;
  // FULL_VISIBILITY only suppresses tactical FoW, not physical sight limits.
  function environmentSightLimited(state){
    return !!state&&!!globalThis.EnvironmentEngine?.visionRange&&
      Number.isFinite(Number(EnvironmentEngine.visionRange(state)));
  }
  // Seeing a luminous source through mist does not reveal occupants around it.
  const MIN_LIGHT_TRANSMISSION=.025;
  function lightTransmission(m,observer,source,environmentState,{minimumTransmission=MIN_LIGHT_TRANSMISSION}={}){
    if(!m||!observer||!source)return 0;
    return traceLight(m,observer,source,environmentState,minimumTransmission,lightFog(environmentState),lightReach(observer,environmentState));
  }
  function lightFog(state){return Number(globalThis.EnvironmentEngine?.fogAt?.(state)?.intensity||0);}
  function lightReach(observer,state){return Math.max(4,Number(effectiveVisionRange(observer,state)||BASE_VISION_RANGE));}

  // Snapshot-local only: every ray still checks its own terrain and effects.
  function maxLightTransmissions(m,observers,sources,state){
    if(!m||!observers.length||!sources.length)return sources.map(()=>0);
    const fog=lightFog(state),ranges=observers.map(o=>o?lightReach(o,state):0);
    return sources.map(source=>{
      let best=0;
      if(source)for(let i=0;i<observers.length;i++){
        if(observers[i])best=Math.max(best,traceLight(m,observers[i],source,state,MIN_LIGHT_TRANSMISSION,fog,ranges[i]));
      }
      return best;
    });
  }
  function traceLight(m,observer,source,environmentState,minimumTransmission,fog,baseReach){
    const radius=Math.max(0,Number(source.radius||0)),distance=D(observer,source);
    const reach=baseReach+radius*3;
    if(distance>reach)return 0;
    const start=elevation(tile(m,observer.x,observer.y))+1,end=elevation(tile(m,source.x,source.y))+.8;
    let opticalDepth=distance*(fog>0?.10+.07*fog:.035);
    for(const cell of [{x:observer.x,y:observer.y,t:0},...lineCells(observer,source),{x:source.x,y:source.y,t:1}]){
      const ground=tile(m,cell.x,cell.y);
      if(!ground||ground.terrain==="WALL"||(cell.t>0&&cell.t<1&&elevation(ground)>=start+(end-start)*cell.t))return 0;
      for(const effect of globalThis.EnvironmentEngine?.effectAt?.(environmentState,cell.x,cell.y)||[]){
        if(effect.type==="SMOKE")opticalDepth+=Math.max(0,Number(effect.intensity||0))*.65;
        if(effect.type==="STEAM")opticalDepth+=.45;
        if(effect.type==="SULFUR_GAS")opticalDepth+=Math.max(0,Number(effect.intensity||0))*.45;
      }
    }
    const transmission=Math.exp(-opticalDepth)*Math.min(1,(reach-distance+1)/2);
    return transmission<minimumTransmission?0:transmission;
  }
  // Environmental source perception is not unit identification. Use the
  // existing finite optical reach and terrain ray, without the visual cutoff.
  // Never change the renderer's light transmission or ordinary combat LOS.
  function canObserveFireSource(m,observer,target,environmentState){
    if(!observer?.alive||!target||!globalThis.EnvironmentEngine?.isBurning?.(environmentState,target.x,target.y))return false;
    const effects=EnvironmentEngine.effectAt(environmentState,target.x,target.y);
    const radius=Math.max(0,...effects.filter(e=>e.type===EnvironmentEngine.EFFECT.BURNING||e.type===EnvironmentEngine.EFFECT.FIRE_TORNADO).map(e=>Number(e.lightRadius||0)));
    return lightTransmission(m,observer,{x:target.x,y:target.y,radius},environmentState,{minimumTransmission:0})>0;
  }
  function canSeeLight(m,observer,source,environmentState){
    if(!m||!observer||!source)return false;
    const distance=D(observer,source);if(distance<=LOCAL_AWARENESS_RANGE)return true;
    const radius=Math.max(0,Number(source.radius||0)),personal=effectiveVisionRange(observer,environmentState),weatherLimit=environmentVisionLimit(environmentState,null,observer),limit=Math.min(personal,weatherLimit)+radius;
    if(Number.isFinite(limit)&&distance>limit)return false;
    if(visionBlocked(environmentState,observer.x,observer.y))return false;
    const start=elevation(tile(m,observer.x,observer.y))+1,end=elevation(tile(m,source.x,source.y))+.8;
    return lineCells(observer,source).every(p=>{
      const ground=tile(m,p.x,p.y);
      return ground&&ground.terrain!=="WALL"&&elevation(ground)<start+(end-start)*p.t&&!visionBlocked(environmentState,p.x,p.y);
    });
  }
  function underwaterTargetVisibleTo(observer,target){
    if(!target?.character||observer?.team===target?.team)return true;
    if(String(target?.verticalState?.mode||"")!=="DIVING")return true;
    // Two submerged actors can perceive each other normally inside the water;
    // observers above the water line cannot directly lock a diver.
    return String(observer?.verticalState?.mode||"")==="DIVING";
  }
  function environmentIgnoringSenseRange(observer){
    const senseRules=(globalThis.EffectEngine?.state?.(observer)||[]).map(effect=>effect?.visionRules).filter(Boolean);
    return senseRules.reduce((max,rule)=>rule.ignoreEnvironmentBlockers?Math.max(max,Number(rule.maxRange||0)):max,0);
  }
  // Only a synchronous, read-only battlefield projection may use this query.
  // It has no lifetime across gameplay mutations or snapshots. All results
  // come from the SAME existing rules, not an approximate second FOV engine.
  function createSightQuery(m,environmentState){
    const profiles=new Map(),blockers=new Map(),illumination=new Map();
    // The environment is read-only for this synchronous query. Lazily gather
    // light sources once, instead of walking all effect cells per target.
    let lightSources=null;
    const profile=observer=>{
      if(!profiles.has(observer))profiles.set(observer,{
        personal:effectiveVisionRange(observer,environmentState),environment:rawEnvironmentVisionRange(environmentState,observer),
        sense:environmentIgnoringSenseRange(observer),rules:observationRules(observer),networks:new Map()});
      return profiles.get(observer);
    };
    return {profile,network:(observer,rule)=>{
      const networks=profile(observer).networks;
      if(!networks.has(rule))networks.set(rule,connectedObservationNodes(m,observer,rule));
      return networks.get(rule);
    },blocked:(x,y)=>{
      const key=K(x,y);if(!blockers.has(key))blockers.set(key,visionBlocked(environmentState,x,y));return blockers.get(key);
    },illumination:target=>{
      const key=K(target.x,target.y);
      if(!illumination.has(key)){
        if(lightSources===null&&environmentState&&globalThis.EnvironmentEngine?.lightSources)lightSources=EnvironmentEngine.lightSources(environmentState);
        illumination.set(key,sightIllumination(m,environmentState,target,lightSources));
      }
      return illumination.get(key);
    }};
  }
  // Optional observer only: rejection codes originate at the actual rule, never a second targeting engine.
  const reject=(trace,reason,details)=>{if(trace)trace(reason,details);return false;};
  function canSee(m,observer,target,environmentState=null,trace=null,query=null){
    if(!m||!observer||!target)return reject(trace,"INVALID_VISION_CONTEXT");
    // Units may be physically present several grids away from the anchor.
    // Reuse the very same contact-ray test used to certify skill targeting.
    const {width,height}=footprintOf(target);
    if(width===1&&height===1)return canSeeContact(m,observer,target,environmentState,trace,query);
    return targetContactCells(observer,target).some(cell=>
      canSeeContact(m,observer,{...target,...cell},environmentState,trace,query));
  }
  function canSeeContact(m,observer,target,environmentState=null,trace=null,query=null,opticalTargetZ=null){
    if(!m||!observer||!target)return reject(trace,"INVALID_VISION_CONTEXT");
    if(!passageContact(m,observer,target))return reject(trace,"ROOF_COVER");
    if(!underwaterTargetVisibleTo(observer,target))return reject(trace,"DIVER_HIDDEN");
    if(target?.character&&observer?.team!==target?.team&&globalThis.EffectEngine?.isStealthed?.(target)){
      const proximityVisible=globalThis.EffectEngine?.directTargetAllowed?.(observer,target)===true;
      const networkVisible=observationNetworkCanObserve(m,observer,target,{revealStealth:true},query);
      if(!proximityVisible&&!networkVisible)return reject(trace,"STEALTH_NOT_REVEALED");
    }
    if(observer.x===target.x&&observer.y===target.y)return true;
    if(observationNetworkCanObserve(m,observer,target,{},query))return true;
    const distance=D(observer,target);if(distance<=LOCAL_AWARENESS_RANGE)return true;
    const senseRange=query?query.profile(observer).sense:environmentIgnoringSenseRange(observer);
    if(senseRange>0&&distance<=senseRange)return true;
    const personalLimit=query?query.profile(observer).personal:effectiveVisionRange(observer,environmentState);
    if(!trace&&Number.isFinite(personalLimit)&&distance>personalLimit)return false;
    const environmentLimit=environmentVisionLimit(environmentState,target,observer,query,m),limit=Math.min(personalLimit,environmentLimit);if(Number.isFinite(limit)&&distance>limit)return reject(trace,"VISION_DISTANCE",trace?{distance,personalLimit,environmentLimit}:undefined);
    const blocked=query?query.blocked:(x,y)=>visionBlocked(environmentState,x,y);
    if(blocked(observer.x,observer.y)||blocked(target.x,target.y))return reject(trace,"OPTICAL_ENDPOINT_BLOCKED",trace?{sourceOptical:globalThis.EnvironmentEngine?.visionModifier?.(environmentState,observer.x,observer.y),targetOptical:globalThis.EnvironmentEngine?.visionModifier?.(environmentState,target.x,target.y)}:undefined);
    const start=elevation(tile(m,observer.x,observer.y))+1,end=opticalTargetZ??(elevation(tile(m,target.x,target.y))+1);
    return lineCells(observer,target).every(p=>{
      const ground=tile(m,p.x,p.y);
      const clear=ground&&ground.terrain!=="WALL"&&elevation(ground)<start+(end-start)*p.t&&!blocked(p.x,p.y);
      return clear||reject(trace,"VISION_LINE_BLOCKED",trace?{x:p.x,y:p.y,terrain:ground?.terrain,groundZ:ground?elevation(ground):null,rayZ:start+(end-start)*p.t,optical:globalThis.EnvironmentEngine?.visionModifier?.(environmentState,p.x,p.y)}:undefined);
    });
  }
  // Core and defended capture points share the same canSee() LOS as units;
  // they are not extra units, a second vision state, or permanent intel.
  function teamVisionSources(world,team){
    if(!world)return[];
    const owner=team==="P"||team==="PLAYER"?"PLAYER":team==="E"||team==="ENEMY"?"ENEMY":null;
    if(!owner)return[];
    const rules=world.stage?.intelRules||{},sources=[];
    const make=(id,x,y,range)=>({id,team,x,y,alive:true,character:{visionRange:range,passives:[]}});
    for(const core of world.cores||[]){
      if(core.owner!==owner||Number(core.hp||0)<=0)continue;
      sources.push(make(`VISION:CORE:${core.id}`,core.x,core.y,Math.max(1,Number(rules.coreVisionRange??5))));
    }
    for(const point of globalThis.DeploymentEngine?.points?.(world.stage)||[]){
      if(point.owner!==owner)continue;
      if(point.capturable===false){
        const anchor=point.observationAnchor;
        if(anchor)sources.push(make(`VISION:BASE:${point.id}`,anchor.x,anchor.y,anchor.range));
        continue;
      }
      if(!globalThis.DeploymentEngine?.defenders?.(world.stage,world.units,point,owner)?.length)continue;
      for(const cell of point.captureTiles||[])sources.push(make(`VISION:POINT:${point.id}`,cell.x,cell.y,Math.max(1,Number(rules.captureVisionRange??3))));
    }
    return sources;
  }
  function teamObservers(units,team,world){
    return [...(units||[]).filter(unit=>unit?.alive&&unit.team===team),...teamVisionSources(world,team)];
  }
  function observersCanSee(m,observers,target,environmentState,query=null){
    return observers.some(observer=>{
      // Buildings never grant passive stealth revelation.
      if(String(observer.id||"").startsWith("VISION:")&&target?.character&&globalThis.EffectEngine?.isStealthed?.(target))return false;
      return canSee(m,observer,target,environmentState,null,query);
    });
  }
  // Team visibility is checked only against current positions. No LAST_SEEN data.
  function teamCanSee(m,units,team,target,environmentState=null,world=null){
    if(!m||!target)return false;
    return observersCanSee(m,teamObservers(units,team,world),target,environmentState,createSightQuery(m,environmentState));
  }
  // Build the FOV field once from the actual team and all its formal sources.
  function teamVisibleCells(world,team,environmentState=world?.environmentState,candidates=null){
    const map=world?.map,visible=new Set();if(!map)return visible;
    const observers=teamObservers(world.units,team,world),query=createSightQuery(map,environmentState);
    // Personal range caps even an illuminated tile. Network observers can
    // see beyond it. Keep the full contact path for them and custom targets.
    const sources=observers.map(observer=>{
      const {personal,sense,rules}=query.profile(observer);
      return {observer,reach:rules.length||!Number.isFinite(personal)?Infinity:Math.max(personal,sense,LOCAL_AWARENESS_RANGE)};
    });
    for(const target of candidates??map.tiles??[]){
      if(!target)continue;
      const {width,height}=footprintOf(target);
      const seen=width===1&&height===1&&!target.character
        ?sources.some(({observer,reach})=>!(D(observer,target)>reach)&&canSeeContact(map,observer,target,environmentState,null,query))
        :observersCanSee(map,observers,target,environmentState,query);
      if(seen)visible.add(K(target.x,target.y));
    }
    return visible;
  }
  function battlefieldIntelMode(world){
    return world?.map?.dungeon?.intelMode??world?.stage?.intelMode??
      (world?.stage?.mode==="VERSUS"?"DYNAMIC_INTEL":"FULL_VISIBILITY");
  }
  // A viewer's battlefield-intel mode and physical LOS are different rules.
  // This is the only enemy-identity visibility decision used by presentation:
  // FULL_VISIBILITY reveals an unobscured chessboard, but never bypasses
  // stealth detection, weather-limited sight, or a smoke/steam optical barrier.
  // Blood scent is anonymous coordinate intel, never sight or targeting.
  // Run only at canonical snapshot boundaries, linear in live roster size.
  function bloodTrailMarkers(world,team){
    const units=world?.units||[],map=world?.map;
    if(!map)return [];
    const hunters=new Set();
    let allWounds=false;
    for(const observer of units){
      if(!observer?.alive||observer.team!==team||observer.hallucination)continue;
      if(String(observer.character?.race||"").toUpperCase()==="WOLFKIN"){allWounds=true;break;}
      if(observer.id!=null&&globalThis.SkillDatabase?.passiveList?.(observer.character?.passives||[]).some(p=>p.ownBloodTrail))
        hunters.add(observer.id);
    }
    if(!allWounds&&!hunters.size)return [];
    const markers=new Map();
    for(const u of units){
      if(!u?.alive||!u.team||u.team===team||u.hallucination||u.kind==="CORE"||
         !(u.effects||[]).some(e=>e?.id==="BLEEDING"&&(allWounds||hunters.has(e.sourceUnitId))&&(e.remaining==null||Number(e.remaining)>0)))continue;
      const t=tile(map,u.x,u.y);
      if(!t||!Number.isSafeInteger(u.x)||!Number.isSafeInteger(u.y))continue;
      // The reported square is sufficient; preserve the vertical layer without
      // including unit identity, model, HP or footprint.
      const vertical=globalThis.VerticalMobilityEngine?.describe?.(u,t);
      const layer=String(vertical?.layer||u.verticalState?.mode||"GROUND");
      const z=Number(vertical?.renderZ??u.z??t.elevation??0);
      if(!Number.isFinite(z))continue;
      const key=K(u.x,u.y)+":"+layer;
      const prior=markers.get(key);
      if(!prior||z<prior.z)markers.set(key,{x:u.x,y:u.y,z,layer});
    }
    return [...markers.values()].sort((a,b)=>a.y-b.y||a.x-b.x||a.layer.localeCompare(b.layer));
  }
  function teamCanIdentifyUnit(world,team,target,environmentState=world?.environmentState){
    if(!target?.alive)return false;
    // A raid-sized airborne NPC is a public silhouette, not a player unit
    // hidden by the fog. This does not authorize an attack through smoke.
    if(target.team==="N"&&!target.hallucination&&target.boss?.profile?.publicInFlight&&
       globalThis.VerticalMobilityEngine?.isAirborne?.(target))return true;
    if(target?.character&&target.team!==team&&String(target?.verticalState?.mode||"")==="DIVING")
      return (world?.units||[]).some(observer=>observer?.alive&&observer.team===team&&underwaterTargetVisibleTo(observer,target)&&canSee(world.map,observer,target,environmentState));
    if(target.team===team)return true;
    const map=world?.map;if(!map)return false;
    if(occupiedCells(target).some(cell=>passageAt(map,{...target,...cell})))
      return teamCanSee(map,world.units,team,target,environmentState,world);
    const mode=battlefieldIntelMode(world);
    if(mode!=="FULL_VISIBILITY"||globalThis.EffectEngine?.isStealthed?.(target))
      return teamCanSee(map,world.units,team,target,environmentState,world);
    // All climate and night visibility limits share the one EnvironmentEngine
    // range rule. Full tactical intel never reveals a unit beyond physical LOS.
    if(environmentSightLimited(environmentState))
      return teamCanSee(map,world.units,team,target,environmentState,world);
    const observers=[...(world.units||[]).filter(unit=>unit?.alive&&unit.team===team),...teamVisionSources(world,team)];
    // Tactical terrain blocking is not a permanent fog-of-war in a fully
    // revealed stage. Only actual atmospheric blockers conceal a contact.
    return !observers.length||observers.some(observer=>occupiedCells(target).some(cell=>
      !opticalRayBlocked(environmentState,observer,cell)));
  }
  // AI perception is actor-scoped for STEALTH. An ally spotting a thief does
  // not make every other unit able to pursue the thief. Non-stealth units keep
  // the established team observation network.
  function actorCanTrackTarget(map,units,actor,target,environmentState=null,world=null){
    if(!actor?.alive||!target?.alive)return false;
    // Charmed units retain team ownership, but the normal AI's observable
    // enemies become exactly the originating dancer until cleansed/expired.
    const pursuit=globalThis.EffectEngine?.activePursuit?.(actor,units);
    if(pursuit){
      const focus=units?.find(u=>u.id===pursuit.sourceUnitId&&u.alive);
      if(focus)return target.id===focus.id;
    }
    if(globalThis.EffectEngine?.isStealthed?.(target))return canSee(map,actor,target,environmentState);
    return teamCanSee(map,units,actor.team,target,environmentState,world);
  }
  // Positional card spells need an actual living allied observation source and a
  // finite projection range even on fully revealed chess boards. "Cast range" is
  // independent from the spell's damage / environment-effect radius.
  function teamCanCastSpell(m,units,team,target,environmentState=null,world=null,card=null){
    if(!m||!target||!card?.effect)return false;
    const stageLimit=world?.stage?.spellRules?.maxCastDistance??6;
    const rawLimit=Number(card.effect.castRange??stageLimit);
    if(!Number.isFinite(rawLimit)||rawLimit<0)return false;
    const maxDistance=Math.min(32,rawLimit);
    const observers=[...(units||[]).filter(unit=>unit?.alive&&unit.team===team),...teamVisionSources(world,team)];
    return observers.some(observer=>{
      if(Math.abs(observer.x-target.x)+Math.abs(observer.y-target.y)>maxDistance)return false;
      if(globalThis.AngelWingBarrierEngine?.blocksIncoming?.(m,observer,target,
          {category:"MAGIC",attackType:"MAGIC"}))return false;
      return canSee(m,observer,target,environmentState);
    });
  }
  function companionVisionSource(u,s){const companionId=s?.requiresCompanionVision||s?.targeting?.companionId;if(!companionId)return null;return globalThis.CompanionDatabase?.targetingUnit?.(u,s.id,companionId)||null}
  function hasCompanionVision(m,u,target,s,environmentState=null){const companion=companionVisionSource(u,s);if(!companion?.alive)return false;const visionRange=effectiveVisionRange(companion);if(Number.isFinite(visionRange)&&D(companion,target)>visionRange)return false;return canSee(m,companion,target,environmentState)}
  function indirectObservationSource(m,u,target,s,environmentState=null){
    const targeting=s?.targeting;if(targeting?.mode!=="INDIRECT_OBSERVED")return null;
    const distance=D(u,target);
    const within=(spec)=>spec&&distance>=Number(spec.min??0)&&distance<=Number(spec.max??Infinity);
    if(within(targeting.directRange)&&canSee(m,u,target,environmentState))return"SELF";
    if(!within(targeting.remoteRange))return null;
    if(targeting.observationNetwork===true&&observationNetworkCanObserve(m,u,target))return"NETWORK";
    if(targeting.companionId&&hasCompanionVision(m,u,target,s,environmentState))return"COMPANION";
    return null;
  }
  function hasLineOfSight(m,u,target,s,environmentState=null,trace=null){
    if(!m||!u||!target)return reject(trace,"INVALID_LINE_CONTEXT");
    if(!passageContact(m,u,target))return reject(trace,"ROOF_COVER");
    if(globalThis.AngelWingBarrierEngine?.blocksIncoming?.(m,u,target,s))return reject(trace,"WING_BARRIER");
    // W-axis spatial cuts do not travel through intervening terrain.
    // Encounter discovery remains with the team visibility/stealth systems.
    if(s?.affixes?.includes("SPACE_RIFT"))return true;
    if(s?.targeting?.mode==="INDIRECT_OBSERVED")return !!indirectObservationSource(m,u,target,s,environmentState)||reject(trace,"INDIRECT_OBSERVATION_MISSING");
    const companionVision=hasCompanionVision(m,u,target,s,environmentState);
    if(s?.requiresCompanionVision&&!companionVision)return reject(trace,"COMPANION_VISION_MISSING");
    if(!companionVision&&s?.ignoreVision!==true&&!canSeeContact(m,u,target,environmentState,trace))return false;
    if(companionVision&&s?.trajectory==="ARC")return true;
    const ranged=attackDelivery(u,s)==="RANGED";
    if(!ranged||s?.trajectory==="ARC")return true;
    const from=tile(m,u.x,u.y),to=tile(m,target.x,target.y);if(!from||!to)return reject(trace,"ATTACK_ENDPOINT_MISSING");
    const fromEye=globalThis.VerticalMobilityEngine?.eyeZ?VerticalMobilityEngine.eyeZ(u,from):elevation(from)+.5;
    const toEye=target?.character&&globalThis.VerticalMobilityEngine?.eyeZ?VerticalMobilityEngine.eyeZ(target,to):elevation(to)+.5;
    return lineCells(u,target).every(p=>{const middle=tile(m,p.x,p.y);if(!middle)return reject(trace,"ATTACK_LINE_TILE_MISSING");const rayHeight=fromEye+(toEye-fromEye)*p.t;return elevation(middle)<rayHeight||reject(trace,"ATTACK_LINE_BLOCKED",trace?{x:p.x,y:p.y,groundZ:elevation(middle),rayZ:rayHeight,fromEye,toEye}:undefined);});
  }
  function targetNearNaturalObject(m,target,rule){
    if(!rule)return true;
    const types=new Set((rule.objectTypes||["TREE"]).map(type=>String(type).toUpperCase()));
    const radius=Math.max(0,Number(rule.radius||0));
    return (m?.objects||[]).some(object=>{
      if(object?.destroyed)return false;
      const type=String(globalThis.EnvironmentObjectEngine?.normalizeType?.(object.type)||object.type||"").toUpperCase();
      if(!types.has(type))return false;
      const dx=Math.abs(Number(target.x)-Number(object.x)),dy=Math.abs(Number(target.y)-Number(object.y));
      return rule.diagonals===true?Math.max(dx,dy)<=radius:dx+dy<=radius;
    });
  }
  function canTargetSingle(m,u,target,s,environmentState=null,trace=null){
    if(!u?.alive||!target?.alive)return reject(trace,"ACTOR_OR_TARGET_DEAD");
    if(!underwaterTargetVisibleTo(u,target)&&(s?.targetType||"SINGLE")==="SINGLE")return reject(trace,"DIVER_HIDDEN");
    if(globalThis.BurialEngine?.canAct&&!BurialEngine.canAct(u))return reject(trace,"ACTOR_BURIED");
    const base=range(s)||{min:0,max:0},d=D(u,target),r=d>base.max?rangeForTarget(m,u,target,s):base;
    if(d<r.min||d>r.max)return reject(trace,"OUT_OF_RANGE",trace?{distance:d,min:r.min,max:r.max}:undefined);
    if(s.target==="SELF")return target.id===u.id||reject(trace,"SELF_ONLY");
    if(s.target==="ALLY"&&target.team!==u.team)return reject(trace,"ALLY_ONLY");
    if(s.target==="ENEMY"&&target.team===u.team)return reject(trace,"ENEMY_ONLY");
    if(s.targeting?.notSelf&&target.id===u.id)return reject(trace,"OTHER_ALLY_REQUIRED");
    if(s.targeting?.trait&&!globalThis.EffectEngine?.hasTrait?.(target,s.targeting.trait))return reject(trace,"TARGET_TRAIT_REQUIRED");
    if(s.targeting?.faction&&target.character?.faction!==s.targeting.faction)return reject(trace,"TARGET_FACTION_REQUIRED");
    if(s.targeting?.wounded&&Number(target.hp)>=Number(target.maxHp??target.character?.combat?.hp))return reject(trace,"TARGET_NOT_WOUNDED");
    if(s.targeting?.requiresEitherLiquidWater&&!effectiveLiquidWater(tile(m,u.x,u.y))&&!effectiveLiquidWater(tile(m,target.x,target.y)))return reject(trace,"TARGET_WATER_REQUIRED");
    const pursuit=globalThis.EffectEngine?.activePursuit?.(u,null,m);
    if(pursuit&&s.target==="ENEMY"&&target.id!==pursuit.sourceUnitId)return reject(trace,"PURSUIT_RESTRICTED");
    if(!targetNearNaturalObject(m,target,s?.targeting?.treeProximity))return reject(trace,"NATURAL_OBJECT_REQUIRED");
    const requiredNetwork=s?.targeting?.requiresObservationNetwork;
    if(requiredNetwork&&!observationNetworkCanObserve(m,u,target,{tag:requiredNetwork}))return reject(trace,"OBSERVATION_NETWORK_REQUIRED");
    if(!verticalTargetAllowed(m,u,target,s))return reject(trace,"VERTICAL_REACH",trace?{reach:attackVerticalReach(u,s),actorSpan:globalThis.VerticalMobilityEngine?.verticalSpan?.(u,tile(m,u.x,u.y)),targetSpan:globalThis.VerticalMobilityEngine?.verticalSpan?.(target,tile(m,target.x,target.y))}:undefined);
    if((s?.targetType||"SINGLE")==="SINGLE"&&target?.character&&globalThis.EffectEngine?.directTargetAllowed&&!EffectEngine.directTargetAllowed(u,target)&&!observationNetworkCanObserve(m,u,target,{revealStealth:true}))return reject(trace,"STEALTH_NOT_REVEALED");
    return hasLineOfSight(m,u,target,s,environmentState,trace);
  }
  function canTarget(m,u,target,s,environmentState=null,trace=null){
    if(!u?.alive||!target?.alive)return reject(trace,"ACTOR_OR_TARGET_DEAD");
    if(s?.carriedObjectType&&!globalThis.EnvironmentObjectEngine?.carriedObjects?.(m,u.id)?.some(o=>globalThis.EnvironmentObjectEngine.normalizeType(o.type)===s.carriedObjectType))return reject(trace,"CARRIED_OBJECT_REQUIRED");
    const sources=occupiedCells(u),destinations=occupiedCells(target);
    return sources.some(source=>destinations.some(destination=>
      canTargetSingle(m,source.x===u.x&&source.y===u.y?u:{...u,...source},
        destination.x===target.x&&destination.y===target.y?target:{...target,...destination},
        s,environmentState,trace?((reason,details)=>trace(reason,{...details,source,destination})):null)));
  }
  function contactPair(map,actor,target,skill,environmentState=null){
    const pairs=[];for(const source of occupiedCells(actor))for(const destination of occupiedCells(target)){
      const a={...actor,...source},b={...target,...destination};
      if(!canTargetSingle(map,a,b,skill,environmentState))continue;
      pairs.push({a,b,d:D(source,destination)});
    }
    pairs.sort((p,q)=>p.d-q.d||p.b.y-q.b.y||p.b.x-q.b.x||p.a.y-q.a.y||p.a.x-q.a.x);
    return pairs[0]||null;
  }
  function targets(m,us,u,s,environmentState=null){if(s.target==="SELF")return[u];return us.filter(v=>canTarget(m,u,v,s,environmentState));}
  function formationRule(unit){
    return (globalThis.SkillDatabase?.passiveList?.(unit?.character?.passives)||[])
      .map(p=>p.formationRules).find(rule=>(rule?.id==='PHALANX'||rule?.family==='PHALANX')&&
        (rule.requiredArmorTypes||[]).every(type=>(unit.character.armor?.types||[]).includes(type)))||null;
  }
  function formationReady(unit,{allowSwimming=false}={}){
    return !!unit?.alive&&unit.occupiesTile!==false&&unit.participatesInTurn!==false&&
      !unit.carriedByUnitId&&!unit.shieldRidingOn&&!unit.controlOverride&&
      !['FLYING','DIVING','SINKING','BURROWED',...(allowSwimming?[]:['SWIMMING'])].includes(String(unit.verticalState?.mode||'').toUpperCase())&&
      !globalThis.EffectEngine?.activePursuit?.(unit)&&
      !unit.effects?.some(e=>e.classification==='NEGATIVE'&&['STUN','FEAR','PARALYSIS','CHARM'].includes(String(e.control?.type||e.type).toUpperCase()))&&
      (!globalThis.BurialEngine?.canAct||globalThis.BurialEngine.canAct(unit));
  }
  function formationMembers(map,units,actor,{facing=actor?.facing,canAlign=null}={}){
    const rule=formationRule(actor),heading=FACINGS.includes(facing)?facing:defaultFacing(actor);
    return rule?lateralFormationMembers(map,units,actor,heading,u=>formationRule(u)?.id===rule.id,canAlign):[];
  }
  function lateralFormationMembers(map,units,actor,heading,eligible,canAlign=null,options={}){
    if(!formationReady(actor,options)||!eligible(actor)||!map||!Array.isArray(units))return [];
    const base=tile(map,actor.x,actor.y);
    if(!base)return [];
    const horizontal=heading==='N'||heading==='S',members=[actor];
    const byCell=new Map(units.filter(u=>u.id!==actor.id&&u.team===actor.team&&formationReady(u,options)&&
      eligible(u)&&((FACINGS.includes(u.facing)?u.facing:defaultFacing(u))===heading||canAlign?.(u)))
      .map(u=>[K(u.x,u.y),u]));
    for(const sign of [-1,1])for(let n=1;;n++){
      const x=actor.x+(horizontal?sign*n:0),y=actor.y+(horizontal?0:sign*n),ground=tile(map,x,y),member=byCell.get(K(x,y));
      if(!member||!ground||elevation(ground)!==elevation(base)||
         Number(member.z??elevation(ground))!==Number(actor.z??elevation(base)))break;
      members.push(member);
    }
    return members;
  }
  function formationBonus(unit,count){
    const rule=formationRule(unit);
    return rule?Math.min(Number(rule.maxBonus),Math.max(0,count-1)*Number(rule.memberBonus)):0;
  }
  const FORMATION_FORWARD=Object.freeze({N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]});
  // Shared lateral formation geometry; surface swimmers may participate
  // but actors on different elevations, controlled or already acted may not.
  function tsunamiFormationPlan(map,units,actor,skill,environmentState,{canUseSkill=null}={}){
    const rule=skill?.tsunamiWave;
    if(!rule?.fullMap||!environmentState||environmentState.formationTsunamiUsed?.[actor?.team]===true)return null;
    const heading=FACINGS.includes(actor?.facing)?actor.facing:defaultFacing(actor);
    const [dx,dy]=FORMATION_FORWARD[heading];
    const ready=u=>u.character?.id===rule.characterId&&!u.acted&&!u.waited&&
      !u.controlOverride&&!u.effects?.some(e=>[e.type,e.control?.type,...(e.tags||[])].some(t=>String(t).toUpperCase()==="SILENCE"))&&(!canUseSkill||canUseSkill(u,skill));
    const members=lateralFormationMembers(map,units,actor,heading,ready,null,{allowSwimming:true});
    const count=Number(rule.formationCount);
    if(members.length<count)return null;
    // Select a contiguous group including the initiating caster, deterministically.
    members.sort((a,b)=>dx?a.y-b.y:a.x-b.x);
    const index=members.indexOf(actor),start=Math.max(0,Math.min(index,members.length-count));
    return {heading,dx,dy,members:members.slice(start,start+count)};
  }
  function chargeFormationRule(unit){
    return (globalThis.SkillDatabase?.passiveList?.(unit?.character?.passives)||[])
      .map(p=>p.chargeFormationRules).find(rule=>rule?.id)||null;
  }
  function chargeFormationPlan(map,units,actor,center,skill,{canUseSkill=null}={}){
    const heading=FACINGS.includes(actor?.facing)?actor.facing:defaultFacing(actor),rule=chargeFormationRule(actor);
    if(!rule||rule.skillId!==skill?.id||!center)return null;
    const [dx,dy]=FORMATION_FORWARD[heading],distance=(center.x-actor.x)*dx+(center.y-actor.y)*dy;
    if(distance<Number(skill.range?.min)||distance>Number(skill.range?.max)||
       center.x!==actor.x+dx*distance||center.y!==actor.y+dy*distance||!tile(map,center.x,center.y))return null;
    const ready=u=>chargeFormationRule(u)?.id===rule.id&&!u.moved&&!u.acted&&!u.waited&&
      !effectMovementRules(u).immobilized&&(!globalThis.BurialEngine?.canMove||BurialEngine.canMove(u))&&
      (!canUseSkill||canUseSkill(u,skill));
    const members=rule.membership==="SINGLE"?(formationReady(actor)&&ready(actor)?[actor]:[]):lateralFormationMembers(map,units,actor,heading,ready);
    if(!members.length)return null;
    return {heading,dx,dy,distance,rule,members};
  }
  // The same movement graph owns cost, slopes, real obstacles, snow and
  // terrain traits. A charge cannot use a shield transit or route around a blocker.
  function chargeStep(map,units,unit,dx,dy){
    if(!formationReady(unit)||effectMovementRules(unit).immobilized||
       (globalThis.BurialEngine?.canMove&&!BurialEngine.canMove(unit)))return null;
    const from=tile(map,unit.x,unit.y);
    return movementEdges(map,units,unit,from,{allowStride:false}).find(e=>
      !e.shieldTransit&&!e.stride&&e.to.x===unit.x+dx&&e.to.y===unit.y+dy)||null;
  }
  // Read-only lane forecast, based solely on the caller's known roster.
  // Useful to AI; commit always traverses the live authoritative roster.
  function chargeLaneContacts(map,knownUnits,plan){
    if(!plan)return [];
    const {dx,dy,distance,members,rule}=plan,result=[];
    for(const source of members){
      let unit={...source},budget=globalThis.BurialEngine?.movementAllowance?.(source,source.character.combat.move)??source.character.combat.move,momentum=0;
      for(let i=0;i<distance;i++){
        const x=unit.x+dx,y=unit.y+dy,target=occupantAt(knownUnits,x,y);
        if(target?.team===unit.team)break;
        const edge=chargeStep(map,target?knownUnits.filter(u=>u.id!==target.id):knownUnits,unit,dx,dy);
        if(!edge||edge.spent>budget+1e-9)break;
        if(target){
          if(!globalThis.VerticalMobilityEngine?.isAirborne?.(target))result.push({source,actor:unit,target,
            powerMultiplier:1+Math.min(rule.maxPowerBonus,momentum*rule.momentumPower)});
          break;
        }
        momentum=elevation(tile(map,unit.x,unit.y))===elevation(edge.to)?momentum+1/Math.max(1,edge.spent):0;
        unit={...unit,x,y,z:elevation(edge.to)};budget-=edge.spent;
      }
    }
    return result;
  }
  function formationRearSkill(unit,rule){
    const spec=rule?.rearSkills?.find(row=>row.characterId===unit?.character?.id);
    const skill=spec&&globalThis.SkillDatabase?.get?.(spec.skillId);
    return skill&&unit.character.skills?.includes(skill.id)&&
      attackWeaponFor(unit,skill)?.weaponKind===spec.weaponKind?skill:null;
  }
  // Geometry and membership are independent of whether a unit can attack.
  // An exhausted/out-of-range spear can still maintain a continuous rank.
  function formationRearAnchors(map,units,actor,members,heading,rule){
    const [dx,dy]=FORMATION_FORWARD[heading],rear=[];
    const byCell=new Map(units.filter(u=>u.id!==actor.id&&u.team===actor.team&&formationReady(u)).map(u=>[K(u.x,u.y),u]));
    for(const front of members){
      const u=byCell.get(K(front.x-dx,front.y-dy)),skill=formationRearSkill(u,rule);
      if(!skill||!u||rear.some(row=>row.unit.id===u.id)||
         rule.rearFacingRequired&&u.facing!==heading)continue;
      const from=tile(map,front.x,front.y),to=tile(map,u.x,u.y);
      if(!from||!to||elevation(from)!==elevation(to)||Number(front.z??elevation(from))!==Number(u.z??elevation(to)))continue;
      rear.push({unit:u,skill});
    }
    return rear;
  }
  function formationRear(map,units,actor,members,heading,target,rule,{environmentState=null,canUseSkill=null}={}){
    return formationRearAnchors(map,units,actor,members,heading,rule).filter(({unit:u,skill})=>
      !u.acted&&!u.waited&&relativeArc({...u,facing:heading},target)==='FRONT'&&
      canTarget(map,u,target,skill,environmentState)&&(!canUseSkill||canUseSkill(u,skill)));
  }
  // Independent shield-front support extends the same formation rear-rank
  // planner. Only the actual adjacent, aligned spear may establish a third rank.
  function formationShieldRear(map,units,actor,heading,target,rule,options={}){
    if(!rule?.independentRear||!formationReady(actor)||relativeArc({...actor,facing:heading},target)!=='FRONT')return [];
    const members=formationMembers(map,units,actor,{facing:heading});
    const spears=formationRear(map,units,actor,members,heading,target,rule,options);
    const support=[...spears],seen=new Set([actor.id,...spears.map(row=>row.unit.id)]);
    for(const {unit} of spears){
      const spearRule=formationRule(unit);
      if(spearRule?.id!=='PHALANX')continue;
      for(const row of formationRear(map,units,unit,[unit],heading,target,spearRule,options)){
        if(seen.has(row.unit.id))continue;
        seen.add(row.unit.id);support.push({...row,requiresUnitId:unit.id});
      }
    }
    return support;
  }
  // A ranged contact may reach only bows/staves. The spear remains a valid
  // structural anchor even when it cannot attack, or has already used its turn.
  function formationShieldRangedRear(map,units,guard,heading,attacker,rule,options){
    if(!formationReady(guard)||relativeArc({...guard,facing:heading},attacker)!=='FRONT')return [];
    const members=formationMembers(map,units,guard,{facing:heading});
    const rangedRule={...rule,rearSkills:rule.rangedRearSkills||[],rearFacingRequired:false};
    const result=formationRear(map,units,guard,members,heading,attacker,rule,options);
    const seen=new Set([guard.id,...result.map(row=>row.unit.id)]);
    const append=rows=>{for(const row of rows)if(!seen.has(row.unit.id)){seen.add(row.unit.id);result.push(row);}};
    append(formationRear(map,units,guard,members,heading,attacker,rangedRule,options));
    for(const {unit} of formationRearAnchors(map,units,guard,members,heading,rule))
      if(formationRule(unit)?.id==='PHALANX')
        append(formationRear(map,units,unit,[unit],heading,attacker,rangedRule,options));
    return result;
  }
  function formationGuardSupport(map,units,guard,attacker,incomingSkill,{facing=guard?.facing,environmentState=null,canUseSkill=null}={}){
    const rule=formationRule(guard),heading=FACINGS.includes(facing)?facing:defaultFacing(guard);
    if(!rule?.guardSupport||!guard?.alive||!attacker?.alive||attacker.team===guard.team||
       !incomingSkill||(incomingSkill.targetType||'SINGLE')!=='SINGLE')return [];
    const options={environmentState,canUseSkill};
    return attackDelivery(attacker,incomingSkill)==='RANGED'?
      formationShieldRangedRear(map,units,guard,heading,attacker,rule,options):
      formationShieldRear(map,units,guard,heading,attacker,rule,options);
  }
  // Additional manual interception is only for a connected third rank in
  // the actual guard's own lane, not an unconditional two-tile guard radius.
  function formationGuardCovers(map,units,guard,target,attacker,incomingSkill){
    const rule=formationRule(guard),heading=guard?.facing;
    if(!rule?.guardSupport||!formationReady(guard)||!formationReady(target)||guard.team!==target.team||
       !attacker?.alive||attacker.team===guard.team||!FACINGS.includes(heading)||!incomingSkill||
       (incomingSkill.targetType||'SINGLE')!=='SINGLE'||relativeArc(guard,attacker)!=='FRONT')return false;
    const rangedRule={...rule,rearSkills:rule.rangedRearSkills||[],rearFacingRequired:false};
    const spears=formationRearAnchors(map,units,guard,[guard],heading,rule);
    return spears.some(({unit})=>formationRule(unit)?.id==='PHALANX'&&
      formationRearAnchors(map,units,unit,[unit],heading,rangedRule).some(row=>row.unit.id===target.id));
  }
  // Shield ranks alone do not impersonate a spear wall for cavalry impact.
  function formationBraced(map,units,target){
    const rule=formationRule(target);
    if(rule?.id==='PHALANX')return formationMembers(map,units,target).length>=2;
    if(!rule?.guardSupport||!formationReady(target))return false;
    const heading=target.facing,[dx,dy]=FORMATION_FORWARD[heading]||FORMATION_FORWARD[defaultFacing(target)];
    const behind=units.find(u=>u.team===target.team&&u.x===target.x-dx&&u.y===target.y-dy&&u.facing===heading&&
      formationRule(u)?.id==='PHALANX'&&formationReady(u));
    if(!behind)return false;
    const a=tile(map,target.x,target.y),b=tile(map,behind.x,behind.y);
    return !!a&&!!b&&elevation(a)===elevation(b)&&Number(target.z??elevation(a))===Number(behind.z??elevation(b))&&
      formationMembers(map,units,behind).length>=2;
  }
  function formationStrike(map,units,actor,target,skill,{environmentState=null,canUseSkill=null,role='INITIATOR',incomingSkill=null,facing=actor?.facing}={}){
    const rule=formationRule(actor),heading=FACINGS.includes(facing)?facing:defaultFacing(actor);
    const empty={members:[],contributors:[],rear:[],participantCount:0,bonus:0,atk:null,heading};
    const coordinated=(globalThis.SkillDatabase?.passiveList?.(actor?.character?.passives)||[]).map(p=>p.coordinatedSupport).find(r=>r?.skillId===skill?.id);
    if(coordinated&&formationReady(actor)&&target?.alive&&target.kind!=="CORE"&&actor.team!==target.team&&['INITIATOR','COUNTER'].includes(role)&&canTarget(map,actor,target,skill,environmentState)){
      const rear=[];
      for(const unit of units||[]){
        if(!formationReady(unit)||unit.id===actor.id||unit.team!==actor.team||unit.acted||unit.waited||
          !unit.character?.passives?.includes(coordinated.allyPassive)||D(unit,actor)>coordinated.allyDistance)continue;
        const support=SkillDatabase.list(unit.character.skills).find(s=>s.support===true&&attackType(unit,s)===coordinated.attackType&&(!canUseSkill||canUseSkill(unit,s))&&canTarget(map,unit,target,s,environmentState));
        if(support)rear.push({unit,skill:support});
      }
      if(rear.length)return {...empty,members:[actor],contributors:[actor],rear,participantCount:1+rear.length};
    }
    if(!rule||skill?.id!==rule.skillId||attackWeaponFor(actor,skill)?.weaponKind!==rule.weaponKind||
       !target?.alive||target.kind==='CORE'||actor.team===target.team||!['INITIATOR','COUNTER'].includes(role)||
       relativeArc({...actor,facing:heading},target)!=='FRONT'||
       (role==='COUNTER'&&attackDelivery(target,incomingSkill)!=='MELEE'))return empty;
    const ready=u=>formationReady(u)&&u.acted!==true&&u.waited!==true&&(!canUseSkill||canUseSkill(u,skill))&&
      attackWeaponFor(u,skill)?.weaponKind===rule.weaponKind&&
      relativeArc({...u,facing:heading},target)==='FRONT'&&canTarget(map,u,target,skill,environmentState);
    // A committed primary thrust may rally ready lateral spears facing another
    // direction. Idle/defensive membership still requires the original facing.
    const members=formationMembers(map,units,actor,{facing:heading,canAlign:role==='INITIATOR'&&ready(actor)?ready:null});
    if(!members.length)return empty;
    if(rule.independentRear){
      const rear=ready(actor)?formationShieldRear(map,units,actor,heading,target,rule,{environmentState,canUseSkill}):[];
      return rear.length?{...empty,members,contributors:[actor],rear,participantCount:1+rear.length}:empty;
    }
    const bonus=formationBonus(actor,members.length);
    const contributors=ready(actor)?members.filter(ready):[actor];
    const participants=contributors.some(u=>u.id===actor.id)?contributors:[actor];
    // Only the contiguous front rank supplies the inherited physical ATK pool.
    // Rear bow/staff contacts keep their original weapons and independent rolls.
    const rear=ready(actor)?formationRear(map,units,actor,members,heading,target,rule,{environmentState,canUseSkill}):[];
    if(members.length<2&&!rear.length)return empty;
    return {members,contributors:participants,rear,participantCount:participants.length+rear.length,heading,bonus,
      atk:participants.reduce((sum,u)=>sum+Number(u.character.combat.atk||0),0)*(1+bonus)};
  }
  function formationCombat(map,units,actor,target,skill,options={}){
    const strike=formationStrike(map,units,actor,target,skill,options);
    const defenseFacing=options.defenseFacing??target?.facing;
    const defenseMembers=target?.alive&&relativeArc({...target,facing:defenseFacing},actor)==='FRONT'?
      formationMembers(map,units,target,{facing:defenseFacing}):[];
    return {...strike,defenseBonus:formationBonus(target,defenseMembers.length)};
  }
  function combatTerrain(m,a,d,s,environmentState=null,formation=null){const contact=contactPair(m,a,d,s,environmentState),contactActor=contact?.a||a,contactDefender=contact?.b||d;const at=tile(m,contactActor.x,contactActor.y),dt=tile(m,contactDefender.x,contactDefender.y),type=attackType(a,s),acc=at&&dt&&(type==="SHOT"||type==="MAGIC")&&elevation(at)>elevation(dt)?HIGH_GROUND_RANGED_ACCURACY:0,eva=TERRAINS[dt?.terrain]?.evasion||0;const am=terrainPassiveModifiers(a.character,at,m,a),dm=terrainPassiveModifiers(d.character,dt,m,d),apply=(character,mods,extra={})=>({...character,modifiers:{...(character.modifiers||{}),accuracy:Number(character.modifiers?.accuracy||0)+Number(mods.accuracy||0)+Number(extra.accuracy||0),evasion:Number(character.modifiers?.evasion||0)+Number(mods.evasion||0)+Number(extra.evasion||0),crit:Number(character.modifiers?.crit||0)+Number(mods.crit||0),speed:Number(character.modifiers?.speed||0)+Number(mods.speed||0)}}),ac=apply(a.character,am,{accuracy:acc}),dc=apply(d.character,dm,{evasion:eva}),distance=D(contactActor,contactDefender);if(formation?.atk!=null)ac.combat={...ac.combat,atk:formation.atk};
    // Project from live HP at contact and preview. Never mutate the base ATK.
    for(const passive of globalThis.SkillDatabase?.passiveList?.(a.character.passives||[])||[]){
      const rule=passive.missingHealthAttack,max=a.character.combat.hp;
      if(!rule||!(max>0)||!(a.hp<max))continue;
      const steps=Math.floor((max-a.hp)/(max*rule.step));
      ac.combat={...ac.combat,atk:ac.combat.atk*(1+Math.min(rule.cap,steps*rule.bonus))};
    }
    if(formation?.defenseBonus>0)dc.combat={...dc.combat,def:Number(dc.combat.def)*(1+formation.defenseBonus)};return {contactActor,contactDefender,at,dt,acc,eva,am,dm,ac,dc,distance};}
  function targetAttackRules(actor,target,skill,{distance}={}){
    const type=attackType(actor,skill);
    if(!actor?.alive||!target?.alive||actor.team===target.team)return {multiplier:1,applied:[],accuracyBonus:0,accuracyApplied:[]};
    const cls=BattleEngine.attackClass(attackWeaponFor(actor,skill),skill,type,{distance});
    const effects=(target.effects||[]).filter(e=>e?.classification==="NEGATIVE"&&(e.remaining==null||Number(e.remaining)>0));
    const maxHp=Number(target.character?.combat?.hp||0),ratio=maxHp>0?Number(target.hp)/maxHp:Infinity;
    const applied=[],accuracyApplied=[];let multiplier=1,accuracyBonus=0;
    for(const passive of globalThis.SkillDatabase?.passiveList?.(actor.character?.passives||[])||[])for(const rule of [...(passive.targetDamageRules||[]),...(passive.targetAccuracyRules||[])]){
      if(type==="MAGIC"&&rule.includeMagic!==true)continue;
      if(rule.requiresEffectId&&!effects.some(e=>e.id===rule.requiresEffectId))continue;
      if(rule.skillId&&skill.id!==rule.skillId)continue;
      if(rule.skillCategory&&skill.category!==rule.skillCategory)continue;
      if(rule.attackClass&&cls!==rule.attackClass)continue;
      if(rule.requiresEffectTag&&!effects.some(e=>e.tags?.includes(rule.requiresEffectTag)))continue;
      if(rule.maxTargetHpRatio!=null&&(!Number.isFinite(ratio)||ratio>Number(rule.maxTargetHpRatio)))continue;
      const value=Number(rule.multiplier);
      if(Number.isFinite(value)&&value>0){multiplier*=value;applied.push({passiveId:passive.id,multiplier:value});}
      const bonus=Number(rule.accuracyBonus);
      if(Number.isFinite(bonus)&&bonus!==0){accuracyBonus+=bonus;accuracyApplied.push({passiveId:passive.id,accuracyBonus:bonus});}
    }
    return {multiplier,applied,accuracyBonus,accuracyApplied};
  }
  function packHuntAccuracy(m,units,a,d,s,environmentState,role){
    if(role!=="INITIATOR"||!a?.alive||!d?.alive||a.team===d.team||d.kind==="CORE"||
       a.hallucination||d.hallucination||attackDelivery(a,s)!=="MELEE"||
       footprintOf(d).width!==1||footprintOf(d).height!==1||D(a,d)!==1||
       !canTarget(m,a,d,s,environmentState))return 0;
    const rule=(globalThis.SkillDatabase?.passiveList?.(a.character?.passives||[])||[]).find(p=>p.packHunt)?.packHunt;
    if(!rule)return 0;
    const layer=u=>String(globalThis.VerticalMobilityEngine?.describe?.(u,tile(m,u.x,u.y))?.layer||"GROUND");
    if(layer(a)!==layer(d)||!["SURFACE","GROUND"].includes(layer(a)))return 0;
    const ally=units?.find(u=>u?.alive&&u.id!==a.id&&u.team===a.team&&!u.hallucination&&
      String(u.character?.faction||"")===rule.faction&&D(u,d)===1&&(u.x!==a.x||u.y!==a.y)&&
      layer(u)===layer(d)&&!u.controlOverride&&!globalThis.EffectEngine?.isStealthed?.(u)&&
      !(u.effects||[]).some(e=>e.control?.type||e.movementRules?.immobilized)&&
      canSee(m,u,d,environmentState)&&canSee(m,d,u,environmentState)&&
      verticalTargetAllowed(m,u,d,s));
    return ally?Math.max(0,Number(rule.accuracyBonus)||0):0;
  }
  function resolve(m,a,d,s,opt={}){s=applyTerrainSkillModifiers(m,a,s);ensureFacing(a);ensureFacing(d);const {contactActor,contactDefender,at,dt,acc,eva,am,dm,ac,dc,distance}=combatTerrain(m,a,d,s,opt.environmentState||null,opt.formation||null),arc=relativeArc(contactDefender,contactActor);const conditional=targetAttackRules(a,d,s,{distance}),packHunt=packHuntAccuracy(m,opt.units,a,d,s,opt.environmentState,opt.role);conditional.accuracyBonus+=packHunt;if(packHunt)conditional.accuracyApplied.push({passiveId:"WOLFKIN_PACK_HUNT",accuracyBonus:packHunt});const attackCharacter=conditional.multiplier===1&&conditional.accuracyBonus===0?ac:{...ac,modifiers:{...ac.modifiers,damageDealtMultiplier:Number(ac.modifiers?.damageDealtMultiplier??1)*conditional.multiplier,accuracy:Number(ac.modifiers?.accuracy||0)+conditional.accuracyBonus}};let result=BattleEngine.calculate(attackCharacter,dc,s,{...opt,distance,forceCrit:opt.forceCrit===true||arc==="BACK"&&Number(s?.backstabMultiplier||0)>0});if(conditional.applied.length)result={...result,targetDamageMultiplier:conditional.multiplier,targetDamageRules:conditional.applied};if(conditional.accuracyApplied.length)result={...result,targetAccuracyBonus:conditional.accuracyBonus,targetAccuracyRules:conditional.accuracyApplied};if(result.hit&&arc==="BACK"&&Number(s?.backstabMultiplier||0)>0){const mult=Number(s.backstabMultiplier),damage=Math.round(result.damage*mult);result={...result,damage,hpAfter:Math.max(0,d.character.combat.hp-damage),backstab:true,backstabMultiplier:mult};}if(result.hit&&Number(s?.onHitBonusDamage?.amount||0)>0){const bonus=Math.max(0,Math.round(Number(s.onHitBonusDamage.amount||0))),damage=result.damage+bonus;result={...result,damage,hpAfter:Math.max(0,d.character.combat.hp-damage),onHitBonusDamage:{...s.onHitBonusDamage,amount:bonus}};}return{result,terrain:{acc,eva,at,dt,attackerPassive:am,defenderPassive:dm},facing:{attacker:a.facing,defender:d.facing,arc}}}
  return{BASE_VISION_RANGE,LOCAL_AWARENESS_RANGE,tile,objectAt,isBlockedByObject,footprintOf,passageAt,passageContact,occupiedCells,occupiesCell,occupantAt,distanceBetween,targetContactCells,canOccupyFootprint,elevation,elevationDelta,frontThreeTiles,fanTiles,isAreaAimSkill,defaultAreaAim,isFixedAreaSkill,areaImpactTiles,isAquatic,canOccupyTerrain,canTraverseElevation,canActiveMove,canSwapAllies,movementDistances,reachable,strideLandings,pathTo,strategicDestination,lineTiles,canTraverseMoveLine,range,rangeForTarget,downhillRangeBonus,livingForest,effectiveLiquidWater,aoeTiles,attackType,attackDelivery,attackVerticalReach,verticalTargetAllowed,terrainTraits,terrainPassiveModifiers,applyTerrainSkillModifiers,formationRule,formationMembers,formationBonus,formationRearSkill,formationStrike,formationGuardSupport,formationGuardCovers,formationBraced,formationCombat,chargeFormationRule,chargeFormationPlan,tsunamiFormationPlan,chargeStep,chargeLaneContacts,effectMovementRules,effectVisionBonus,nightVisionProfile,visionBlocked,hasLocalOpticalOccluders,aimOpticallyHiddenIds,opticalSilhouetteContacts,opticalOutlineDescriptor,observationRules,observationNodes,connectedObservationNodes,observationNetworkCanObserve,effectiveVisionRange,environmentSightLimited,volcanicRadianceAt,lightTransmission,maxLightTransmissions,canObserveFireSource,canSeeLight,canSee,teamVisionSources,teamCanSee,teamVisibleCells,battlefieldIntelMode,bloodTrailMarkers,teamCanIdentifyUnit,actorCanTrackTarget,teamCanCastSpell,companionVisionSource,hasCompanionVision,indirectObservationSource,hasLineOfSight,canTarget,targets,combatTerrain,resolve,ensureFacing,setFacing,rotateFacing,facingToward,faceToward,relativeArc,packHuntAccuracy}
})();
globalThis.TacticalEngine=TacticalEngine;
