import sys,pathlib,http.server,threading,json,base64
sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
root=pathlib.Path(r'D:\ct2-transport-dot-60b0e80')
fixtures=json.loads((root/'handoff/transport-actual-canonical-fixtures.json').read_text(encoding='utf8'))
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(root),**k)
 def do_GET(self):
  if self.path.startswith('/index.html?transport_fixture'):
   self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(b'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><canvas id="canvas" width="390" height="640"></canvas><script src="https://cdn.babylonjs.com/babylon.js"></script>');return
  return super().do_GET()
 def log_message(self,*a):pass
h=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=h.serve_forever,daemon=True).start()
results=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--disable-background-networking','--use-angle=d3d11','--enable-gpu'])
 for f in fixtures:
  label=f['id']+('-lethal' if f['lethal'] else '-water' if f.get('water') else '')
  print('Starting',label,flush=True)
  p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1')
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(f'http://127.0.0.1:{h.server_address[1]}/index.html?transport_fixture',wait_until='domcontentloaded',timeout=90000)
  p.wait_for_function("()=>!!globalThis.BABYLON",timeout=90000)
  p.evaluate("""async f=>{
   await import('/js/visual-database.js');await import('/js/skill-database.js');await import('/js/unit-animation-engine.js');
   const {UnitRenderer}=await import('/js/unit-renderer.js');
   const {setSceneGraphicsProfile}=await import('/js/graphics-profile.js');
   const B=globalThis.BABYLON,engine=new B.Engine(document.querySelector('#canvas'),false,{preserveDrawingBuffer:true,stencil:true}),scene=new B.Scene(engine);
   const camera=new B.FreeCamera('camera',new B.Vector3(3,3,-5),scene);
   new B.HemisphericLight('light',new B.Vector3(0,1,0),scene);
   setSceneGraphicsProfile(scene);
   const units=new UnitRenderer(scene);units.animationDebug=false;
   globalThis.fixture=f;globalThis.CardTacticsRenderer={engine,scene,units,syncShadows(){}};
   globalThis.CardTacticsRuntime={getBattleSnapshot:()=>f.before};
   units.sync(f.before);
   const aim=()=>{const c=units.entries.get(f.carrierId)?.root.position,p=units.entries.get(f.passengerId)?.root.position;
    if(!c)return;const center=p?B.Vector3.Center(c,p):c.clone();center.y+=.7;camera.position.copyFrom(center.add(new B.Vector3(4,2.5,-6)));camera.setTarget(center);};
   globalThis.aim=aim;engine.runRenderLoop(()=>{units.updateFrame();aim();scene.render();if(!engine._gl?.isContextLost?.())units.rosterPilot?.finishWeatherModelFrame()});
  }""",f)
  p.wait_for_function("""()=>{const r=CardTacticsRenderer.units;return [fixture.carrierId,fixture.passengerId].every(id=>r.entries.get(id)?.rosterPilot?.status==='loaded')}""",timeout=120000)
  print('Models loaded',label,flush=True)
  report=p.evaluate("""()=>{
   const r=CardTacticsRenderer,u=r.units,f=fixture,canvas=document.querySelector('#canvas');
   const beforeEntries=[u.entries.get(f.carrierId),u.entries.get(f.passengerId)],beforeMeshCount=r.scene.meshes.length;
   r.engine.stopRenderLoop();
   CardTacticsRuntime.getBattleSnapshot=()=>f.after;u.sync(f.after,f.events);
   let now=performance.now()+20,frames=[],captures={};
   const xyz=v=>v&&[v.x,v.y,v.z];
   for(let i=0;i<300;i++,now+=40){
    u.updateFrame(now);aim();r.scene.render();
    if(r.engine._gl?.isContextLost?.())throw Error('context lost');
    u.rosterPilot?.finishWeatherModelFrame();
    const a=u.activeAnimations.get(f.passengerId),e=a?.event,c=u.entries.get(f.carrierId),p=u.entries.get(f.passengerId);
    if(p&&p!==beforeEntries[1])throw Error('passenger entry was replaced');
    if(c!==beforeEntries[0])throw Error('carrier entry was replaced');
    if(e?.kind==='TRANSPORT_PASSENGER'){
     const phase=(now-a.startedAt)/a.duration,record={phase,stage:e.transportStage,carrier:xyz(c?.root.position),passenger:xyz(p?.root.position),carrierShown:c?.rosterPilot?.show,passengerShown:p?.rosterPilot?.show,entryCount:u.entries.size,meshes:r.scene.meshes.length,anchor:p?.transportVisualAnchor};
     frames.push(record);
     if(phase>.43&&phase<.72&&!captures[e.transportStage])captures[e.transportStage]=canvas.toDataURL('image/png');
    }
    if(!u.animationQueues.size&&!u.activeAnimations.size)break;
   }
   const passenger=u.entries.get(f.passengerId);
   if(f.lethal?!!passenger:!passenger)throw Error('final passenger lifetime incorrect');
   // Existing IDLE breathe deliberately offsets root Y up to .055, not XZ.
   const finalDelta=passenger?xyz(passenger.root.position.subtract(passenger.basePosition)):null;
   if(finalDelta&&(Math.abs(finalDelta[0])>1e-4||Math.abs(finalDelta[2])>1e-4||Math.abs(finalDelta[1])>.055001))throw Error('final passenger position diverged '+JSON.stringify(finalDelta));
   if(!frames.some(x=>x.stage==='CARRY')||!frames.some(x=>x.stage==='RELEASE'))throw Error('transport stages absent');
   const attached=frames.filter(x=>x.stage==='CARRY'&&x.phase>=.4&&x.phase<.95);
   if(!attached.length||attached.some(x=>Math.abs(x.carrier[0]-x.passenger[0])>.12||Math.abs(x.carrier[2]-x.passenger[2])>.12))throw Error('passenger failed carrier path attachment');
   if(frames.some(x=>!x.carrierShown||!x.passengerShown||x.entryCount!==2||x.anchor?.carrierBounds?.source!=='roster-bounds'||x.anchor?.passengerBounds?.source!=='roster-bounds'))throw Error('native model/entry continuity');
   return {renderer:r.engine.getGlInfo(),frames,beforeMeshCount,finalMeshCount:r.scene.meshes.length,finalEntries:u.entries.size,finalDelta,captures};
  }""")
  if errors:raise RuntimeError(errors)
  for name,data in report.pop('captures').items():(root/'handoff'/f'transport-{label}-{name}.png').write_bytes(base64.b64decode(data.split(',')[1]))
  results.append({'label':label,'report':report,'errors':errors})
  (root/'handoff/transport-actual-gpu-receipt.json').write_text(json.dumps(results,indent=2),encoding='utf8')
  print(label,len(report['frames']),report['renderer']['renderer'],flush=True)
  p.close()
 b.close()
h.shutdown()
