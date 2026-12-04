export const MONSTERS={
 ancient_treant:{id:"ancient_treant",characterId:"ancient_treant",family:"PLANT",aiProfile:"TERRITORY",habitat:["FOREST","PLAIN","HIGH_GROUND","MUD"],traits:["BOULDER_CARRIER"],footprint:{width:2,height:2},spawnRule:{landmark:"SUMMIT_OR_FOREST",count:1,territoryRadius:5,preferNearbyObject:"BOULDER"},encounterRewards:[{type:"TEAM_RECOVERY",hpRatio:.30,manaRatio:.20},{type:"BATTLE_CARD",cardId:"ancient_tree_heart_card",count:1,chance:1}]},
 water_lurker:{
  id:"water_lurker",
  characterId:"water_lurker",
  family:"AQUATIC",
  aiProfile:"WILD_WATER",
  habitat:["WATER"],
  traits:["AQUATIC","PULL_PREDATOR"],
  // One persistent combatant occupies all four water cells, not four sub-units.
  footprint:{width:2,height:2},
  spawnRule:{terrain:"WATER",minWaterDepth:1,preferDeepest:true,count:1},
  encounterRewards:[{type:"BATTLE_CARD",cardId:"flood_card",count:1,chance:1}]
 }
};

export const MonsterDatabase=(()=>{
 const monsters=new Map();
 function normalize(d){if(!d?.id||!d?.characterId)throw new Error("MonsterDatabase.register requires id and characterId.");return Object.freeze({id:String(d.id),characterId:String(d.characterId),family:String(d.family||"MONSTER"),habitat:Object.freeze([...(d.habitat||[])]),traits:Object.freeze([...(d.traits||[])]),footprint:Object.freeze({width:Math.max(1,Math.floor(Number(d.footprint?.width||1))),height:Math.max(1,Math.floor(Number(d.footprint?.height||1)))}),aiProfile:String(d.aiProfile||"WILD"),spawnRule:d.spawnRule?Object.freeze(JSON.parse(JSON.stringify(d.spawnRule))):null,encounterRewards:Object.freeze([...(d.encounterRewards||[])].map(r=>Object.freeze({...r})))})}
 function register(d){const v=normalize(d);monsters.set(v.id,v);return v}
 function get(id){return monsters.get(String(id))||null}
 function forCharacter(id){return [...monsters.values()].find(m=>m.characterId===id)||null}
 function list(){return [...monsters.values()]}
 Object.values(MONSTERS).forEach(register);
 return Object.freeze({register,get,forCharacter,list});
})();
export const EncounterEngine=(()=>{
 const TEAM_NEUTRAL="N",TRIGGER=Object.freeze({BATTLE_START:"BATTLE_START",ROUND_START:"ROUND_START",TILE_ENTER:"TILE_ENTER",SCRIPT:"SCRIPT"}),key=(x,y)=>`${x},${y}`,clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
 function normalizeDefinition(d,i=0){if(!d?.monsterId)throw new Error("Encounter definition requires monsterId.");return{id:String(d.id||`encounter_${i}`),monsterId:String(d.monsterId),trigger:{type:TRIGGER.BATTLE_START,...clone(d.trigger||{})},once:d.once!==false,conditions:clone(d.conditions||[]),spawn:{count:1,preferDeepest:false,...clone(d.spawn||{})}}}
 function habitatMatches(t,m,s){if(!t||!m)return false;if(s?.terrain&&t.terrain!==s.terrain)return false;const h=m.habitat||[];if(h.length){const w=h.includes("WATER")&&globalThis.HydrologyEngine?.isWater?.(t);if(!w&&!h.includes(t.terrain))return false}return !(Number(s?.minWaterDepth||0)>0&&Number(globalThis.HydrologyEngine?.waterDepth?.(t)||0)<Number(s.minWaterDepth))}
 function objectBlocks(map,t){return(map?.objects||[]).some(o=>!o.destroyed&&o.blocksMovement&&o.x===t.x&&o.y===t.y)}
 // The authoritative footprint is the same data TacticalEngine uses for all movement and combat.
 function spawnFootprint(m,x,y){const cells=[];for(let dx=0;dx<m.footprint.width;dx++)for(let dy=0;dy<m.footprint.height;dy++)cells.push({x:x+dx,y:y+dy});return cells}
 // Compute plateau components once per encounter query, not once per candidate.
 function summitKeys(map){
   const at=new Map((map?.tiles||[]).map(t=>[key(t.x,t.y),t])),visited=new Set(),summits=new Set();
   const dry=t=>t&&Number(t.waterDepth||0)<=0&&t.terrain!=="WALL";
   for(const [k,t] of at){if(visited.has(k)||!dry(t))continue;
     const h=Number(t.elevation||0),q=[t];visited.add(k);let drop=false,higher=false;
     for(let i=0;i<q.length;i++)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
       const nk=key(q[i].x+dx,q[i].y+dy),n=at.get(nk);if(!n)continue;
       const z=Number(n.elevation||0);if(z>h)higher=true;else if(z<h)drop=true;
       else if(dry(n)&&!visited.has(nk)){visited.add(nk);q.push(n);}
     }
     if(drop&&!higher)for(const p of q)summits.add(key(p.x,p.y));
   }
   return {at,summits};
 }
 function landmarkMatches(map,monster,spawn,x,y){
   if(spawn?.landmark!=="SUMMIT_OR_FOREST")return true;
   const {at,summits}=spawn._landmarks||summitKeys(map),cells=spawnFootprint(monster,x,y).map(p=>at.get(key(p.x,p.y)));
   if(cells.some(t=>!t||t.core||t.captureZone||t.mountainRamp||t.river||Number(t.waterDepth||0)>0))return false;
   const h=Number(cells[0].elevation||0);
   if(cells.some(t=>Number(t.elevation||0)!==h))return false;
   if(cells.filter(t=>t.terrain==="FOREST").length>=Math.ceil(cells.length/2))return true;
   return cells.every(t=>summits.has(key(t.x,t.y)));
 }
 function footprintSpawnLegal({map,units,monster,spawn,x,y}){
   if(!landmarkMatches(map,monster,spawn,x,y))return false;
   const cells=spawnFootprint(monster,x,y);
   return cells.every(cell=>{
     const tile=globalThis.HydrologyEngine?.tileAt?.(map,cell.x,cell.y)||map?.tiles?.find(t=>t.x===cell.x&&t.y===cell.y);
     if(!tile||!habitatMatches(tile,monster,spawn)||objectBlocks(map,tile))return false;
     if(globalThis.TacticalEngine?.occupantAt)return !TacticalEngine.occupantAt(units,cell.x,cell.y);
     return !(units||[]).some(unit=>unit.alive&&unit.occupiesTile!==false&&unit.x===cell.x&&unit.y===cell.y);
   });
 }
 function chooseSpawnTiles({map,units,monster,spawn}={}){
   const explicit=(spawn?.tiles||[]).map(p=>globalThis.HydrologyEngine?.tileAt?.(map,p.x,p.y)||map?.tiles?.find(t=>t.x===p.x&&t.y===p.y)).filter(Boolean);
   const candidates=(explicit.length?explicit:map?.tiles||[]).filter(tile=>
     footprintSpawnLegal({map,units,monster,spawn,x:tile.x,y:tile.y}));
   candidates.sort((a,b)=>{
     if(spawn?.preferNearbyObject){
       const dist=t=>Math.min(Infinity,...(map?.objects||[]).filter(o=>!o.destroyed&&!o.carriedBy&&globalThis.EnvironmentObjectEngine?.normalizeType?.(o.type)===spawn.preferNearbyObject).map(o=>Math.min(...spawnFootprint(monster,t.x,t.y).map(p=>Math.abs(p.x-o.x)+Math.abs(p.y-o.y)))));
       const da=dist(a),db=dist(b);if(da!==db)return da<db?-1:1;
     }
     if(spawn?.preferDeepest){
       const depth=point=>Math.min(...spawnFootprint(monster,point.x,point.y).map(p=>
         Number(globalThis.HydrologyEngine?.waterDepth?.(globalThis.HydrologyEngine?.tileAt?.(map,p.x,p.y)||map?.tiles?.find(t=>t.x===p.x&&t.y===p.y))||0)));
       const diff=depth(b)-depth(a);if(diff)return diff;
     }
     return Number(a.elevation||0)-Number(b.elevation||0)||a.y-b.y||a.x-b.x;
   });
   return candidates;
 }
 function spawnRules(d,map){return d.spawn?.landmark==="SUMMIT_OR_FOREST"?{...d.spawn,_landmarks:summitKeys(map)}:d.spawn}
 function ecologicalDefinitions(){return MonsterDatabase.list().filter(m=>m.spawnRule).map(m=>{const rule=clone(m.spawnRule)||{},trigger=clone(rule.trigger)||{type:TRIGGER.BATTLE_START};delete rule.trigger;return normalizeDefinition({id:`ecology_${m.id}`,monsterId:m.id,trigger,once:rule.once!==false,spawn:rule})})}
 // Only gameplay data survives a clone / room restart. Runtime is supplied at each event.
 function create(defs=[],{naturalEcology=true}={}){const explicit=(defs||[]).map(normalizeDefinition),ids=new Set(explicit.map(d=>d.id)),eco=naturalEcology?ecologicalDefinitions().filter(d=>!ids.has(d.id)):[];return{definitions:[...explicit,...eco],ecologyIds:eco.map(d=>d.id),fired:new Set(),spawned:[],nextSerial:0}}
 function triggerMatches(t,e){if(!t||!e||t.type!==e.type)return false;return Object.entries(t).every(([k,v])=>k==="type"||e[k]===v)}
 function conditionMatches(c,{map,units,event}={}){if(!c)return true;if(c.type==="FLAG")return event?.flags?.[c.key]===c.value;if(c.type==="ROUND_AT_LEAST")return Number(event?.round||0)>=Number(c.round||0);if(c.type==="TERRAIN_EXISTS")return(map?.tiles||[]).some(t=>t.terrain===c.terrain);if(c.type==="MONSTER_ABSENT")return!(units||[]).some(u=>u.alive&&u.monsterId===c.monsterId);return true}
 function nextUnitId(state,d,units){const base=`n_${d.id}`;let id;do{id=`${base}_${state.nextSerial++}`}while((units||[]).some(u=>u.id===id));return id}
 function spawnDefinition(state,d,{map,units,createUnit,pushLog,event,preferredEcologyTiles}={}){const m=MonsterDatabase.get(d.monsterId);if(!m||d.once&&state?.fired?.has(d.id)||!triggerMatches(d.trigger,event)||!(d.conditions||[]).every(c=>conditionMatches(c,{map,units,event})))return[];const spawn=spawnRules(d,map);const c=chooseSpawnTiles({map,units,monster:m,spawn}),out=[],factory=createUnit||((id,team,characterId,x,y)=>globalThis.UnitRuntimeEngine?.create?.({id,team,characterId,x,y,map}));if(typeof factory!=="function")return[];const preferred=preferredEcologyTiles?.get(d.id);if(preferred){const i=c.findIndex(t=>t.x===preferred.x&&t.y===preferred.y);if(i>0)c.unshift(...c.splice(i,1));}for(let i=0,n=Math.max(1,Math.floor(Number(d.spawn?.count||1)));i<n&&c.length;i++){const t=c.shift();if(!footprintSpawnLegal({map,units,monster:m,spawn,x:t.x,y:t.y})){i--;continue;}const id=nextUnitId(state,d,units),u=factory(id,TEAM_NEUTRAL,m.characterId,t.x,t.y);if(!u)continue;u.faction="NEUTRAL";u.monsterId=m.id;u.encounterId=d.id;u.encounterAI=m.aiProfile;if(Number.isFinite(Number(d.spawn?.territoryRadius)))u.encounterTerritory={x:t.x,y:t.y,radius:Number(d.spawn.territoryRadius)};u.encounterHabitat=[...(m.habitat||[])];u.footprint={...m.footprint};units.push(u);state.spawned.push({encounterId:d.id,unitId:u.id,monsterId:m.id,x:t.x,y:t.y,eventType:event?.type||null});out.push(u);pushLog?.(`遭遇事件｜${u.character.name} 出現在 (${t.x},${t.y})。`,"SYSTEM")}if(out.length&&d.once)state.fired.add(d.id);return out}
 function trigger(state,event,ctx={}){
   if(!state)return[];
   if(!ctx.map||!Array.isArray(ctx.units))throw new Error("ENCOUNTER_WORLD_REQUIRED");
   const spawned=(state.definitions||[]).flatMap(d=>spawnDefinition(state,d,{...ctx,event}));
   for(const unit of spawned)ctx.onSpawn?.(unit);
   return spawned;
 }
 function spawnInitial(state,ctx={}){
   const event={type:TRIGGER.BATTLE_START};
   if(typeof ctx.selectInitialEcology!=="function")return trigger(state,event,ctx);
   // Spawn authored encounters first as before. The optional setup host can
   // rank natural candidates, never add a tile the habitat rules rejected.
   const ecologyIds=new Set(state?.ecologyIds||[]),natural=[];
   const out=[];
   for(const d of state.definitions){
     if(ecologyIds.has(d.id))natural.push(d);
     else out.push(...spawnDefinition(state,d,{...ctx,event}));
   }
   const groups=natural.flatMap(d=>{
     const monster=MonsterDatabase.get(d.monsterId);
     if(!monster||d.once&&state.fired.has(d.id)||!triggerMatches(d.trigger,event)||
       !(d.conditions||[]).every(c=>conditionMatches(c,{...ctx,event})))return[];
     const spawn=spawnRules(d,ctx.map);
     return [{id:d.id,footprint:monster.footprint,count:d.spawn.count,
       tiles:chooseSpawnTiles({...ctx,monster,spawn})}];
   });
   const preferredEcologyTiles=ctx.selectInitialEcology({...ctx,groups});
   for(const d of natural)out.push(...spawnDefinition(state,d,{...ctx,event,preferredEcologyTiles}));
   for(const unit of out)ctx.onSpawn?.(unit);
   return out;
 }
 function habitatAllows(u,t){if(!u||!t)return false;const m=MonsterDatabase.get(u.monsterId)||MonsterDatabase.forCharacter(u.character?.id);return!m||!(m.habitat||[]).length?true:habitatMatches(t,m,{})}
 return Object.freeze({TEAM_NEUTRAL,TRIGGER,create,trigger,spawnInitial,habitatAllows});
})();
globalThis.MONSTERS=MONSTERS;
globalThis.MonsterDatabase=MonsterDatabase;
globalThis.EncounterEngine=EncounterEngine;
