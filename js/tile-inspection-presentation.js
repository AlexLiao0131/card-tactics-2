import {isDeepVolcanicLava} from "./map-database.js";
import {TerrainMaterial} from "./terrain-database.js";
export const TileInspectionPresentation=(()=>{
  const ENV={NONE:"一般",GRASS:"草木",WATER:"水",STONE:"石質"},WEATHER={CLEAR:"晴朗",FOG:"迷霧",RAIN:"雨",HEAVY_RAIN:"豪大雨",THUNDERSTORM:"雷雨",TYPHOON:"颱風",SNOW:"降雪",BLIZZARD:"暴風雪",SCORCHING_SUN:"烈日"};
  const EFFECT={TRAP:"捕熊陷阱",TORNADO:"龍捲風",BURNING:"燃燒",BOILING:"沸騰",STEAM:"蒸氣",SULFUR_GAS:"硫霧",SMOKE:"黑煙",FRAGMENTS:"岩石破片",FIRE_TORNADO:"火龍捲",ELECTRIFIED:"帶電",SNOW:"積雪",ICE:"結冰",CURRENT:"急流"};
  const fmt=n=>Math.round(Number(n||0)*100)/100;
  const windName=wind=>{const x=Math.sign(Number(wind?.x||0)),y=Math.sign(Number(wind?.y||0));return x===0&&y<0?"北":x>0&&y<0?"東北":x>0&&y===0?"東":x>0&&y>0?"東南":x===0&&y>0?"南":x<0&&y>0?"西南":x<0&&y===0?"西":x<0&&y<0?"西北":"無風";};
  const turns=v=>v==null?"":` ${Math.max(0,Number(v||0))}T`;
  function climateLabels(environmentState){
    if(!environmentState)return["晴朗"];
    const climate=EnvironmentEngine.climateSnapshot?.(environmentState);
    if(!climate)return[WEATHER[environmentState.weather]||environmentState.weather||"晴朗"];
    if(climate.legacyWeather==="TYPHOON")return[`颱風${turns(climate.precipitation?.turnsRemaining)}`];
    const out=[],p=climate.precipitation||{};
    if(p.type==="RAIN")out.push(`雨${turns(p.turnsRemaining)}`);
    else if(p.type==="HEAVY_RAIN")out.push(`豪大雨${turns(p.turnsRemaining)}`);
    else if(p.type==="SNOW")out.push(`${EnvironmentEngine.isBlizzard?.(environmentState)?"暴風雪":"降雪"}${turns(p.turnsRemaining)}`);
    if(Number(climate.fog?.intensity||0)>0)out.push(`霧${turns(climate.fog.turnsRemaining)}`);
    if(Number(climate.thunder?.intensity||0)>0)out.push(`雷暴${turns(climate.thunder.turnsRemaining)}`);
    if(!out.length)out.push("晴朗");
    return out;
  }
  function create({map,environmentState,tile}){
    if(!map||!tile)return null;
    const terrain=TERRAINS[tile.terrain]||{},material=EnvironmentEngine.environmentAt(map,tile.x,tile.y),effects=environmentState?EnvironmentEngine.effectAt(environmentState,tile.x,tile.y):[],depth=HydrologyEngine.waterDepth(tile),surface=HydrologyEngine.waterSurfaceZ(tile),moisture=HydrologyEngine.soilMoisture?.(tile)||0,snow=Number(tile.snowDepth||0),ice=Number(tile.iceThickness||0),flow=Number(tile.flowSpeed||0),ground=Number(tile.elevation||0),move=terrain.passable===false?"×":terrain.moveCost??"-",eva=`${Number(terrain.evasion||0)>=0?"+":""}${Number(terrain.evasion||0)}`;
    const objects=window.EnvironmentObjectEngine?.activeObjectsAt?.(map,tile.x,tile.y)||(map.objects||[]).filter(o=>!o.destroyed&&o.x===tile.x&&o.y===tile.y);
    const rootStrength=Number(window.EnvironmentObjectEngine?.rootStrengthAt?.(map,tile)||0),slope=Number(tile.slopeStability??window.EnvironmentResolver?.stability?.(environmentState,tile,map)??0);
    const title=depth>0?`${terrain.name||tile.terrain}｜地面 H${fmt(ground)}｜水面 H${fmt(surface)}`:`${terrain.name||tile.terrain}｜H${fmt(ground)}`,meta=depth>0?`水深 ${fmt(depth)}｜MOVE ${move}｜EVA ${eva}`:`MOVE ${move}｜EVA ${eva}`,summary={title,meta,status:effects.map(e=>EFFECT[e.type]||e.type).join("・")};
    const labels=climateLabels(environmentState),climate=environmentState?EnvironmentEngine.climateSnapshot?.(environmentState):null;
    const details=[`地圖格 (${tile.x},${tile.y})`,`地形：${terrain.name||tile.terrain}｜地面 H${fmt(ground)}`,`地表材質：${({SOIL:"土壤",SAND:"砂質",ROCK:"岩石"})[TerrainMaterial.of(tile)]||"其他"}｜環境：${ENV[material]||material}｜氣候：${labels.join("＋")}`];
    if(effects.some(e=>e.type==="TRAP"))details.push("敵方接觸地表時觸發一次；友軍不觸發。");
    if(effects.some(e=>e.type==="SULFUR_GAS"))details.push("硫霧：可穿越，遮蔽直接鎖定；回合結束仍留在霧裡才會中毒。");
    if(tile.coveredPassage)details.push("穿山道：岩頂遮擋外界視線與高空攻擊，只能沿通道往兩端洞口通行。");
    if(tile.passageMouth)details.push("穿山道洞口：走進洞才可看見內部。站在洞口沒有岩頂保護。");
    if(tile.surfaceDisruption?.lavaCrossing)details.push("溢流路段：噴發可能封路；凝固後仍依高低差判斷通行。");
    if(tile.surfaceDisruption?.rockCatchment)details.push("山崩堆積區：落石夠厚會阻擋地面移動。");
    if((map.volcano?.routes??map.volcano?.passages)?.some(p=>p.rockShoulder?.x===tile.x&&p.rockShoulder?.y===tile.y))
      details.push("易崩岩肩：爆炸或重擊可能令岩石滑向下方道路。");
    const bed=TerrainMaterial.bedComposition(tile);
    if(bed){const names={ROCK:"岩床",GRAVEL:"礫石",SILT:"淤泥",SOIL:"土壤",SAND:"砂質"};details.push(`底質：${Object.entries(bed).map(([k,v])=>`${names[k]||k} ${fmt(v*100)}%`).join("、")}｜每環境步滲透上限 ${Number(HydrologyEngine.infiltrationRate(tile)).toFixed(4)}`);}
    const wind=climate?.wind||environmentState?.wind;if(wind)details.push(`風向：${windName(wind)}｜風力 ${fmt(wind.strength)}`);
    if(climate?.temperature!=null)details.push(`基準氣溫：${fmt(climate.temperature)}°C`);
    if(depth>0)details.push(`水深：${fmt(depth)}｜水面 H${fmt(surface)}｜Surface Water ${fmt(depth)}`);
    if(HydrologyEngine.hasSoil?.(tile))details.push(`土壤含水：${fmt(moisture)}/${fmt(HydrologyEngine.soilCapacity(tile))}｜坡面穩定 ${fmt(slope)}。`);
    if(tile.terrain==="SAND")details.push(`沙地含水：${fmt(moisture)}/${fmt(HydrologyEngine.soilCapacity?.(tile)||1)}｜高滲透、低黏著，較容易被侵蝕。`);
    if(rootStrength>0||tile.terrain==="FOREST")details.push(`水土保持：根系 ${fmt(rootStrength)}｜坡面穩定 ${fmt(slope)}。`);
    if(snow>0)details.push(`積雪深度：${fmt(snow)}｜深雪會增加移動成本。`);
    if(ice>0)details.push(`冰厚：${fmt(ice)}｜重量越大需要越厚冰面；踩裂後重新進入水域判定。`);
    if(tile.river)details.push(`河流：流速 ${fmt(flow)}｜流量 ${fmt(tile.discharge||0)}${tile.ford?"｜此格為淺灘／渡口":""}`);
    if(objects.length)details.push(`物件：${objects.map(o=>`${o.name||o.type||o.id}${o.destructible?`｜耐久 ${Math.round(Number(o.durability??o.maxDurability??0))}/${Math.round(Number(o.maxDurability??o.durability??0))}`:""}`).join("、")}`);
    if(objects.some(o=>o.type==="BUSH"&&o.visualStyle==="VOLCANIC_SCRUB"))
      details.push("奧菲：靠近活灌木可收取森靈之魂。");
    details.push(`效果：${effects.length?effects.map(e=>`${EFFECT[e.type]||e.type}${e.duration==null?"":` ${e.duration}回合`}${e.type==="BOILING"?`｜Heat ${e.heat||1}`:e.type==="SMOKE"?`｜濃度 ${fmt(e.intensity||0)}`:""}`).join("、"):"無"}`);
    if(Number(tile.lavaDepth)>0)details.push(`流動熔岩：厚度 ${fmt(tile.lavaDepth)}｜${isDeepVolcanicLava(tile)?"地面禁止通行":"接觸造成火焰傷害"}；凝固後抬高地表。`);
    else if(tile.basalt&&globalThis.TerrainMaterial?.isRock(tile))details.push("玄武岩地表。");
    if(effects.some(e=>e.type==="SMOKE"&&e.source==="VOLCANIC_ASH"))details.push("火山灰：沿風向漂移；降水可降低濃度，濃灰遮斷視線。");
    else if(effects.some(e=>e.type==="SMOKE"))details.push("黑煙：由燃燒產生，會沿風向漂移並逐步消散；濃煙會遮斷視線。");
    if(material==="WATER")details.push("互動：水體可導電；高熱先沸騰再蒸發；低溫可結冰。河道在豪雨／雷雨／颱風時會增強流速並可能沖走單位。");
    else if(material==="GRASS")details.push(EnvironmentEngine.isRain(environmentState)?"互動：雨勢抑制草木持續燃燒；樹木與灌木提供根系固土。":"互動：草木可被火焰點燃；樹木與灌木提供根系固土，燒毀後坡面穩定會下降。");
    else if(material==="STONE")details.push("互動：爆炸可與石質物件／破片作用；高山積雪受到爆炸／衝擊可觸發雪崩。");
    if(tile.terrain==="MUD")details.push("互動：泥濘提高一般移動成本；泥地本身不是水體導體。");
    if(tile.terrain==="SAND")details.push("互動：沙地移動較慢、保水量低、乾燥較快；土石流侵蝕係數較高。");
    return{summary,details:details.join("\n")};
  }
  return Object.freeze({create,climateLabels});
})();
globalThis.TileInspectionPresentation=TileInspectionPresentation;
