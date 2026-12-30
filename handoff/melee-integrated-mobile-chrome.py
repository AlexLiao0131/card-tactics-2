import sys,pathlib,http.server,threading,json,time,traceback
sys.path.insert(0,r'D:\ct2v17\deps')
from playwright.sync_api import sync_playwright
root=pathlib.Path(r'D:\ct2-chat-art-release-20261230')
class Server(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(root),**k)
 def do_GET(self):
  if self.path.startswith('/index.html?native_motion_fixture'):
   self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(b'<!doctype html><canvas id="canvas" width="400" height="300"></canvas><script src="https://cdn.babylonjs.com/babylon.js"></script>');return
  return super().do_GET()
 def log_message(self,*a):pass
h=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=h.serve_forever,daemon=True).start()
result=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 for kind in ['imperial_cavalry','colin','magda','livia','safiya','cat_thief_hero']:
  mobile=True
  print('Starting',kind,flush=True)
  p=b.new_page(viewport={'width':390,'height':844} if mobile else {'width':900,'height':650},is_mobile=mobile,has_touch=mobile,user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1' if mobile else None)
  errs=[]; p.on('pageerror',lambda e:errs.append(str(e)))
  p.goto(f'http://127.0.0.1:{h.server_address[1]}/index.html?native_motion_fixture',wait_until='domcontentloaded',timeout=90000)
  p.wait_for_function("()=>!!globalThis.BABYLON",timeout=90000)
  print('Babylon ready',mobile,flush=True)
  p.evaluate("""async(kind)=>{
   await import('/js/visual-database.js');await import('/js/skill-database.js');await import('/js/unit-animation-engine.js');
   const {UnitRenderer}=await import('/js/unit-renderer.js');
   const {setSceneGraphicsProfile}=await import('/js/graphics-profile.js');
   const {VfxManager}=await import('/js/vfx-manager.js');
   const B=globalThis.BABYLON,engine=new B.Engine(document.querySelector('#canvas'),false,{preserveDrawingBuffer:true,stencil:true}),scene=new B.Scene(engine);
   new B.FreeCamera('camera',new B.Vector3(4,6,-8),scene).setTarget(new B.Vector3(2,1,2));
   new B.HemisphericLight('light',new B.Vector3(0,1,0),scene);
   setSceneGraphicsProfile(scene);
   const units=new UnitRenderer(scene),vfxManager=new VfxManager(scene,{units});
   const snapshot={round:1,map:{id:'fixture',width:6,height:4,tiles:Array.from({length:24},(_,i)=>({x:i%6,y:Math.floor(i/6),terrain:'PLAIN',elevation:0}))},
   units:[{id:'actor',characterId:kind,visualId:kind==='cat_thief_hero'?'cat_thief_default':kind+'_default',team:'P',x:1,y:1,z:0,facing:'E',alive:true,verticalMode:'GROUND',hp:100,maxHp:100,effects:[]}]};
   globalThis.CardTacticsRenderer={engine,scene,units,vfxManager,syncShadows(){}};
   globalThis.CardTacticsRuntime={getBattleSnapshot:()=>snapshot};
   snapshot.units=snapshot.units.filter(row=>row.characterId===kind);units.sync(snapshot);
   engine.runRenderLoop(()=>{units.updateFrame();scene.render();if(!engine._gl?.isContextLost?.())units.rosterPilot?.finishWeatherModelFrame()});
  }""",kind)
  p.wait_for_function("""()=>{let r=CardTacticsRenderer.units;return [...r.entries.values()].filter(e=>e.lastUnit?.id==='actor'&&e.rosterPilot?.status==='loaded').length===1}""",timeout=90000)
  print('single model ready',kind,flush=True)
  outcome=p.evaluate("""(kind)=>{
   const r=CardTacticsRenderer,u=r.units,pilot=u.rosterPilot,snapshot=CardTacticsRuntime.getBattleSnapshot(),target={id:'target',x:2,y:1,z:0};
   const row=snapshot.units[0],actor={...row,character:{id:kind,weapons:{}}},entry=u.entries.get(row.id),visible=new Set([actor.id]);
   const marker=entry.rosterPilot,asset={status:marker.status,integrated:marker.integrated??false,clips:[...marker.groups.keys()]};
   r.engine.stopRenderLoop();let reports=[],start=performance.now()+20;
   const record=(label,expect,fs,eventMaker)=>{
    u.activeAnimations.delete(actor.id);u.animationQueues.delete(actor.id);
    UnitAnimationEngine.clear();const e=eventMaker();UnitAnimationEngine.drain();
    u.enqueueEvents([e],visible,visible);r.vfxManager.sync({...snapshot,units:[...snapshot.units,{...target,alive:true,visible:true,characterId:"fixture_target",team:"E",effects:[]}]},[e]);u.updateFrame(start);
    const active=u.activeAnimations.get(actor.id);
    if(!active)throw Error('active receipt missing '+label);
    const d=active.duration,samples=[];
    for(const f of fs){
     const t=start+d*f;u.updateFrame(t);r.vfxManager.updateFrame(t);
     const active2=u.activeAnimations.get(actor.id);
     const vfx=r.vfxManager.diagnostics();
     samples.push({f,clip:marker.clipName,phase:marker.lastPhase,shown:marker.show,role:active2?.event?.role,activeVfx:vfx.active['blade-stealth']??null,errors:vfx.errors});
    }
    const valid=samples.every(x=>x.shown&&x.clip===expect);
    if(!valid)throw Error('bad actual clip '+label+' '+JSON.stringify(samples));
    reports.push({label,expect,samples});start+=d+100;
   };
   const make=(id,detail={})=>()=>UnitAnimationEngine.emitAction(actor,target,SkillDatabase.get(id),detail);
   const move=(kind)=>()=>UnitAnimationEngine.emitMove({...actor,x:2},{from:actor,kind,path:[{x:2,y:1,z:0}],duration:600,arcHeight:1});
   if(kind==='imperial_cavalry')record('mounted slash','MountedCut',[.1,.5,.95],make('cavalry_slash'));
   if(kind==='colin'){
    record('shield bash','TowerShield',[.1,.5,.95],make('colin_shield_bash'));
    record('shield defense','TowerShield',[.1,.5,.95],make('colin_full_shield_defense'));
    u.activeAnimations.delete(actor.id);u.animationQueues.delete(actor.id);
    row.effects=[{id:'FULL_SHIELD_DEFENSE'}];u.sync(snapshot);u.updateFrame(start);r.scene.render();
    reports.push({label:'shield stance',expect:'TowerShield',samples:[{clip:marker.clipName,phase:marker.lastPhase,shown:marker.show}]});
    if(marker.clipName!=='TowerShield'||Math.abs(marker.lastPhase-.94)>1e-6)throw Error('stance pose lost');
   }
   if(kind==='magda'){
    record('leap','GroundSmash',[.1,.5,.95],move('LEAP'));
    record('quake','GroundSmash',[.1,.5,.95],make('magda_leap_quake'));
   }
   if(kind==='livia'){
    record('Nether four contacts','Slash',[.125,.375,.625,.875],make('nether_slash',{hitCount:4,performedContacts:4}));
    // Existing authored Dodge recovery, preserving sword variant.
    record('teleport recovery','Dodge__sword',[.1,.5,.95],move('TELEPORT'));
   }
   if(kind==='safiya'){
    for(let i=1;i<=3;i++)record('death dance '+i,'CT2_Safiya_SwordDance_ThreeBeat',[.1,.5,.95],make('safiya_dance_of_death',{deathDanceStep:i}));
    record('inspiring dance','VeilFlourish',[.1,.5,.95],make('safiya_inspiring_dance'));
   }
   if(kind==='cat_thief_hero'){
    record('feral four','CT2_Mila_DualDagger_CrossCut',[.125,.375,.625,.875],make('cat_feral_feast',{hitCount:4,performedContacts:4}));
    record('poison knife','KnifeRelease',[.25,.5,.75],make('cat_poison_knife'));
    record('smoke release','SmokeRelease',[.25,.5,.75],make('cat_smoke_bomb'));
   }
   r.scene.render();
   return {asset,reports,renderer:r.engine.getGlInfo?.(),geometry:r.scene.meshes.length,diagnostics:r.vfxManager.diagnostics()};
  }""",kind)
  assert not errs,errs
  result.append({'mobile':mobile,'kind':kind,'report':outcome,'errors':errs});print(json.dumps(result[-1],ensure_ascii=True),flush=True)
  (root/'handoff'/'melee-integrated-mobile-receipt.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
  p.screenshot(path=str(root/'handoff'/('melee-integrated-mobile-'+kind+'.png')))
  p.close(run_before_unload=False)
 b.close()
h.shutdown()

