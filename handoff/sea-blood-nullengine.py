import os,sys,pathlib,http.server,threading,json
root=pathlib.Path(r'D:\ct2-motion-sea-e271c6c')
os.environ['TEMP']=os.environ['TMP']=str(root/'handoff')
sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(root),**k)
 def do_GET(self):
  if self.path=='/audit':
   self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(b'<!doctype html><script src="https://cdn.babylonjs.com/babylon.js"></script><script src="https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js"></script>');return
  return super().do_GET()
 def log_message(self,*a):pass
h=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=h.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--disable-gpu','--disable-background-networking'])
 p=b.new_page(viewport={'width':400,'height':300});errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
 p.goto(f'http://127.0.0.1:{h.server_address[1]}/audit',wait_until='domcontentloaded',timeout=90000)
 p.wait_for_function("()=>!!globalThis.BABYLON?.SceneLoader?.IsPluginForExtensionAvailable('.glb')",timeout=90000)
 print('Babylon ready',flush=True)
 report=[]
 actors=['sea_merfolk_spearman','nereia','seraphina','water_lurker']
 for suffix in ['','-mobile512-rgba']:
  for actor in actors:
   r=p.evaluate("""async({actor,suffix})=>{
    const B=globalThis.BABYLON,eng=new B.NullEngine({renderWidth:400,renderHeight:300}),scene=new B.Scene(eng);
    let plugin=B.SceneLoader.OnPluginActivatedObservable.add(loader=>{if(loader.name==='gltf'){loader.animationStartMode=0;loader.skipMaterials=true}});
    const data=await B.SceneLoader.ImportMeshAsync('', '/assets/actors/pilot/',actor+suffix+'.glb',scene);
    B.SceneLoader.OnPluginActivatedObservable.remove(plugin);
    const clips=data.animationGroups;
    const nodes=data.transformNodes;
    const samples=[];
    for(const group of clips){
     group.start(false);group.pause();
     const selected=nodes.filter(n=>['hand_l','hand_r','pelvis','Octopus','Arm_1_3','Arm_8_3'].includes(n.name));
     let poses=[];
     for(let i=0;i<=12;i++){
      group.goToFrame(group.from+(group.to-group.from)*i/12);
      for(const n of selected)n.computeWorldMatrix(true);
      const points=selected.map(n=>({name:n.name,p:n.getAbsolutePosition().asArray(),q:n.rotationQuaternion?.asArray()}));
      if(points.some(n=>n.p.some(x=>!Number.isFinite(x))||n.q?.some(x=>!Number.isFinite(x))))throw Error('nonfinite '+group.name);
      poses.push(points);
     }
     group.stop();samples.push({clip:group.name,channels:group.targetedAnimations.length,from:group.from,to:group.to,samples:poses});
    }
    const out={actor,suffix,clips:samples,meshes:data.meshes.length,skeletons:data.skeletons.length,totalVertices:data.meshes.reduce((n,m)=>n+m.getTotalVertices(),0)};
    scene.dispose();eng.dispose();return out;
   }""",{'actor':actor,'suffix':suffix})
   print(actor,suffix,len(r['clips']),r['totalVertices'],flush=True)
   report.append(r)
   (root/'handoff'/'sea-blood-nullengine.json').write_text(json.dumps(report,separators=(',',':')),encoding='utf8')
 assert not errs,errs
 b.close()
h.shutdown()
