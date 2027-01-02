import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../js/diagnostics.js',import.meta.url),'utf8');
function setup(enabled=true,old=null,pinned=null,storage=null,limit=Infinity){
  let clock=100;const ticks=new Map();
  class FakeDate extends Date{constructor(...args){super(...(args.length?args:[Date.UTC(2026,11,17)+clock]));}static now(){return Date.UTC(2026,11,17)+clock;}}
  const data=storage??new Map([['ct:diagnostics',enabled?'1':'0']]);
  if(old)data.set('ct:diagnostics:session:v1',JSON.stringify(old));
  if(pinned)data.set('ct:diagnostics:incident:v1',JSON.stringify(pinned));
  const win={addEventListener(){}};
  const document={readyState:'loading',visibilityState:'visible',addEventListener(){},querySelectorAll(){return[]}};
  const sandbox={window:win,document,Date:FakeDate,performance:{now:()=>clock},navigator:{userAgent:'test'},localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>{if(v.length>limit)throw Object.assign(new Error("full"),{name:"QuotaExceededError"});data.set(k,v);},removeItem:k=>data.delete(k)},requestAnimationFrame(){},setInterval(cb,ms){ticks.set(ms,cb);},setTimeout(){}};
  vm.runInNewContext(source,sandbox);
  const api=win.CardTacticsDiagnostics;
  return {api,data,win,document,tick:()=>ticks.get(5000)(),setClock:v=>clock=v,report:()=>JSON.parse(api.report().split('\n').slice(1).join('\n'))};
}
test('actual frame totals not frame peaks, cumulative timings survive rolling window reset',()=>{
  const {api,report}=setup();
  api.recordFrameWindow({start:100,wallMs:5000,count:250,frameTotal:1250,renderTotal:750,shadowTotal:250});
  for(let i=0;i<130;i++)api.recordPerf('renderSync.water',2);
  api.recordPerf('frame.cpuElapsed',1000);
  const w=report().workload;
  assert.equal(w.frames.count,250);assert.equal(w.frames.meanFrameCpuMs,5);assert.equal(w.frames.frameCpuMs,1250);
  assert.equal(w.timings['renderSync.water'].calls,130);assert.equal(w.timings['renderSync.water'].totalMs,260);assert.equal(w.timings['frame.cpuElapsed'],undefined);
});
test('terrain and water update counters retain real deltas, not prior water updates',()=>{
  const {api,report}=setup();
  api.recordGeometryCommit({surfaceBuilds:1,cliffBuilds:1},{built:2,attributesUpdated:1,verticesUpdated:3,estimatedUploadBytes:1024,polygonDirtyTiles:8});
  api.recordGeometryCommit({surfaceBuilds:0,cliffBuilds:0},null);
  const g=report().workload.geometry;
  assert.equal(g.commits,2);assert.equal(g.surfaceBuilds,1);assert.equal(g.cliffBuilds,1);assert.equal(g.waterUpdates,1);assert.equal(g.waterUploadBytesEstimated,1024);
});
test('clear resets totals and discards frame window crossing the reset',()=>{
  const {api,report,setClock}=setup();
  api.recordHydrologyWork(9,4,3);setClock(200);api.clear();
  api.recordFrameWindow({start:100,wallMs:5000,count:10,frameTotal:500,renderTotal:100,shadowTotal:100});
  api.recordFrameWindow({start:200,wallMs:5000,count:10,frameTotal:200,renderTotal:100,shadowTotal:100});
  assert.equal(report().workload.hydrology.calls,0);assert.equal(report().workload.frames.frameCpuMs,200);
});
test('disabled preference prevents new workload collection',()=>{
  const {api,report}=setup(false);
  api.recordHydrologyWork(10,5,2);api.recordGeometryCommit({surfaceBuilds:1},null);api.recordPerf('renderSync.water',99);api.recordFrameWindow({start:100,wallMs:5000,count:100,frameTotal:500,renderTotal:200,shadowTotal:100});
  const w=report().workload;assert.equal(w.hydrology.calls,0);assert.equal(w.geometry.commits,0);assert.equal(w.frames.count,0);assert.deepEqual(w.timings,{});
});
test('hydrology accumulates completed local solver work and persists it in existing record',()=>{
  const {api,report,data}=setup();
  api.recordHydrologyWork(10,2,8);api.recordHydrologyWork(12,1,4);
  const h=report().workload.hydrology;assert.deepEqual(h,{calls:2,iterations:3,changedTiles:12,elapsedMs:22});
  assert.ok(JSON.parse(data.get('ct:diagnostics:session:v1')).workload);
});

test('a menu-only reload does not overwrite a prior battle incident',()=>{
  const old={sessionId:'menu',lifecycle:'ACTIVE',events:[],checkpoint:{scene:null}};
  const pinned={sessionId:'battle',lifecycle:'ACTIVE',checkpoint:{scene:{meshes:600}}};
  const {report}=setup(true,old,pinned);
  assert.equal(report().previousSession.sessionId,'menu');
  assert.equal(report().recoveredIncident.sessionId,'battle');
});
test('a new rendered battle replaces the older incident and renderer boundaries persist immediately',()=>{
  const recent={sessionId:'recent',lifecycle:'ACTIVE',events:[],checkpoint:{scene:{meshes:610}}};
  const earlier={sessionId:'earlier',lifecycle:'ACTIVE',checkpoint:{scene:{meshes:600}}};
  const {api,data,report}=setup(true,recent,earlier);
  assert.equal(report().recoveredIncident.sessionId,'recent');
  api.push('RENDERER_START',{width:390,height:844,dpr:3});
  assert.equal(JSON.parse(data.get('ct:diagnostics:session:v1')).events.at(-1).type,'RENDERER_START');
  api.push('RENDERER_READY',{webgl:2,width:390,height:844});
  assert.equal(JSON.parse(data.get('ct:diagnostics:session:v1')).events.at(-1).type,'RENDERER_READY');
});

test('critical round steps persist without waiting for the heavy diagnostics timer',()=>{
  const first=setup();
  first.api.crashStep('WEATHER_RESOLVE_BEGIN',{round:3,phase:'PLAYER_TURN',weather:'CLEAR'});
  const stored=JSON.parse(first.data.get('ct:diagnostics:crash-window:v1'));
  assert.equal(stored.steps.at(-1).stage,'WEATHER_RESOLVE_BEGIN');
  assert.equal(stored.steps.at(-1).round,3);
  const relaunched=setup(true,null,null,first.data).report().crashTrace;
  assert.equal(relaunched.previous.classification,'UNEXPECTED_ACTIVE_END_UNCONFIRMED');
  assert.equal(relaunched.lastBattleIncident.lastStep.stage,'WEATHER_RESOLVE_BEGIN');
  assert.equal(relaunched.previous.osTerminationReason,null);
  const menuRelaunch=setup(true,null,null,first.data).report().crashTrace;
  assert.equal(menuRelaunch.lastBattleIncident.lastStep.stage,'WEATHER_RESOLVE_BEGIN');
});
test('observed WebGL loss and recovery are distinguished from browser process termination',()=>{
  const first=setup();
  first.api.crashStep('SCENE_DRAW_BEGIN',{round:3});
  first.api.push('WEBGL_CONTEXT_LOST',{canvas:'game'});
  assert.equal(first.report().crashTrace.current.signal.type,'WEBGL_CONTEXT_LOST');
  first.api.push('WEBGL_CONTEXT_RESTORED',{canvas:'game'});
  first.api.crashStep('SCENE_DRAW_END',{round:3});
  const next=setup(true,null,null,first.data).report().crashTrace.previous;
  assert.equal(next.classification,'UNEXPECTED_ACTIVE_END_UNCONFIRMED');
  assert.equal(next.lastStep.stage,'SCENE_DRAW_END');
  assert.equal(next.signal,null);
});
test('crash tracing has bounded local storage and respects disabled reporting',()=>{
  const enabled=setup();
  for(let n=1;n<32;n++)enabled.api.crashStep('SCENE_DRAW_END',{round:n});
  const json=enabled.data.get('ct:diagnostics:crash-window:v1');
  assert.equal(JSON.parse(json).steps.length,16);
  assert.ok(json.length<3500);
  const disabled=setup(false);
  disabled.api.crashStep('SCENE_DRAW_BEGIN',{round:3});
  assert.equal(disabled.data.has('ct:diagnostics:crash-window:v1'),false);
});

test('storage quota preserves newest session in compact form without discarding live diagnostics',()=>{
  const first=setup(true,null,null,null,4096);
  first.api.push('ERROR',{message:'large observed error '.repeat(2000),round:6,phase:'CARD_PHASE'});
  const saved=JSON.parse(first.data.get('ct:diagnostics:session:v1'));
  const report=first.report();
  assert.equal(saved.storageMode,'compact');
  assert.equal(saved.events.at(-1).data.round,6);
  assert.ok(saved.events.at(-1).data.message.length<=280);
  assert.equal(report.storageWarning,'QuotaExceededError');
  assert.equal(report.diagnosticStorageMode,'compact');
  assert.ok(report.recentEvents.at(-1).data.message.length>4096);
  const after=setup(true,null,null,first.data,4096).report();
  assert.equal(after.previousSession.events.at(-1).data.round,6);
});

function attachBattle(fixture,{active=true}={}){
  let captures=0;
  fixture.win.CardTacticsRuntime={debug:{state:()=>({round:6,units:[{}],weather:'CLEAR'})},
    getBattleMap:()=>({width:20,height:14,tiles:[]}),getPhase:()=>'CARD_PHASE'};
  const scene={meshes:{length:900},textures:{length:161},materials:{length:501}};
  fixture.win.CardTacticsRenderer={scene,engine:{getLoadedTexturesCache:()=>({length:209})},
    canvas:{parentElement:{classList:{contains:()=>active}}},
    water:{waterSeamDiagnostics:()=>({revision:1,warningCount:1}),surfaceRebuildHistory:[
      {gameRevision:109,at:'2026-12-17T00:00:00.000Z',round:6,polygonDirtyTiles:112,syncMs:355,meshBuildMs:200}]},
    captureVisualDiagnostics:()=>{captures++;return {};}};
  return {scene,captures:()=>captures};
}
test('active battle resource samples are bounded, recover after reload and use matching water commit',()=>{
  const first=setup(true,null,null,null,4096);
  const {scene,captures}=attachBattle(first);
  first.api.crashStep('SCENE_DRAW_END',{round:6,revision:109});
  for(let i=1;i<=9;i++){first.setClock(i*5000);scene.meshes.length=900+i;first.tick();}
  const r=setup(true,null,null,first.data,4096).report().crashTrace.lastBattleIncident;
  assert.equal(r.lastStep.stage,'SCENE_DRAW_END');
  assert.equal(r.resources.length,5);
  assert.equal(r.resources.at(-1).meshes,909);
  assert.equal(r.resources.at(-1).engineTextures,209);
  assert.equal(r.resources.at(-1).at,'2026-12-17T00:00:45.000Z');
  assert.deepEqual(r.waterRebuild,{at:'2026-12-17T00:00:00.000Z',gameRevision:109,round:6,polygonDirtyTiles:112,meshBuildMs:200,syncMs:355});
  assert.equal(r.osTerminationReason,null);
  assert.equal(captures(),0);
  assert.ok(first.report().recentEvents.some(e=>e.type==='WATER_SEAM_WARNING'));
  first.api.capture();
  assert.equal(captures(),1);
});
test('menu, hidden tab and disabled diagnostics do not take battle resource samples',()=>{
  const f=setup();attachBattle(f,{active:false});f.setClock(5000);f.tick();
  assert.equal(f.report().crashTrace.current.resources,undefined);
  attachBattle(f);f.document.visibilityState='hidden';f.setClock(10000);f.tick();
  assert.equal(f.report().crashTrace.current.resources,undefined);
  const off=setup(false);attachBattle(off);off.setClock(5000);off.tick();
  assert.equal(off.report().crashTrace.current,null);
});

test('context events retain the affected build and instant resource counts after reload',()=>{
  const prior=setup(),sha='a'.repeat(40);
  prior.api.setRelease(sha);
  prior.win.CardTacticsRenderer={lastCompletedDrawAt:96,scene:{meshes:[1,2],materials:[1],skeletons:[]},
    engine:{getLoadedTexturesCache:()=>[1,2,3]},units:{rosterPilot:{pending:[],running:1}}};
  prior.api.crashStep('SCENE_DRAW_END',{round:8});
  for(let i=0;i<12;i++)prior.api.resourceBoundary('MODEL_LOAD_REQUEST',{character:'sea_siren'});
  prior.api.push('WEBGL_CONTEXT_LOST',{canvas:'battleCanvas'});
  prior.api.push('WEBGL_CONTEXT_RESTORED',{canvas:'battleCanvas'});
  prior.api.push('WEBGL_CONTEXT_LOST',{canvas:'battleCanvas'});
  const next=setup(true,null,null,prior.data);
  next.api.setRelease('b'.repeat(40));
  const t=next.report().crashTrace;
  assert.equal(t.previous.release,sha);
  assert.equal(t.current.release,'b'.repeat(40));
  assert.equal(t.previous.assetEvents.length,8);
  assert.equal(t.previous.contextEvents.length,3);
  assert.equal(t.previous.contextEvents[0].engineTextures,3);
  assert.equal(t.previous.contextEvents[0].drawAgeMs,4);
  assert.equal(t.previous.contextEvents[2].loading,1);
  assert.equal(t.previous.osTerminationReason,null);
});

test('capture checkpoints bracket a rebuild and survive reload without calling it a crash',()=>{
  const f=setup();
  const data={round:7,revision:151,timeOfDay:'NIGHT',changedLightBindings:12,visibilityChanges:7,
    captures:[{id:'center_outpost',from:'ENEMY',to:'PLAYER'}]};
  const ticket=f.api.recordMapBatchTrace('BEGIN',data);
  const pending=setup(true,null,null,new Map(f.data)).report().crashTrace.previous;
  assert.deepEqual(pending.mapBatchPending.captures,data.captures);
  assert.equal(pending.osTerminationReason,null);
  f.api.recordMapBatchTrace('END',{...data,groups:70,rebuilds:63,ms:739,complete:true},ticket);
  const recovered=setup(true,null,null,new Map(f.data)).report().crashTrace.previous;
  assert.equal(recovered.mapBatchPending,undefined);
  const event=recovered.mapBatchEvents.at(-1);
  assert.equal(event.changedLightBindings,12);
  assert.equal(event.visibilityChanges,7);
  assert.equal(event.rebuilds,63);
  assert.equal(event.ms,739);
  assert.equal(event.complete,true);
});
test('ground-only changes remain distinct, events are bounded, and disabled tracing is inert',()=>{
  const f=setup();
  const data={timeOfDay:'NIGHT',groundLightChanged:true,changedLightBindings:0,visibilityChanges:0,ms:1,rebuilds:0,complete:true};
  for(let i=0;i<12;i++){
    f.setClock(100+i*1500);
    const ticket=f.api.recordMapBatchTrace('BEGIN',{...data,revision:i});
    f.api.recordMapBatchTrace('END',data,ticket);
  }
  const entries=f.report().crashTrace.current.mapBatchEvents;
  assert.equal(entries.length,8);
  assert.equal(entries[0].revision,4);
  assert.equal(entries.at(-1).groundLightChanged,true);
  assert.equal(entries.at(-1).rebuilds,0);
  const off=setup(false);
  assert.equal(off.api.recordMapBatchTrace('BEGIN',data),null);
  assert.equal(off.report().crashTrace.current,null);
});

test('recognized float-array texture growth survives a reload without changing the legacy texture estimate',()=>{
  const f=setup();
  attachBattle(f);
  const handle={source:11,isReady:true,is2DArray:true,width:4140,height:1,depth:21,format:5,type:1};
  const unknown={...handle,generateMipMaps:true};
  const pending={...handle,isReady:false};
  const flat={source:1,isReady:true,width:32,height:16,format:5,type:0};
  let handles=[flat,handle,handle,unknown,pending];
  f.win.CardTacticsRenderer.engine.getLoadedTexturesCache=()=>handles;
  f.api.setRelease('a'.repeat(40));
  f.api.crashStep('SCENE_DRAW_END',{round:6});
  f.setClock(5000);f.tick();
  handles=[flat,unknown,pending];f.setClock(10000);f.tick();
  const next=setup(true,null,null,f.data).report().crashTrace.previous;
  assert.equal(next.textureArrayRGBA32FPeak.bytes,1391040);
  assert.equal(next.textureArrayRGBA32FPeak.estimated,1);
  assert.equal(next.textureArrayRGBA32FPeak.unknown,1);
  assert.equal(next.textureArrayRGBA32FPeak.pending,1);
  assert.equal(next.texture2DPeak.bytes,2048);
  assert.equal(next.resources.at(-1).resourceEstimate.textureArrayRGBA32FEstimate.bytes,0);
  assert.equal(next.osTerminationReason,null);
});

test('last terrain evidence survives renderer retirement and compact storage, without capturing when disabled',()=>{
  const {api,win,report,data}=setup(true);
  const frame={terrain:{material:'terrain-surface',effect:{ready:true}},haze:false,timeOfDay:'DAY',stageUniformCap:12};
  let reads=0;
  win.CardTacticsRenderer={captureTerrainLightingDiagnostics(){reads++;return frame;}};
  const saved=api.preserveTerrainEvidence(win.CardTacticsRenderer,'BEFORE_OFFLINE_RENDERER_RETIRE');
  assert.equal(saved.visual.timeOfDay,'DAY');assert.equal(reads,1);
  win.CardTacticsRenderer=null;
  assert.equal(api.preserveTerrainEvidence(null,'SETTINGS'),null);
  assert.equal(report().lastTerrainEvidence.visual.terrain.material,'terrain-surface');
  api.clear();
  assert.equal(report().lastTerrainEvidence,null);
  const off=setup(false);
  assert.equal(off.api.preserveTerrainEvidence({captureTerrainLightingDiagnostics(){throw Error('disabled');}}),null);
  assert.equal(off.report().lastTerrainEvidence,null);
});

test('compact quota fallback keeps last active terrain evidence without wiping other data',()=>{
  const first=setup(true,null,null,null,4096);
  first.data.set('user-deck','keep');
  first.win.CardTacticsRenderer={captureTerrainLightingDiagnostics:()=>({terrain:{effect:{ready:false,error:'shader example'}},timeOfDay:'DAY',haze:false})};
  first.api.preserveTerrainEvidence(first.win.CardTacticsRenderer,'BEFORE_OFFLINE_RENDERER_RETIRE');
  first.win.CardTacticsRenderer=null;
  first.api.push('ERROR',{message:'large observed error '.repeat(2000),round:17,phase:'PLAYER_TURN'});
  const saved=JSON.parse(first.data.get('ct:diagnostics:session:v1'));
  assert.equal(saved.storageMode,'compact');
  assert.equal(saved.lastTerrainEvidence.visual.terrain.effect.ready,false);
  assert.equal(first.data.get('user-deck'),'keep');
  assert.equal(setup(true,null,null,first.data).report().previousSession.lastTerrainEvidence.visual.timeOfDay,'DAY');
});

test('automatic terrain lighting records settled rounds and anomalies, bounded and opt-in',()=>{
 const {api,report}=setup(true);
 let frame={terrain:{material:'terrain-surface'},timeOfDay:'NIGHT',weather:'CLEAR',haze:true,lighting:{sunIntensity:.03,transitioning:false},flags:[]};
 const renderer={captureTerrainLightingDiagnostics:()=>frame};
 assert.ok(api.observeTerrainLighting(renderer,8));assert.equal(api.observeTerrainLighting(renderer,8),null);
 frame={...frame,timeOfDay:'DAY',haze:true,hazeMeshCount:3,orphanHazeCount:2,flags:['DAY_CLEAR_HAZE_REMAINS'],lighting:{sunIntensity:.246,transitioning:false}};
 assert.ok(api.observeTerrainLighting(renderer,9));assert.equal(report().terrainLightingHistory.at(-1).flags[0],'DAY_CLEAR_HAZE_REMAINS');assert.equal(report().terrainLightingHistory.at(-1).hazeMeshCount,3);assert.equal(report().terrainLightingHistory.at(-1).orphanHazeCount,2);
 frame={...frame,haze:false,flags:[],lighting:{sunIntensity:.82,transitioning:false}};
 for(let n=10;n<50;n++)api.observeTerrainLighting(renderer,n);
 assert.equal(report().terrainLightingHistory.length,24);
 assert.equal(report().lastTerrainEvidence.visual.lighting.sunIntensity,.82);
 api.clear();assert.equal(report().terrainLightingHistory.length,0);
 const off=setup(false);assert.equal(off.api.observeTerrainLighting(renderer,9),null);
});
