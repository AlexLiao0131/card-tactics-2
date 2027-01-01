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

// Some authored rescue stages begin with civilians already on the map rather
// than spawning them after a tutorial. The same ledger and objective gate own
// both cases. The stage's explicit spawn slots are the only authority.
export function createInitialEscort(stage,units,round=1){
  const spec=stage?.escort;
  if(!spec?.initialRoster)return null;
  const ids=spec.initialRoster;
  if(!Array.isArray(ids)||ids.length!==spec.count||new Set(ids).size!==ids.length)
    throw Error("INVALID_INITIAL_ESCORT_ROSTER");
  const roster=ids.map(index=>{
    if(!Number.isInteger(index)||index<0||index>=stage.playerSpawns.length)
      throw Error("INVALID_INITIAL_ESCORT_SLOT");
    const spawn=stage.playerSpawns[index];
    const unit=units.find(u=>u.id===`p${index}`&&u.alive&&u.team==="P"&&
      u.character?.id===spec.characterId&&spawn.characterId===spec.characterId&&
      u.x===spawn.x&&u.y===spawn.y);
    if(!unit)throw Error("INVALID_INITIAL_ESCORT_UNIT");
    return unit;
  });
  for(const unit of roster){unit.canAttack=false;unit.canCapture=false;}
  return createEscortState(spec,roster,round);
}

// The existing West Canal remains the default. Other authored escorts can
// provide their own localized labels without a second HUD/boarding runtime.
const CANAL_LABELS=Object.freeze({
  victory:"第二章完成｜三人已安全撤離",
  timeout:"救援失敗｜水閘已關閉",loss:"救援失敗｜隊伍有人未能生還",
  progress:"第 {round} 回合｜撤離 {count}/{required}｜第 {deadline} 回合後關閘",
  approach:"{phase}｜靠近磚窯牢門",
  board:"一名俘虜通過水閘。已撤離 {count}/{required}。",
  cleared:"水閘落下前，最後一人登上拖船。"
});
export function escortLabel(stage,key,escort,{round=1,phase="",locale="zh"}={}){
  const lang=String(locale).toLowerCase().startsWith("en")?"en":String(locale).toLowerCase().startsWith("ja")?"ja":"zh";
  const labels=stage?.escort?.labels;
  const template=labels?.[lang]?.[key]??labels?.zh?.[key]??CANAL_LABELS[key]??"";
  const values={round,phase,count:escort?.rescued?.size??0,required:escort?.required??stage?.escort?.count??0,deadline:escort?.deadline??0};
  return template.replace(/\{(round|phase|count|required|deadline)\}/g,(_,name)=>String(values[name]));
}
export function escortTurnStatus(stage,escort,{round=1,phase="",matchResult=null,locale="zh"}={}){
  const key=matchResult==="VICTORY"?"victory":matchResult==="DEFEAT"?(escort&&round>escort.deadline?"timeout":"loss"):escort?"progress":"approach";
  return escortLabel(stage,key,escort,{round,phase,locale});
}
