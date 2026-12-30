"""Adapt existing native motion GPU fixtures to compare baseline and optimized models through real UnitRenderer."""
import os,sys,pathlib,subprocess,http.server,threading,json,hashlib
from urllib.parse import urlparse
root=pathlib.Path(r'D:\ct2-mobile-static-motion-46d648c');outdir=root/'handoff';os.environ['TEMP']=os.environ['TMP']=str(outdir);sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
manifest=json.loads((outdir/'mobile-static-motion-assets.json').read_text());files={x['file']:x for x in manifest}
baseline={f:subprocess.check_output(['git','-c','safe.directory='+str(root).replace('\\','/'),'show','46d648c7f995625086396268e1499ba0b2b1cff5:assets/actors/pilot/'+f],cwd=root) for f in files}
for f,x in files.items():
 assert hashlib.sha256(baseline[f]).hexdigest()==x['sha256Before'] and hashlib.sha256((root/'assets/actors/pilot'/f).read_bytes()).hexdigest()==x['sha256After']
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(root),**kw)
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path=='/fixture':
   self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><canvas id="canvas" width="400" height="300"></canvas><script src="https://cdn.babylonjs.com/babylon.js"></script>');return
  name=urlparse(self.path).path.rsplit('/',1)[-1]
  if self.server.baseline and name in baseline:
   data=baseline[name];self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
  return super().do_GET()
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=server.serve_forever,daemon=True).start()
init="""async()=>{
 await import('/js/visual-database.js');await import('/js/skill-database.js');await import('/js/unit-animation-engine.js');const {UnitRenderer}=await import('/js/unit-renderer.js');const {setSceneGraphicsProfile}=await import('/js/graphics-profile.js');const {VfxManager}=await import('/js/vfx-manager.js');
 const B=globalThis.BABYLON,engine=new B.Engine(document.querySelector('#canvas'),false,{preserveDrawingBuffer:true,stencil:true}),scene=new B.Scene(engine);new B.FreeCamera('camera',new B.Vector3(4,6,-8),scene).setTarget(new B.Vector3(2,1,2));new B.HemisphericLight('light',new B.Vector3(0,1,0),scene);setSceneGraphicsProfile(scene);
 const units=new UnitRenderer(scene),vfxManager=new VfxManager(scene,{units});const snapshot={round:1,map:{id:'fixture',width:6,height:6,tiles:Array.from({length:36},(_,i)=>({x:i%6,y:Math.floor(i/6),terrain:'PLAIN',elevation:0}))},units:['livia','ophi','reina','leon','kahn','colin'].map((id,i)=>({id,characterId:id,visualId:id+'_default',team:'P',x:1,y:i,z:0,facing:'E',alive:true,verticalMode:'GROUND',hp:100,maxHp:100,effects:[]}))};
 globalThis.CardTacticsRenderer={engine,scene,units,vfxManager,syncShadows(){}};globalThis.CardTacticsRuntime={getBattleSnapshot:()=>snapshot};units.sync(snapshot);engine.runRenderLoop(()=>{units.updateFrame();scene.render();if(!engine._gl?.isContextLost?.())units.rosterPilot?.finishWeatherModelFrame()});
}"""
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

run="""()=>{const r=CardTacticsRenderer,u=r.units,pilot=u.rosterPilot,s=structuredClone(CardTacticsRuntime.getBattleSnapshot());r.engine.stopRenderLoop();let reports=[],start=100000,clock=start;Object.defineProperty(performance,"now",{value:()=>clock,configurable:true});const tick=t=>{clock=t;u.updateFrame(t)};
 const row=id=>s.units.find(x=>x.characterId===id&&x.friendlyToViewer!==false),uid=id=>row(id).id,mark=id=>u.entries.get(uid(id)).rosterPilot,visible=new Set(s.units.map(x=>x.id));
 const sample=(id,label,f,event)=>{const m=mark(id),all=m.slot.getDescendants(false),nodes={};for(let i=0;i<all.length;i++){const n=all[i];if(!n.position||!n.scaling)continue;const name=n.name.replace(/^.*?-ct2-/,'ct2-');const q=n.rotationQuaternion?.asArray()??n.rotation?.asArray()??[];const mat=n.computeWorldMatrix(true).asArray();nodes[i+':'+name]=[...n.position.asArray(),...q,...n.scaling.asArray(),...mat]};const p=m.integratedBowSocket?.()?.asArray?.()??null;reports.push({id,label,f,clip:m.clipName,phase:m.lastPhase,shown:m.show,waterRig:!!m.waterRig,waterApplied:m.waterRig?.applied??false,bowSocket:p,nodes,activeRole:u.activeAnimations.get(uid(id))?.event.role??null,vfxErrors:r.vfxManager.diagnostics().errors});if(!m.show)throw Error('legacy fallback '+id+' '+label);};
 const record=(id,label,skill,expect,opts={},fs=[.1,.5,.95])=>{u.activeAnimations.delete(uid(id));u.animationQueues.delete(uid(id));UnitAnimationEngine.clear();const actor={...row(id),character:{id,weapons:{}}},target={id:'target',x:3,y:actor.y,z:0};const e=UnitAnimationEngine.emitAction(actor,target,SkillDatabase.get(skill),opts);if(skill==='ophi_triple_shot')e.performedContacts=3;UnitAnimationEngine.drain();u.enqueueEvents([e],visible,visible);r.vfxManager.sync({...s,units:[...s.units,{...target,alive:true,visible:true,characterId:'fixture_target',team:'E',effects:[]}]},[e]);tick(start);const a=u.activeAnimations.get(uid(id));if(!a)throw Error('missing active '+label);for(const f of fs){const t=start+a.duration*f;tick(t);r.vfxManager.updateFrame(t);r.scene.render();sample(id,label,f,e);if(mark(id).clipName!==expect)throw Error('unexpected clip '+id+' '+label+' '+mark(id).clipName)}start+=a.duration+100;tick(start);};
 record('livia','ganfan opener','ganfan','Slash',{role:'INITIATOR'});record('livia','ganfan followup','ganfan','Slash',{role:'GANFAN_FOLLOWUP'});record('ophi','triple shot','ophi_triple_shot','Shot',{role:'INITIATOR',projectileKind:'BOW'},[.04,.18,.32,.37,.51,.65,.71,.84,.98]);record('ophi','backstep shot','ophi_backstep_shot','Shot',{role:'INITIATOR',projectileKind:'BOW'});record('ophi','song start','ophi_healing_song','CT2_Ophi_SongStart');clock=start;row('ophi').effects=[{id:'OPHI_HEALING_SONG',type:'HEALING_CHANNEL',remaining:3,remainingTurns:3,duration:3}];u.sync(s);tick(start);r.scene.render();sample('ophi','song loop',0);tick(start+850);r.scene.render();sample('ophi','song loop',1);clock=start;row('ophi').effects=[];u.sync(s);start+=1600;tick(start);r.scene.render();sample('ophi','song stop',0);
 record('reina','command volley','reina_command_shot','Shot',{role:'INITIATOR',projectileKind:'BOW'});record('reina','blessed sword','reina_blessed_slash','Slash');record('leon','great slash','leon_slash','GreatSlash');record('leon','thrust','leon_thrust','Thrust');record('kahn','snipe','kahn_snipe','Shot',{role:'INITIATOR',projectileKind:'BOW'});record('kahn','knife','kahn_knife','Slash');record('colin','shield bash','colin_shield_bash','TowerShield');
 for(const id of ['livia','ophi','reina','leon','kahn']){clock=start;const a=row(id);a.verticalMode='SWIMMING';a.waterDepth=2;s.map.tiles[a.y*6+a.x].terrain='WATER';s.map.tiles[a.y*6+a.x].waterDepth=2;u.sync(s);tick(start);r.scene.render();sample(id,'swimming',0);start+=800;tick(start);r.scene.render();sample(id,'swimming',1);a.verticalMode='GROUND';a.waterDepth=0;s.map.tiles[a.y*6+a.x].terrain='PLAIN';s.map.tiles[a.y*6+a.x].waterDepth=0;u.sync(s);start+=800;tick(start);r.scene.render();sample(id,'return ground',0);start+=100;}
 return {reports,renderer:r.engine.getGlInfo(),lost:r.engine._gl.isContextLost(),assets:["livia","ophi","reina","leon","kahn","colin"].map(id=>({id,status:mark(id).status,integrated:mark(id).integrated,waterRig:!!mark(id).waterRig,clips:[...mark(id).groups.keys()]}))};}"""
results={}
with sync_playwright() as pw:
 for trial in ['candidate','baseline']:
  server.baseline=trial=='baseline';b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--disable-background-networking','--use-angle=d3d11','--enable-gpu']);p=b.new_page(viewport={'width':390,'height':844},device_scale_factor=3,is_mobile=True,has_touch=True,user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1');errs=[];paths=[];failed=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('response',lambda r:paths.append([urlparse(r.url).path,r.status]) if '.glb' in r.url else None);p.on('requestfailed',lambda x:failed.append([x.url,x.failure]));p.add_init_script("localStorage.setItem('ct2.graphics.profile.v1','performance')");p.goto(f'http://127.0.0.1:{server.server_address[1]}/index.html',wait_until='domcontentloaded',timeout=90000);p.wait_for_function("!!window.CardTacticsRuntime&&!!window.BABYLON&&document.getElementById('titleScreen').classList.contains('active')",timeout=90000);p.evaluate(script_init);p.wait_for_function("!!window.CardTacticsRenderer?.scene&&CardTacticsRenderer.lastState?.map?.tiles.length===704",timeout=90000);spawn=p.evaluate("""async()=>{const m=await import('/js/mobile-xl-lab.mjs'),rt=CardTacticsRuntime;
    const targets=['livia','reina','ophi','kahn','colin','leon'].flatMap(x=>[x,x]),existing=rt.debug.state().units.map(x=>UnitRuntimeEngine.getLiveUnit(x.id)?.character?.id);
    for(const id of existing){const k=targets.indexOf(id);if(k>=0)targets.splice(k,1)}
    let seed=13572468,old=Math.random;Math.random=()=>(((seed=(Math.imul(seed,1664525)+1013904223)>>>0))/4294967296);
    const accepted=[],t=performance.now();
    try{for(let i=0;i<targets.length;i++){const id=targets[i]+'_card';accepted.push({id,...m.spawnWithFootprint(window,id,{step:i,ordinal:i+1})});}}finally{Math.random=old}
    return {accepted,cpuMs:performance.now()-t,units:rt.debug.state().units.length,roster:rt.debug.state().units.map(u=>({id:UnitRuntimeEngine.getLiveUnit(u.id)?.character?.id,x:u.x,y:u.y,team:u.team}))}
   }""");p.wait_for_function("()=>{const r=CardTacticsRenderer,ro=r.units.rosterPilot;const heroes=[...r.units.entries.values()].filter(e=>['livia','reina','ophi','kahn','colin','leon'].includes(e.lastUnit?.characterId));return heroes.length===12&&heroes.every(e=>e.rosterPilot?.status==='loaded'&&e.rosterPilot?.show)&&!ro.pending.length&&!ro.running&&!ro.weatherModelAttaches.length}",timeout=120000);print(trial,'loaded',flush=True)
  results[trial]={'result':p.evaluate(run),'errors':errs,'paths':paths,'failed':failed};print(trial,'completed',len(results[trial]['result']['reports']),flush=True);(outdir/'mobile-static-motion-active-gpu-clock.json').write_text(json.dumps(results,separators=(',',':')));b.close()
server.shutdown()
