// V13: opt-in test-only observer. No normal game entry imports this module.
export const BASE='373e9eb30295dba983c85dbedaee2221779e11be';
export const STORE='ct:mobile-xl-soak:v13d', PRIOR=STORE+':prior';
export const CRASH='ct:diagnostics:crash-window:v1';
export const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const size=v=>finite(v?.length??v?.size);
const max=(a,b)=>b===null?a:a===null?b:Math.max(a,b);
const min=(a,b)=>b===null?a:a===null?b:Math.min(a,b);
export function readJSON(storage,key){try{return JSON.parse(storage.getItem(key)||'null')}catch{return null}}
export function readSample(w){
 const r=w.CardTacticsRenderer,s=r?.lastState,sc=r?.scene,e=r?.engine,p=r?.performanceStats??{},ro=r?.units?.rosterPilot;
 if(!s||!sc||!r.canvas?.parentElement?.classList?.contains('active')||w.document.visibilityState==='hidden')return null;
 const round=finite(s.round),tiles=size(s.map?.tiles),revision=finite(s.revision);
 if(round===null||tiles===null)return null;
 const c=readJSON(w.localStorage,CRASH),lastDraw=finite(r.lastCompletedDrawAt),now=w.performance.now();
 const lastResource=c?.resources?.at(-1), estimate=lastResource?.resourceEstimate;
 // Reuse existing samples, never enumerate GPU resources/read pixels in this observer.
 const age=lastResource?.at?Date.now()-Date.parse(lastResource.at):null;
 const fresh=lastResource?.round===round&&age!==null&&age>=0&&age<=15000;
 const gl=e?._gl;
 return {at:new Date().toISOString(),round,phase:s.phase??null,revision,tiles,width:finite(s.map?.width),height:finite(s.map?.height),
  weather:s.presentation?.environment?.weather??null,timeOfDay:s.presentation?.environment?.timeOfDay??null,
  units:size(s.units),meshes:size(sc.meshes),materials:size(sc.materials),textures:size(sc.textures),engineTextures:size(e?.getLoadedTexturesCache?.()),
  skeletons:size(sc.skeletons),animationGroups:size(sc.animationGroups),geometry:size(sc.geometries),
  queued:size(ro?.pending),loading:finite(ro?.running),waitingAttaches:size(ro?.weatherModelAttaches),warmingPending:ro?!!(ro.warming&&!ro.warming.ready):null,templateCache:size(ro?.cache),
  fps:finite(e?.getFps?.()),frameMs:finite(p.frameMs),framePeakMs:finite(p.framePeakMs),renderMs:finite(p.renderMs),drawCallsPerFrame:finite(p.drawCallsPerFrame),
  webglVersion:finite(e?.webGLVersion),renderWidth:finite(e?.getRenderWidth?.()),renderHeight:finite(e?.getRenderHeight?.()),lastDraw,drawAgeMs:lastDraw===null?null:Math.max(0,now-lastDraw),contextLost:typeof gl?.isContextLost==='function'?gl.isContextLost():null,
  previewOpen:!!w.document.querySelector('#cardPhasePanel .card-preview'),
  textureBytes:fresh?finite(estimate?.texture2DEstimate?.bytes):null,geometryBytes:fresh?finite(estimate?.geometryBufferEstimate?.bytes):null,
  textureArrayBytes:fresh?finite(estimate?.textureArrayRGBA32FEstimate?.bytes):null,resourceEstimateAt:fresh?lastResource.at:null,
  crashSession:c?.sessionId??null,release:c?.release??null,firstContextLoss:c?.firstContextLoss??null,lastStep:c?.steps?.at(-1)??null,
  recentSteps:(c?.steps??[]).slice(-16),recentAssets:(c?.assetEvents??[]).slice(-8),
  contextLossCount:finite(c?.contextLossCount), heapBytes:finite(w.performance.memory?.usedJSHeapSize)};
}
const metrics=['units','meshes','materials','textures','engineTextures','skeletons','animationGroups','geometry','queued','loading','waitingAttaches','templateCache','frameMs','framePeakMs','renderMs','drawCallsPerFrame','drawAgeMs','textureBytes','textureArrayBytes','geometryBytes','heapBytes'];
export class Journal{
 constructor({storage,now=()=>Date.now(),mode='manual-unconfirmed',id=String(Date.now()),target=30,expectedRelease=BASE}={}){
  this.storage=storage;this.now=now;this.lastWrite=-Infinity;this.writeCount=0;this.writeError=null;
  this.data={schema:1,id,base:BASE,expectedRelease,mode,modeVerification:'operator-declared; not authority verified',target,labSteps:[],labSpawnLedger:[],status:'ACTIVE',startedAt:new Date(now()).toISOString(),rounds:[],events:[],last:null,coverage:{manualMarks:[],previewSamples:0,contextLost:0,restored:0},sampleCount:0};
  const old=readJSON(storage,STORE);if(old?.status==='ACTIVE')try{storage.setItem(PRIOR,JSON.stringify({...old,status:'INTERRUPTED_UNCONFIRMED'}))}catch(e){this.writeError=String(e)};
 }
 write(force=false){if(!force&&this.now()-this.lastWrite<5000)return false;this.lastWrite=this.now();try{this.storage.setItem(STORE,JSON.stringify(this.data));this.writeCount++;this.writeError=null;return true}catch(e){this.writeError=String(e);return false}}
 event(kind,detail={},force=false){
  if(['LAB_SPAWN_PLAN','LAB_DEBUG_SPAWN_REJECTED','LAB_SPAWN_CANDIDATE_SKIPPED','LAB_DEBUG_SPAWN','LAB_SPAWN_FAILED'].includes(kind)&&Number.isInteger(detail.ordinal)&&detail.ordinal>=1&&detail.ordinal<=24){
   const ledger=this.data.labSpawnLedger;let row=ledger.find(x=>x.ordinal===detail.ordinal);
   if(!row){row={ordinal:detail.ordinal,step:detail.step,cardId:detail.cardId,attempts:[]};ledger.push(row)}
   if(kind==='LAB_SPAWN_PLAN')row.plan={...detail};else if(kind==='LAB_DEBUG_SPAWN')row.success={...detail};else if(kind==='LAB_SPAWN_FAILED')row.failure={...detail};else row.attempts.push({kind,...detail});
  }
  if(kind==='LAB_SPAWN_SCHEDULE')this.data.labSpawnSchedule={...detail};if(kind==='LAB_SPAWN_SCHEDULE_FAILED')this.data.labSpawnScheduleFailure={...detail};
  if(kind==='LAB_STEP_COMPLETE'){this.data.labSteps.push({...detail});if(this.data.labSteps.length>30)this.data.labSteps.shift()}if(kind==='LAB_30_ENVIRONMENT_STEPS_COMPLETE')this.data.labSummary={...detail};this.data.events.push({at:new Date(this.now()).toISOString(),kind,...detail});if(this.data.events.length>80)this.data.events.shift();this.write(force)}
 sample(s,{environmentStep=null}={}){
  if(!s||s.tiles!==704||s.width!==32||s.height!==22)return false;
  if(s.release!=null&&s.release!==this.data.expectedRelease)this.data.releaseMismatch=s.release;
  const d=this.data,key=environmentStep===null?s.round:environmentStep;
  const last=d.last;const {recentSteps=[],recentAssets=[],crashSession,...compact}=s;s=compact;let row=d.rounds.at(-1),changed=!row||row.key!==key;
  if(changed){row={key,round:s.round,environmentStep,samples:0,first:s,last:s,peaks:{},minFps:null,weathers:[],phases:[],previewSamples:0,drawProgressSamples:0,boundaries:[]};d.rounds.push(row);if(d.rounds.length>40)d.rounds.shift()}
  row.samples++;row.last=s;row.minFps=min(row.minFps,s.fps);for(const m of metrics)row.peaks[m]=max(row.peaks[m]??null,s[m]??null);
  for(const [k,v] of [['weathers',s.weather],['phases',s.phase]])if(v!==null&&!row[k].includes(v)&&row[k].length<16)row[k].push(v);
  for(const b of [...recentSteps,...recentAssets]){if(!b||b.round!==s.round||!b.at||!b.stage)continue;const key=[b.at,b.stage,b.revision,b.character].join('|');if(!row.boundaries.some(x=>x.key===key)){row.boundaries.push({key,at:b.at,stage:b.stage,revision:b.revision??null,character:b.character??null,drawAgeMs:b.drawAgeMs??null});if(row.boundaries.length>48)row.boundaries.shift()}}
  if(last&&s.lastDraw!==null&&last.lastDraw!==null&&s.lastDraw>last.lastDraw)row.drawProgressSamples++;
  if(s.previewOpen){row.previewSamples++;d.coverage.previewSamples++}
  if(s.firstContextLoss&&!d.firstContextLoss)d.firstContextLoss=s.firstContextLoss;
  if(s.contextLost===true&&last?.contextLost!==true)this.event('CONTEXT_LOST_SAMPLE',{round:s.round,revision:s.revision});
  if(this.lastCrashSession&&crashSession&&this.lastCrashSession!==crashSession){this.event('SESSION_CHANGED',{},true);d.sessionChanged=true;}this.lastCrashSession=crashSession??this.lastCrashSession;
  d.sampleCount++;d.last=s;this.write(changed);return true;
 }
 context(kind){const c=this.data.coverage;if(kind==='WEBGL_CONTEXT_LOST'){c.contextLost++;this.data.firstObservedLoss??={at:new Date(this.now()).toISOString(),lastSample:this.data.last}}else c.restored++;this.event(kind,{round:this.data.last?.round??null,revision:this.data.last?.revision??null},true)}
 mark(label){const mark={at:new Date(this.now()).toISOString(),label:String(label).slice(0,80),round:this.data.last?.round??null,revision:this.data.last?.revision??null};this.data.coverage.manualMarks.push(mark);if(this.data.coverage.manualMarks.length>100)this.data.coverage.manualMarks.shift();this.event('OPERATOR_MARK',mark,true)}
 stop(status='OPERATOR_STOP'){this.data.status=status;this.write(true)}
 report(){return {...this.data,storageWrites:this.writeCount,storageError:this.writeError,scope:'observer only; manual marks are not game actions; estimates are not VRAM; missing values are unknown; iframe host is not a top-level device acceptance test'}}
}
export function attach(win,journal,{everyMs=1000,environmentStep=()=>null,onSample=()=>{}}={}){
 let stopped=false;const take=()=>{if(stopped)return;try{const s=readSample(win);if(journal.sample(s,{environmentStep:environmentStep()}))onSample(s)}catch(e){journal.event('OBSERVER_ERROR',{message:String(e).slice(0,160)})}};
 const loss=()=>journal.context('WEBGL_CONTEXT_LOST'),restore=()=>journal.context('WEBGL_CONTEXT_RESTORED');
 const hide=()=>journal.event('PAGEHIDE',{},true);const vis=()=>journal.event('VISIBILITY',{state:win.document.visibilityState},true);
 win.document.addEventListener('webglcontextlost',loss,true);win.document.addEventListener('webglcontextrestored',restore,true);win.document.addEventListener('visibilitychange',vis);win.addEventListener('pagehide',hide);
 const timer=setInterval(take,everyMs);take();return {take,stop(){stopped=true;clearInterval(timer);win.document.removeEventListener('webglcontextlost',loss,true);win.document.removeEventListener('webglcontextrestored',restore,true);win.document.removeEventListener('visibilitychange',vis);win.removeEventListener('pagehide',hide)}};
}
// Old diagnostic reports often have a restored context and cleared signal but retain firstContextLoss.
export function analyzeHistorical(d){const c=d?.crashTrace?.lastBattleIncident??d?.crashTrace?.previous??null;const f=c?.firstContextLoss??null;return {release:c?.release??null,classification:c?.classification??null,round:f?.round??null,phase:f?.phase??null,weather:f?.weather??null,tiles:f?.mapTiles??null,drawAgeMs:f?.drawAgeMs??null,meshes:f?.meshes??null,engineTextures:f?.engineTextures??null,skeletons:f?.skeletons??null,loading:f?.loading??null,textureBytes:f?.resourceEstimate?.texture2DEstimate?.bytes??null,unknownTextures:f?.resourceEstimate?.texture2DEstimate?.unknown??null,firstLossAt:f?.at??null,restoredAt:c?.contextEvents?.find(x=>x.stage==='WEBGL_CONTEXT_RESTORED')?.at??null,lastPreviewReadyAt:c?.steps?.filter(x=>x.stage==='CARD_PREVIEW_ART_READY').at(-1)?.at??null,lastPreviewCloseAt:c?.steps?.filter(x=>x.stage==='CARD_PREVIEW_CLOSE').at(-1)?.at??null,firstLossObserved:!!f,signal:c?.signal??null,lastStages:(c?.steps??[]).slice(-5).map(s=>s.stage),osTerminationReason:null}}
