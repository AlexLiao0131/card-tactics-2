"""Bounded production-renderer fixture; isolate ten mobile GLB files only.
Same 46d648c runtime, same deterministic map and hero layout, no quality overrides.
"""
import os,sys,pathlib,subprocess,http.server,threading,json,time,statistics,hashlib
from urllib.parse import urlparse
root=pathlib.Path(r'D:\ct2-mobile-static-motion-46d648c');outdir=root/'handoff'
os.environ['TEMP']=os.environ['TMP']=str(outdir);sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
manifest=json.loads((outdir/'mobile-static-motion-assets.json').read_text());files={x['file'] for x in manifest if x['channelsBefore']!=x['channelsAfter']}
git=['git','-c','safe.directory=D:/ct2-mobile-static-motion-46d648c','show']
baseline={f:subprocess.check_output(git+['46d648c7f995625086396268e1499ba0b2b1cff5:assets/actors/pilot/'+f],cwd=root) for f in files}
for x in manifest:
 if x['file'] in files:
  assert hashlib.sha256(baseline[x['file']]).hexdigest()==x['sha256Before']
  assert hashlib.sha256((root/'assets/actors/pilot'/x['file']).read_bytes()).hexdigest()==x['sha256After']
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(root),**kw)
 def log_message(self,*a):pass
 def do_GET(self):
  path=urlparse(self.path).path
  name=path.rsplit('/',1)[-1]
  if self.server.baseline and path.startswith('/assets/actors/pilot/') and name in baseline:
   data=baseline[name];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
  return super().do_GET()
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=server.serve_forever,daemon=True).start()
receipt=outdir/'mobile-static-motion-gpu-ab.json';out={}
def save():receipt.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
script_init="""async()=>{const w=window,rt=w.CardTacticsRuntime;
 const original=Math.random;let seed=20261221;Math.random=()=>(((seed=(Math.imul(seed,1664525)+1013904223)>>>0))/4294967296);
 try{document.body.classList.add('card-tactics-test-mode');document.body.dataset.battleMode='LAB';
 w.CardTacticsBattleSetup={stageId:'versus_core_battle',mapSize:'XLARGE',seed:20261221,hydrologyTest:true,springMode:'RANDOM'};
 rt.resetBattle();rt.debug.setWeather('CLEAR',5,{applyPulse:false});rt.debug.setWind('CALM',0);
 document.querySelectorAll('.game-screen').forEach(n=>n.classList.toggle('active',n.id==='battleScreen'));
 w.dispatchEvent(new CustomEvent('cardtactics:battle-screen-enter'));w.dispatchEvent(new CustomEvent('cardtactics:battle-render'));
 }finally{Math.random=original}
 return {map:rt.getBattleMap().id,seed:rt.getStage().generatedBattlefield.seed,units:rt.debug.state().units.length,tiles:rt.getBattleMap().tiles.length}
}"""
script_metrics=r"""async()=>{const r=CardTacticsRenderer,g=await import('/js/graphics-profile.js'),budget=g.getSceneMobileRenderBudget(r.scene);
 let last=performance.now(),buf=[],lost=0,restored=0;
 r.scene.onAfterRenderObservable.add(()=>{const t=performance.now();buf.push(t-last);last=t;if(buf.length>10000)buf.shift()});
 r.engine.onContextLostObservable.add(()=>lost++);r.engine.onContextRestoredObservable.add(()=>restored++);
 window.motionSample=()=>{const c=r.engine.getRenderingCanvas(),a=buf.splice(0).sort((x,y)=>x-y),p=q=>a.length?a[Math.min(a.length-1,Math.floor(a.length*q))]:null;
 const ro=r.units.rosterPilot,entries=[...r.units.entries.values()],stats=r.performanceStats;
 return {time:performance.now(),render:[r.engine.getRenderWidth(),r.engine.getRenderHeight()],css:[c.clientWidth,c.clientHeight],dpr:devicePixelRatio,scale:budget.scale,level:budget.level,
  profile:r.graphicsProfile,fps:r.engine.getFps(),frameCount:a.length,medianMs:p(.5),p95Ms:p(.95),maxMs:p(1),frameCpu:stats.frameMeanMs,renderCpu:stats.renderMeanMs,shadowCpu:stats.shadowPassCpuMeanMs,
  perFrameCalls:stats.drawCallsPerFrame,syncSubsystemMs:stats.syncSubsystemMs,metrics:g.measureMobileSceneResources(r.scene),lost,restored,weather:CardTacticsRuntime.debug.state().weather,
  units:CardTacticsRuntime.debug.state().units.length,records:entries.map(e=>({id:e.lastUnit.characterId,model:e.rosterPilot?.status,shown:e.rosterPilot?.show,groups:e.rosterPilot?.groups?.size,channels:[...e.rosterPilot?.groups?.values?.()??[]].reduce((n,g)=>n+(g.targetedAnimations?.length??0),0),waterRig:!!e.rosterPilot?.waterRig})),
  roster:{queued:ro.pending.length,loading:ro.running,attaches:ro.weatherModelAttaches.length,templates:ro.cache.size},heap:performance.memory?.usedJSHeapSize,renderer:r.engine.getGlInfo?.(),rendererErrors:r.subsystemErrors.size,resources:budget.lastResources,
  camera:r.camera.getViewState()};}
 window.phaseDiag=()=>{const d=JSON.parse(CardTacticsDiagnostics.report().split('\n').slice(1).join('\n'));return {gpu:d.gpu,workload:d.workload,performance:d.performance,perfPeaks:d.perfPeaks};};
}"""
with sync_playwright() as pw:
 for trial in (sys.argv[1:] or ['baseline','candidate']):
  server.baseline=trial.startswith('baseline')
  b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--enable-unsafe-swiftshader','--disable-background-networking','--disable-gpu-shader-disk-cache'])
  p=b.new_page(viewport={'width':390,'height':844},device_scale_factor=3,is_mobile=True,has_touch=True,user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1',service_workers='block')
  errors=[];failed=[];assets=[]
  p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m:errors.append(m.text[:250]) if m.type=='error' else None);p.on('requestfailed',lambda r:failed.append([r.url,r.failure]));p.on('response',lambda r:assets.append([urlparse(r.url).path,r.status]) if '.glb' in r.url else None)
  p.add_init_script("localStorage.setItem('ct2.graphics.profile.v1','performance')")
  out[trial]={'status':'ACTIVE','samples':[],'errors':errors,'failed':failed,'assets':assets};save()
  try:
   p.goto(f'http://127.0.0.1:{server.server_address[1]}/index.html',wait_until='domcontentloaded',timeout=90000)
   p.wait_for_function("!!window.CardTacticsRuntime&&!!window.BABYLON&&document.getElementById('titleScreen').classList.contains('active')",timeout=90000)
   setup=p.evaluate(script_init);assert setup['tiles']==704
   p.wait_for_function("!!window.CardTacticsRenderer?.scene&&CardTacticsRenderer.lastState?.map?.tiles.length===704",timeout=90000)
   p.evaluate(script_metrics);out[trial]['setup']=setup
   # Same canonical lab spawn helper; no production rules or renderer bypass.
   spawn=p.evaluate("""async()=>{const m=await import('/js/mobile-xl-lab.mjs'),rt=CardTacticsRuntime;
    const targets=['livia','reina','ophi','kahn','colin','leon'].flatMap(x=>[x,x]),existing=rt.debug.state().units.map(x=>UnitRuntimeEngine.getLiveUnit(x.id)?.character?.id);
    for(const id of existing){const k=targets.indexOf(id);if(k>=0)targets.splice(k,1)}
    let seed=13572468,old=Math.random;Math.random=()=>(((seed=(Math.imul(seed,1664525)+1013904223)>>>0))/4294967296);
    const accepted=[],t=performance.now();
    try{for(let i=0;i<targets.length;i++){const id=targets[i]+'_card';accepted.push({id,...m.spawnWithFootprint(window,id,{step:i,ordinal:i+1})});}}finally{Math.random=old}
    return {accepted,cpuMs:performance.now()-t,units:rt.debug.state().units.length,roster:rt.debug.state().units.map(u=>({id:UnitRuntimeEngine.getLiveUnit(u.id)?.character?.id,x:u.x,y:u.y,team:u.team}))}
   }""");out[trial]['spawn']=spawn;save();print(trial,'spawn',spawn['units'],flush=True);assert spawn['units']==13 and len([x for x in spawn['roster'] if x['team']=='P'])==12,spawn
   t=time.monotonic()
   p.wait_for_function("""()=>{const r=CardTacticsRenderer,ro=r.units.rosterPilot;
    const heroes=[...r.units.entries.values()].filter(e=>['livia','reina','ophi','kahn','colin','leon'].includes(e.lastUnit?.characterId));return heroes.length===12&&heroes.every(e=>e.rosterPilot?.status==='loaded'&&e.rosterPilot?.show)&&!ro.pending.length&&!ro.running&&!ro.weatherModelAttaches.length}""",timeout=120000)
   out[trial]['settleSeconds']=time.monotonic()-t;out[trial]['settled']=p.evaluate('motionSample()');print(trial,'settled',out[trial]['settleSeconds'],flush=True)
   cdp=p.context.new_cdp_session(p)
   def phase(tag,seconds=30):
    # Read diagnostic counters only at boundaries, never add GPU readbacks.
    begin=p.evaluate('phaseDiag()');beginHeap=cdp.send('Runtime.getHeapUsage')
    end=time.monotonic()+seconds
    while time.monotonic()<end:
     p.wait_for_timeout(5000);row=p.evaluate('motionSample()');row['tag']=tag;out[trial]['samples'].append(row);print(trial,tag,round(row['fps'],2),row['p95Ms'],row['scale'],flush=True);save()
    out[trial][tag]={'beginDiag':begin,'endDiag':p.evaluate('phaseDiag()'),'beginHeap':beginHeap,'endHeap':cdp.send('Runtime.getHeapUsage')};save()
   phase('CLEAR')
   weather=p.evaluate("""()=>{let seed=7331,old=Math.random;Math.random=()=>(((seed=(Math.imul(seed,1664525)+1013904223)>>>0))/4294967296);try{return CardTacticsRuntime.debug.setWeather('HEAVY_RAIN',5,{applyPulse:true})}finally{Math.random=old}}""")
   assert weather
   p.wait_for_function("()=>{const r=CardTacticsRenderer,ro=r.units.rosterPilot;return r.lastState?.presentation?.environment?.weather==='HEAVY_RAIN'&&!ro.pending.length&&!ro.running&&!ro.weatherModelAttaches.length}",timeout=90000)
   phase('HEAVY_RAIN')
   out[trial]['status']='COMPLETE'
  except Exception as e:
   out[trial]['status']='BLOCKED';out[trial]['reason']=str(e);print(trial,'BLOCKED',e,flush=True)
  finally:save();b.close()
server.shutdown()
