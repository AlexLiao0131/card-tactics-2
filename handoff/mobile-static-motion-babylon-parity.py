import sys,pathlib,http.server,threading,json,os,subprocess
root=pathlib.Path(r'D:\ct2-mobile-static-motion-46d648c');os.environ['TEMP']=os.environ['TMP']=str(root/'handoff')
sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(root),**k)
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path=='/audit':
   self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(b'<!doctype html><link rel="icon" href="data:,"><script src="https://cdn.babylonjs.com/babylon.js"></script><script src="https://cdn.babylonjs.com/loaders/babylonjs.loaders.min.js"></script>');return
  if self.path.startswith('/baseline/') and self.path.endswith('.glb'):
   name=self.path.rsplit('/',1)[-1]
   data=subprocess.check_output(['git','-c','safe.directory=D:/ct2-mobile-static-motion-46d648c','show','46d648c7f995625086396268e1499ba0b2b1cff5:assets/actors/pilot/'+name],cwd=root)
   self.send_response(200);self.send_header('Content-Type','application/octet-stream');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
  return super().do_GET()
h=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=h.serve_forever,daemon=True).start()
out=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--disable-gpu','--disable-background-networking'])
 p=b.new_page(viewport={'width':400,'height':300});errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
 p.goto(f'http://127.0.0.1:{h.server_address[1]}/audit',wait_until='domcontentloaded',timeout=90000);p.wait_for_function("()=>!!globalThis.BABYLON?.SceneLoader?.IsPluginForExtensionAvailable('.glb')",timeout=90000)
 for actor in ['livia','reina','ophi','kahn','colin','leon']:
  report=p.evaluate("""async actor=>{
   const B=globalThis.BABYLON,eng=new B.NullEngine({renderWidth:400,renderHeight:300}),scene=new B.Scene(eng);
   const plugin=B.SceneLoader.OnPluginActivatedObservable.add(loader=>{if(loader.name==='gltf'){loader.animationStartMode=0;loader.skipMaterials=true}});
   const fname=actor+'-integrated-mobile512-rgba.glb';
   const t0=performance.now(),a=await B.SceneLoader.LoadAssetContainerAsync('/baseline/',fname,scene),t1=performance.now(),b=await B.SceneLoader.LoadAssetContainerAsync('/assets/actors/pilot/',fname,scene),t2=performance.now();
   const A=a.instantiateModelsToScene(n=>'A-'+n,false,{doNotInstantiate:true}),t3=performance.now(),C=b.instantiateModelsToScene(n=>'B-'+n,false,{doNotInstantiate:true}),t4=performance.now();
   const list=(model,prefix)=>new Map(model.rootNodes.flatMap(root=>[root,...root.getDescendants(false)]).map(n=>[n.name.replace(prefix,''),n]));
   const x=list(A,'A-'),y=list(C,'B-');
   const ga=new Map(A.animationGroups.map(g=>[g.name.replace('Clone of ','').replace('A-',''),g])),gb=new Map(C.animationGroups.map(g=>[g.name.replace('Clone of ','').replace('B-',''),g]));
   if(x.size!==y.size||ga.size!==gb.size)throw Error('asset identity mismatch '+actor+' '+[x.size,y.size,ga.size,gb.size]);
   const max={local:0,world:0,morph:0,bone:0},worst={};let pairs=0,matrices=0,samples=0,sweepA=0,sweepB=0;
   const check=(name,v,w,kind,clip,phase)=>{
    if(v.length!==w.length)throw Error('length '+name+' '+kind);
    for(let i=0;i<v.length;i++){
     const d=Math.abs(v[i]-w[i]);if(!Number.isFinite(d))throw Error('nonfinite '+name);
     if(d>max[kind]){max[kind]=d;worst[kind]={name,clip,phase,index:i,baseline:v[i],candidate:w[i]}}
    }
   };
   let actA=null,actB=null;
   const sample=(key,phase)=>{
    const g=ga.get(key),h=gb.get(key);
    if(!h||g.from!==h.from||g.to!==h.to)throw Error('clip range '+key);
    if(actA!==g){actA?.stop();actB?.stop();g.start(false);g.pause();h.start(false);h.pause();actA=g;actB=h}
    const t=performance.now();g.goToFrame(g.from+(g.to-g.from)*phase);const q=performance.now();h.goToFrame(h.from+(h.to-h.from)*phase);const z=performance.now();sweepA+=q-t;sweepB+=z-q;
    for(const [name,v] of x){const w=y.get(name);if(!w)throw Error('missing '+name);
     if(v.position&&w.position){
      for(const k of ['position','scaling'])check(name,v[k].asArray(),w[k].asArray(),'local',key,phase);
      if(v.rotationQuaternion||w.rotationQuaternion){
        if(!v.rotationQuaternion||!w.rotationQuaternion)throw Error(name+' quaternion mismatch');
        check(name,v.rotationQuaternion.asArray(),w.rotationQuaternion.asArray(),'local',key,phase);
      }else check(name,v.rotation.asArray(),w.rotation.asArray(),'local',key,phase);
      check(name,v.computeWorldMatrix(true).asArray(),w.computeWorldMatrix(true).asArray(),'world',key,phase);matrices++;
     }
     const vm=v.morphTargetManager,wm=w.morphTargetManager;
     if(vm||wm){
      if(!vm||!wm||vm.numTargets!==wm.numTargets)throw Error('morph '+name);
      for(let i=0;i<vm.numTargets;i++)check(name,[vm.getTarget(i).influence],[wm.getTarget(i).influence],'morph',key,phase);
     }
     pairs++;
    }
    samples++;
   };
   const keys=[...ga.keys()];
   for(const key of keys)for(let i=0;i<=12;i++)sample(key,i/12);
   // Every ordered pair transitions from a deliberately different prior
   // pose. This catches stale channel properties after a clip switch.
   for(const first of keys)for(const second of keys){sample(first,.77);sample(second,.13);}
   actA?.stop();actB?.stop();
   const result={actor,clips:keys,channelsOld:[...ga.values()].reduce((n,g)=>n+g.targetedAnimations.length,0),channelsNew:[...gb.values()].reduce((n,g)=>n+g.targetedAnimations.length,0),nodes:x.size,samples,pairs,matrices,max,worst,loadMs:[t1-t0,t2-t1],cloneMs:[t3-t2,t4-t3],sampleMs:[sweepA,sweepB]};
   A.dispose();C.dispose();a.dispose();b.dispose();scene.dispose();eng.dispose();B.SceneLoader.OnPluginActivatedObservable.remove(plugin);return result;
  }""",actor)
  print(actor,report['channelsOld'],report['channelsNew'],report['samples'],report['max'],flush=True)
  out.append(report);(root/'handoff'/'mobile-static-motion-babylon-parity.json').write_text(json.dumps(out,indent=2),encoding='utf8')
  assert report['max']['local']<1e-6 and report['max']['world']<1e-5 and report['max']['morph']<1e-6,(actor,report['worst'])
 assert not errs,errs
 b.close()
h.shutdown()
