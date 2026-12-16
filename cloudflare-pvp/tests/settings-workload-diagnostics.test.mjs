import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../js/diagnostics.js',import.meta.url),'utf8');
function setup(enabled=true,old=null,pinned=null,storage=null,limit=Infinity){
  let clock=100;
  const data=storage??new Map([['ct:diagnostics',enabled?'1':'0']]);
  if(old)data.set('ct:diagnostics:session:v1',JSON.stringify(old));
  if(pinned)data.set('ct:diagnostics:incident:v1',JSON.stringify(pinned));
  const win={addEventListener(){}};
  const document={readyState:'loading',visibilityState:'visible',addEventListener(){},querySelectorAll(){return[]}};
  const sandbox={window:win,document,performance:{now:()=>clock},navigator:{userAgent:'test'},localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>{if(v.length>limit)throw Object.assign(new Error("full"),{name:"QuotaExceededError"});data.set(k,v);},removeItem:k=>data.delete(k)},requestAnimationFrame(){},setInterval(){},setTimeout(){}};
  vm.runInNewContext(source,sandbox);
  const api=win.CardTacticsDiagnostics;
  return {api,data,setClock:v=>clock=v,report:()=>JSON.parse(api.report().split('\n').slice(1).join('\n'))};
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
