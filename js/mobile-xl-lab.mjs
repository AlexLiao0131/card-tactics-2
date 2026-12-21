// V13D: test-only driver of the existing index.html. No second Runtime or renderer.
import {BASE, CRASH, readJSON, readSample} from './mobile-xl-soak.mjs';
export const SEED=20261221, STEPS=30;
export const WEATHER=['CLEAR','HEAVY_RAIN','THUNDERSTORM','CLEAR','FOG','SNOW'];
export const CARDS=['livia_card','safiya_card','ophi_eagle_card','demon_imp_card','demon_warrior_card','imperial_swordsman_card','elf_ranger_card','church_saint_card'];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const active=(w,id)=>!!w.document.getElementById(id)?.classList.contains('active');
export const xl=m=>m?.width===32&&m?.height===22&&m?.tiles?.length===704;
function assert(ok,message){if(!ok)throw Error(message)}
export function bootFacts(w){const d=w.document;return {runtime:!!w.CardTacticsRuntime, babylon:!!w.BABYLON,mapGenerator:!!w.MapGenerator,presentation:!!w.CardTacticsPresentation,pvpInput:!!w.CardTacticsPvpInput,title:active(w,'titleScreen'),battle:active(w,'battleScreen'),renderer:!!w.CardTacticsRenderer,bootStatus:active(w,'bootScreen')?String(d.getElementById('bootStatus')?.textContent||'').slice(0,180):null}}
export async function waitUntil(probe,{timeout=120000,interval=100,now=()=>performance.now(),sleep=delay,signal,label='等待'}={}){
 const start=now();for(;;){if(signal?.aborted)throw Error('已停止');const v=probe();if(v)return v;if(now()-start>=timeout)throw Error(`${label}逾時 (${timeout} ms)`);await sleep(interval)}
}
export function getRelease(w){return readJSON(w.localStorage,CRASH)?.release??null}
export function assertRelease(w,expected){assert(/^[a-f0-9]{40}$/.test(expected),'需提供已核對的 40 位正式 SHA');assert(w.CardTacticsDiagnostics?.isEnabled?.(),'請開啟正式診斷後重新載入');assert(getRelease(w)===expected,`正式診斷 release 不符（預期 ${expected}；實際 ${getRelease(w)??'無 release，請用已核對的 Pages 或本機驗收伺服器'}）`)}
export function readyTitle(w){const f=bootFacts(w);if(f.bootStatus?.includes('啟動失敗'))throw Error(f.bootStatus);return f.runtime&&f.babylon&&f.mapGenerator&&f.presentation&&f.pvpInput&&f.title&&typeof w.document.getElementById('endTurn')?.onclick==='function'}
export async function waitDraw(w,{expected,revision,mapId,previousDraw=null,options={},settle=true}){
 let last=null;
 try{return await waitUntil(()=>{
  assertRelease(w,expected);const r=w.CardTacticsRenderer,s=readSample(w);if(s?.contextLost===true)throw Error('WebGL context lost');
  if(active(w,'bootScreen')&&String(w.document.getElementById('bootStatus')?.textContent||'').includes('啟動失敗'))throw Error(w.document.getElementById('bootStatus').textContent);
  last=s;if(!r||!s||!xl(r.lastState?.map)||r.lastState.map.id!==mapId||!Number.isFinite(s.revision)||s.revision<revision||!Number.isFinite(s.lastDraw)||!(s.lastDraw>(previousDraw??-Infinity)))return false;
  if(s.contextLost!==false||![1,2].includes(s.webglVersion)||!(s.renderWidth>0&&s.renderHeight>0))return false;
  if(settle&&(s.queued!==0||s.loading!==0||s.waitingAttaches!==0||s.warmingPending===true))return false;
  return s;
 },{...options,label:'XL 正式繪製／模型隊列'})}catch(e){throw Error(`${e.message}｜${JSON.stringify({revision: last?.revision??null,tiles:last?.tiles??null,queued:last?.queued??null,loading:last?.loading??null,waitingAttaches:last?.waitingAttaches??null,lastDraw:last?.lastDraw??null,boot:bootFacts(w)})}`)}
}
export async function bootLab(w,{expected=BASE,options={},onStage=()=>{}}={}){
 onStage('WAIT_TITLE');await waitUntil(()=>readyTitle(w),{...options,label:'正式主程式（含戰場事件監聽）'});assertRelease(w,expected);
 assert(!w.CardTacticsRenderer,'新 Lab 必須從未建立 Renderer 的正式標題頁啟動');
 const d=w.document,rt=w.CardTacticsRuntime;assert(typeof rt.resetBattle==='function'&&typeof rt.debug?.advanceEnvironmentTurns==='function','正式 Runtime 缺少 Lab 接口');
 // Same setup/entry as official testindex.generateTestMap/showBattle, but no nested iframe,
 // no circular wait for the lazily-created renderer, and no preliminary MEDIUM renderer.
 onStage('RESET_XL');d.body.classList.add('card-tactics-test-mode');d.body.dataset.battleMode='LAB';
 w.CardTacticsBattleSetup={stageId:'versus_core_battle',mapSize:'XLARGE',seed:SEED,hydrologyTest:true,springMode:'RANDOM'};
 rt.resetBattle();assert(xl(rt.getBattleMap()),'Runtime 未生成 XL 704 格');assert(Number(rt.getStage()?.generatedBattlefield?.seed)===SEED,'正式 generatedBattlefield Seed 不符');
 assert(rt.debug.state().environmentSteps===0,'重建後環境步不為零');assert(rt.debug.setWeather('CLEAR',5,{applyPulse:false}),'晴天初始化失敗');assert(rt.debug.setWind('CALM',0),'風況初始化失敗');
 const snap=rt.getBattleSnapshot();assert(xl(snap.map)&&Number.isFinite(snap.revision)&&snap.map.id!=null,'XL snapshot 不完整');
 let lost=false;const markLoss=()=>{lost=true};d.addEventListener('webglcontextlost',markLoss,true);
 try{onStage('ENTER_BATTLE');d.querySelectorAll('.game-screen').forEach(n=>n.classList.toggle('active',n.id==='battleScreen'));
 w.dispatchEvent(new w.CustomEvent('cardtactics:battle-screen-enter'));w.dispatchEvent(new w.CustomEvent('cardtactics:battle-render'));
 onStage('WAIT_FIRST_DRAW');const s=await waitDraw(w,{expected,revision:snap.revision,mapId:snap.map.id,options});
 assert(!lost,'啟動期間曾出現 WebGL context loss');onStage('READY');return {mapId:snap.map.id,seed:SEED,revision:s.revision,firstDraw:s.lastDraw,environmentSteps:rt.debug.state().environmentSteps};
 }finally{d.removeEventListener('webglcontextlost',markLoss,true)}
}
// Read the canonical live unit by the ID exposed by debug.state(); unlike the
// presentation snapshot this covers invisible units too. Never mutate that unit.
export function resolveSpawnCard(w,id){
 const db=w.CardDatabase,card=db?.get?.(id),isCharacter=!!db?.isCharacter?.(card);
 const evidence={cardId:id,found:!!card,isCharacter,characterId:card?.characterId??null,loadoutId:card?.loadoutId??null,resolved:false,footprint:null};
 let character=null;try{if(isCharacter&&evidence.characterId)character=w.UnitRuntimeEngine?.resolveCharacter?.(card.characterId,card.loadoutId)??null}catch(e){return {evidence:{...evidence,resolutionError:String(e?.message??e).slice(0,160)},character:null}}
 evidence.resolved=!!character;
 if(character)evidence.footprint=w.TacticalEngine?.footprintOf?.({character,characterId:card.characterId})??null;
 return {evidence,character};
}
// Stable reorder of the original multiset, based on the actual formal resolver.
// Never hard-code a card's footprint, change spawn counts or change the weather.
const validFootprint=f=>Number.isInteger(f?.width)&&Number.isInteger(f?.height)&&f.width>=1&&f.height>=1&&f.width<=4&&f.height<=4;
export function buildSpawnSchedule(w){
 const resolved=new Map();
 for(const id of CARDS){const {evidence,character}=resolveSpawnCard(w,id);
  if(!character||!validFootprint(evidence.footprint))throw Error(`生成排程解析失敗 ${id}｜${JSON.stringify(evidence)}`);
  resolved.set(id,evidence);
 }
 return Array.from({length:24},(_,i)=>{
  const cardId=CARDS[i%CARDS.length],e=resolved.get(cardId),{width,height}=e.footprint;
  return {cardId,originalOrdinal:i+1,characterId:e.characterId,loadoutId:e.loadoutId,footprint:{width,height},area:width*height};
 }).sort((a,b)=>b.area-a.area||a.originalOrdinal-b.originalOrdinal).map((entry,i)=>({...entry,ordinal:i+1,step:Math.floor(i/2)+1}));
}
export function canonicalSpawnRoster(w){
 const rt=w.CardTacticsRuntime,te=w.TacticalEngine,ur=w.UnitRuntimeEngine;
 assert(typeof te?.occupiedCells==='function'&&typeof te?.occupantAt==='function'&&typeof te?.footprintOf==='function'&&typeof te?.tile==='function'&&typeof ur?.getLiveUnit==='function','正式 footprint／live roster 接口缺失');
 const entries=rt.debug.state().units,units=[],missing=[];assert(Array.isArray(entries),'debug 存活角色清單缺失');
 for(const a of entries){const u=ur.getLiveUnit(a.id);if(!u||u.alive!==true||u.x!==a.x||u.y!==a.y){missing.push({id:a.id,x:a.x,y:a.y,found:!!u,alive:u?.alive??null,liveX:u?.x??null,liveY:u?.y??null});continue}units.push(u)}
 return {units,missing};
}
export function spawnWithFootprint(w,id,{step,ordinal,scheduled=null,onEvent=()=>{},check=()=>{}}={}){
 const rt=w.CardTacticsRuntime,te=w.TacticalEngine,identity={step,ordinal,cardId:id};
 const {evidence,character}=resolveSpawnCard(w,id);
 const emit=(kind,detail)=>onEvent(kind,{...identity,...detail},true);
 const fail=(reason,detail={})=>{emit('LAB_SPAWN_FAILED',{reason,...detail});throw Error(`生成失敗 ${id}｜${reason}｜${JSON.stringify(detail)}`)};
 if(!character||!validFootprint(evidence.footprint))fail('CARD_RESOLUTION_FAILED',{card:evidence});
 if(scheduled&&(scheduled.cardId!==id||scheduled.ordinal!==ordinal||scheduled.step!==step||scheduled.characterId!==evidence.characterId||scheduled.loadoutId!==evidence.loadoutId||scheduled.footprint.width!==evidence.footprint.width||scheduled.footprint.height!==evidence.footprint.height))fail('SPAWN_SCHEDULE_RESOLUTION_CHANGED',{scheduled,card:evidence});
 const roster=()=>canonicalSpawnRoster(w);
 const first=roster();if(first.missing.length)fail('LIVE_ROSTER_MISMATCH',{card:evidence,missing:first.missing});
 const map=rt.getBattleMap(),proposal={character,characterId:evidence.characterId,alive:true,team:first.units.find(u=>u.team==='P'||u.team==='PLAYER')?.team??'P'};
 assert(typeof te.canOccupyTerrain==='function'&&typeof te.isBlockedByObject==='function'&&typeof te.canOccupyFootprint==='function'&&!!w.TERRAINS,'正式地形／物件站立接口缺失');
 // Retain the original dry threshold and inner-PLAIN preference. Expand only
 // test candidate selection, never gameplay. All tiers obey identical safety gates.
 const inner=t=>t.x>=2&&t.x<=map.width-3&&t.y>=2&&t.y<=map.height-3;
 const dry=t=>!!t&&Number.isFinite(Number(t.waterDepth??0))&&Number(t.waterDepth??0)<.1&&t.terrain!=='WATER'&&!(Number(t.lavaDepth??0)>0);
 const tiers=['INNER_PLAIN','INNER_OTHER_DRY','OUTER_PLAIN','OUTER_OTHER_DRY'];
 const blocker=(u,c)=>({x:c.x,y:c.y,unitId:u.id,anchorX:u.x,anchorY:u.y,footprint:te.footprintOf(u)});
 const inspect=(t,units)=>{const actor={...proposal,x:t.x,y:t.y};const cells=te.occupiedCells(actor,actor),tiles=cells.map(c=>te.tile(map,c.x,c.y));
  const dryOK=tiles.every(dry),terrainOK=tiles.every(tile=>!!tile&&w.TERRAINS[tile.terrain]?.passable===true&&te.canOccupyTerrain(actor,tile)),objects=cells.filter(c=>te.isBlockedByObject(map,c.x,c.y,actor));
  const blockers=cells.flatMap(c=>{const u=te.occupantAt(units,c.x,c.y);return u?[blocker(u,c)]:[]});
  const canonicalOK=dryOK&&terrainOK&&!objects.length&&!blockers.length&&te.canOccupyFootprint(map,units,actor,t.x,t.y,{from:actor,ignoreElevation:true});
  const tier=(tiles.every(tile=>tile&&inner(tile))?0:2)+(tiles.every(tile=>tile?.terrain==='PLAIN')?0:1);
  return {cells,dryOK,terrainOK,objects,blockers,canonicalOK,tier:tiers[tier],rank:tier};};
 const anchors=map.tiles.filter(t=>Number.isInteger(t.x)&&Number.isInteger(t.y)).sort((a,b)=>a.y-b.y||a.x-b.x);
 const candidates=[],filtered={dry:0,terrain:0,objects:0,occupied:0,canonical:0},examples={},tierCounts=Object.fromEntries(tiers.map(k=>[k,0]));
 for(const t of anchors){const q=inspect(t,first.units);const reason=!q.dryOK?'dry':!q.terrainOK?'terrain':q.objects.length?'objects':q.blockers.length?'occupied':!q.canonicalOK?'canonical':null;
  if(reason){filtered[reason]++;(examples[reason]??=[]);if(examples[reason].length<3)examples[reason].push({x:t.x,y:t.y,terrain:t.terrain,...q});}
  else{tierCounts[q.tier]++;candidates.push({t,rank:q.rank})}}
 candidates.sort((a,b)=>a.rank-b.rank||a.t.y-b.t.y||a.t.x-b.t.x);
 emit('LAB_SPAWN_PLAN',{scheduled,card:evidence,liveUnits:first.units.length,eligibleAnchors:anchors.length,candidates:candidates.length,filtered,tierCounts,examples,order:'tier,y,x',tiers});
 let rejected=0,skipped=0;
 for(const {t} of candidates){check();const current=roster();if(current.missing.length)fail('LIVE_ROSTER_MISMATCH',{card:evidence,missing:current.missing,rejected,skipped});
  const q=inspect(t,current.units);if(!q.canonicalOK){skipped++;emit('LAB_SPAWN_CANDIDATE_SKIPPED',{x:t.x,y:t.y,terrain:t.terrain,...q});continue}
  const preSpawnCells=q.cells.map(c=>{const tile=te.tile(map,c.x,c.y);return {...c,terrain:tile.terrain,waterDepth:Number(tile.waterDepth??0),lavaDepth:Number(tile.lavaDepth??0)}});
  let accepted;try{accepted=rt.debug.spawnCharacterCard(id,'PLAYER',t.x,t.y)}catch(e){fail('API_THROW_NO_RETRY',{x:t.x,y:t.y,card:evidence,message:String(e?.message??e).slice(0,160)})}
  if(accepted===true){emit('LAB_DEBUG_SPAWN',{x:t.x,y:t.y,terrain:t.terrain,tier:q.tier,cells:q.cells,preSpawnCells,canonicalOK:q.canonicalOK,rejected,skipped});return {x:t.x,y:t.y,tier:q.tier,rejected,skipped}}
  if(accepted!==false)fail('UNEXPECTED_API_RESULT_NO_RETRY',{x:t.x,y:t.y,card:evidence,returnType:typeof accepted});
  rejected++;const after=roster();const post=inspect(t,after.units);emit('LAB_DEBUG_SPAWN_REJECTED',{x:t.x,y:t.y,terrain:t.terrain,reason:post.blockers.length?'OCCUPIED_AFTER_REJECTION':'API_FALSE_NO_OBSERVED_BLOCKER',...post,missing:after.missing});
  if(after.missing.length)fail('LIVE_ROSTER_MISMATCH_AFTER_REJECTION',{card:evidence,missing:after.missing,rejected,skipped});
  const beforeIds=new Set(current.units.map(u=>u.id));if(after.units.some(u=>!beforeIds.has(u.id)))fail('API_FALSE_BUT_ROSTER_CHANGED_NO_RETRY',{card:evidence,x:t.x,y:t.y,rejected,skipped});
 }
 fail('NO_ACCEPTED_CELL',{card:evidence,eligibleAnchors:anchors.length,candidates:candidates.length,filtered,tierCounts,examples,rejected,skipped});
}
export async function runLab(w,ready,{expected=BASE,options={},onStep=()=>{},onEvent=()=>{},take=()=>{}}={}){
 const rt=w.CardTacticsRuntime,doc=w.document;let spawned=0,previews=0,completed=0;const initialRound=rt.debug.state().round;
 assertRelease(w,expected);assert(ready?.seed===SEED&&rt.debug.state().environmentSteps===0,'請重新載入固定 Seed Lab');
 // Each spawn resolves its card and loadout and records failure evidence.
 const check=()=>{assert(!options.signal?.aborted,'已停止');assert(xl(rt.getBattleMap())&&rt.getBattleMap().id===ready.mapId,'Lab 地圖已變更');assert(Number(rt.getStage()?.generatedBattlefield?.seed)===SEED,'Lab Seed 已變更');assertRelease(w,expected);assert(rt.debug.state().round===initialRound,'環境壓測期間正式戰鬥回合變更')};
 const pause=ms=>(options.sleep??delay)(ms);
 async function preview(step){
  if(rt.getPhase()!=='CARD_PHASE'){onEvent('LAB_PREVIEW_SKIPPED',{step,reason:'非卡牌階段'});return}
  const button=doc.querySelector('#cardPhasePanel button[data-card="livia_card"]:not([disabled])')??doc.querySelector('#cardPhasePanel button[data-card="fog_card"]:not([disabled])')??doc.querySelector('#cardPhasePanel button[data-card]:not([disabled])');
  if(!button){onEvent('LAB_PREVIEW_SKIPPED',{step,reason:'無可用手牌'});return}
  const cardId=button.dataset.card;button.click();try{await waitUntil(()=>doc.getElementById('cancelCardPreview'),{...options,timeout:3000,label:'預覽開啟'})}catch(e){if(options.signal?.aborted)throw e;onEvent('LAB_PREVIEW_SKIPPED',{step,reason:'預覽未開啟'});return}
  take();await pause(1000);check();doc.getElementById('cancelCardPreview')?.click();
  await waitUntil(()=>!doc.querySelector('#cardPhasePanel .card-preview'),{...options,timeout:3000,label:'預覽關閉'});previews++;onEvent('LAB_PREVIEW_OPEN_CLOSE',{step,cardId})
 }
 let schedule;
 function spawn(step){const scheduled=schedule[spawned];assert(scheduled?.step===step,'生成排程步數不符');spawnWithFootprint(w,scheduled.cardId,{step,ordinal:spawned+1,scheduled,onEvent,check});spawned++}
 // Explicit test-only hand setup, before keeping the opening hand. A weather
 // card remains legal even if all character deployment tiles become blocked.
 // This prevents the official auto-end controller from starting an AI turn.
 check();assert(rt.getPhase()==='CARD_PHASE','Lab 必須由卡牌階段開始');
 try{schedule=buildSpawnSchedule(w)}catch(e){onEvent('LAB_SPAWN_SCHEDULE_FAILED',{reason:String(e.message)},true);throw e}
 onEvent('LAB_SPAWN_SCHEDULE',{order:'area-desc,original-ordinal-asc',entries:schedule,largeFootprints:schedule.filter(x=>x.area>1).length,largeBeforeRain:schedule.filter(x=>x.area>1&&x.step<=5).length},true);
 let previousDraw=readSample(w)?.lastDraw;
 for(const id of ['fog_card','livia_card']){assert(w.CardDatabase.get(id),`測試卡不存在 ${id}`);assert(rt.debug.giveCard(id,'PLAYER'),`測試手牌加入失敗 ${id}`);onEvent('LAB_DEBUG_GIVE_CARD',{step:0,cardId:id})}
 assert(rt.canPlayCard('fog_card'),'正式霧卡不可用，不能安全結束起手換牌');
 let snap=rt.getBattleSnapshot();await waitDraw(w,{expected,revision:snap.revision,mapId:ready.mapId,previousDraw,options});check();
 const keep=doc.getElementById('keepOpeningHand');if(keep&&!keep.disabled){keep.click();await waitUntil(()=>!doc.getElementById('keepOpeningHand'),{...options,timeout:5000,label:'保留起手牌'});check();onEvent('LAB_KEEP_OPENING_HAND',{step:0})}
 assert(rt.getPhase()==='CARD_PHASE','起手牌後離開卡牌階段');
 for(let step=1;step<=STEPS;step++){
  check();onStep(step);const previousDraw=readSample(w)?.lastDraw;assert(Number.isFinite(previousDraw),'步進前沒有完成繪製');
  if((step-1)%5===0)assert(rt.debug.setWeather(WEATHER[(step-1)/5],5,{applyPulse:false}),'天氣設定失敗');
  if(step<=12){spawn(step);spawn(step)}
  const before=rt.debug.state().environmentSteps;assert(before===step-1,'環境步順序不符');assert(rt.debug.advanceEnvironmentTurns(1),'正式環境步失敗');assert(rt.debug.state().environmentSteps===step,'正式環境步未精確增加一次');
  const snap=rt.getBattleSnapshot();assert(snap.map.id===ready.mapId&&Number.isFinite(snap.revision),'環境步 snapshot 不符');
  const after=await waitDraw(w,{expected,revision:snap.revision,mapId:ready.mapId,previousDraw,options});
  check();await preview(step);check();take();completed++;onEvent('LAB_STEP_COMPLETE',{step,environmentSteps:rt.debug.state().environmentSteps,gameRound:rt.debug.state().round,revision:after.revision,lastDraw:after.lastDraw,spawned,previews},true);await pause(1000);check()
 }
 assert(completed===STEPS&&spawned===24&&previews===STEPS,'Lab 驗收門檻未達：環境步 '+completed+'／30、生成 '+spawned+'／24、預覽 '+previews+'／30');
 return {completed,debugSpawned:spawned,observedPreviewOpenClose:previews,environmentSteps:rt.debug.state().environmentSteps,gameRound:rt.debug.state().round,scope:'official environment debug steps, not complete battle rounds'};
}
