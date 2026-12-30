import sys,pathlib,http.server,threading,json
sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
root=pathlib.Path.cwd()
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(root),**k)
 def do_GET(self):
  if self.path.startswith('/index.html?native_motion'):
   self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(b'<!doctype html><script src="https://cdn.babylonjs.com/babylon.js"></script><script src="https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js"></script>');return
  return super().do_GET()
 def log_message(self,*a):pass
h=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=h.serve_forever,daemon=True).start()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--disable-gpu','--disable-background-networking'])
  p=b.new_page(viewport={'width':400,'height':300});errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
  p.goto(f'http://127.0.0.1:{h.server_address[1]}/index.html?native_motion',wait_until='domcontentloaded',timeout=90000)
  p.wait_for_function("()=>!!globalThis.BABYLON?.SceneLoader?.IsPluginForExtensionAvailable('.glb')",timeout=90000)
  print('CPU NullEngine native ready',flush=True)
  for id,clips in [('ophi',['Cast','Jump']),('reina',['CastTwo'])]:
   data=p.evaluate("""async({id,clips})=>{
    const B=globalThis.BABYLON,eng=new B.NullEngine({renderWidth:400,renderHeight:300}),scene=new B.Scene(eng);
    const actor=id==='ophi'?await (await import('/assets/actors/native/ophi-v2/op-model.mjs')).createOphi(scene,undefined,{hidden:true,rigidBattleCape:true}):await (await import('/assets/actors/native/reina/reference-model.js')).createReferenceLivia(scene,()=>{},{hidden:true,battleGear:true,rigidBattleCape:true});
    const nodes=[actor.root,...actor.root.getDescendants(false)].filter(n=>n.position&&n.rotation&&n.scaling);
    const nr=new Map(nodes.map((n,i)=>[n,i]));const describe=()=>nodes.map(n=>({p:n.position.asArray(),q:(n.rotationQuaternion||B.Quaternion.FromEulerVector(n.rotation)).asArray(),s:n.scaling.asArray(),enabled:n===actor.root||n.isEnabled(false)}));
    // Existing bow mesh is attached to left hand. Keep the bow physically carried, resting the string.
    const sample=(name,t,dt)=>{actor.sample(name,t,dt);for(const part of actor.props||[])if(part.bow){part.mesh.setEnabled(true);part.updateString?.(null);}};
    const out={nodes:nodes.map(n=>({name:n.name,parent:nr.get(n.parent)??null})),clips:{}};
    for(const name of clips){
     if(!actor.clips[name])throw Error('No source clip '+name);
     sample('Idle',0,0);
     const frames=[],count=Math.ceil(actor.clips[name].duration*30),len=actor.clips[name].duration;
     for(let i=0;i<=count;i++){const t=len*i/count;sample(name,t,i===0?0:len/count);frames.push({t,pose:describe()});}
     out.clips[name]={frames};
    }
    scene.dispose();eng.dispose();return out;
   }""",{'id':id,'clips':clips})
   assert not errs,errs
   print(id,'nodes',len(data['nodes']),'clips',[(k,len(v['frames'])) for k,v in data['clips'].items()],flush=True)
   (root/'handoff'/f'{id}-native-support-samples.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
  b.close()
finally:h.shutdown()
