import {isDeepVolcanicLava} from "./map-database.js";
export const DeploymentEngine=(()=>{function points(stage){return stage?.deploymentPoints||[];}function controlled(stage,owner){return points(stage).filter(p=>p.owner===owner);}function area(stage,owner){const seen=new Set(),out=[];for(const point of controlled(stage,owner)){for(const tile of point.area||[]){const key=tile.x+","+tile.y;if(!seen.has(key)){seen.add(key);out.push(tile);}}}return out;}function seaCardCharacter(card){
  if(!globalThis.CardDatabase?.isCharacter?.(card)||card.faction!=="SEA_WORLD")return null;
  const character=globalThis.LoadoutDatabase?.resolveCharacter?.(card.characterId,card.loadoutId);
  if(!character||character.race!=="AQUATIC"||!globalThis.SkillDatabase?.passiveList?.(character.passives)?.some(p=>p.deepWaterDeployment))return null;
  return character;
}
function deepWaterCell(card,tile,character=seaCardCharacter(card)){
  return !!character&&!!tile&&!globalThis.ClimateEngine?.isSolidIce?.(tile)&&
    globalThis.VerticalMobilityEngine?.canSwimAt?.({character},tile)===true;
}
function canDeploy({stage,map,units,owner,x,y,card=null,cores=stage?.cores||[],environmentState=null,normalArea=null,deepCharacter=null,visibleDeep=null}){
  const tile=globalThis.TacticalEngine?.tile?.(map,x,y)??map?.tiles?.find(t=>t.x===x&&t.y===y);
  if(!tile||!TERRAINS[tile.terrain]?.passable||isDeepVolcanicLava(tile))return false;
  const standard=normalArea?normalArea.has(x+","+y):area(stage,owner).some(t=>t.x===x&&t.y===y);
  if(!standard){
    const character=deepCharacter??seaCardCharacter(card),team=owner==="PLAYER"?"P":owner==="ENEMY"?"E":null;
    if(!team||!deepWaterCell(card,tile,character)||tile.coveredPassage||
       cores.some(c=>c.x===x&&c.y===y)||
       globalThis.TacticalEngine?.isBlockedByObject?.(map,x,y,{character})||
       !(visibleDeep?visibleDeep.has(x+","+y):globalThis.TacticalEngine?.teamCanSee?.(map,units,team,tile,environmentState,{stage,map,units,cores,environmentState})))return false;
  }
  return !(units||[]).some(u=>globalThis.TacticalEngine?.occupiesCell?.(u,x,y)??(u.alive&&u.occupiesTile!==false&&u.x===x&&u.y===y));
}
function legalTiles(options){
  const normal=area(options.stage,options.owner),normalArea=new Set(normal.map(t=>t.x+","+t.y));
  const character=seaCardCharacter(options.card),extra=character?(options.map?.tiles||[]).filter(t=>!normalArea.has(t.x+","+t.y)&&deepWaterCell(options.card,t,character)):[];
  const team=options.owner==="PLAYER"?"P":options.owner==="ENEMY"?"E":null;
  const visibleDeep=extra.length&&team?globalThis.TacticalEngine?.teamVisibleCells?.({...options,cores:options.cores||options.stage?.cores||[]},team,options.environmentState,extra):null;
  return [...normal,...extra].filter(t=>canDeploy({...options,normalArea,deepCharacter:character,visibleDeep,x:t.x,y:t.y}));
}
function hasLegalTile(options){
  // Usual home deployment should never require a new visibility-field scan.
  const normal=area(options.stage,options.owner),normalArea=new Set(normal.map(t=>t.x+","+t.y));
  if(normal.some(t=>canDeploy({...options,normalArea,x:t.x,y:t.y})))return true;
  return !!seaCardCharacter(options.card)&&legalTiles(options).length>0;
}
function applyCardDeploymentMobility(unit,map,card){
  const tile=globalThis.TacticalEngine?.tile?.(map,unit?.x,unit?.y);
  if(!unit||!deepWaterCell(card,tile,unit.character)||!seaCardCharacter(card))return;
  const vertical=globalThis.VerticalMobilityEngine;
  const mode=vertical.capabilities(unit).canDive?"DIVING":"SWIMMING";
  vertical.setMode(unit,tile,mode);
}
function capture(stage,pointId,owner){const point=points(stage).find(p=>p.id===pointId);if(!point||point.capturable===false)return false;point.owner=owner;return true;}function pointAt(stage,x,y){return points(stage).find(p=>(p.captureTiles||[]).some(t=>t.x===x&&t.y===y))||null;}function defenders(stage,units,point,owner){const zone=new Set((point?.captureTiles||[]).map(t=>t.x+","+t.y));return (units||[]).filter(u=>u.alive&&u.countsForObjectives!==false&&u.canCapture!==false&&captureOwner(u.team)===owner&&zone.has(u.x+","+u.y));}function captureOwner(team){return team==="P"||team==="PLAYER"?"PLAYER":team==="E"||team==="ENEMY"?"ENEMY":null;}function canCapture({stage,units,unit,point}){if(!unit?.alive||unit.canCapture===false||unit.countsForObjectives===false||!point||point.capturable===false)return false;const owner=captureOwner(unit.team);if(!owner||point.owner===owner)return false;if(!(point.captureTiles||[]).some(t=>t.x===unit.x&&t.y===unit.y))return false;return point.owner==="NEUTRAL"||defenders(stage,units,point,point.owner).length===0;}return{points,controlled,area,canDeploy,legalTiles,hasLegalTile,deepWaterCell,applyCardDeploymentMobility,capture,pointAt,defenders,canCapture};})();
globalThis.DeploymentEngine=DeploymentEngine;
