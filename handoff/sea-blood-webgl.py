import sys,pathlib,http.server,threading,json,os
root=pathlib.Path(r'D:\ct2-motion-sea-e271c6c')
os.environ['TEMP']=os.environ['TMP']=str(root/'handoff')
sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(root),**k)
 def do_GET(self):
  if self.path.startswith('/index.html?sea_fixture'):
   self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(b'<!doctype html><link rel="icon" href="data:,"><canvas id="canvas" width="960" height="640"></canvas><script src="https://cdn.babylonjs.com/babylon.js"></script>');return
  return super().do_GET()
 def log_message(self,*a):pass
h=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=h.serve_forever,daemon=True).start()
out=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--disable-background-networking','--disable-gpu-shader-disk-cache','--enable-unsafe-swiftshader'])
 for actor,skills in [('sea_merfolk_spearman',['sea_trident_throw','sea_trident_thrust']),('nereia',['nereia_trident_throw','nereia_trident_thrust','nereia_deep_drag','nereia_ocean_song']),('seraphina',['seraphina_blood_drain','seraphina_blood_burst','seraphina_regeneration']),('water_lurker',['water_tentacle','claw'])]:
  p=b.new_page(viewport={'width':960,'height':640});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
  p.goto(f'http://127.0.0.1:{h.server_address[1]}/index.html?sea_fixture&texturePilot=0&deployWarm=0',wait_until='domcontentloaded',timeout=90000)
  p.wait_for_function("()=>!!globalThis.BABYLON",timeout=90000)
  p.evaluate("""async({actor})=>{
   await import('/js/visual-database.js');await import('/js/skill-database.js');await import('/js/unit-animation-engine.js');
   const {UnitRenderer}=await import('/js/unit-renderer.js'),{setSceneGraphicsProfile}=await import('/js/graphics-profile.js'),{VfxManager}=await import('/js/vfx-manager.js');
   const B=globalThis.BABYLON,engine=new B.Engine(document.querySelector('#canvas'),true,{preserveDrawingBuffer:true,stencil:true}),scene=new B.Scene(engine);
   const cam=new B.FreeCamera('cam',new B.Vector3(5,4,-3),scene);cam.setTarget(new B.Vector3(2,1,2));
   new B.HemisphericLight('light',new B.Vector3(.4,1,.2),scene);
   setSceneGraphicsProfile(scene);
   const units=new UnitRenderer(scene),vfxManager=new VfxManager(scene,{units});
   const snapshot={round:1,map:{id:'fixture',width:6,height:4,tiles:Array.from({length:24},(_,i)=>({x:i%6,y:Math.floor(i/6),terrain:'PLAIN',elevation:0}))},
   units:[{id:'a',characterId:actor,visualId:actor+'_default',team:'P',x:1,y:1,z:0,facing:'E',alive:true,verticalMode:actor==='water_lurker'?'SWIMMING':'GROUND',hp:100,maxHp:100},{id:'t',characterId:'imperial_swordsman',visualId:'imperial_swordsman_default',team:'E',x:4,y:1,z:0,facing:'W',alive:true,verticalMode:'GROUND',hp:100,maxHp:100}]};
   globalThis.CardTacticsRenderer={engine,scene,units,vfxManager,syncShadows(){}};
   globalThis.CardTacticsRuntime={getBattleSnapshot:()=>snapshot};
   units.sync(snapshot);engine.runRenderLoop(()=>{units.updateFrame();scene.render()});
  }""",{'actor':actor})
  p.wait_for_function("()=>CardTacticsRenderer.units.entries.get('a')?.rosterPilot?.status==='loaded'",timeout=120000)
  print('ready',actor,flush=True)
  p.evaluate("()=>CardTacticsRenderer.engine.stopRenderLoop()")
  for skill in skills:
   p.evaluate("""skill=>{
    const r=CardTacticsRenderer,u=r.units,s=CardTacticsRuntime.getBattleSnapshot();
    const a=s.units[0],t=s.units[1],e=UnitAnimationEngine.emitAction({...a,character:{id:a.characterId,weapons:{}}},t,SkillDatabase.get(skill));
    UnitAnimationEngine.drain();u.activeAnimations.delete('a');u.animationQueues.delete('a');r.vfxManager.clear?.();
    u.enqueueEvents([e],new Set(['a','t']),new Set(['a','t']));r.vfxManager.sync(s,[e]);
    window.motionEvent=e;window.motionStart=performance.now()+10;u.updateFrame(motionStart);
   }""",skill)
   rows=[]
   for phase in [.12,.35,.49,.51,.75,.95]:
    row=p.evaluate("""phase=>{
     const r=CardTacticsRenderer,u=r.units,entry=u.entries.get('a'),k=entry.rosterPilot,active=u.activeAnimations.get('a');
     const time=motionStart+(active?.duration??motionEvent.duration)*phase;
     u.updateFrame(time);r.vfxManager.updateFrame(time);r.scene.render();
     const fx=r.vfxManager.instances.get('aquatic-magic')?.active?.find(f=>f.event.sequence===motionEvent.sequence);
     const thrown=k.spec.throwRelease;
     return {phase,actual:k.lastPhase,clip:k.clipName,shown:k.show,release:k.throwReleaseSample?.sequence===motionEvent.sequence?k.throwReleaseSample.point?.asArray():null,weapon:k.geometry.filter(m=>thrown&&m.name.includes('-'+thrown.mesh)).map(m=>({name:m.name,visibility:m.visibility})),fx:fx?{pending:!!fx.pendingRelease,enabled:fx.root.isEnabled(),from:fx.from.asArray(),weapon:fx.weapon?.getAbsolutePosition().asArray()}:null,renderer:r.engine.getGlInfo?.()};
    }""",phase)
    rows.append(row)
    if phase in [.35,.51,.75]:p.locator('#canvas').screenshot(path=str(root/'handoff'/f'{actor}-{skill}-{phase}.png'))
   out.append(dict(actor=actor,skill=skill,samples=rows,errors=errors.copy()))
   print(actor,skill,rows[-1]['clip'],rows[-1]['shown'],flush=True)
   (root/'handoff'/'sea-blood-webgl.json').write_text(json.dumps(out,indent=2),encoding='utf8')
  p.close()
 b.close()
h.shutdown()
