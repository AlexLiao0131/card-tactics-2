// Scenario-local ledger: boarding is a committed action, never a kill.
export function escortDeployments(spec,map,units){
  const proxy={alive:true,character:{id:spec.characterId},team:"P"};
  return spec.spawnCells.filter(({x,y})=>TacticalEngine.canOccupyFootprint(map,units,{...proxy,x,y},x,y)).slice(0,spec.count);
}
export function createEscortState(spec,roster,round){
  if(roster.length!==spec.count)return null;
  return {ids:new Set(roster.map(u=>u.id)),rescued:new Set(),required:spec.count,deadline:round+spec.window-1};
}
export function boardEscortUnit(escort,unit,area,round){
  if(!escort||round>escort.deadline||!unit?.alive||unit.team!=="P"||!escort.ids.has(unit.id)||escort.rescued.has(unit.id)||
     !area.some(p=>p.x===unit.x&&p.y===unit.y))return false;
  escort.rescued.add(unit.id);return true;
}
