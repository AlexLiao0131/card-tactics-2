(()=>{
"use strict";

// Existing developer diagnostics owns both the live timeline and the last-session
// recovery record. This is observational only: it never mutates Battle/Grid State.
const MAX=320,SAVED_MAX=200,ROUND_MAX=36,ANNOTATION_MAX=3,STORE_KEY="ct:diagnostics:session:v1",INCIDENT_KEY="ct:diagnostics:incident:v1",PREF_KEY="ct:diagnostics";
const CRASH_NOW="ct:diagnostics:crash-window:v1",CRASH_PRIOR="ct:diagnostics:crash-incident:v1",CRASH_STEPS=16,CRASH_RESOURCE_SAMPLES=5;
const durableMetrics=["renderSync.totalCommit","renderSync.presentationFrameSync","renderSync.terrain","renderSync.water","renderSync.mapObjects","renderSync.units","frame.cpuElapsed","scene.renderElapsed"];
const CRASH_SIGNALS=new Set(["ERROR","REJECTION","BOOT_FAILURE","RENDER_FAILURE","WEBGL_CONTEXT_LOST","WEBGL_CONTEXT_RESTORED"]);
const events=[],pvpCommandRejections=[];
const PVP_REJECTION_MAX=32;
const perfCounters=Object.create(null);
const now=()=>new Date().toISOString();
const started=performance.now();
const sessionId=`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
let frames=0,lastFpsAt=started,fps=0,lastCheckpoint=null,lastClimateKey="",lastWater=null;
let lastStoredAt=0,lastSavedWaterLog=0,lastSampleAt=0,lastPhaseKey="",lastGameRound=null;
let previousSession=null,previousStatus="",recoveredIncident=null,lifecycle="ACTIVE",storageWarning="",compactSessionStorage=false;
// Compact, durable history survives the 320-event rolling window. These are
// observations of the ONE battle state, never another simulation or game state.
const roundHistory=[],perfPeaks=Object.create(null),spikeNotifiedAt=Object.create(null);
let lastEvidence=null,lastTerrainEvidence=null,lastWaterSeamWarningKey="",lastTerrainCheckKey="";
const terrainLightingHistory=[];
const tileAnnotations=[];
const hydrologyBalanceHistory=[];
// Separate bounded rings survive noisy climate and ordinary event history.
const targetingHistory=[],perceptionHistory=[],battleHistory=[];
const BATTLE_MAX=360,PRESENTATION_MAX=160;
const battlePresentationHistory=[];
let lastOnlineBattleLog=[];
function recordOnlineBattleLog(entries,context){
  if(!enabled||!Array.isArray(entries))return;
  const current=entries.map(e=>({type:shorten(e.type,20),text:shorten(e.text,500)}));
  let overlap=Math.min(lastOnlineBattleLog.length,current.length);
  while(overlap&&!lastOnlineBattleLog.slice(-overlap).every((e,i)=>e.type===current[i].type&&e.text===current[i].text))overlap--;
  for(const e of current.slice(overlap))recordBattleRecord({kind:"PVP_AUTHORIZED_LOG",...context,...e});
  lastOnlineBattleLog=current;
}
function recordBattlePresentation(records,context){
  if(!enabled||!Array.isArray(records))return;
  for(const e of records){
    if(!e||!e.unitId||!["UNIT_ANIMATION","UNIT_FLOAT_TEXT"].includes(e.type))continue;
    const p={at:now(),...context,type:e.type,sequence:e.sequence,state:e.state,kind:e.kind,unitId:e.unitId,targetId:e.targetId,skillId:e.skillId,x:e.x,y:e.y,z:e.z,renderZ:e.renderZ,targetX:e.targetX,targetY:e.targetY,value:e.value,damage:e.damage};
    if(Array.isArray(e.path)&&e.path.length)p.path={count:e.path.length,from:e.path[0],to:e.path.at(-1)};
    battlePresentationHistory.push(p);
    if(battlePresentationHistory.length>PRESENTATION_MAX)battlePresentationHistory.shift();
  }
  store();
}
function recordBattleRecord(record){
  if(!enabled||!record)return;
  battleHistory.push({at:now(),...record});
  if(battleHistory.length>BATTLE_MAX)battleHistory.shift();
  store();
}
function recordBattleLog(record){
  if(!enabled||!record)return;
  const compact={...record,text:shorten(record.text,500)};
  // Do not let repeated water/terrain log lines evict combat evidence.
  if(record.type==="BATTLE"||record.scope!=="UNCLASSIFIED"||classifyLog(record.type,record.text)==="GAME_FAILURE"||classifyLog(record.type,record.text)==="GAME_DETAIL"||classifyLog(record.type,record.text)==="GAME_FLOW")recordBattleRecord({kind:"LOG",...compact});
  gameLog(record);
}
const TARGETING_MAX=24,PERCEPTION_MAX=12;
function recordTargeting(record){
  if(!enabled||!record)return;
  targetingHistory.push({at:now(),...record});
  if(targetingHistory.length>TARGETING_MAX)targetingHistory.shift();
  store();
}
function recordPerception(record){
  if(!enabled||!record)return;
  perceptionHistory.push({at:now(),...record});
  if(perceptionHistory.length>PERCEPTION_MAX)perceptionHistory.shift();
  store();
}
// Session totals are independent of the existing 120-sample rolling averages.
// No extra render loop, GPU readback, mesh enumeration or physics simulation.
const workloadHistory=[];
let workload=newWorkload(),lastFrameWindow=null;
function newWorkload(){return {timings:{},frames:{windows:0,count:0,wallMs:0,frameCpuMs:0,sceneCpuMs:0,shadowCpuMs:0},geometry:{commits:0,surfaceBuilds:0,cliffBuilds:0,waterUpdates:0,waterBuilt:0,waterAttributes:0,waterVertices:0,waterUploadBytesEstimated:0,waterPolygonDirtyTiles:0},hydrology:{calls:0,iterations:0,changedTiles:0,elapsedMs:0}};}
function recordFrameWindow(window){
  if(!enabled||!window||window.count<=0)return;
  // Exclude a window spanning the disabled/clear boundary, not just its last frame.
  if(window.start<workloadSince)return;
  const f=workload.frames;f.windows++;f.count+=window.count;f.wallMs+=window.wallMs;
  f.frameCpuMs+=window.frameTotal;f.sceneCpuMs+=window.renderTotal;f.shadowCpuMs+=window.shadowTotal;
  lastFrameWindow={count:window.count,wallMs:numeric(window.wallMs),frameCpuMs:numeric(window.frameTotal),sceneCpuMs:numeric(window.renderTotal),shadowCpuMs:numeric(window.shadowTotal)};
}
let workloadSince=started;
function recordGeometryCommit(terrainDelta,waterUpdate){
  if(!enabled)return;
  const g=workload.geometry;g.commits++;
  for(const key of ["surfaceBuilds","cliffBuilds"])g[key]+=Math.max(0,Number(terrainDelta?.[key]||0));
  if(waterUpdate){g.waterUpdates++;g.waterBuilt+=Number(waterUpdate.built||0);g.waterAttributes+=Number(waterUpdate.attributesUpdated||0);g.waterVertices+=Number(waterUpdate.verticesUpdated||0);g.waterUploadBytesEstimated+=Number(waterUpdate.estimatedUploadBytes||0);g.waterPolygonDirtyTiles+=Number(waterUpdate.polygonDirtyTiles||0);}
}
function recordHydrologyWork(elapsed,iterations,changed){
  if(!enabled)return;
  const h=workload.hydrology;h.calls++;h.elapsedMs+=elapsed;h.iterations+=iterations;h.changedTiles+=changed;
}
function workloadSnapshot(){
  const f=workload.frames;
  return {timings:Object.fromEntries(Object.entries(workload.timings).map(([k,v])=>[k,{calls:v.calls,totalMs:numeric(v.totalMs),meanMs:numeric(v.totalMs/v.calls)}])),
    frames:{...f,frameCpuMs:numeric(f.frameCpuMs),sceneCpuMs:numeric(f.sceneCpuMs),shadowCpuMs:numeric(f.shadowCpuMs),wallMs:numeric(f.wallMs),meanFrameCpuMs:f.count?numeric(f.frameCpuMs/f.count):null},
    geometry:{...workload.geometry},hydrology:{...workload.hydrology,elapsedMs:numeric(workload.hydrology.elapsedMs)},lastFrameWindow};
}
function resetWorkload(){workload=newWorkload();workloadSince=performance.now();lastFrameWindow=null;workloadHistory.length=0;}


function readStorage(key){try{return localStorage.getItem(key);}catch(_){return null;}}
function writeStorage(key,value){try{localStorage.setItem(key,value);return true;}catch(err){storageWarning=String(err?.name||err||"Storage unavailable");return false;}}
function removeStorage(key){try{localStorage.removeItem(key);}catch(_){}}

// New installations enable a small, bounded crash recorder automatically;
// an explicit user choice of OFF continues to be respected.
let enabled=readStorage(PREF_KEY)!=="0";
let crashWindow=null,crashPrevious=null,crashIncident=null,battleRelease=null;
function setRelease(value){
  if(!/^[0-9a-f]{40}$/.test(value||""))return;
  battleRelease=value;
  if(enabled)writeCrashWindow();
}
// Portable observations, not the browser process RSS or GPU's resident bytes.
// Inspect existing metadata only: no WebGL sync, readbacks, or image decoding.
function recordReadyFloatArray(t,result){
  if(t.source!==11||!t.is2DArray)return;
  if(!t.isReady){result.pending++;return;}
  // Count only exact base-level RGBA32F arrays. Other arrays stay unknown.
  const dims=[t.width,t.height,t.depth];
  if(t.format!==5||t.type!==1||t.isCube||t.is3D||t.generateMipMaps||
    t._compression||t._uploadedCompressedFormat!=null||
    !dims.every(v=>Number.isSafeInteger(v)&&v>=1&&v<=32768)){
    result.unknown++;return;
  }
  result.bytes+=dims[0]*dims[1]*dims[2]*16;
  result.estimated++;
}
function textureFootprint(engine,arrays=null){
  const textures=engine?.getLoadedTexturesCache?.();
  if(!Array.isArray(textures))return null;
  const visited=new Set();
  let bytes=0,estimated=0,pending=0,unknown=0,compressedBytes=0,compressedCount=0;
  for(const t of textures){
    if(!t||visited.has(t))continue;
    visited.add(t);
    if(arrays)recordReadyFloatArray(t,arrays);
    const w=t.width,h=t.height;
    if(!t.isReady){pending++;continue;}
    if(![1,3,4].includes(t.source)||t.isCube||t.is3D||t.is2DArray||
      !Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>32768||h>32768){
      unknown++;continue;
    }
    if(t._uploadedCompressedFormat!=null){
      // Recognized 4×4 formats only. Other compression remains unknown.
      if(![0x8e8c,0x8e8d,0x93b0,0x93d0].includes(t._uploadedCompressedFormat)){
        unknown++;continue;
      }
      let width=w,height=h,total=0;
      for(;;){
        total+=Math.ceil(width/4)*Math.ceil(height/4)*16;
        if(!t.generateMipMaps||width+height===2)break;
        width=Math.max(1,Math.floor(width/2));height=Math.max(1,Math.floor(height/2));
      }
      bytes+=total;compressedBytes+=total;estimated++;compressedCount++;continue;
    }
    const channels=[1,1,2,0,3,4,1,2][t.format],bpc=[1,4,2][t.type];
    if(t._compression||!channels||!bpc){unknown++;continue;}
    let width=w,height=h,pixels=w*h;
    if(t.generateMipMaps)while(width>1||height>1){
      width=Math.max(1,Math.floor(width/2));height=Math.max(1,Math.floor(height/2));pixels+=width*height;
    }
    bytes+=pixels*channels*bpc;estimated++;
  }
  return {bytes,estimated,pending,unknown,compressedBytes,compressedCount};
}
function geometryFootprint(scene){
  if(!Array.isArray(scene?.geometries))return null;
  const seen=new Set();let bytes=0,estimated=0,unknown=0;
  function count(buffer,fallback){
    if(!buffer||seen.has(buffer))return;
    seen.add(buffer);
    const n=buffer.capacity>0?buffer.capacity:fallback();
    if(!Number.isFinite(n)||n<=0){unknown++;return;}
    bytes+=n;estimated++;
  }
  for(const g of scene.geometries){
    if(!g||g.isDisposed?.())continue;
    const streams=g.getVertexBuffers?.();
    if(streams)for(const key in streams){
      const v=streams[key];
      count(v?.getBuffer?.(),()=>{
        const d=v.getWrapperBuffer?.()?.getData?.();
        return d?.byteLength??(Array.isArray(d)?d.length*4:0);
      });
    }
    const i=g.getIndexBuffer?.();
    count(i,()=>{
      const d=g.getIndices?.(false,false);
      return d?.byteLength??(Array.isArray(d)?d.length*(i.is32Bits?4:2):0);
    });
  }
  return {bytes,estimated,unknown};
}
function sampleResourceFootprint(visual,includeGeometry=false){
  try{
    const arrays={bytes:0,estimated:0,pending:0,unknown:0};
    const texture2D=textureFootprint(visual?.engine,arrays);
    return {texture2DEstimate:texture2D,textureArrayRGBA32FEstimate:texture2D?arrays:null,
      geometryBufferEstimate:includeGeometry?geometryFootprint(visual?.scene):null};
  }catch(_){return null;}
}
function saveTexturePeak(footprint,at,stage){
  const t=footprint?.texture2DEstimate;
  if(t&&(!crashWindow.texture2DPeak||t.bytes>crashWindow.texture2DPeak.bytes))
    crashWindow.texture2DPeak={at,stage,...t};
  const a=footprint?.textureArrayRGBA32FEstimate;
  if(a&&(!crashWindow.textureArrayRGBA32FPeak||a.bytes>crashWindow.textureArrayRGBA32FPeak.bytes))
    crashWindow.textureArrayRGBA32FPeak={at,stage,...a};
}


function resourceBoundary(stage,detail={},persist=true){
  if(!enabled)return;
  const r=window.CardTacticsRenderer,scene=r?.scene,engine=r?.engine;
  const age=r?.lastCompletedDrawAt;
  crashWindow??={schema:1,sessionId,steps:[],signal:null};
  const entry={at:now(),stage,character:detail.character?shorten(detail.character,48):null,
    round:lastGameRound,phase:r?.lastState?.phase??null,
    drawAgeMs:Number.isFinite(age)?numeric(performance.now()-age):null,
    meshes:scene?.meshes?.length??null,materials:scene?.materials?.length??null,
    engineTextures:engine?.getLoadedTexturesCache?.()?.length??null,
    skeletons:scene?.skeletons?.length??null,
    queued:r?.units?.rosterPilot?.pending?.length??null,
    loading:r?.units?.rosterPilot?.running??null};
  if(stage.startsWith("WEBGL_")||stage==="MODEL_ATTACH_READY"){
    entry.resourceEstimate=sampleResourceFootprint(r);
    saveTexturePeak(entry.resourceEstimate,entry.at,stage);
  }
  const ring=stage.startsWith("WEBGL_")?(crashWindow.contextEvents??=[]):(crashWindow.assetEvents??=[]);
  if(stage==="WEBGL_CONTEXT_LOST"){
    // Keep the first interruption independently of the recent recovery ring.
    // Subsequent losses can arrive before texture recovery has settled.
    const state=r?.lastState;
    entry.revision=state?.revision??null;
    entry.weather=state?.presentation?.environment?.weather??null;
    entry.mapTiles=state?.map?.tiles?.length??null;
    entry.lossNumber=crashWindow.contextLossCount=(crashWindow.contextLossCount??0)+1;
    crashWindow.firstContextLoss??=entry;
  }
  ring.push(entry);
  const cap=stage.startsWith("WEBGL_")?4:8;
  if(ring.length>cap)ring.shift();
  if(persist)writeCrashWindow();
}
// Record only changes or expensive rebuilds, not each frame. One pending
// marker survives an interrupted synchronous rebuild; completed events are
// bounded and persisted by the existing local crash window.
let mapBatchLastWrite=-Infinity;
function recordMapBatchTrace(stage,data={},ticket=null){
  if(!enabled)return null;
  const captures=(data.captures||[]).slice(0,4).map(x=>({
    id:shorten(x.id,40),from:shorten(x.from,16),to:shorten(x.to,16)}));
  const signal=captures.length||data.changedLightBindings||data.visibilityChanges||data.groundLightChanged;
  const entry={at:now(),round:numeric(data.round),revision:numeric(data.revision),
    phase:shorten(data.phase,24),timeOfDay:shorten(data.timeOfDay,16),captures,
    changedLightBindings:numeric(data.changedLightBindings),
    visibilityChanges:numeric(data.visibilityChanges),groundLightChanged:!!data.groundLightChanged};
  if(stage==="BEGIN"){
    if(!signal)return null;
    crashWindow??={schema:1,sessionId,steps:[],signal:null};
    crashWindow.mapBatchPending=entry;
    const t=performance.now();
    // Never synchronously write on every fog change. Captures always open
    // a durable checkpoint; rapidly changing fog uses the existing periodic save.
    if(captures.length||t-mapBatchLastWrite>=1200){writeCrashWindow();mapBatchLastWrite=t;}
    return entry;
  }
  if(stage!=="END"||(!ticket&&!data.rebuilds&&!data.removed&&data.ms<32&&data.complete))return null;
  crashWindow??={schema:1,sessionId,steps:[],signal:null};
  if(ticket&&crashWindow.mapBatchPending===ticket)delete crashWindow.mapBatchPending;
  const result={...(ticket||entry),endAt:entry.at,ms:numeric(data.ms),complete:data.complete===true};
  for(const key of ["groups","sourceMeshes","rebuilds","removed","refreshed"]){
    if(Number.isFinite(data[key]))result[key]=numeric(data[key]);
  }
  const rows=crashWindow.mapBatchEvents??=[];
  rows.push(result);if(rows.length>8)rows.shift();
  const t=performance.now();
  if(captures.length||!data.complete||t-mapBatchLastWrite>=1200){writeCrashWindow();mapBatchLastWrite=t;}
  return result;
}
function readCrashRecord(key){
  try{const record=JSON.parse(readStorage(key)||"null");return record?.schema===1&&Array.isArray(record.steps)?record:null;}catch(_){return null;}
}
function crashClass(record){
  if(!record)return null;
  const {signal,lifecycle}=record;
  const classification=lifecycle==="PAGEHIDE"?"PAGEHIDE_OBSERVED":
    signal?.type==="WEBGL_CONTEXT_LOST"?"WEBGL_LOSS_OBSERVED":
    signal?.type==="ERROR"||signal?.type==="REJECTION"||signal?.type==="BOOT_FAILURE"||signal?.type==="RENDER_FAILURE"?"ERROR_OBSERVED":
    lifecycle==="BACKGROUND"?"BACKGROUND_END_UNCONFIRMED":"UNEXPECTED_ACTIVE_END_UNCONFIRMED";
  // These are observations. The browser does not report OS process kills,
  // their memory limit, or whether an observed error caused a reload.
  return {classification,osTerminationReason:null,lastStep:record.steps.at(-1)||null,...record};
}
if(enabled){
  crashPrevious=readCrashRecord(CRASH_NOW);
  crashIncident=readCrashRecord(CRASH_PRIOR);
  if(crashPrevious?.lifecycle!=="PAGEHIDE"&&crashPrevious?.steps.some(step=>step.round!=null||step.stage==="RENDERER_START"||step.stage==="RENDERER_READY")){
    crashIncident=crashPrevious;
    writeStorage(CRASH_PRIOR,JSON.stringify(crashIncident));
  }
}
function crashSummary(record){
  const {classification,lastStep}=crashClass(record);
  const stages={ROUND_ENTER:"開始新回合",ENVIRONMENT_TICK_BEGIN:"更新環境中",ENVIRONMENT_TICK_END:"環境更新完成",
    WEATHER_RESOLVE_BEGIN:"處理天氣與水文",WEATHER_RESOLVE_END:"天氣與水文處理完成",CARD_PHASE_BEGIN:"啟動卡牌階段",CARD_PHASE_END:"卡牌階段已啟動",
    SCENE_SYNC_BEGIN:"同步戰場畫面",SCENE_SYNC_END:"戰場畫面同步完成",SCENE_DRAW_BEGIN:"提交首幀渲染",SCENE_DRAW_END:"首幀已交給渲染器",
    RENDERER_START:"建立 3D 渲染器",RENDERER_READY:"3D 渲染器已建立"};
  const fact={WEBGL_LOSS_OBSERVED:"記到 WebGL 中斷",ERROR_OBSERVED:"記到程式錯誤",BACKGROUND_END_UNCONFIRMED:"最後在背景",PAGEHIDE_OBSERVED:"有正常離開通知",UNEXPECTED_ACTIVE_END_UNCONFIRMED:"網頁意外中斷，原因未確認"}[classification];
  const at=lastStep?.round!=null?"第 "+lastStep.round+" 回合｜":"";
  return "上次戰鬥："+fact+(lastStep?"｜"+at+(stages[lastStep.stage]||lastStep.stage):"");
}
// Persist low-cost, periodic counts separately from action stages. Do not
// enumerate GPU resources, read pixels, or treat counts as memory usage.
function recordBattleResources(sample,visual){
  if(!sample.scene||!visual?.canvas?.parentElement?.classList?.contains("active")||document.visibilityState==="hidden")return;
  crashWindow??={schema:1,sessionId,steps:[],signal:null};
  const samples=crashWindow.resources??=[];
  const prior=samples.at(-1);
  if(prior&&Date.parse(sample.at)-Date.parse(prior.at)<4500)return;
  const entry={at:sample.at,round:sample.round,phase:sample.phase,fps:sample.fps,units:sample.units};
  for(const key of ["meshes","materials","textures","engineTextures","skeletons","animationGroups"]){
    if(Number.isFinite(sample.scene[key]))entry[key]=sample.scene[key];
  }
  entry.resourceEstimate=sampleResourceFootprint(visual,true);
  saveTexturePeak(entry.resourceEstimate,entry.at,"CHECKPOINT");
  samples.push(entry);
  if(samples.length>CRASH_RESOURCE_SAMPLES)samples.shift();
  // These water timings belong to the renderer commit that rebuilt water,
  // not to the current frame or the round label of a rolling peak.
  const rebuild=visual.water?.surfaceRebuildHistory?.at(-1);
  if(rebuild?.gameRevision!=null&&rebuild.at!==crashWindow.waterRebuild?.at){
    const water={at:rebuild.at,gameRevision:rebuild.gameRevision,round:rebuild.round};
    for(const key of ["polygonDirtyTiles","surfaceSolveMs","meshBuildMs","triangulationMs"]){
      if(Number.isFinite(rebuild[key]))water[key]=rebuild[key];
    }
    if(Number.isFinite(rebuild.syncMs))water.syncMs=rebuild.syncMs;
    crashWindow.waterRebuild=water;
  }
  writeCrashWindow();
}
function writeCrashWindow(){
  if(!enabled)return;
  crashWindow??={schema:1,sessionId,steps:[],signal:null};
  crashWindow.release=battleRelease;
  crashWindow.lifecycle=lifecycle;
  crashWindow.navigationType=performance.getEntriesByType?.("navigation")?.[0]?.type??null;
  crashWindow.updatedAt=now();
  const text=JSON.stringify(crashWindow);
  if(!writeStorage(CRASH_NOW,text)&&storageWarning==="QuotaExceededError"){
    // Breadcrumbs and last resource observation take priority under low quota.
    const slim={...crashWindow,resources:crashWindow.resources?.slice(-1),assetEvents:crashWindow.assetEvents?.slice(-2),contextEvents:crashWindow.contextEvents?.slice(-2),mapBatchEvents:crashWindow.mapBatchEvents?.slice(-2)};
    if(!writeStorage(CRASH_NOW,JSON.stringify(slim))){
      const {schema,sessionId,release,lifecycle,navigationType,updatedAt,signal,
        firstContextLoss,contextLossCount}=crashWindow;
      writeStorage(CRASH_NOW,JSON.stringify({schema,sessionId,release,lifecycle,navigationType,
        updatedAt,signal,firstContextLoss,contextLossCount,
        steps:crashWindow.steps.slice(-4),contextEvents:crashWindow.contextEvents?.slice(-1)}));
    }
  }
}
function crashStep(stage,details={}){
  if(!enabled)return;
  crashWindow??={schema:1,sessionId,steps:[],signal:null};
  const entry={stage:shorten(stage,48),at:now(),phase:details.phase==null?null:shorten(details.phase,24),round:details.round==null?null:numeric(details.round),
    revision:details.revision==null?null:numeric(details.revision)};
  if(details.weather)entry.weather=shorten(details.weather,24);
  if(details.counts)for(const key of ["units","meshes","textures","engineTextures","width","height"]){const v=details.counts[key];if(v!=null)entry[key]=numeric(v);}
  const last=crashWindow.steps.at(-1);
  if(last&&last.stage===entry.stage&&last.round===entry.round&&last.phase===entry.phase&&last.revision===entry.revision)return;
  crashWindow.steps.push(entry);
  if(crashWindow.steps.length>CRASH_STEPS)crashWindow.steps.shift();
  writeCrashWindow();
}
function recordCrashSignal(type,data){
  if(!enabled)return;
  crashWindow??={schema:1,sessionId,steps:[],signal:null};
  if(type==="WEBGL_CONTEXT_LOST"||type==="WEBGL_CONTEXT_RESTORED")resourceBoundary(type,{},false);
  if(type==="WEBGL_CONTEXT_RESTORED"){
    if(crashWindow.signal?.type==="WEBGL_CONTEXT_LOST")crashWindow.signal=null;
  }else if(type==="WEBGL_CONTEXT_LOST"||crashWindow.signal?.type!=="WEBGL_CONTEXT_LOST"){
    crashWindow.signal={type,at:now(),message:shorten(data?.message,280),subsystem:data?.subsystem==null?null:shorten(data.subsystem,45)};
  }
  writeCrashWindow();
}

try{
  const old=JSON.parse(readStorage(STORE_KEY)||"null");
  recoveredIncident=JSON.parse(readStorage(INCIDENT_KEY)||"null");
  if(old&&Array.isArray(old.events)&&old.sessionId!==sessionId){
    previousSession=old;
    if(Array.isArray(old.tileAnnotations))tileAnnotations.push(...old.tileAnnotations.slice(-ANNOTATION_MAX));
    if(Array.isArray(old.hydrologyBalanceHistory))hydrologyBalanceHistory.push(...old.hydrologyBalanceHistory.slice(-ROUND_MAX).map(balance=>({...balance,sessionId:balance.sessionId??null,restoredHistory:true})));
    previousStatus=old.lifecycle==="ACTIVE"
      ?"疑似異常中斷（也可能是系統回收或無預警重新載入；不能確定是閃退）"
      :old.lifecycle==="BACKGROUND"
        ?"上次在背景結束／被系統回收（原因未確認）"
        :"上次正常離開或重新整理";
    // Reopening the page or visiting Settings can create a new, short session.
    // Do not let a menu-only record overwrite the last actual battle incident.
    if(old.lifecycle==="ACTIVE"&&(!recoveredIncident?.checkpoint?.scene||old.checkpoint?.scene)){
      recoveredIncident={status:previousStatus,...old};
      persistSessionEvidence(INCIDENT_KEY,recoveredIncident);
    }
  }
}catch(_){storageWarning="上一場診斷紀錄損毀，已略過";}

function shorten(value,max=240){return String(value??"").slice(0,max);}
function numeric(value){const n=Number(value);return Number.isFinite(n)?Math.round(n*1000)/1000:null;}
function errorData(err){
  if(!err)return{};
  return{name:shorten(err.name||"Error",100),message:shorten(err.message||err,800),stack:shorten(err.stack||"",2600)};
}

// The live report keeps the full in-memory details. If site storage rejects
// the full archive, persist a small battle checkpoint instead of silently
// leaving an earlier round on disk. The compact crash trace has its own key.
function compactEvidence(record){
  const trimmedEvent=e=>{
    const data={};
    for(const key of ["status","reason","subsystem","message","file","unitId","round","phase","weather","fps","canvas","metric","ms","text","revision"]){
      const v=e.data?.[key];
      if(typeof v==="string")data[key]=shorten(v,280);
      else if(typeof v==="number"||typeof v==="boolean")data[key]=v;
    }
    return {at:e.at,type:shorten(e.type,46),data};
  };
  const checkpoint=record.checkpoint;
  const slim=checkpoint?{
    at:checkpoint.at,round:checkpoint.round,phase:checkpoint.phase,weather:checkpoint.weather,fps:checkpoint.fps,
    uptimeSeconds:checkpoint.uptimeSeconds,map:checkpoint.map,units:checkpoint.units,scene:checkpoint.scene,
    performance:Object.fromEntries(durableMetrics.filter(k=>checkpoint.performance?.[k]).map(k=>[k,checkpoint.performance[k]]))
  }:null;
  return {schema:record.schema,sessionId:record.sessionId,status:record.status,startedAt:record.startedAt,updatedAt:record.updatedAt,
    lifecycle:record.lifecycle,navigationType:record.navigationType??null,storageMode:"compact",checkpoint:slim,lastTerrainEvidence:record.lastTerrainEvidence??null,terrainLightingHistory:(record.terrainLightingHistory||[]).slice(-12),
    events:(record.events||[]).slice(-16).map(trimmedEvent),roundHistory:(record.roundHistory||[]).slice(-3),
    perfPeaks:Object.fromEntries(durableMetrics.filter(k=>record.perfPeaks?.[k]).map(k=>[k,record.perfPeaks[k]]))};
}
function persistSessionEvidence(key,record){
  const preferCompact=key===STORE_KEY&&compactSessionStorage;
  if(!preferCompact&&writeStorage(key,JSON.stringify(record)))return true;
  if(!preferCompact&&storageWarning!=="QuotaExceededError")return false;
  if(key===STORE_KEY)compactSessionStorage=true;
  const slim=compactEvidence(record);
  if(writeStorage(key,JSON.stringify(slim)))return true;
  // If the origin is close to full, try the newest checkpoint and four
  // small events only. Never evict saved decks or any other origin data.
  return writeStorage(key,JSON.stringify({...slim,events:slim.events.slice(-4),roundHistory:[],perfPeaks:{}}));
}
function store(force=false){
  if(!enabled)return;
  const ms=Date.now();if(!force&&ms-lastStoredAt<6500)return;
  lastStoredAt=ms;
  const record={schema:2,sessionId,startedAt:new Date(Date.now()-(performance.now()-started)).toISOString(),
    updatedAt:now(),lifecycle,navigationType:performance.getEntriesByType?.("navigation")?.[0]?.type??null,checkpoint:lastCheckpoint,events:events.slice(-SAVED_MAX),pvpCommandRejections,
    roundHistory,perfPeaks,lastEvidence,lastTerrainEvidence,terrainLightingHistory,tileAnnotations,hydrologyBalanceHistory,targetingHistory,perceptionHistory,battleHistory,battlePresentationHistory,workload:workloadSnapshot(),workloadHistory,gpu:gpuSnapshot()};
  return persistSessionEvidence(STORE_KEY,record);
}
function recordPerf(name,elapsed){
  if(!enabled)return;
  const ms=Number(elapsed);if(!Number.isFinite(ms)||ms<0)return;
  // Existing timing callbacks only. Frame callbacks report peaks, not sums.
  if(name.startsWith("renderSync.")||name.startsWith("waterSync.")||name.startsWith("environmentSync.")||name==="environmentResolveMs"||name==="hydrology.redistribute"){
    const total=workload.timings[name]||(workload.timings[name]={calls:0,totalMs:0});total.calls++;total.totalMs+=ms;
  }
  const stat=perfCounters[name]||(perfCounters[name]={samples:0,lastMs:0,maxMs:0,totalMs:0});
  stat.samples++;stat.lastMs=Math.round(ms*100)/100;stat.maxMs=Math.max(stat.maxMs,stat.lastMs);stat.totalMs+=ms;
  // Record the true session high-water mark separately: the rolling aggregate
  // resets after 120 samples and used to erase the biggest long-game stalls.
  if(!perfPeaks[name]||ms>perfPeaks[name].ms)
    perfPeaks[name]={ms:Math.round(ms*100)/100,at:now(),round:lastGameRound??lastCheckpoint?.round??null,
      weather:lastCheckpoint?.weather??null,phase:lastCheckpoint?.phase??null};
  // Attribute individual expensive syncs to their actual round, even when a
  // 5-second checkpoint happens only after the spike has already finished.
  if(name==="renderSync.water"||name==="renderSync.mapObjects"){
    const round=Number(lastGameRound??lastCheckpoint?.round);
    if(Number.isFinite(round)){
      const entry=ensureRoundHistory(round);
      if(name==="renderSync.water")entry.maxWaterMs=Math.max(entry.maxWaterMs,ms);
      else entry.maxObjectsMs=Math.max(entry.maxObjectsMs,ms);
    }
  }
  const threshold=name.startsWith("renderSync.")?350:
    name.startsWith("environmentSync.")?75:
    (name==="scene.renderElapsed"||name==="frame.cpuElapsed"?180:Infinity);
  const time=Date.now();
  if(ms>=threshold&&time-(spikeNotifiedAt[name]||0)>=30000){
    spikeNotifiedAt[name]=time;
    push("PERF_SPIKE",{metric:name,ms:Math.round(ms*100)/100,
      round:lastCheckpoint?.round??null,weather:lastCheckpoint?.weather??null});
  }
  // Last 120 samples: bounded aggregation, not a second diagnostics event stream.
  if(stat.samples>120){stat.samples=1;stat.totalMs=ms;stat.maxMs=stat.lastMs;}
}
function perfSnapshot(){return Object.fromEntries(Object.entries(perfCounters).map(([name,x])=>[name,{lastMs:x.lastMs,maxMs:x.maxMs,meanMs:Math.round(x.totalMs/Math.max(1,x.samples)*100)/100,samples:x.samples}]));}

// Measure actual GPU command elapsed time when the WebGL timer-query extension
// is exposed. Query submission is bounded to one sampled scene frame / 2 seconds;
// readback is ASYNCHRONOUS. Never use gl.finish, readPixels, or CPU render time
// as a GPU-time substitute. An unsupported iPhone reports UNSUPPORTED explicitly.
class GpuTimeProbe{
  constructor(scene,gl,version){
    this.scene=scene;this.gl=gl;this.webglVersion=version;
    this.extension=version>=2?"EXT_disjoint_timer_query_webgl2":"EXT_disjoint_timer_query";
    this.ext=gl.getExtension(this.extension);
    this.status=this.ext?"WAITING_FOR_SAMPLE":"UNSUPPORTED";
    this.reason=this.ext?null:"TIMER_QUERY_EXTENSION_UNAVAILABLE";
    this.samples=0;this.lastMs=null;this.maxMs=null;this.sumMs=0;
    this.disjointCount=0;this.failureCount=0;this.timeoutCount=0;
    this.nextSampleAt=0;this.current=null;
    this.beginObserver=this.ext?scene.onBeforeRenderObservable.add(()=>this.begin()):null;
    this.endObserver=this.ext?scene.onAfterRenderObservable.add(()=>this.end()):null;
  }
  makeQuery(){return this.webglVersion>=2?this.gl.createQuery():this.ext.createQueryEXT();}
  deleteQuery(query){
    if(!query)return;
    if(this.gl.isContextLost?.())return;
    if(this.webglVersion>=2)this.gl.deleteQuery(query);
    else this.ext.deleteQueryEXT(query);
  }
  fail(error){
    this.failureCount++;
    this.reason=shorten(error?.message||error?.name||error,120);
    this.status="ERROR";
    if(this.current){try{this.deleteQuery(this.current.query);}catch(_){}this.current=null;}
    // A broken or privacy-restricted timer extension should never burden frames.
    if(this.failureCount>=3)this.detach();
  }
  begin(){
    if(!enabled||document.visibilityState==="hidden"||this.current||performance.now()<this.nextSampleAt)return;
    if(this.gl.isContextLost?.()){this.status="CONTEXT_LOST";return;}
    const {gl,ext}=this;
    try{
      // Babylon or another module may already own a GPU timing query.
      const active=this.webglVersion>=2?gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY):
        ext.getQueryEXT(ext.TIME_ELAPSED_EXT,ext.CURRENT_QUERY_EXT);
      if(active)return;
      const query=this.makeQuery();if(!query)throw new Error("GPU_TIMER_QUERY_ALLOCATION_FAILED");
      if(this.webglVersion>=2)gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
      else ext.beginQueryEXT(ext.TIME_ELAPSED_EXT,query);
      this.current={query,ended:false,startedAt:performance.now()};
      this.nextSampleAt=performance.now()+2000;
    }catch(error){this.fail(error);}
  }
  end(){
    const pending=this.current;if(!pending||pending.ended)return;
    try{
      if(this.webglVersion>=2)this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      else this.ext.endQueryEXT(this.ext.TIME_ELAPSED_EXT);
      pending.ended=true;
    }catch(error){this.fail(error);}
  }
  poll(){
    const p=this.current;if(!p||!p.ended)return;
    if(this.gl.isContextLost?.()){this.current=null;this.status="CONTEXT_LOST";return;}
    if(performance.now()-p.startedAt>10000){
      this.timeoutCount++;this.status="TIMEOUT";
      try{this.deleteQuery(p.query);}catch(_){}this.current=null;return;
    }
    try{
      const gl=this.gl,ext=this.ext;
      const ready=this.webglVersion>=2?gl.getQueryParameter(p.query,gl.QUERY_RESULT_AVAILABLE):
        ext.getQueryObjectEXT(p.query,ext.QUERY_RESULT_AVAILABLE_EXT);
      if(!ready)return;
      const disjoint=!!gl.getParameter(ext.GPU_DISJOINT_EXT);
      const nanoseconds=disjoint?null:(this.webglVersion>=2?gl.getQueryParameter(p.query,gl.QUERY_RESULT):
        ext.getQueryObjectEXT(p.query,ext.QUERY_RESULT_EXT));
      this.deleteQuery(p.query);this.current=null;
      if(disjoint){this.disjointCount++;this.status="DISJOINT";return;}
      const ms=Number(nanoseconds)/1e6;
      if(!Number.isFinite(ms)||ms<0){this.fail("INVALID_GPU_TIME_RESULT");return;}
      this.samples++;this.lastMs=Math.round(ms*100)/100;
      this.maxMs=Math.max(this.maxMs??0,this.lastMs);this.sumMs+=ms;
      this.status="AVAILABLE";this.reason=null;
      recordPerf("scene.gpuElapsed",ms);
    }catch(error){this.fail(error);}
  }
  snapshot(){return{
    status:this.status,extension:this.extension,webglVersion:this.webglVersion,
    reason:this.reason,scope:"SCENE_RENDER_COMMANDS",sampleIntervalMs:2000,
    samples:this.samples,lastMs:this.lastMs,maxMs:this.maxMs,
    meanMs:this.samples?Math.round(this.sumMs/this.samples*100)/100:null,
    disjointCount:this.disjointCount,timeoutCount:this.timeoutCount,failureCount:this.failureCount,
    gpuUtilizationPercent:null,gpuTemperatureC:null,gpuPowerWatts:null
  };}
  detach(){
    if(this.beginObserver){this.scene.onBeforeRenderObservable.remove(this.beginObserver);this.beginObserver=null;}
    if(this.endObserver){this.scene.onAfterRenderObservable.remove(this.endObserver);this.endObserver=null;}
  }
  dispose(){this.detach();if(this.current){try{this.deleteQuery(this.current.query);}catch(_){}this.current=null;}}
}
let gpuProbe=null,gpuSetupFailure=null;
function ensureGpuProbe(){
  const r=window.CardTacticsRenderer,scene=r?.scene,gl=r?.engine?._gl;
  if(!scene||!gl)return;
  if(gpuProbe?.scene===scene&&gpuProbe.gl===gl)return;
  if(gpuSetupFailure?.scene===scene&&gpuSetupFailure.gl===gl)return;
  gpuProbe?.dispose();gpuProbe=null;gpuSetupFailure=null;
  try{
    gpuProbe=new GpuTimeProbe(scene,gl,Number(r.engine.webGLVersion)||1);
    push("GPU_TIMING_CAPABILITY",{status:gpuProbe.status,extension:gpuProbe.extension,
      webglVersion:gpuProbe.webglVersion,reason:gpuProbe.reason});
  }catch(error){
    gpuSetupFailure={scene,gl,reason:shorten(error?.message||error,120)};
    push("GPU_TIMING_SETUP_FAILED",errorData(error));
  }
}
function gpuSnapshot(){return gpuProbe?.snapshot()||{
  status:gpuSetupFailure?"ERROR":enabled?"NOT_INITIALIZED":"DISABLED",
  reason:gpuSetupFailure?.reason||"RENDERER_NOT_READY",
  gpuUtilizationPercent:null,gpuTemperatureC:null,gpuPowerWatts:null};}
function push(type,data={}){
  if(!enabled&&type!=="ERROR"&&type!=="REJECTION")return;
  // Every entry stays compact so keeping the prior session is safe on iPhone.
  if(CRASH_SIGNALS.has(type))recordCrashSignal(type,data);
  if(type==="RENDERER_START"||type==="RENDERER_READY")crashStep(type,{counts:data});
  const entry={at:now(),type,data};
  if(type==="PVP_COMMAND_REJECTED"){
    pvpCommandRejections.push(entry);
    if(pvpCommandRejections.length>PVP_REJECTION_MAX)pvpCommandRejections.shift();
  }
  events.push(entry);
  if(events.length>MAX)events.splice(0,events.length-MAX);
  if(type==="ERROR"||type==="REJECTION"||type==="BOOT_FAILURE"||type==="RENDER_FAILURE"||type==="RENDERER_START"||type==="RENDERER_READY"||type==="WEBGL_CONTEXT_LOST"||type==="SKILL_FAILURE"||type==="CARD_FAILURE"||type==="PVP_COMMAND_REJECTED")store(true);
  else store();
}
// Annotations are first-class diagnostic evidence, not rolling game events.
// The same Settings report owns their persistence and export. Large global
// seam audits and visual captures remain separate to avoid redundant storage.
function recordHydrologyBalance(balance){
  if(!enabled||!balance)return;
  hydrologyBalanceHistory.push({...balance,sessionId,restoredHistory:false});
  while(hydrologyBalanceHistory.length>ROUND_MAX)hydrologyBalanceHistory.shift();
  push("HYDROLOGY_CYCLE_BALANCE",{sessionId,mapId:balance.mapId,environmentTurn:balance.environmentTurn,
    tornadoWaterDelta:numeric(balance.tornadoWaterDelta),legacyOverflowInflow:numeric(balance.legacyOverflowInflow),
    inventoryDelta:numeric(balance.inventoryDelta),explainedDelta:numeric(balance.explainedDelta),
    unattributedDelta:numeric(balance.unattributedDelta),offMapDrain:numeric(balance.offMapDrain),
    precipitation:numeric(balance.precipitation),sourceInflow:numeric(balance.sourceInflow),
    transportSteps:balance.transportSteps,
    deferredRedistributions:balance.deferredRedistributions,
    requestedTransportSources:balance.requestedTransportSources,
    outletConnectivity:balance.outletConnectivity||null});
  store(true);
}
function recordTileAnnotation(annotation){
  if(!enabled||!annotation||!Array.isArray(annotation.tiles)||!annotation.tiles.length)return false;
  const record={...annotation};
  tileAnnotations.push(record);
  while(tileAnnotations.length>ANNOTATION_MAX)tileAnnotations.shift();
  const saved=store(true);
  push("TEST_TILE_ANNOTATION",{schema:record.schema,at:record.at,
    annotationType:record.annotationType,selectedCount:record.selectedCount,
    tiles:record.tiles.slice(0,12).map(tile=>({x:tile.x,y:tile.y}))});
  return saved===true;
}

function classifyLog(kind,message){
  const s=String(message||"");
  if(/(?:無法|失敗|不合法|未生效|不足|不能施放|無合法|無法施放|無法建立|未載入)/.test(s))return"GAME_FAILURE";
  if(/(?:氣候|天氣|氣象|雨|雪|冰|霧|雷|颱風|風力|風場|日夜|月光|暴風)/.test(s))return"CLIMATE_EVENT";
  if(/(?:水體|水位|Water Volume|瀑布|溪流|泥濘|淹水|退水|沖刷|地表水|洪水|漩渦)/.test(s))return"HYDROLOGY_EVENT";
  if(/(?:野火|燃燒|森林大火|火龍捲|泥石流|土石流|崩落|龍捲風|地形|隕石)/.test(s))return"ENVIRONMENT_EVENT";
  return kind==="DETAIL"?"GAME_DETAIL":"GAME_FLOW";
}
function gameLog(detail){
  if(!enabled||!detail||!detail.text)return;
  const type=classifyLog(detail.type,detail.text);
  // Hydrology emits frequent per-tile redistribution details. Keep samples,
  // plus the periodic aggregate, rather than hammering localStorage.
  if(type==="HYDROLOGY_EVENT"&&/^(?:水體重新分配)/.test(detail.text)){
    if(Date.now()-lastSavedWaterLog<4500)return;
    lastSavedWaterLog=Date.now();
  }
  push(type,{channel:shorten(detail.type||"SYSTEM",20),text:shorten(detail.text,340)});
}
function gameAction(type,data={}){
  if(!enabled)return;
  const safe={};
  for(const key of ["unitId","unit","team","skillId","skill","cardId","card","targetId","target","reason","x","y","phase","result"]){
    const value=data?.[key];if(value==null)continue;
    if(typeof value==="string"||typeof value==="number"||typeof value==="boolean")safe[key]=typeof value==="string"?shorten(value,140):value;
  }
  recordBattleRecord({kind:type,...safe});
  push(type,safe);
}

window.addEventListener("error",e=>push("ERROR",{message:shorten(e.message,800),file:shorten(e.filename,260),line:e.lineno,column:e.colno,...errorData(e.error)}));
window.addEventListener("unhandledrejection",e=>push("REJECTION",errorData(e.reason)));
document.addEventListener("webglcontextlost",e=>{push("WEBGL_CONTEXT_LOST",{canvas:e.target?.id||null});store(true);},true);
document.addEventListener("webglcontextrestored",e=>{
  gpuProbe?.dispose();gpuProbe=null;gpuSetupFailure=null;
  push("WEBGL_CONTEXT_RESTORED",{canvas:e.target?.id||null});
},true);
// Local gameplay records are captured directly before public disclosure.
// Public UI events never carry private diagnostic text.
window.addEventListener("cardtactics:state",()=>checkPhase());
window.addEventListener("cardtactics:battle-render",()=>checkPhase());

function frame(t){
  frames++;
  if(t-lastFpsAt>=1000){fps=Math.round(frames*1000/(t-lastFpsAt));frames=0;lastFpsAt=t;}
  if(enabled&&document.visibilityState!=="hidden"){
    ensureGpuProbe();
    gpuProbe?.poll();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function runtime(){
  const s=window.CardTacticsRuntime?.getBattleSnapshot?.();
  return s?{round:s.round,phase:s.phase,mode:s.mode,revision:s.revision,
    units:s.units?.length||0,tiles:s.map?.tiles?.length||0}:null;
}
function renderer(){return window.CardTacticsRenderer?.diagnostics?.()||null;}
function memory(){
  const m=performance.memory;
  return m?{usedMB:numeric(m.usedJSHeapSize/1048576),totalMB:numeric(m.totalJSHeapSize/1048576),limitMB:numeric(m.jsHeapSizeLimit/1048576)}:null;
}
function audit(){
  const s=window.CardTacticsRuntime?.getBattleSnapshot?.(),v=renderer();if(!s)return null;
  const expected={tiles:s.map?.tiles?.length||0,mapObjects:(s.map?.objects||[]).filter(o=>!o.destroyed&&o.type!=="CORE").length,units:s.units?.length||0,enemyHand:s.presentation?.enemyHandCount||0};
  // renderer.tiles counts terrain MESHES, not map tiles; v.units is an
  // object of renderer statistics, not a scalar. Do not flag false mismatches.
  const actual={tiles:null,mapObjects:v?.mapObjects?.objects??null,
    units:typeof v?.units?.units==="number"?v.units.units:null,
    enemyHand:document.querySelectorAll(".opponent-hand .opponent-card-back").length};
  const mismatch=[];
  for(const key of ["tiles","mapObjects","units","enemyHand"])if(actual[key]!==null&&expected[key]!==actual[key])mismatch.push(`${key}:${expected[key]}!=${actual[key]}`);
  return{expected,actual,ok:!mismatch.length,mismatch};
}
function checkPhase(){
  if(!enabled)return;
  const s=window.CardTacticsRuntime;
  if(!s)return;
  const round=s.debug?.state?.()?.round,phase=s.getPhase?.();
  const key=`${round??""}|${phase||""}`;
  if(key!==lastPhaseKey){lastPhaseKey=key;lastGameRound=round;push("PHASE",{round,phase});}
}
function checkpoint(){
  const runtime=window.CardTacticsRuntime,env=runtime?.debug?.state?.(),map=runtime?.getBattleMap?.(),tiles=map?.tiles;
  if(!env||!Array.isArray(tiles))return null;
  const weather=env.weather||"CLEAR",climate=env.climate||null;
  let storedD=0,soil=0,wet=0,deep=0,maxDepth=0,snow=0,snowSWE=0,ice=0,flowing=0,suspended=0,deposit=0,murky=0;
  for(const tile of tiles){
    const depth=Number(globalThis.HydrologyEngine?.waterDepth?.(tile)??tile?.waterDepth??0);
    const d=Number.isFinite(depth)?Math.max(0,depth):0;
    storedD+=d;soil+=Number(tile?.soilMoisture||0);
    if(d>0.001)wet++;if(d>0.5)deep++;if(d>maxDepth)maxDepth=d;
    snow+=Number(tile?.snowDepth||0);
    snowSWE+=Number(tile?.snowWaterEquivalent??tile?.snowDepth??0);
    ice+=Number(tile?.iceThickness||0);
    if(Number(tile?.flowSpeed||0)>0.1)flowing++;
    suspended+=Math.max(0,Number(tile?.suspendedSediment??(d*Number(tile?.waterTurbidity||0)))||0);
    deposit+=Math.max(0,Number(tile?.sedimentDeposit||0));
    if(d>0&&Number(tile?.waterTurbidity||0)>0)murky++;
  }
  const visual=window.CardTacticsRenderer,scene=visual?.scene;
  const lightSources=visual?.lastState?.presentation?.environment?.lightSources||[];
  const lightTypes={};for(const source of lightSources){const type=String(source?.source||"UNKNOWN");lightTypes[type]=(lightTypes[type]||0)+1;}
  return{at:now(),uptimeSeconds:Math.round((performance.now()-started)/1000),fps,
    round:env.round,environmentSteps:env.environmentSteps,phase:runtime.getPhase?.(),
    map:{width:map.width,height:map.height,tiles:tiles.length},units:env.units?.length??null,
    weather,timeOfDay:env.timeOfDay,moonlight:env.moonlight,
    climate:climate?{precipitation:climate.precipitation?.type,intensity:numeric(climate.precipitation?.intensity),fog:numeric(climate.fog?.intensity),thunder:numeric(climate.thunder?.intensity),heat:numeric(climate.heat?.intensity),wind:climate.wind?{direction:climate.wind.direction,strength:numeric(climate.wind.strength)}:null}:null,
    hydrology:{storedD:numeric(storedD),soil:numeric(soil),wetTiles:wet,deepTiles:deep,maxDepth:numeric(maxDepth),snow:numeric(snow),snowWaterEquivalent:numeric(snowSWE),ice:numeric(ice),
      // Frozen water is already included in storedD; it is not added again.
      liquidSurface:numeric(storedD-ice),totalWaterEquivalent:numeric(storedD+soil+snowSWE),flowingTiles:flowing,suspendedSediment:numeric(suspended),sedimentDeposit:numeric(deposit),murkyTiles:murky},
    waterRebuild:visual?.water?.waterRebuildDiagnostics?.()??null,
    // Cached geometry audit: O(1) between actual surface rebuilds. Its
    // "open boundary" count includes legitimate shorelines, not just cracks.
    waterSeams:visual?.water?.waterSeamDiagnostics?.()??null,
    gpu:gpuSnapshot(),
    lighting:{sourceTypes:lightTypes,physicalLights:visual?.environment?.physicalLightsById?.size??null,sourceIds:lightSources.filter(source=>source?.source==="CORE_LIGHT"||source?.source==="CAPTURE_LIGHT").slice(0,12).map(source=>`${source.source}:${source.sourceId??"unknown"}`)},
    scene:scene?{meshes:scene.meshes?.length??null,materials:scene.materials?.length??null,textures:scene.textures?.length??null,skeletons:scene.skeletons?.length??null,animationGroups:scene.animationGroups?.length??null,engineTextures:visual.engine?.getLoadedTexturesCache?.()?.length??null,lights:scene.lights?.length??null,activeMeshes:scene.getActiveMeshes?.()?.length??null}:null,
     performance:perfSnapshot(),
    heap:memory()};
}
function ensureRoundHistory(round,at=now()){
  let entry=roundHistory.find(item=>item.round===round);
  if(!entry){
    entry={round,firstAt:at,lastAt:at,samples:0,minFps:null,maxFps:null,
      maxRenderPeakMs:0,maxWaterMs:0,maxObjectsMs:0,weathers:[],nightSamples:0,
      maxMeshes:0,maxShadowCasters:0,
      maxWaterSeamWarnings:0,maxWaveInputMismatches:0,maxWaterVisualBoundaryCandidates:0};
    roundHistory.push(entry);
    while(roundHistory.length>ROUND_MAX)roundHistory.shift();
  }
  return entry;
}
function keepRoundHistory(sample){
  const round=Number(sample?.round);
  if(!Number.isFinite(round))return;
  const entry=ensureRoundHistory(round,sample.at);
  entry.samples++;entry.lastAt=sample.at;
  entry.lastPhase=sample.phase;entry.lastWeather=sample.weather;
  if(!entry.weathers.includes(sample.weather))entry.weathers.push(sample.weather);
  if(sample.timeOfDay==="NIGHT")entry.nightSamples++;
  if(Number.isFinite(sample.fps)){
    entry.minFps=entry.minFps==null?sample.fps:Math.min(entry.minFps,sample.fps);
    entry.maxFps=entry.maxFps==null?sample.fps:Math.max(entry.maxFps,sample.fps);
  }
  const visual=window.CardTacticsRenderer;
  entry.maxRenderPeakMs=Math.max(entry.maxRenderPeakMs,Number(visual?.performanceStats?.renderPeakMs||0));
  entry.maxMeshes=Math.max(entry.maxMeshes,Number(sample.scene?.meshes||0));
  entry.maxShadowCasters=Math.max(entry.maxShadowCasters,Number(visual?.shadowState?.casters||0));
  entry.maxWaterSeamWarnings=Math.max(entry.maxWaterSeamWarnings,Number(sample.waterSeams?.warningCount||0));
  entry.maxWaveInputMismatches=Math.max(entry.maxWaveInputMismatches,Number(sample.waterSeams?.crossMeshVertexMotionMismatch||0));
  entry.maxMissingWetSurfaceEdges=Math.max(Number(entry.maxMissingWetSurfaceEdges||0),
    Number(sample.waterSeams?.internalBoundaries?.internalMissingSurfaceEdges||0));
  entry.maxWaterVisualBoundaryCandidates=Math.max(entry.maxWaterVisualBoundaryCandidates,
    Number(sample.waterSeams?.visualBoundaryCandidates||0));
}

// A deliberately explicit "capture now" command for black terrain, missing
// crystal light, invisible deployment areas and night sight discrepancies.
// It reads existing Renderer/Presentation ownership; it does not alter a mesh.
function preserveTerrainEvidence(renderer=window.CardTacticsRenderer,label="BEFORE_RETIRE"){
  if(!enabled||!renderer)return null;
  try{
    const visual=renderer.captureTerrainLightingDiagnostics?.();
    if(!visual?.terrain)return null;
    lastTerrainEvidence={at:now(),label:shorten(label,48),round:window.CardTacticsRuntime?.debug?.state?.()?.round??null,visual};
    return lastTerrainEvidence;
  }catch(_){return null;}
}
function observeTerrainLighting(renderer,round){
  if(!enabled||!renderer)return null;
  try{
    const visual=renderer.captureTerrainLightingDiagnostics?.();
    if(!visual?.terrain)return null;
    const flags=visual.flags||[],settled=visual.lighting?.transitioning!==true;
    if(!settled&&!flags.length)return null;
    const key=JSON.stringify([round,visual.timeOfDay,visual.weather,settled,flags]);
    if(key===lastTerrainCheckKey)return null;
    lastTerrainCheckKey=key;
    lastTerrainEvidence={at:now(),label:"AUTOMATIC_TERRAIN_LIGHTING",round,visual};
    terrainLightingHistory.push({at:lastTerrainEvidence.at,round,timeOfDay:visual.timeOfDay,weather:visual.weather,
      sun:visual.lighting?.sunIntensity??null,haze:visual.haze,hazeMeshCount:visual.hazeMeshCount??null,orphanHazeCount:visual.orphanHazeCount??null,flags,contextLost:visual.contextLost,
      material:visual.terrain.material,shadowPasses:visual.shadow?.actualPasses??null});
    if(terrainLightingHistory.length>24)terrainLightingHistory.shift();
    return terrainLightingHistory.at(-1);
  }catch(_){return null;}
}
function capture(label="MANUAL_VISUAL"){
  if(!enabled)return null;
  try{
    preserveTerrainEvidence(window.CardTacticsRenderer,label);
    const current=checkpoint(),visual=window.CardTacticsRenderer?.captureVisualDiagnostics?.()||null;
    lastEvidence={at:now(),label:shorten(label,48),checkpoint:current,
      presentation:audit(),visual,
      waterSeams:window.CardTacticsRenderer?.water?.waterSeamDiagnostics?.({detailed:true})||null,
      overlays:{deployment:window.CardTacticsRenderer?.highlights?.areas?.size??null,
        tactical:window.CardTacticsRenderer?.highlights?.dynamic?.size??null,
        fog:window.CardTacticsRenderer?.environment?.visibilityHazeMesh?.name??null,
        lightField:window.CardTacticsRenderer?.environment?.lightFieldMesh?.name??null,
        transparentMeshes:(window.CardTacticsRenderer?.scene?.meshes||[]).reduce((counts,mesh)=>{
          const kind=String(mesh?.metadata?.kind||""),name=String(mesh?.name||"");
          if(kind.startsWith("water")||name.startsWith("water-")||name.startsWith("runoff-")||name.startsWith("cascade-"))counts.water++;
          else if(kind==="tactical-ground-highlight")counts.tactical++;
          else if(kind==="weather-visibility-haze")counts.visibility++;
          else if(kind==="environment-light-field")counts.illumination++;
          else if(name.startsWith("environment-surface-"))counts.snowIce++;
          return counts;
        },{water:0,tactical:0,visibility:0,illumination:0,snowIce:0})}};
    push("VISUAL_CAPTURE",{label:lastEvidence.label,round:current?.round,
      weather:current?.weather,timeOfDay:current?.timeOfDay,
      sightTiles:visual?.opticalSight?.visibleTiles??null,
      deploymentMeshes:visual?.deployment?.meshes??null,
      contextLost:visual?.webgl?.contextLost??null});
    store(true);
    return lastEvidence;
  }catch(err){push("VISUAL_CAPTURE_FAILED",errorData(err));store(true);return null;}
}
function sample(){
  if(!enabled||document.visibilityState==="hidden")return;
  try{
    const sample=checkpoint();if(!sample)return;
    const nextKey=JSON.stringify({w:sample.weather,t:sample.timeOfDay,m:sample.moonlight,c:sample.climate});
    if(lastClimateKey&&lastClimateKey!==nextKey)push("CLIMATE_CHANGE",{previous:JSON.parse(lastClimateKey),current:JSON.parse(nextKey)});
    lastClimateKey=nextKey;
    const water=sample.hydrology;
    if(lastWater){
      const delta=water.storedD-lastWater.storedD;
      if(Math.abs(delta)>=25||Math.abs(water.wetTiles-lastWater.wetTiles)>=30||Math.abs(water.snow-lastWater.snow)>=15){
        push("HYDROLOGY_CHANGE",{D:water.storedD,deltaD:numeric(delta),wetTiles:water.wetTiles,snow:water.snow,ice:water.ice});
      }
    }
    lastWater=water;lastCheckpoint=sample;
    recordBattleResources(sample,window.CardTacticsRenderer);
    // Existing five-second checkpoint; no new timer or GPU pass.
    if(window.CardTacticsRenderer?.canvas?.parentElement?.classList?.contains("active"))observeTerrainLighting(window.CardTacticsRenderer,sample.round);
    // Bounded samples use the existing five-second checkpoint. No extra timer.
    if(window.CardTacticsRenderer?.canvas?.parentElement?.classList?.contains("active")){
      const v=window.CardTacticsRenderer,w=workloadSnapshot();
      workloadHistory.push({at:sample.at,round:sample.round,weather:sample.weather,timeOfDay:sample.timeOfDay,map:sample.map,fps:sample.fps,frames:w.frames,geometry:w.geometry,hydrology:w.hydrology,sediment:{suspended:water.suspendedSediment,deposit:water.sedimentDeposit,murkyTiles:water.murkyTiles},gpu:{status:sample.gpu?.status,lastMs:sample.gpu?.lastMs},drawCallsPerFrame:v.performanceStats?.drawCallsPerFrame??null,meshes:sample.scene?.meshes??null,massFlowActive:v.environment?.massFlowEffects?.length??null});
      if(workloadHistory.length>60)workloadHistory.shift();
    }
    keepRoundHistory(sample);
    const seams=sample.waterSeams;
    if(seams?.warningCount>0){
      const warningKey=`${seams.revision}:${seams.warningCount}`;
      if(warningKey!==lastWaterSeamWarningKey){
        lastWaterSeamWarningKey=warningKey;
        push("WATER_SEAM_WARNING",{round:sample.round,weather:sample.weather,
          revision:seams.revision,regions:seams.surfaceRegions,
          reused:seams.update?.reused,built:seams.update?.built,
          invalid:seams.invalidIndices+seams.invalidVertices,
          degenerate:seams.degenerateTriangles,
          nonManifold:seams.nonManifoldEdges,
          internalMissingSurfaceEdges:seams.internalBoundaries?.internalMissingSurfaceEdges||0,
          internalUnweldedEdges:seams.internalBoundaries?.internalUnweldedEdges||0,
          waveInputMismatch:seams.crossMeshVertexMotionMismatch,
          sameMeshWaveInputMismatch:seams.sameMeshWaveInputMismatch||0,
          colorAlphaCandidates:seams.crossMeshColorMismatch,
          normalCandidates:seams.crossMeshNormalMismatch,
          missingAnimation:seams.missingSurfaceAnimation});
        // Full scene inspection is manual-only. Automatic warnings retain
        // their compact seam counters without walking live mesh geometry.
      }
    }
    if(Date.now()-lastSampleAt>=12000){lastSampleAt=Date.now();push("CHECKPOINT",{round:sample.round,environmentSteps:sample.environmentSteps,weather:sample.weather,timeOfDay:sample.timeOfDay,fps:sample.fps,hydrology:sample.hydrology,waterSeams:sample.waterSeams,lighting:sample.lighting,scene:sample.scene,gpu:sample.gpu,performance:sample.performance,heap:sample.heap});}
    store();
  }catch(err){push("DIAGNOSTICS_SAMPLE_FAILED",errorData(err));}
}

// A normal pagehide is not a crash. An unmarked active session on the next
// launch is a *suspect*, never proof of an OOM or a precise crash reason.
document.addEventListener("visibilitychange",()=>{
  if(!enabled)return;
  lifecycle=document.visibilityState==="hidden"?"BACKGROUND":"ACTIVE";if(lifecycle==="BACKGROUND")preserveTerrainEvidence(window.CardTacticsRenderer,"BACKGROUND");writeCrashWindow();
  push("LIFECYCLE",{status:lifecycle});
  if(lifecycle==="ACTIVE")sample();
  store(true);
});
window.addEventListener("pagehide",()=>{lifecycle="PAGEHIDE";writeCrashWindow();push("LIFECYCLE",{status:lifecycle});store(true);});
window.addEventListener("pageshow",e=>{if(e.persisted){lifecycle="ACTIVE";writeCrashWindow();push("LIFECYCLE",{status:"BF_CACHE_RESUME"});store(true);}});
setInterval(()=>{sample();store();},5000);

function report(){
  const data={generatedAt:now(),userAgent:navigator.userAgent,enabled,sessionId,
    uptimeSeconds:Math.round((performance.now()-started)/1000),fps,
    runtime:runtime(),renderer:renderer(),memory:memory(),resourceEstimateScope:"Game estimates only: ready recognized 2D textures, separate base-level RGBA32F array payloads (legacy 2D unknown counts may include these), and known geometry payloads; not Safari RAM or VRAM. Excludes waiting/unknown formats, targets, browser/driver overhead, image-decode working memory, and JS heap.",gpu:gpuSnapshot(),performance:perfSnapshot(),checkpoint:lastCheckpoint,
    roundHistory,perfPeaks,lastEvidence,lastTerrainEvidence,terrainLightingHistory,tileAnnotations,hydrologyBalanceHistory,targetingHistory,perceptionHistory,battleHistory,battlePresentationHistory,workload:workloadSnapshot(),workloadHistory,
    battleLog:{count:window.CardTacticsRuntime?.getBattleLog?.()?.entries?.length??null,max:window.BattleLog?.MAX_ENTRIES??null},
    presentation:audit(),storageWarning:storageWarning||null,diagnosticStorageMode:compactSessionStorage?"compact":"full",
    previousSession:previousSession?{status:previousStatus,...previousSession}:null,
    recoveredIncident,
    crashTrace:{current:crashWindow,previous:crashClass(crashPrevious),lastBattleIncident:crashClass(crashIncident)},
    pvpCommandRejections,
    recentEvents:events.slice(-MAX)};
  return "CARD TACTICS 2.0 DIAGNOSTICS\n"+JSON.stringify(data,null,2);
}
async function copy(){
  const value=report();
  try{await navigator.clipboard.writeText(value);return true;}
  catch(_){const ta=document.createElement("textarea");ta.value=value;ta.style.position="fixed";ta.style.opacity="0";document.body.appendChild(ta);ta.select();const ok=document.execCommand("copy");ta.remove();return ok;}
}
function clear(){resetWorkload();targetingHistory.length=0;perceptionHistory.length=0;battleHistory.length=0;battlePresentationHistory.length=0;lastOnlineBattleLog=[];events.length=0;pvpCommandRejections.length=0;roundHistory.length=0;tileAnnotations.length=0;hydrologyBalanceHistory.length=0;
  for(const key of Object.keys(perfCounters))delete perfCounters[key];
  for(const key of Object.keys(perfPeaks))delete perfPeaks[key];
  for(const key of Object.keys(spikeNotifiedAt))delete spikeNotifiedAt[key];
  lastEvidence=null;lastTerrainEvidence=null;lastWaterSeamWarningKey="";lastTerrainCheckKey="";terrainLightingHistory.length=0;previousSession=null;previousStatus="";recoveredIncident=null;
  lastCheckpoint=null;lastWater=null;lastClimateKey="";lastSampleAt=0;lastSavedWaterLog=0;
  if(gpuProbe){gpuProbe.samples=0;gpuProbe.lastMs=null;gpuProbe.maxMs=null;gpuProbe.sumMs=0;gpuProbe.disjointCount=0;gpuProbe.timeoutCount=0;gpuProbe.failureCount=0;}
  compactSessionStorage=false;storageWarning="";crashWindow=null;crashPrevious=null;crashIncident=null;removeStorage(CRASH_NOW);removeStorage(CRASH_PRIOR);
  removeStorage(STORE_KEY);removeStorage(INCIDENT_KEY);if(enabled)store(true);}
function mapBatchSummary(){
  const event=crashWindow?.mapBatchPending||crashWindow?.mapBatchEvents?.at(-1)
    ||crashIncident?.mapBatchPending||crashIncident?.mapBatchEvents?.at(-1);
  if(!event)return "";
  return `地圖物件診斷｜${event.timeOfDay||"-"}｜佔點 ${event.captures?.length??0}｜換燈 ${event.changedLightBindings??0}｜可見度 ${event.visibilityChanges??0}｜地表光 ${event.groundLightChanged?"變更":"未變"}｜${event.complete===true?`重建 ${event.rebuilds??"-"} 組｜${event.ms??"-"} ms`:"未記到完成"}`;
}
function footprintSummary(){
  const sample=crashWindow?.resources?.at(-1)?.resourceEstimate;
  if(!sample)return "";
  const tex=sample.texture2DEstimate,geo=sample.geometryBufferEstimate;
  const mib=bytes=>numeric(bytes/1048576);
  return [tex?`貼圖估算 ${mib(tex.bytes)} MiB（待載 ${tex.pending}、未估 ${tex.unknown}）`:"",
    geo?`網格資料估算 ${mib(geo.bytes)} MiB`:"","非手機總記憶體"].filter(Boolean).join("｜");
}
function mount(){
  const panel=document.querySelector("#settingsScreen .settings-panel");
  if(!panel||document.getElementById("diagnosticsPanel"))return;
  const box=document.createElement("section");box.id="diagnosticsPanel";box.className="diagnostics-panel";
  box.innerHTML=`<h3>開發者診斷</h3>
    <label><span>啟用診斷與異常中斷紀錄</span><input id="diagnosticsToggle" type="checkbox"></label>
    <p class="diagnostics-note">記錄戰鬥、技能失敗、單體鎖定拒絕原因、點擊碰撞體、角色座標、認知污染切換、天氣、水文、光照資源、累計渲染負載及錯誤。遇到無法鎖定時，請保持技能選取並再次點擊目標，再複製診斷報告。手機閃退時無法當場寫入；下次開啟可查看最後儲存的檢查點。僅儲存在本機，不會自動上傳。</p>
    <pre id="diagnosticsSummary"></pre>
    <details><summary>查看最近事件與上次紀錄</summary><pre id="diagnosticsTimeline" style="max-height:240px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere"></pre></details>
    <div class="diagnostics-actions"><button id="diagnosticsCapture" type="button">擷取當下渲染現場（不截圖）</button><button id="diagnosticsCopy" type="button">複製診斷報告（含上次紀錄）</button><button id="diagnosticsClear" type="button">清除紀錄</button></div>`;
  panel.appendChild(box);
  // BattleUI owns the single LOG button; Diagnostics capture stays in Settings.
  const toggle=box.querySelector("#diagnosticsToggle"),summary=box.querySelector("#diagnosticsSummary"),timeline=box.querySelector("#diagnosticsTimeline"),copyBtn=box.querySelector("#diagnosticsCopy");
  toggle.checked=enabled;
  toggle.onchange=()=>{enabled=toggle.checked;if(enabled)workloadSince=performance.now();writeStorage(PREF_KEY,enabled?"1":"0");if(enabled){push("DIAGNOSTICS",{enabled});sample();store(true);}else {removeStorage(STORE_KEY);removeStorage(CRASH_NOW);removeStorage(CRASH_PRIOR);crashWindow=null;crashPrevious=null;crashIncident=null;lastTerrainEvidence=null;lastTerrainCheckKey="";terrainLightingHistory.length=0;}refresh();};
  box.querySelector("#diagnosticsClear").onclick=()=>{clear();refresh();};
  box.querySelector("#diagnosticsCapture").onclick=()=>{
    const evidence=capture("SETTINGS_VISUAL");
    box.querySelector("#diagnosticsCapture").textContent=evidence?"已保留現場，請複製報告":"擷取失敗，請檢查診斷是否啟用";
    refresh();
  };
  copyBtn.onclick=async()=>{const ok=await copy(),old=copyBtn.textContent;copyBtn.textContent=ok?"已複製":"複製失敗";setTimeout(()=>copyBtn.textContent=old,1200);};
  function refresh(){
    const m=memory(),c=lastCheckpoint,v=window.CardTacticsRenderer?.diagnostics?.(),w=workloadSnapshot();
    summary.textContent=[
      `FPS ${fps}｜本次事件 ${events.length}/${MAX}｜診斷${enabled?"開":"關"}`,
      recoveredIncident?`保留的異常中斷：${recoveredIncident.updatedAt}（未確認原因）`:"",
      crashIncident?.steps?.length?crashSummary(crashIncident):"",
      mapBatchSummary(),
      previousSession?`上次紀錄：${previousStatus}｜最後記錄 ${previousSession.updatedAt}`:"上次紀錄：無",
      c?`Round ${c.round}｜${c.phase}｜環境回合 ${c.environmentSteps}｜${c.weather}｜${c.timeOfDay}｜Units ${c.units}`:"Runtime 尚未完成檢查點",
      c?`水文 D ${c.hydrology.storedD}｜濕格 ${c.hydrology.wetTiles}｜最大深度 ${c.hydrology.maxDepth}｜雪 ${c.hydrology.snow}`:"",
      c?.scene?`Babylon meshes ${c.scene.meshes}｜materials ${c.scene.materials}｜textures ${c.scene.textures}｜lights ${c.scene.lights}｜physical ${c.lighting?.physicalLights??"-"}`:"",
      v?.performance?`最近每幀 Draw Calls ≈ ${v.performance.drawCallsPerFrame??"無可靠資料"}｜渲染 ${v.performance.renderMeanMs??"-"} ms` :"",
      `累計渲染 ${w.frames.count} 幀｜主執行緒幀耗時 ${w.frames.meanFrameCpuMs??"—"} ms/幀｜幀耗時累計 ${numeric(w.frames.frameCpuMs/1000)} 秒`,
      `地形重算 ${w.geometry.surfaceBuilds}｜岩壁重算 ${w.geometry.cliffBuilds}｜水面更新 ${w.geometry.waterUpdates}｜估計儲水面提交 ${numeric(w.geometry.waterUploadBytesEstimated/1048576)} MiB`,
      `本機水文結算 ${w.hydrology.calls} 次｜迭代 ${w.hydrology.iterations}｜累計 ${numeric(w.hydrology.elapsedMs/1000)} 秒（PVP 伺服器運算不在此數值內）`,
      c?`泥沙懸浮 ${c.hydrology.suspendedSediment}｜河床沉積 ${c.hydrology.sedimentDeposit}｜混濁格 ${c.hydrology.murkyTiles}`:"",
      `GPU 計時 ${gpuSnapshot().status}｜${gpuSnapshot().lastMs??"—"} ms（每 2 秒採樣；不可讀取使用率／溫度／功率）`,
      `已保留 ${roundHistory.length} 回合摘要｜最高尖峰 ${Object.keys(perfPeaks).length} 類｜問題格取證 ${tileAnnotations.length} 組`,
      c?.waterSeams?`水面連通區 ${c.waterSeams.surfaceRegions}｜重用 ${c.waterSeams.update?.reused??0}／重建 ${c.waterSeams.update?.built??0}｜疑似缺水邊 ${c.waterSeams.internalBoundaries?.internalMissingSurfaceEdges??"-"}｜幾何警訊 ${c.waterSeams.warningCount}`:"",
      `鎖定取證 ${targetingHistory.length}/${TARGETING_MAX}｜認知污染 ${perceptionHistory.length}/${PERCEPTION_MAX}｜戰鬥紀錄 ${battleHistory.length}/${BATTLE_MAX}` ,
      lastEvidence?`視覺現場：${lastEvidence.at}（${lastEvidence.label}）`:"尚未手動擷取視覺現場",
      v?`Babylon｜Tiles ${v.tiles??"-"}｜Units ${v.units??"-"}｜Zoom ${v.zoom??"-"}`:"",
      footprintSummary(),
      m?`JS Heap ${m.usedMB}/${m.totalMB} MB`:"iOS 無法提供 JS Heap 數值",
      storageWarning?`儲存警告：${storageWarning}`:""
    ].filter(Boolean).join("\n");
    if(box.querySelector("details")?.open){
      const last=events.slice(-36).map(e=>`${e.at} [${e.type}] ${JSON.stringify(e.data)}`);
      const old=previousSession?.events?.slice(-18).map(e=>`${e.at} [${e.type}] ${JSON.stringify(e.data)}`)||[];
      const incident=recoveredIncident?.events?.slice(-18).map(e=>`${e.at} [${e.type}] ${JSON.stringify(e.data)}`)||[];
      timeline.textContent=[`【本次】`,...last,previousSession?"【上次】":"",...old,recoveredIncident?"【保留的疑似異常中斷】":"",...incident].join("\n");
    }
  }
  setInterval(()=>{if(document.getElementById("settingsScreen")?.classList.contains("active"))refresh();},1200);
  box.querySelector("details").addEventListener("toggle",refresh);
  refresh();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
window.CardTacticsDiagnostics={push,crashStep,setRelease,resourceBoundary,recordMapBatchTrace,gameAction,recordTargeting,recordPerception,recordBattleLog,recordBattleRecord,recordOnlineBattleLog,recordBattlePresentation,recordPerf,recordFrameWindow,recordGeometryCommit,recordHydrologyWork,recordHydrologyBalance,recordTileAnnotation,report,copy,capture,preserveTerrainEvidence,observeTerrainLighting,clear,isEnabled:()=>enabled};
if(enabled){writeCrashWindow();push("SESSION_START",{previousStatus:previousStatus||null});sample();store(true);}
})();
