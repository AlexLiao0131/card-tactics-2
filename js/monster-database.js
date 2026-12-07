import {canWadeVolcanicLava,isDeepVolcanicLava} from "./map-database.js";
export const MONSTERS={
 lava_stone_giant:{id:"lava_stone_giant",characterId:"lava_stone_giant",family:"ELEMENTAL",aiProfile:"TERRITORY",
  habitat:["HIGH_GROUND"],traits:["BOULDER_CARRIER"],footprint:{width:2,height:2},
  boss:{heavySteps:true,publicTelegraphs:true,rotateParts:true,
    extraSeatHealth:1,extraSeatPartHealth:.5,
    terrainTactics:{quake:"lava_giant_quake",firstWarning:2,every:4,recoveryRounds:1,throwRock:"lava_giant_rock",stoneSmash:"lava_giant_rock_smash",throwActor:"lava_giant_toss",smash:"lava_giant_smash"},
    parts:[{id:"grip",name:"抓握岩臂",hp:150,cells:[{x:1,y:1}],disableSkills:["lava_giant_toss"]},
      {id:"shoulder",name:"擲岩肩甲",hp:175,cells:[{x:0,y:0}],disableSkills:["lava_giant_rock","lava_giant_rock_smash"]}],
    phases:[{id:"STONE_WARD",name:"岩窟守護",atOrBelow:1,actions:1},
      {id:"FRACTURED_CORE",name:"熔核暴動",atOrBelow:.5,actions:1,opener:"lava_giant_quake"}]}},

 basalt_warden:{id:"basalt_warden",characterId:"demon_warrior",title:"玄武岩守衛",family:"DEMON",aiProfile:"TERRITORY",
  habitat:["HIGH_GROUND"],footprint:{width:2,height:2},
  boss:{parts:[{id:"axe_arm",name:"持斧臂",hp:45,cells:[{x:1,y:0}],disableSkills:["demon_axe_strike"]}],
    phases:[
      {id:"GUARDING",name:"守關",atOrBelow:1,actions:1,telegraphSkills:["demon_axe_strike"]},
      {id:"FRENZY",name:"碎岩狂怒",atOrBelow:.6,actions:2,telegraphSkills:["demon_axe_strike"]}
    ]}},

 wild_hellhound:{id:"wild_hellhound",characterId:"demon_hellhound",family:"DEMON",aiProfile:"TERRITORY",habitat:["HIGH_GROUND"],footprint:{width:1,height:1}},
 wild_demon_warrior:{id:"wild_demon_warrior",characterId:"demon_warrior",family:"DEMON",aiProfile:"TERRITORY",habitat:["HIGH_GROUND"],footprint:{width:1,height:1}},
 ancient_treant:{id:"ancient_treant",characterId:"ancient_treant",family:"PLANT",aiProfile:"TERRITORY",habitat:["FOREST","PLAIN","HIGH_GROUND","MUD"],traits:["BOULDER_CARRIER"],footprint:{width:2,height:2},spawnRule:{landmark:"SUMMIT_OR_FOREST",count:1,territoryRadius:5,preferNearbyObject:"BOULDER"},encounterRewards:[{type:"TEAM_RECOVERY",hpRatio:.30,manaRatio:.20},{type:"BATTLE_CARD",cardId:"ancient_tree_heart_card",count:1,chance:1}]},
 // BattleTest fixture reuses the Treant kit, without a natural spawn rule.
 boss_trial_treant:{id:"boss_trial_treant",characterId:"ancient_treant",family:"PLANT",aiProfile:"TERRITORY",
  habitat:["HIGH_GROUND"],footprint:{width:4,height:4},
  boss:{
   parts:[
    {id:"west_roots",name:"西側根鬚",hp:35,cells:[{x:0,y:1},{x:0,y:2}],disableSkills:["treant_root_snare"]},
    {id:"east_bough",name:"東側枝幹",hp:35,cells:[{x:3,y:1},{x:3,y:2}],disableSkills:["treant_smash"]}
   ],
   phases:[
    {id:"GUARDING",name:"守衛",atOrBelow:1,actions:1,telegraphSkills:["treant_root_snare"]},
    {id:"FRENZY",name:"狂暴",atOrBelow:.65,actions:2,telegraphSkills:["treant_root_snare"]}
   ]
  }
 },
 ancient_red_dragon:{id:"ancient_red_dragon",characterId:"ancient_red_dragon",family:"DRAGON",aiProfile:"TERRITORY",
  habitat:["HIGH_GROUND"],footprint:{width:4,height:4},
  boss:{rotateParts:true,heavySteps:true,publicInFlight:true,publicTelegraphs:true,
   arenaHealth:3000,extraSeatHealth:1,extraSeatPartHealth:.5,
   flightCycle:{first:4,every:4,duration:2,altitude:4,disabledBy:"wings",skillId:"red_dragon_aerial_breath"},
   parts:[
    {id:"head",name:"龍首",hp:100,cells:[{x:3,y:1},{x:3,y:2}],disableSkills:["red_dragon_breath","red_dragon_aerial_breath"]},
    {id:"wings",name:"雙翼",hp:120,cells:[{x:1,y:0},{x:2,y:0},{x:1,y:3},{x:2,y:3}],disableSkills:["red_dragon_wing","red_dragon_aerial_breath"]},
    {id:"tail",name:"長尾",hp:85,cells:[{x:0,y:1},{x:0,y:2}],disableSkills:["red_dragon_tail"]}
   ],
   phases:[
    {id:"GUARDING",name:"守巢",atOrBelow:1,actions:1,telegraphSkills:["red_dragon_breath","red_dragon_tail"]},
    {id:"FRENZY",name:"狂暴",atOrBelow:.5,actions:2,opener:"red_dragon_roar",telegraphSkills:["red_dragon_tail","red_dragon_wing","red_dragon_breath"]}
   ]
  }
 },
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
 },
 infernal_packlord:{id:"infernal_packlord",characterId:"demon_hellhound",title:"煉獄獵犬王",family:"DEMON",aiProfile:"TERRITORY",
  habitat:["HIGH_GROUND"],footprint:{width:2,height:2},boss:{rotateParts:true,
    parts:[{id:"fangs",name:"獠牙",hp:35,cells:[{x:1,y:0},{x:1,y:1}],disableSkills:["demon_hound_bite"]}],
    phases:[{id:"HUNT",name:"獵殺",atOrBelow:1,actions:1},
      {id:"PACK_RAGE",name:"血獵",atOrBelow:.55,actions:2}]}},
 emberroot_colossus:{id:"emberroot_colossus",characterId:"ancient_treant",title:"熔根巨像",family:"PLANT",aiProfile:"TERRITORY",
  habitat:["HIGH_GROUND"],footprint:{width:4,height:4},boss:{heavySteps:true,rotateParts:true,
    parts:[{id:"magma_roots",name:"熔岩樹根",hp:55,cells:[{x:0,y:1},{x:0,y:2}],disableSkills:["treant_root_snare"]},
      {id:"basalt_bough",name:"玄武岩巨臂",hp:60,cells:[{x:3,y:1},{x:3,y:2}],disableSkills:["treant_smash"]}],
    phases:[{id:"STILLNESS",name:"熔根盤踞",atOrBelow:1,actions:1,telegraphSkills:["treant_root_snare"]},
      {id:"ROOTBREAK",name:"斷層爆發",atOrBelow:.5,actions:2,telegraphSkills:["treant_root_snare","treant_smash"]}]}}
};

// Authoring and mutable encounter state are separate. Unit state can be cloned
// and persisted without functions, Map keys, RNG closures, or renderer fields.
const bossProfile=(data,footprint)=>{
 if(data==null)return null;
 const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 const name=x=>typeof x==="string"&&x.trim().length>0;
 const parts=data.parts??[],phases=data.phases,ids=new Set(),covered=new Set();
 if(!Array.isArray(parts)||!Array.isArray(phases)||!phases.length)throw new Error("INVALID_BOSS_PROFILE");
 const resolvedParts=parts.map(part=>{
   if(!name(part?.id)||!name(part.name)||ids.has(part.id)||!integer(part.hp,1,1000000)||
      !Array.isArray(part.cells)||!part.cells.length||!Array.isArray(part.disableSkills??[])||
      !(part.disableSkills??[]).every(name))throw new Error("INVALID_BOSS_PART");
   ids.add(part.id);
   const cells=part.cells.map(cell=>{
     const k=`${cell?.x},${cell?.y}`;
     if(!integer(cell?.x,0,footprint.width-1)||!integer(cell?.y,0,footprint.height-1)||covered.has(k))
       throw new Error("INVALID_BOSS_PART_CELL");
     covered.add(k);return Object.freeze({x:cell.x,y:cell.y});
   });
   return Object.freeze({id:part.id,name:part.name,hp:part.hp,cells:Object.freeze(cells),
     disableSkills:Object.freeze([...(part.disableSkills??[])])});
 });
 const phaseIds=new Set();
 const resolvedPhases=phases.map((phase,index)=>{
   if(!name(phase?.id)||phaseIds.has(phase.id)||!name(phase.name)||
      !Number.isFinite(phase.atOrBelow)||phase.atOrBelow<=0||
      (index===0?phase.atOrBelow!==1:phase.atOrBelow>=phases[index-1].atOrBelow)||
      !integer(phase.actions,1,8)||!Array.isArray(phase.telegraphSkills??[])||
      !(phase.telegraphSkills??[]).every(name))throw new Error("INVALID_BOSS_PHASE");
   const flight=phase.flight;
   if(flight&&(!name(flight.disabledBy)||!ids.has(flight.disabledBy)))throw new Error("INVALID_BOSS_FLIGHT");
   phaseIds.add(phase.id);return Object.freeze({id:phase.id,name:phase.name,atOrBelow:phase.atOrBelow,
     actions:phase.actions,opener:name(phase.opener)?phase.opener:null,flight:flight?Object.freeze({disabledBy:flight.disabledBy}):null,telegraphSkills:Object.freeze([...(phase.telegraphSkills??[])])});
 });
 if(data.rotateParts===true&&footprint.width!==footprint.height)throw new Error("INVALID_BOSS_ROTATION");
 const cycle=data.flightCycle;
 if(cycle&&(!integer(cycle.first,1,64)||!integer(cycle.every,2,64)||!integer(cycle.duration,2,cycle.every-1)||
   !integer(cycle.altitude,1,24)||!ids.has(cycle.disabledBy)||!name(cycle.skillId)))throw new Error("INVALID_BOSS_FLIGHT_CYCLE");
 const arenaHealth=data.arenaHealth??null;
 if(arenaHealth!==null&&(!cycle||!Number.isSafeInteger(arenaHealth)||arenaHealth<1))
   throw new Error("INVALID_BOSS_ARENA_HEALTH");
 const extraSeatHealth=data.extraSeatHealth??0;
 const extraSeatPartHealth=data.extraSeatPartHealth??extraSeatHealth;
 if(![extraSeatHealth,extraSeatPartHealth].every(factor=>Number.isFinite(factor)&&factor>=0&&factor<=1))
   throw new Error("INVALID_BOSS_PARTY_HEALTH");
 const terrain=data.terrainTactics;
 if(terrain&&(!integer(terrain.firstWarning,1,64)||!integer(terrain.every,2,64)||
    ![terrain.quake,terrain.throwRock,terrain.stoneSmash,terrain.throwActor,terrain.smash].every(name)))throw new Error("INVALID_BOSS_TERRAIN_TACTICS");
 return Object.freeze({parts:Object.freeze(resolvedParts),phases:Object.freeze(resolvedPhases),
   arenaHealth,extraSeatHealth,extraSeatPartHealth,terrainTactics:terrain?Object.freeze({...terrain}):null,
   flightCycle:cycle?Object.freeze({...cycle}):null,heavySteps:data.heavySteps===true,
   publicInFlight:data.publicInFlight===true,publicTelegraphs:data.publicTelegraphs===true,
   rotateParts:data.rotateParts===true,side:footprint.width});
};

export const BossEncounter=(()=>{
 function initialize(unit,profile,{partySize=1,arenaPatrol=false}={}){
   if(!profile)return;
   // Only authored encounters with a validated roster opt in. Reconnecting
   // a seat does not regenerate or rescale already persisted enemies.
   const size=Number.isSafeInteger(partySize)&&partySize>0?partySize:1;
   const patrol=arenaPatrol&&profile.flightCycle;
   // Choose the authored encounter's real start/max pair once at spawn.
   // Later buff recomputation and reconnect keep the original base + scale.
   const factor=patrol&&profile.arenaHealth
     ?profile.arenaHealth/Math.max(1,Number(unit._effectBaseCombat?.hp??unit.character.combat.hp??1))
     :1+(profile.extraSeatHealth??0)*(size-1);
   const partFactor=1+(profile.extraSeatPartHealth??profile.extraSeatHealth??0)*(size-1);
   // The competitive encounter has an earlier first sortie; the dungeon and
   // the isolated boss trial keep their authored flight clock.
   const encounterProfile=patrol?{...profile,flightCycle:{...profile.flightCycle,first:2}}:profile;
   unit.boss={profile:encounterProfile,...(patrol?{arenaPatrol:true}:{}),phase:0,healthScale:factor,parts:profile.parts.map(p=>{
     const maxHp=Math.round(p.hp*partFactor);
     return {id:p.id,hp:maxHp,maxHp};
   }),
     threat:[],actionRound:null,actionsUsed:0,warning:null};
   if(factor!==1){
     globalThis.EffectEngine.syncModifiers(unit);
     unit.hp=unit.character.combat.hp;
   }
 }
 function phase(unit){return unit?.boss?.profile?.phases?.[unit.boss.phase]??null;}
 function skillDisabled(unit,id){
   return !!unit?.boss?.profile?.parts.some((part,i)=>unit.boss.parts[i].hp<=0&&part.disableSkills.includes(id));
 }
 function partPosition(unit,cell){
   const profile=unit.boss.profile,n=profile.side-1;
   let {x,y}=cell;
   if(profile.rotateParts){
     if(unit.facing==="N")[x,y]=[y,n-x];
     else if(unit.facing==="S")[x,y]=[n-y,x];
     else if(unit.facing==="W")[x,y]=[n-x,n-y];
   }
   return {x:unit.x+x,y:unit.y+y};
 }
 function resolvePart(unit,source,targetCell=null){
   const parts=unit?.boss?.profile?.parts??[];
   const position=targetCell??source;
   if(!position||!Number.isInteger(position.x)||!Number.isInteger(position.y))return -1;
   if(targetCell)return parts.findIndex(part=>part.cells.some(c=>{const p=partPosition(unit,c);return p.x===targetCell.x&&p.y===targetCell.y;}));
   let best=-1,distance=Infinity;
   for(let i=0;i<parts.length;i++)for(const cell of parts[i].cells){
     const p=partPosition(unit,cell),d=Math.abs(p.x-position.x)+Math.abs(p.y-position.y);
     if(d<distance){best=i;distance=d;}
   }
   return best;
 }
 function recordThreat(unit,source,value,reason){
   if(!unit||!source?.alive||source.id==null||source.team===unit.team||source.hallucination||!Number.isFinite(value)||value<=0)return;
   const table=unit.boss?.threat??(unit.neutralThreat??=[]),id=String(source.id);
   const entry=table.find(t=>t.id===id);
   if(entry){entry.value+=value;if(reason)entry.reason=reason;}
   else table.push({id,value,...(reason?{reason}:{})});
 }
 function recordHit(unit,source,hpLoss,{targetCell=null,direct=true,countThreat=true}={}){
   const s=unit?.boss;
   if(!s||!Number.isFinite(hpLoss)||hpLoss<=0||unit.hallucination)return null;
   const before=s.phase,cap=Number(unit.character?.combat?.hp);
   while(cap>0&&s.phase+1<s.profile.phases.length&&unit.hp/cap<=s.profile.phases[s.phase+1].atOrBelow)s.phase++;
   const qualified=source?.alive&&source.team!==unit.team&&source.id!=null&&!source.hallucination;
   let broken=null;
   if(qualified){
     if(countThreat)recordThreat(unit,source,hpLoss);
     const index=direct?resolvePart(unit,source,targetCell):-1;
     if(index>=0&&s.parts[index].hp>0){
       s.parts[index].hp=Math.max(0,s.parts[index].hp-hpLoss);
       if(s.parts[index].hp===0)broken=s.parts[index].id;
     }
   }
   if(unit.hp<=0||(s.warning&&skillDisabled(unit,s.warning.skillId)))s.warning=null;
   return {broken,phase:before!==s.phase?phase(unit)?.id:null};
 }
 function threatEntry(unit,target){return (unit?.boss?.threat??unit?.neutralThreat??[]).find(t=>t.id===String(target?.id));}
 function threat(unit,target){return threatEntry(unit,target)?.value??0;}
 function exhausted(unit,round){return !unit?.boss||unit.boss.actionRound===round&&unit.boss.actionsUsed>=phase(unit).actions;}
 function spend(unit,round){
   const s=unit.boss;if(s.actionRound!==round){s.actionRound=round;s.actionsUsed=0;}
   s.actionsUsed++;
   return exhausted(unit,round);
 }
 function snapshot(unit){
   const s=unit?.boss,p=phase(unit);if(!s||!p)return null;
   return {phase:p.id,phaseName:p.name,parts:s.parts.map((part,i)=>({
     id:part.id,name:s.profile.parts[i].name,hp:part.hp,maxHp:part.maxHp??s.profile.parts[i].hp,broken:part.hp<=0}))};
 }
 return Object.freeze({initialize,phase,skillDisabled,recordHit,recordThreat,threatEntry,threat,exhausted,spend,snapshot});
})();

export const MonsterDatabase=(()=>{
 const monsters=new Map();
 function normalize(d){if(!d?.id||!d?.characterId)throw new Error("MonsterDatabase.register requires id and characterId.");const footprint=Object.freeze({width:Math.max(1,Math.floor(Number(d.footprint?.width||1))),height:Math.max(1,Math.floor(Number(d.footprint?.height||1)))});return Object.freeze({id:String(d.id),characterId:String(d.characterId),family:String(d.family||"MONSTER"),habitat:Object.freeze([...(d.habitat||[])]),traits:Object.freeze([...(d.traits||[])]),footprint,boss:bossProfile(d.boss,footprint),aiProfile:String(d.aiProfile||"WILD"),spawnRule:d.spawnRule?Object.freeze(JSON.parse(JSON.stringify(d.spawnRule))):null,encounterRewards:Object.freeze([...(d.encounterRewards||[])].map(r=>Object.freeze({...r})))})}
 function register(d){const v=normalize(d);monsters.set(v.id,v);return v}
 function get(id){return monsters.get(String(id))||null}
 function forCharacter(id){return [...monsters.values()].find(m=>m.characterId===id)||null}
 function list(){return [...monsters.values()]}
 Object.values(MONSTERS).forEach(register);
 return Object.freeze({register,get,forCharacter,list});
})();
export const EncounterEngine=(()=>{
 const TEAM_NEUTRAL="N",TRIGGER=Object.freeze({BATTLE_START:"BATTLE_START",ROUND_START:"ROUND_START",ENCOUNTER_PROGRESS:"ENCOUNTER_PROGRESS",TILE_ENTER:"TILE_ENTER",SCRIPT:"SCRIPT"}),key=(x,y)=>`${x},${y}`,clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
 function normalizeDefinition(d,i=0){if(!d?.monsterId)throw new Error("Encounter definition requires monsterId.");return{id:String(d.id||`encounter_${i}`),monsterId:String(d.monsterId),announcedAs:d.announcedAs??null,trigger:{type:TRIGGER.BATTLE_START,...clone(d.trigger||{})},once:d.once!==false,conditions:clone(d.conditions||[]),spawn:{count:1,preferDeepest:false,...clone(d.spawn||{})}}}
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
   const character=globalThis.CharacterDatabase?.get(monster.characterId);
   const wades=canWadeVolcanicLava(character);
   const vertical=globalThis.VerticalMobilityEngine;
   const probe=character?{character}:null;
   const pureSwimmer=probe&&vertical?.capabilities?.(probe)?.aquaticOnly;
   return cells.every(cell=>{
     const tile=globalThis.HydrologyEngine?.tileAt?.(map,cell.x,cell.y)||map?.tiles?.find(t=>t.x===cell.x&&t.y===cell.y);
     if(!tile||!habitatMatches(tile,monster,spawn)||(isDeepVolcanicLava(tile)&&!wades)||(spawn?.dry&&Number(tile.lavaDepth||0)>0)||objectBlocks(map,tile))return false;
     if(pureSwimmer&&!vertical.canSwimAt(probe,tile))return false;
     if(globalThis.TacticalEngine?.occupantAt)return !TacticalEngine.occupantAt(units,cell.x,cell.y);
     return !(units||[]).some(unit=>unit.alive&&unit.occupiesTile!==false&&unit.x===cell.x&&unit.y===cell.y);
   });
 }
 function chooseSpawnTiles({map,units,monster,spawn}={}){
   const explicit=(spawn?.tiles||[]).map(p=>globalThis.HydrologyEngine?.tileAt?.(map,p.x,p.y)||map?.tiles?.find(t=>t.x===p.x&&t.y===p.y)).filter(Boolean);
   const candidates=(Array.isArray(spawn?.tiles)?explicit:map?.tiles||[]).filter(tile=>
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
 function triggerMatches(t,e){if(!t||!e||t.type!==e.type)return false;return Object.entries(t).every(([k,v])=>k==="type"|| (k==="tiles"?Array.isArray(v)&&v.some(p=>p.x===e.x&&p.y===e.y):e[k]===v))}
 function isCleared(state,id,units){return !!state?.spawned?.some(s=>s.encounterId===id)&&
   !(units||[]).some(u=>u.encounterId===id&&u.alive&&!u.hallucination)}
 function conditionMatches(c,{map,units,event,state}={}){if(!c)return true;
   if(c.type==="ANY_ENCOUNTER_CLEARED")return (c.encounterIds||[]).some(id=>isCleared(state,id,units));if(c.type==="FLAG")return event?.flags?.[c.key]===c.value;if(c.type==="ROUND_AT_LEAST")return Number(event?.round||0)>=Number(c.round||0);if(c.type==="TERRAIN_EXISTS")return(map?.tiles||[]).some(t=>t.terrain===c.terrain);if(c.type==="MONSTER_ABSENT")return!(units||[]).some(u=>u.alive&&u.monsterId===c.monsterId);return true}
 function nextUnitId(state,d,units){const base=`n_${d.id}`;let id;do{id=`${base}_${state.nextSerial++}`}while((units||[]).some(u=>u.id===id));return id}
 function spawnDefinition(state,d,{map,units,createUnit,pushLog,event,preferredEcologyTiles}={}){const m=MonsterDatabase.get(d.monsterId);if(!m||d.once&&state?.fired?.has(d.id)||!triggerMatches(d.trigger,event)||!(d.conditions||[]).every(c=>conditionMatches(c,{map,units,event,state})))return[];const spawn=spawnRules(d,map);const c=chooseSpawnTiles({map,units,monster:m,spawn}),out=[],factory=createUnit||((id,team,characterId,x,y)=>globalThis.UnitRuntimeEngine?.create?.({id,team,characterId,x,y,map}));if(typeof factory!=="function")return[];const preferred=preferredEcologyTiles?.get(d.id);if(preferred){const i=c.findIndex(t=>t.x===preferred.x&&t.y===preferred.y);if(i>0)c.unshift(...c.splice(i,1));}for(let i=0,n=Math.max(1,Math.floor(Number(d.spawn?.count||1)));i<n&&c.length;i++){const t=c.shift();if(!footprintSpawnLegal({map,units,monster:m,spawn,x:t.x,y:t.y})){i--;continue;}const id=nextUnitId(state,d,units),u=factory(id,TEAM_NEUTRAL,m.characterId,t.x,t.y);if(!u)continue;if(m.title)u.character={...u.character,name:m.title};u.faction="NEUTRAL";u.monsterId=m.id;u.encounterId=d.id;u.encounterAI=m.aiProfile;if(d.spawn.route)u.encounterRoute={...clone(d.spawn.route),index:0};if(d.spawn.defeatItemId)u.encounterDefeatItemId=d.spawn.defeatItemId;if(Number.isFinite(Number(d.spawn?.territoryRadius)))u.encounterTerritory={x:t.x,y:t.y,radius:Number(d.spawn.territoryRadius)};u.encounterHabitat=[...(m.habitat||[])];u.footprint={...m.footprint};BossEncounter.initialize(u,m.boss,{partySize:d.spawn.partySize,arenaPatrol:d.spawn.arenaPatrol===true});units.push(u);state.spawned.push({encounterId:d.id,unitId:u.id,monsterId:m.id,x:t.x,y:t.y,eventType:event?.type||null});out.push(u);pushLog?.(`遭遇事件｜${d.announcedAs?`${d.announcedAs}｜`:""}${u.character.name} 出現在 (${t.x},${t.y})。`,"SYSTEM")}if(out.length&&d.once)state.fired.add(d.id);return out}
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
       !(d.conditions||[]).every(c=>conditionMatches(c,{...ctx,event,state})))return[];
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
 return Object.freeze({isCleared,TEAM_NEUTRAL,TRIGGER,create,trigger,spawnInitial,habitatAllows});
})();
globalThis.MONSTERS=MONSTERS;
globalThis.MonsterDatabase=MonsterDatabase;
globalThis.EncounterEngine=EncounterEngine;
