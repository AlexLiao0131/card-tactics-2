import {isDeepVolcanicLava} from "./map-database.js";
import {BossEncounter} from "./monster-database.js";
import {TerrainMaterial} from "./terrain-database.js";
(()=>{
"use strict";
const TILE_EFFECT_INFO=Object.freeze({
  TRAP:{name:"捕熊陷阱",interaction:"敵方接觸地表時觸發一次；友軍不觸發。"},
  SKILL_SMOKE:{name:"煙霧彈",interaction:"煙霧遮蔽視線。"},
  WATER_INK:{name:"噴墨",interaction:"相連水域內的墨雲掩護友軍，不隨風漂移。"},
  SULFUR_GAS:{name:"硫霧",interaction:"可穿越，遮蔽直接鎖定；回合結束仍滯留其中才會中毒。"},
  TORNADO:{name:"龍捲風",interaction:"持續風場；地面單位進入時觸發共用強制位移與墜落判定。"},WHIRLPOOL:{name:"漩渦",interaction:"只存在於相連水域；把水面／水中單位拉向核心，靠近核心時會被拖入水下。"},BURNING:{name:"燃燒",interaction:"小火可被水／豪雨／降雪熄滅；風可使燃燒區形成火龍捲。"},BOILING:{name:"沸騰",interaction:"水體受持續高熱後進入沸騰；水中單位受高熱傷害，再次受高熱會逐步蒸發水量。"},STEAM:{name:"蒸氣",interaction:"蒸發／高熱產生的視線遮蔽；可被風力吹散。"},FRAGMENTS:{name:"岩石破片",interaction:"爆炸擊中石質環境時產生的物理破片效果。"},FIRE_TORNADO:{name:"火龍捲",interaction:"燃燒區受到風力作用形成；造成高額火焰環境傷害。"},ELECTRIFIED:{name:"帶電",interaction:"雷元素會沿四向相連的實際水體傳導；雨天與泥地本身不導電。"},SNOW:{name:"積雪",interaction:"積雪會增加移動成本；高山厚雪受爆炸／衝擊可引發雪崩。"},ICE:{name:"結冰",interaction:"冰面可讓單位走在水面上，但重量超過承載能力會踩裂。"},CURRENT:{name:"急流",interaction:"豪雨／雷雨會提高河流流速；急流可用共用強制位移把單位往下游沖走。"}
});
const TILE_ENVIRONMENT_NAME=Object.freeze({NONE:"一般",GRASS:"草木",WATER:"水",STONE:"石質"});
const WEATHER_NAME=Object.freeze({CLEAR:"晴朗",FOG:"迷霧",RAIN:"雨",HEAVY_RAIN:"豪大雨",THUNDERSTORM:"雷雨",TYPHOON:"颱風",SNOW:"降雪",BLIZZARD:"暴風雪",SCORCHING_SUN:"烈日",VOLCANIC:"火山"});
function create(ctx){
  if(!ctx?.state)throw new Error("BattlePresentationController requires state().");
  function teamPresentation(team){if(team===ctx.TEAM?.PLAYER||team==="P"||team==="PLAYER")return"PLAYER";if(team===ctx.TEAM?.ENEMY||team==="E"||team==="ENEMY")return"ENEMY";if(team===ctx.TEAM?.NEUTRAL||team==="N"||team==="NEUTRAL")return"NEUTRAL";return String(team||"NEUTRAL");}
  function tileHydrology(tile){
    const depth=Number(globalThis.HydrologyEngine?.waterDepth?.(tile)??tile?.waterDepth??0),surface=globalThis.HydrologyEngine?.waterSurfaceZ?.(tile);
    const edgeOutflows=tile?.hydrologyEdgeOutflows?Object.fromEntries(Object.entries(tile.hydrologyEdgeOutflows).map(([dir,flow])=>[dir,{...flow}])):{};
    const edgeDischarge=tile?.hydrologyEdgeDischarge?Object.fromEntries(Object.entries(tile.hydrologyEdgeDischarge).map(([dir,flow])=>[dir,{...flow}])):{};
    return{
      waterDepth:Math.max(0,Number.isFinite(depth)?depth:0),waterSurfaceZ:surface==null?null:Number(surface),waterTurbidity:Math.max(0,Math.min(1,Number(tile?.waterTurbidity)||0)),soilMoisture:Number(globalThis.HydrologyEngine?.soilMoisture?.(tile)??tile?.soilMoisture??0),debrisMass:Number(tile?.debrisMass||0),material:TerrainMaterial.of(tile),
      ...(TerrainMaterial.bedComposition(tile)?{hydrologyBedMaterial:tile.hydrologyBedMaterial||TerrainMaterial.bedLabel(tile),hydrologyBedComposition:{...TerrainMaterial.bedComposition(tile)},soilCapacity:Number(globalThis.HydrologyEngine?.soilCapacity?.(tile)??0)}:{}),snowDepth:Number(tile?.snowDepth||0),iceThickness:Number(tile?.iceThickness||0),flowX:Number(tile?.flowX||0),flowY:Number(tile?.flowY||0),flowSpeed:Number(tile?.flowSpeed||0),river:!!tile?.river,ford:!!tile?.ford,
      hydrologySource:tile?.hydrologySource===true,hydrologySourceDisabled:tile?.hydrologySourceDisabled===true,hydrologySourceInflow:Number(tile?.hydrologySourceInflow||0),hydrologyRequestedSourceInflow:Number(tile?.hydrologyRequestedSourceInflow||0),
      hydrologyEdgeOutflows:edgeOutflows,hydrologyEdgeDischarge:edgeDischarge,hydrologyCascadeToX:tile?.hydrologyCascadeToX??null,hydrologyCascadeToY:tile?.hydrologyCascadeToY??null,hydrologyCascadeDrop:Number(tile?.hydrologyCascadeDrop||0),hydrologyChannelBaseElevation:tile?.hydrologyChannelBaseElevation??null,
      ...(tile?.basalt?{basalt:true}:{}),...(tile?.volcanicFacies?{volcanicFacies:tile.volcanicFacies}:{}),
      ...(tile?.lavaScorched===true&&Number(tile.lavaDepth)>0&&!tile.volcanic&&
        !tile.surfaceDisruption?.lavaCrossing&&!isDeepVolcanicLava(tile)?{lavaBreathFilm:true}:{}),
      ...(tile?.lavaOutflows?.length?{lavaOutflows:tile.lavaOutflows.map(edge=>({...edge}))}:{}),...(tile?.lavaDepth>0?{lavaDepth:tile.lavaDepth}:{}),
      ...(tile?.dryTerrain?{dryTerrain:tile.dryTerrain}:{})
    };
  }
  function unitRenderZ(unit,tile){
    // BurialEngine owns the buried figure pose; otherwise VerticalMobilityEngine
    // owns swim/flight/dive poses. Never paint a buried unit above the deposit.
    if(globalThis.BurialEngine?.state?.(unit)&&Number.isFinite(Number(unit?.renderZ)))return Number(unit.renderZ);
    // A light passenger occupies Colin's shield surface in PRESENTATION, not
    // the underwater ground elevation of the shield's grid coordinate.
    if(unit.shieldRidingOn){
      const carrier=ctx.state().units?.find(u=>u.id===unit.shieldRidingOn&&u.alive);
      if(carrier){const carrierTile=TacticalEngine.tile(ctx.state().map,carrier.x,carrier.y);
        return Number(globalThis.VerticalMobilityEngine?.describe?.(carrier,carrierTile)?.renderZ??carrier.z??0)+.35;
      }
    }
    const vertical=globalThis.VerticalMobilityEngine?.describe?.(unit,tile);
    return Number(vertical?.renderZ??unit?.z??TacticalEngine.elevation(tile)??0);
  }
  const viewerTeam=ctx.viewerTeam??ctx.TEAM?.PLAYER??"P";
  function viewerObservers(s){return(s.units||[]).filter(unit=>unit.alive&&unit.team===viewerTeam)}
  function singleAim(s){return s.selected&&s.phase===ctx.PHASE.PLAYER&&!s.selected.acted&&s.mode==="attack"&&s.selectedSkill&&ctx.targetType(s.selectedSkill)==="SINGLE";}
  // Unit inspection needs identity/aim visibility, not a 704-cell terrain FOV.
  // A full snapshot owns the latter; both use the same contact filter.
  function unitVisibilityContext(s,legalTargets=null){
    const localSightLimited=TacticalEngine.hasLocalOpticalOccluders(s.environmentState);
    const aimHidden=new Set(localSightLimited&&singleAim(s)?TacticalEngine.aimOpticallyHiddenIds(
      s.map,s.selected,s.units,legalTargets??ctx.targetableEntities(s.selected,s.selectedSkill),s.environmentState):[]);
    return {localSightLimited,aimHidden,unitVisibility:new Map(),world:s};
  }
  function visibilityModel(legalTargets=null){
    const s=ctx.state(),contacts=unitVisibilityContext(s,legalTargets);
    const intelMode=TacticalEngine.battlefieldIntelMode(s);
    const intelActive=intelMode==="DYNAMIC_INTEL";
    const allVisible=intelActive?null:new Set((s.map?.tiles||[]).map(tile=>`${tile.x},${tile.y}`));
    const atmosphericSightLimited=TacticalEngine.environmentSightLimited(s.environmentState);
    if(!intelActive&&!atmosphericSightLimited&&!contacts.localSightLimited)
      return{...contacts,active:false,visible:allVisible,weatherSight:allVisible,observerless:false};
    const observers=[...viewerObservers(s),...TacticalEngine.teamVisionSources(s,viewerTeam)];
    const weatherSight=TacticalEngine.teamVisibleCells(s,viewerTeam);
    return{...contacts,active:intelActive,visible:intelActive?weatherSight:allVisible,weatherSight,observerless:!observers.length};
  }
  // Plant observation is tactical sight, not emitted physical light. Derive
  // the visual readability cells from TacticalEngine's existing, living
  // observation nodes; do not build a second plant/LOS system.
  function plantObservationCells(s){
    const cells=new Set(),existing=new Set((s.map?.tiles||[]).map(tile=>`${tile.x},${tile.y}`));
    for(const observer of viewerObservers(s)){
      for(const rule of TacticalEngine.observationRules(observer)){
        if(rule.tag!=="PLANT")continue;
        const network=TacticalEngine.connectedObservationNodes(s.map,observer,rule);
        const range=Math.max(0,Math.floor(Number(network.nodeVisionRange||0)));
        const diagonal=String(rule.nodeDistance||"").toUpperCase()==="CHEBYSHEV";
        for(const node of network.nodes){
          for(let dy=-range;dy<=range;dy++)for(let dx=-range;dx<=range;dx++){
            if(!diagonal&&Math.abs(dx)+Math.abs(dy)>range)continue;
            const key=`${node.x+dx},${node.y+dy}`;
            if(existing.has(key))cells.add(key);
          }
        }
      }
    }
    return cells;
  }
  function tileVisible(tile,visibility=visibilityModel()){return !!tile&&visibility.visible.has(`${tile.x},${tile.y}`)}
  function unitVisibleToPlayer(unit,visibility){
    // One public snapshot owns meshes, picker, HUD, inspection and lights.
    if(visibility?.aimHidden?.has(unit.id))return false;
    const cache=visibility?.unitVisibility;
    if(cache?.has(unit))return cache.get(unit);
    const visible=TacticalEngine.teamCanIdentifyUnit(visibility?.world||ctx.state(),viewerTeam,unit);
    cache?.set(unit,visible);return visible;
  }
  function tileInteractions(tile,effects){const s=ctx.state(),environment=EnvironmentEngine.environmentAt(s.map,tile.x,tile.y),notes=[];if(environment==="GRASS"){if(EnvironmentEngine.isRain(s.environmentState))notes.push("草木受雨勢影響，小火無法形成持續燃燒。");else notes.push("草木可被 FIRE／HEAVY_FIRE 點燃。");}if(environment==="WATER"){notes.push("小火會被熄滅；HEAVY_FIRE 先融冰，再使液態水沸騰並逐步蒸發。");notes.push("降雨先使平地飽和成泥濘；土壤飽和或湖水溢流後才形成地表積水。");notes.push("水域可傳導雷元素；河道在豪雨／雷雨／颱風時會形成急流。 ");}if(environment==="STONE")notes.push("EXPLOSION 可產生岩石破片；高山厚雪可被爆炸／衝擊觸發雪崩。");if(tile.terrain==="MUD")notes.push("泥濘提高一般移動成本；雨勢結束後逐步乾燥。");for(const effect of effects||[]){const note=TILE_EFFECT_INFO[effect.type]?.interaction;if(note&&!notes.includes(note))notes.push(note);}return notes;}
  function viewerAreaFields(s,visibility){
    return globalThis.BattleAreaFieldProjection?.({map:s.map,units:s.units,fieldState:s.fieldState,environmentState:s.environmentState,round:s.round,viewerTeam,
      canSeeCell:k=>visibility.weatherSight.has(k),canSeeUnit:u=>unitVisibleToPlayer(u,visibility)})||new Map();
  }
  function tileEnvironmentPresentation(s,tile,fields){
    const environmental=s.environmentState?EnvironmentEngine.effectAt(s.environmentState,tile.x,tile.y):[];
    const authored=environmental.find(e=>e.type==="SKILL_SMOKE"||e.source==="SKILL_SMOKE");
    const publicEffects=environmental.filter(e=>e.type!=="SKILL_SMOKE"&&e.source!=="SKILL_SMOKE");
    const showSkillSmoke=fields.some(f=>f.visual==="SKILL_SMOKE");
    const effects=showSkillSmoke?[...publicEffects,authored||{type:"SKILL_SMOKE",source:"SKILL_SMOKE"}]:publicEffects;
    if(fields.some(f=>f.visual==="WATER_INK"))effects.push({type:"WATER_INK",intensity:1});
    // Optical rules still run against the real world. Don't signal a hidden
    // skill-only blocker through the renderer's ambient lighting flag.
    // Weather and night affect darkness only. Reuse the canonical local
    // blocker result and the unfiltered effects already read for this tile.
    const optical=s.environmentState?EnvironmentEngine.effectVisionModifier(environmental):null;
    const hiddenSkillOnly=authored&&!showSkillSmoke&&optical?.reason==="SMOKE"&&!publicEffects.some(e=>e.type==="SMOKE");
    return {effects,visionBlocked:!!optical?.blocked&&!hiddenSkillOnly};
  }
  function mapObjectsPresentation(s,visibility){
    // Keep the existing five-cell draw horizon; collection radius and shared
    // plant stock are separate rules and never travel as presentation data.
    const ophi=viewerObservers(s).filter(u=>u.character?.id==="ophi"&&!u.hallucination);
    return(s.map.objects||[]).map(({ophiForestSoul,...object})=>{
      const ready=Number(ophiForestSoul?.amount||0)>0&&!object.destroyed&&
        ["TREE","BUSH"].includes(String(object.type||"").toUpperCase())&&
        visibility.weatherSight.has(`${object.x},${object.y}`)&&
        ophi.some(u=>Math.abs(u.x-object.x)+Math.abs(u.y-object.y)<=5);
      return ready?{...object,forestSoulSource:true}:object;
    });
  }
  function tileAnnotation(tile){if(!tile)return"";const s=ctx.state(),terrain=TERRAINS[tile.terrain]||{},environment=EnvironmentEngine.environmentAt(s.map,tile.x,tile.y),effects=tileEnvironmentPresentation(s,tile,viewerAreaFields(s,visibilityModel()).get(`${tile.x},${tile.y}`)||[]).effects,object=(s.map.objects||[]).find(o=>!o.destroyed&&o.x===tile.x&&o.y===tile.y),depth=HydrologyEngine.waterDepth(tile),surface=HydrologyEngine.waterSurfaceZ(tile),lines=[`地圖格 (${tile.x},${tile.y})｜${terrain.name||tile.terrain}｜H${Number(tile.elevation||0)}`,`移動成本：${terrain.passable===false?"不可通行":terrain.moveCost??"-"}｜迴避修正：${Number(terrain.evasion||0)>=0?"+":""}${Number(terrain.evasion||0)}`,`環境材質：${TILE_ENVIRONMENT_NAME[environment]||environment}｜天候：${WEATHER_NAME[s.environmentState?.weather]||s.environmentState?.weather||"晴朗"}｜風況：${globalThis.EnvironmentEngine?.windLabel?.(EnvironmentEngine.windAt?.(s.environmentState)||{})||"無風"}`];if(depth>0)lines.push(`水文：地面 H${Number(tile.elevation||0)}｜水深 ${Number(depth).toFixed(2)}｜水面 H${Number(surface).toFixed(2)}`);if(Number(tile.snowDepth||0)>0)lines.push(`積雪：${Number(tile.snowDepth).toFixed(2)}`);if(Number(tile.iceThickness||0)>0)lines.push(`冰厚：${Number(tile.iceThickness).toFixed(2)}`);if(tile.river)lines.push(`河流：流速 ${Number(tile.flowSpeed||0).toFixed(2)}${tile.ford?"｜淺灘／渡口":""}`);if(object)lines.push(`地圖物件：${object.name||object.id}${object.destructible?"｜可破壞":""}`);if(effects.length)lines.push("目前效果："+effects.map(effect=>{const info=TILE_EFFECT_INFO[effect.type],duration=effect.duration==null?"":`（剩 ${effect.duration} 回合）`,damage=effect.damage?`／傷害 ${effect.damage}`:"";return`${info?.name||effect.type}${duration}${damage}`;}).join("、"));else lines.push("目前效果：無");const interactions=tileInteractions(tile,effects);lines.push(`環境互動：${interactions.length?interactions.join(" "):"目前沒有特殊互動。"}`);return lines.join("\n");}
  function combatPreview(attacker,target,skill){if(!attacker?.alive||!target?.alive||!skill||target.kind==="CORE")return null;const s=ctx.state(),resolved=ctx.effectiveSkill(attacker,skill),{acc:terrainAcc,eva:terrainEva,ac,dc}=TacticalEngine.combatTerrain(s.map,attacker,target,resolved,s.environmentState);return{skillId:resolved.id,skillName:resolved.name,hit:BattleEngine.hitChance(ac,dc,resolved),crit:BattleEngine.critChance(ac,resolved),terrainAcc,terrainEva};}
  function unitSkillPresentation(unit){
    if(!unit?.character)return[];
    const ids=globalThis.EffectEngine?EffectEngine.skillIds(unit):unit.character.skills;
    return SkillDatabase.list(ids).map(plain=>{
      const skill=UnitRuntimeEngine.skillForUnit(unit,plain);
      const range=TacticalEngine.range(skill);
      return{
        id:skill.id,name:skill.name,category:skill.category||"SKILL",
        range:{min:range.min,max:range.max},
        resource:UnitRuntimeEngine.resourceLabel(unit,skill),
        variants:Array.isArray(skill.variants)?skill.variants.map(variant=>({id:variant.id,name:variant.name||variant.id})):[]
      };
    });
  }
  function heldBoulderIds(map){
    return new Set((map?.objects||[]).filter(o=>!o.destroyed&&o.carriedBy!=null&&globalThis.EnvironmentObjectEngine?.normalizeType?.(o.type)==="BOULDER").map(o=>String(o.carriedBy)));
  }
  function unitPresentation(unit){
    const s=ctx.state();if(!unit?.alive)return null;
    const tile=TacticalEngine.tile(s.map,unit.x,unit.y),team=teamPresentation(unit.team);
    if(unit.team!==viewerTeam&&!unitVisibleToPlayer(unit,unitVisibilityContext(s)))return null;
    const maxHp=Number(unit.character.combat.hp||unit.hp||1),combat=unit.character.combat||{},baseHit=Math.max(BATTLE_RULES.combatParams.minHit,Math.min(BATTLE_RULES.combatParams.maxHit,BATTLE_RULES.combatParams.baseHit+BattleEngine.accuracy(unit.character,{}))),actionState=team==="ENEMY"?"敵方單位":team==="NEUTRAL"?"中立／野怪":unit.acted?(unit.waited?"已待機":"已完成主動行動 / 可支援"):unit.moved?"已移動 / 可攻擊":"可移動 / 可行動",preview=s.selected&&s.selected!==unit&&s.selectedSkill&&s.mode==="attack"?combatPreview(s.selected,unit,s.selectedSkill):null;UnitRuntimeEngine.syncMana(unit);UnitRuntimeEngine.syncResources(unit);
    const vertical=globalThis.VerticalMobilityEngine?.describe?.(unit,tile)||null;
    const shownHp=unit.hallucination?Math.max(1,Number(unit.perceivedHp||maxHp)):unit.hp,shownMaxHp=unit.hallucination?Math.max(1,Number(unit.perceivedMaxHp||maxHp)):maxHp;
    return{id:unit.id,team,name:unit.character.name,footprint:globalThis.TacticalEngine?.footprintOf?.(unit)||{width:1,height:1},visualId:unit.character.visualId||null,heldObjectType:heldBoulderIds(s.map).has(String(unit.id))?"BOULDER":null,facing:TacticalEngine.ensureFacing(unit),hp:shownHp,maxHp:shownMaxHp,mana:unit.mana,maxMana:unit.maxMana,resources:UnitRuntimeEngine.resourceSnapshot(unit),...(unit.boss?{boss:BossEncounter.snapshot(unit)}:{}),
      materials:unit.team===viewerTeam?(globalThis.ResourceEngine?.materialSnapshot?.(unit)||{}):{},move:Number(combat.move||0),x:unit.x,y:unit.y,z:Number(unit.z??(tile?.elevation||0)),renderZ:unitRenderZ(unit,tile),verticalMode:vertical?.mode||null,...(vertical?.aquaticStranded?{aquaticStranded:true}:{}),verticalLayer:vertical?.layer||null,immersionDepth:Number(vertical?.immersionDepth||0),verticalSurfaceZ:Number(vertical?.surfaceZ??tile?.elevation??0),
      shieldMobilityMode:unit.shieldMobilityMode||globalThis.ColinShieldMobilityEngine?.modeAt?.(unit,tile)||null,
      shieldPassengerId:unit.shieldPassengerId||null,shieldRidingOn:unit.shieldRidingOn||null,collisionHeight:Number(unit.character?.collision?.height||0),terrain:tile?TERRAINS[tile.terrain]?.name||tile.terrain:"",elevation:Number(tile?.elevation||0),stealthed:!!globalThis.EffectEngine?.isStealthed?.(unit),friendlyToViewer:unit.team===viewerTeam,actionState,stats:{atk:Number(combat.atk||0),def:Number(combat.def||0),matk:Number(combat.matk||0),mdef:Number(combat.mdef||0),hit:baseHit,eva:BattleEngine.evasion(unit.character),crit:BattleEngine.critChance(unit.character,{}),spd:BattleEngine.actionSpeed(unit.character,{})},skills:unitSkillPresentation(unit),preview};
  }
  function equipmentLightSources(s,visibility){
    const out=[];
    for(const unit of s?.units||[]){
      // Do not reveal hidden enemy positions with an equipped light. The same
      // visibility owner already gates the unit mesh and its own-tile glow.
      if(!unitVisibleToPlayer(unit,visibility))continue;
      for(const light of globalThis.EquipmentDatabase?.lightSources?.(unit.character)||[]){
        out.push({
          x:Number(unit.x||0),y:Number(unit.y||0),
          radius:Math.max(0,Number(light.radius||0)),
          source:"EQUIPMENT_LIGHT",
          sourceId:light.sourceId||null,
          sourceName:light.sourceName||null,
          unitId:unit.id,
          team:unit.team,
          kind:light.kind||null,
          color:light.color||null,
          intensity:Number(light.intensity||1)
        });
      }
    }
    return out;
  }
  function presentationLightSources(s,visibility){
    // Fire affects the burning cell and its eight neighbors, never a guessed
    // world-space radius. This is presentation only; existing gameplay LOS
    // and EnvironmentEngine lightRadius remain unchanged.
    const environmentLights=(s.environmentState?EnvironmentEngine.lightSources(s.environmentState):[]).map(light=>{
      const flame=light.source==="BURNING"||light.source==="FIRE_TORNADO";
      return flame?{...light,footprint:"FIRE_3X3",intensity:light.source==="FIRE_TORNADO"?1.2:.94,color:[1,.45,.14]}:light;
    });
    const sourceObservers=[...viewerObservers(s),...TacticalEngine.teamVisionSources(s,viewerTeam)];
    const structureLights=(s.stage?.presentationLights||[]).map(light=>({
      x:light.x,y:light.y,radius:light.radius,source:"STAGE_LANTERN",sourceId:light.id,
      steady:true,intensity:1.8,color:[1,.74,.44]
    }));
    const points=DeploymentEngine.points(s.stage);
    // The light radius is derived from the *actual deployment cells*, rather
    // than a fixed number of squares. Keep one point-light candidate per site.
    const coverRadius=(origin,cells,minimum)=>Math.max(minimum,Math.ceil(Math.max(0,...(cells||[]).map(p=>Math.hypot(p.x-origin.x,p.y-origin.y)))+1));
    for(const core of s.cores||[]){
      if(Number(core.hp||0)<=0)continue;
      // Captured outposts publish their own lights. Do not also rebind the core
      // to the outpost area when its owner changes; the home light stays at base.
      const home=points.filter(p=>p.owner===core.owner&&p.capturable===false).sort((a,b)=>Math.hypot((a.captureTiles?.[0]?.x??99)-core.x,(a.captureTiles?.[0]?.y??99)-core.y)-Math.hypot((b.captureTiles?.[0]?.x??99)-core.x,(b.captureTiles?.[0]?.y??99)-core.y))[0];
      const cells=(home?.area||[]).length?home.area:[{x:core.x,y:core.y}];
      structureLights.push({x:core.x,y:core.y,radius:coverRadius(core,cells,3),cells:cells.map(cell=>({x:cell.x,y:cell.y})),source:"CORE_LIGHT",sourceId:core.id,steady:true,intensity:1.8,color:core.owner==="PLAYER"?[.42,.66,1]:[1,.40,.36]});
    }
    // The captured site's ownership governs physical illumination. An empty
    // garrison still retains the site; losing the capture changes its owner.
    // Its *tactical vision* remains separately defender-gated by TacticalEngine.
    for(const point of points){
      const held=point.owner==="PLAYER"||point.owner==="ENEMY";
      if(!held)continue;
      const center=point.capturable===false?point.observationAnchor:point.captureTiles?.[0];if(!center)continue;
      const cells=(point.area||[]).length?point.area:[center];
      structureLights.push({x:center.x,y:center.y,radius:coverRadius(center,cells,2),cells:cells.map(cell=>({x:cell.x,y:cell.y})),source:"CAPTURE_LIGHT",sourceId:point.id,steady:true,intensity:1.65,color:point.owner==="PLAYER"?[.42,.72,1]:[1,.52,.32]});
    }
    // Units illuminate only their own occupied tile. A hidden hostile is not
    // published: its illumination cannot leak tactical intelligence to a viewer.
    const unitLights=(s.units||[]).filter(unit=>unit?.alive&&unitVisibleToPlayer(unit,visibility))
      .map(unit=>({x:unit.x,y:unit.y,cells:[{x:unit.x,y:unit.y}],source:"UNIT_TILE_LIGHT",sourceId:unit.id,
        intensity:unit.team===viewerTeam?.70:.45,color:unit.team===viewerTeam?[.57,.78,1]:[1,.70,.43],steady:true}));
    // Lighting is world presentation, not enemy intel. Mist scatter uses real optical transmission.
    const lights=[...environmentLights,...equipmentLightSources(s,visibility),...structureLights,...unitLights];
    const transmissions=TacticalEngine.maxLightTransmissions(s.map,sourceObservers,lights,s.environmentState);
    return lights.map((light,i)=>({...light,visible:true,transmission:transmissions[i]}));
  }
  function battleSnapshot(){
    const world=ctx.state();
    globalThis.AngelWingBarrierEngine?.reconcile?.(world.map,world.units);
    const targets=singleAim(world)?ctx.targetableEntities(world.selected,world.selectedSkill):[];
    const fieldVisibility=visibilityModel(targets);
    const fields=viewerAreaFields(world,fieldVisibility);
    // Ordinary encounters are private to visible tiles; authored raid
    // telegraphs advertise only terrain cells, never the players in them.
    for(const unit of world.units||[]){
      const w=unit.boss?.warning;
      const publicRaid=unit.team==="N"&&!unit.hallucination&&unit.boss?.profile?.publicTelegraphs===true;
      if(!unit.alive||!w||!publicRaid&&!unitVisibleToPlayer(unit,fieldVisibility))continue;
      for(const cell of w.cells||[w]){
        const k=`${cell.x},${cell.y}`;
        if(!publicRaid&&!fieldVisibility.weatherSight.has(k))continue;
        fields.set(k,[...(fields.get(k)||[]),{kind:"boss-warning",
          name:globalThis.SkillDatabase?.get?.(w.skillId)?.name||"Boss 預警",remaining:Math.max(0,w.resolveRound-world.round)}]);
      }
    }
    // Like raid warnings, fallout advertises fixed public terrain, never
    // players or hidden contacts. Reading the map also restores on reconnect.
    const fallout=world.map.volcano?.fallout;
    for(const {x,y} of fallout?.shots||[]){
      const k=`${x},${y}`;
      fields.set(k,[...(fields.get(k)||[]),{kind:"boss-warning",name:"火山碎石落點",
        remaining:Math.max(0,fallout.turn-Number(world.environmentState?.climate?.turn||0))}]);
    }
    if(world.environmentState?.climate?.volcanicAtmosphere?.phase==="WARNING"){
      for(const route of (world.map.volcano?.routes??world.map.volcano?.passages??[])){
        const p=route.lavaCrossing;if(!p)continue;
        const k=`${p.x},${p.y}`;
        fields.set(k,[...(fields.get(k)||[]),{kind:"boss-warning",name:"熔岩可能漫過道路",remaining:1}]);
      }
    }
    // The renderer still prefers ctx.unitAt, including carried or overlapping
    // anchors. Index only the footprint fallback, in the same first-match order.
    const footprintAt=new Map();
    for(const unit of world.units){
      if(!unit)continue;
      for(const cell of TacticalEngine.occupiedCells(unit)){
        if(!globalThis.TacticalEngine?.occupiesCell?.(unit,cell.x,cell.y))continue;
        const key=`${cell.x},${cell.y}`;
        if(!footprintAt.has(key))footprintAt.set(key,unit);
      }
    }
    const reactionKeys=new Set((world.cardReactionTiles||[]).map(t=>t.x+","+t.y));
    const aimKeys=new Set([...(world.aimPreview||[]),...(world.cardReactionImpact||[])].map(t=>`${t.x},${t.y}`));
    const s=world,visibility=fieldVisibility,plantSight=plantObservationCells(s),reachable=s.selected&&s.phase===ctx.PHASE.PLAYER&&!s.selected.acted&&!s.selected.moved&&(s.mode==="command"||s.mode==="move")?TacticalEngine.reachable(s.map,s.units,s.selected):new Map(),targetRange=s.selected&&s.phase===ctx.PHASE.PLAYER&&!s.selected.acted&&s.mode==="attack"&&s.selectedSkill&&ctx.targetType(s.selectedSkill)==="SINGLE"?ctx.targetRangeTiles(s.selected,s.selectedSkill):[],mapTargets=s.selected&&s.phase===ctx.PHASE.PLAYER&&!s.selected.acted&&(s.mode==="map-target"||(s.mode==="attack"&&s.selectedSkill?.terrainTargeting===true))&&s.selectedSkill?(s.aimLegalTiles??ctx.mapTargetTiles(s.selected,s.selectedSkill)):[],environmentTargets=s.selected&&s.phase===ctx.PHASE.PLAYER&&!s.selected.acted&&s.mode==="attack"&&s.selectedSkill?.environmentTarget==="BURNING"?ctx.environmentTargetTiles(s.selected,s.selectedSkill):[],points=DeploymentEngine.points(s.stage),deployableCells=new Set(s.pendingCard&&s.phase===ctx.PHASE.CARD&&CardDatabase.isCharacter(s.pendingCard)?DeploymentEngine.legalTiles({stage:s.stage,map:s.map,units:s.units,owner:"PLAYER",card:s.pendingCard,cores:s.cores||s.stage?.cores||[],environmentState:s.environmentState}).map(t=>t.x+","+t.y):[]),stride=TacticalEngine.strideLandings(s.map,s.units,s.selected,reachable),tiles=s.map.tiles.map(tile=>{const unit=ctx.unitAt(tile.x,tile.y)||footprintAt.get(`${tile.x},${tile.y}`),core=ctx.coreAt(tile.x,tile.y),capturePoint=points.find(point=>(point.captureTiles||[]).some(t=>t.x===tile.x&&t.y===tile.y))||null,cellFields=fields.get(`${tile.x},${tile.y}`)||[],{effects,visionBlocked}=tileEnvironmentPresentation(s,tile,cellFields),deployable=deployableCells.has(tile.x+","+tile.y),spellTargetable=!!(s.pendingCard&&s.phase===ctx.PHASE.CARD&&CardDatabase.isSpell(s.pendingCard)&&globalThis.CardPhaseController.canTargetTile(s,s.pendingCard,tile,viewerTeam)),attackable=!!(reactionKeys.has(tile.x+","+tile.y)||spellTargetable||(unit&&unitVisibleToPlayer(unit,visibility)&&targets.includes(unit))||(core&&targets.some(target=>target.kind==="CORE"&&target.core===core))||mapTargets.includes(tile)||environmentTargets.includes(tile));return{x:tile.x,y:tile.y,terrain:tile.terrain,elevation:Number(tile.elevation||0),...tileHydrology(tile),
      ...(tile.coveredPassage?{coveredPassage:{...tile.coveredPassage}}:{}),
      ...(tile.passageMouth?{passageMouth:tile.passageMouth}:{}),
      ...(tile.surfaceDisruption?{surfaceDisruption:{...tile.surfaceDisruption}}:{}),
      ...(s.map.volcano?{volcanicRadiance:TacticalEngine.volcanicRadianceAt(s.map,tile)}:{}),
      ...(cellFields.length?{activeFields:cellFields}:{}),aimPreview:aimKeys.has(`${tile.x},${tile.y}`),aimCenter:world.areaAimActive===true&&world.aimCenter?.x===tile.x&&world.aimCenter?.y===tile.y,aimLegal:world.areaAimActive===true&&mapTargets.includes(tile),
      manaWell:(s.map.manaWells||[]).some(w=>w.x===tile.x&&w.y===tile.y&&w.team===viewerTeam),
      spatialDistortion:cellFields.some(f=>f.visual==="SPATIAL_DISTORTION"),reachable:reachable.has(tile.x+","+tile.y),strideReachable:stride.has(tile.x+","+tile.y),targetRange:targetRange.includes(tile),attackable,deployable,inspected:!!(s.inspectedTile&&s.inspectedTile.x===tile.x&&s.inspectedTile.y===tile.y),effects:effects.map(effect=>effect.type),effectDetails:effects.map(effect=>({
      type:String(effect?.type||""),
      ...(["VOLCANIC_ASH","SKILL_SMOKE"].includes(effect?.source)?{source:effect.source}:{}),
      intensity:effect?.intensity==null?null:Number(effect.intensity),
      duration:effect?.duration==null?null:Number(effect.duration),
      visionBlock:effect?.visionBlock===true,
      element:effect?.element==null?null:String(effect.element),
      clusterSize:effect?.clusterSize==null?null:Number(effect.clusterSize),
      clusterStrength:effect?.clusterStrength==null?null:Number(effect.clusterStrength),
      pushDistance:effect?.pushDistance==null?null:Number(effect.pushDistance),
      lift:effect?.lift==null?null:Number(effect.lift),
      damage:effect?.damage==null?null:Number(effect.damage),
      carriedLogs:effect?.carriedLogs==null?null:Number(effect.carriedLogs),
      debrisDamage:effect?.debrisDamage==null?null:Number(effect.debrisDamage),
      vortexId:effect?.vortexId==null?null:String(effect.vortexId),
      centerX:effect?.centerX==null?null:Number(effect.centerX),
      centerY:effect?.centerY==null?null:Number(effect.centerY),
      radius:effect?.radius==null?null:Number(effect.radius),
      strength:effect?.strength==null?null:Number(effect.strength),
      pullDistance:effect?.pullDistance==null?null:Number(effect.pullDistance),
      submergeTurns:effect?.submergeTurns==null?null:Number(effect.submergeTurns)
    })),fogged:false,atmosphericVisible:visibility.weatherSight.has(`${tile.x},${tile.y}`),plantObserved:plantSight.has(`${tile.x},${tile.y}`),visionBlocked,deploymentAreaOwner:points.find(point=>(point.area||[]).some(t=>t.x===tile.x&&t.y===tile.y))?.owner||null,capturePoint:capturePoint?{id:capturePoint.id,name:capturePoint.name,owner:capturePoint.owner}:null,core:core?{id:core.id,owner:core.owner,name:core.name,hp:core.hp,maxHp:core.maxHp}:null};});
    const opticalSilhouettes=visibility.localSightLimited?[
      ...TacticalEngine.opticalSilhouetteContacts(s,viewerTeam,{
        alreadyVisible:unit=>TacticalEngine.teamCanIdentifyUnit(s,viewerTeam,unit)
      }),
      ...(s.units||[]).filter(u=>visibility.aimHidden.has(u.id)&&
        TacticalEngine.teamCanIdentifyUnit(s,viewerTeam,u))
    ].map(u=>TacticalEngine.opticalOutlineDescriptor(u,unitRenderZ(u,TacticalEngine.tile(s.map,u.x,u.y))))
      .filter(Boolean):[];
    const bloodTrailMarkers=TacticalEngine.bloodTrailMarkers(s,viewerTeam);
    const heldBoulders=heldBoulderIds(s.map);
    const craterFloor=new Set((s.map.volcano?.lake||[]).map(({x,y})=>`${x},${y}`));
    return{revision:s.renderRevision,phase:s.phase,round:s.round,mode:s.mode,map:{id:s.map.id,width:s.map.width,height:s.map.height,tiles,objects:mapObjectsPresentation(s,visibility)},cores:s.cores.map(core=>({...core})),presentation:{viewerOwner:teamPresentation(viewerTeam),friendlyCraterSelection:s.phase===ctx.PHASE.PLAYER&&["idle","command","inspect"].includes(s.mode),...(opticalSilhouettes.length?{opticalSilhouettes}:{}),...(bloodTrailMarkers.length?{bloodTrailMarkers}:{}),areaAimActive:world.areaAimActive===true,aimCenter:world.areaAimActive===true?world.aimCenter||null:null,deploymentPoints:points.map(point=>({id:point.id,name:point.name,owner:point.owner,capturable:point.capturable!==false,...(point.marker?{marker:point.marker}:{}),area:(point.area||[]).map(t=>({...t})),captureTiles:(point.captureTiles||[]).map(t=>({...t}))})),environment:{lightSources:presentationLightSources(s,visibility),
      ...(s.map.dungeon?.interior?{volcanicInterior:true}:{}),
      ...(s.map.volcano?.vents?{volcanicVents:s.map.volcano.vents.map(({x,y})=>({x,y}))}:{}),
      ...(s.environmentState?.climate?.volcanicAtmosphere?{volcanicAtmosphere:{...s.environmentState.climate.volcanicAtmosphere}}:{}),weather:s.environmentState?.weather||"CLEAR",fogIntensity:Number(globalThis.EnvironmentEngine?.fogAt?.(s.environmentState)?.intensity||0),weatherTurnsRemaining:s.environmentState?.weatherTurnsRemaining??null,timeOfDay:s.environmentState?.timeOfDay||"DAY",moonlight:s.environmentState?.moonlight||"PARTIAL",moonPhase:s.environmentState?.moonPhase||"FIRST_QUARTER",moonExposure:Number(EnvironmentEngine.moonExposure?.(s.environmentState)||0),wind:globalThis.EnvironmentEngine?.climateSnapshot?.(s.environmentState)?.wind||null},enemyHandCount:s.enemyCardState?.zones?.hand?.length||0,enemyDeckCount:s.enemyCardState?.zones?.deck?.length||0},units:s.units.filter(u=>u.alive&&unitVisibleToPlayer(u,visibility)).map(u=>{
      const tile=TacticalEngine.tile(s.map,u.x,u.y),vertical=globalThis.VerticalMobilityEngine?.describe?.(u,tile)||null;
      const normalMaxHp=Number(u.character.combat.hp||u.hp||1),shownHp=u.hallucination?Math.max(1,Number(u.perceivedHp||normalMaxHp)):u.hp,shownMaxHp=u.hallucination?Math.max(1,Number(u.perceivedMaxHp||normalMaxHp)):normalMaxHp;
      const friendlyCrater=u.team===viewerTeam&&!u.hallucination&&u.participatesInTurn!==false&&
        !u.shieldRidingOn&&!u.carriedByUnitId&&vertical?.mode!=="FLYING"&&
        (craterFloor.has(`${u.x},${u.y}`)||s.map.volcano&&isDeepVolcanicLava(tile));
      const craterPickZ=friendlyCrater?Math.max(unitRenderZ(u,tile),
        Number(tile?.elevation||0)+Number(tile?.lavaDepth||0)):null;
      return{id:u.id,x:u.x,y:u.y,...(craterPickZ!==null?{craterPickZ}:{}),footprint:globalThis.TacticalEngine?.footprintOf?.(u)||{width:1,height:1},z:Number(u.z??(TacticalEngine.elevation(tile)||0)),renderZ:unitRenderZ(u,tile),verticalMode:vertical?.mode||null,...(vertical?.aquaticStranded?{aquaticStranded:true}:{}),verticalLayer:vertical?.layer||null,immersionDepth:Number(vertical?.immersionDepth||0),verticalSurfaceZ:Number(vertical?.surfaceZ??tile?.elevation??0),
      shieldMobilityMode:u.shieldMobilityMode||globalThis.ColinShieldMobilityEngine?.modeAt?.(u,tile)||null,
      shieldPassengerId:u.shieldPassengerId||null,shieldRidingOn:u.shieldRidingOn||null,collisionHeight:Number(u.character?.collision?.height||0),facing:TacticalEngine.ensureFacing(u),team:teamPresentation(u.team),faction:u.faction||null,monsterId:u.monsterId||null,name:u.character.name,characterId:u.character.id||null,visualId:u.character.visualId||null,
        ...(u.boss?{boss:BossEncounter.snapshot(u)}:{}),effects:(u.effects||[]).map(e=>({id:e.id||null,type:e.type||null,name:e.name||null,classification:e.classification||null,remaining:e.remaining??null})),
        ...(heldBoulders.has(String(u.id))?{heldObjectType:"BOULDER"}:{}),
        waterInteractionState:u.waterInteraction?.state||null,
        waterBreathing:globalThis.WaterInteractionEngine?.activeWaterRules?.(u)?.breathing===true,
        hp:shownHp,maxHp:shownMaxHp,mana:(UnitRuntimeEngine.syncMana(u),u.mana),maxMana:u.maxMana,resources:UnitRuntimeEngine.resourceSnapshot(u),
        materials:u.team===viewerTeam?(globalThis.ResourceEngine?.materialSnapshot?.(u)||{}):{},selected:!u.hallucination&&u===s.selected,finished:!!u.acted,moved:!!u.moved,acted:!!u.acted,stealthed:!!globalThis.EffectEngine?.isStealthed?.(u),friendlyToViewer:u.team===viewerTeam};
    })};
  }
  return Object.freeze({battleSnapshot,unitPresentation,combatPreview,tileAnnotation});
}
globalThis.BattlePresentationController=Object.freeze({create});
})();
