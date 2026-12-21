const KEY="ct2.graphics.profile.v1";
const scenes=new WeakMap();
const HIGH=Object.freeze({id:"high",roleTextureVariant:"original",shadowSize:2048,grassClumpBudget:896});
const PERFORMANCE=Object.freeze({id:"performance",roleTextureVariant:"mobile",shadowSize:512,grassClumpBudget:448});
const MOBILE_PERFORMANCE=Object.freeze({...PERFORMANCE,shadowSize:256});
const valid=value=>value==="high"||value==="performance"?value:"auto";
export function isMobileGraphicsDevice(nav=globalThis.navigator){
 return nav?.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod|Mobile/i.test(nav?.userAgent??"")||
  /Mac/i.test(nav?.platform??"")&&Number(nav?.maxTouchPoints??0)>1;
}
export function getGraphicsPreference(storage){
 try{return valid((storage??globalThis.localStorage)?.getItem(KEY));}catch{return "auto";}
}
export function chooseGraphicsProfile(pref="auto",nav=globalThis.navigator){
 pref=valid(pref);return pref==="performance"||pref==="auto"&&isMobileGraphicsDevice(nav)?PERFORMANCE:HIGH;
}
export function setSceneGraphicsProfile(scene,{storage,nav=globalThis.navigator}={}){
 const selected=chooseGraphicsProfile(getGraphicsPreference(storage),nav);
 const mode=selected.id==='performance'&&isMobileGraphicsDevice(nav)?MOBILE_PERFORMANCE:selected;
 scenes.set(scene,mode);
 if(mode===MOBILE_PERFORMANCE)attachMobileRenderBudget(scene);
 else mobileBudgets.get(scene)?.dispose();
 return mode;
}
// Native asset labs and old tests only use the original art unless a battle sets a profile.
export function getSceneGraphicsProfile(scene){return scenes.get(scene)??HIGH;}
export function bindGraphicsSettings(panel,{storage,nav=globalThis.navigator}={}){
 if(!panel||panel.querySelector("#graphicsProfileSelect"))return false;
 const doc=panel.ownerDocument,label=doc.createElement("label"),title=doc.createElement("span"),select=doc.createElement("select");
 title.textContent="畫質與效能";select.id="graphicsProfileSelect";
 const selected=chooseGraphicsProfile("auto",nav).id==="performance"?"效能優先":"高畫質";
 for(const [value,text] of [["auto","自動（"+selected+"）"],["performance","效能優先"],["high","高畫質"]]){
  const option=doc.createElement("option");option.value=value;option.textContent=text;select.append(option);
 }
 select.value=getGraphicsPreference(storage);label.append(title,select);panel.append(label);
 const note=doc.createElement("p");note.textContent="下次進入戰鬥時生效。";panel.append(note);
 select.addEventListener("change",()=>{try{(storage??globalThis.localStorage).setItem(KEY,valid(select.value));}
 catch{select.value=getGraphicsPreference(storage);note.textContent="此瀏覽器無法儲存畫質設定。";}});
 return true;
}

// Candidate mobile policy: a 30 FPS target, not a presumed VRAM limit.
// Only this scene's completed draws count; no independent render clock.
const mobileBudgets=new WeakMap();
const MOBILE_SCALES=Object.freeze([.85,.75,.65]);
export function createMobileRenderBudget(){
 let level=0,slowWindows=0,blocked=()=>false;
 return {
  get level(){return level;},get scale(){return MOBILE_SCALES[level];},
  get idlePoseSteps(){return level===0?12:level===1?6:1;},
  get maxConcurrentLoads(){return 1;},
  get loadRestDraws(){return level;},
  resetWindow(){slowWindows=0;},
  setRecoveryGuard(fn){blocked=typeof fn==="function"?fn:()=>false;},
  isRecoveryBlocked(){return blocked();},
  observe(count,wallMs){
   if(!Number.isFinite(count)||!Number.isFinite(wallMs)||count<=0||wallMs<4500||count*1000/wallMs>=27){slowWindows=0;return false;}
   if(++slowWindows<2||level===MOBILE_SCALES.length-1)return false;
   slowWindows=0;level++;return true;
  }
 };
}
export function getSceneMobileRenderBudget(scene){return mobileBudgets.get(scene)??null;}
export function quantizeIdlePhase(phase,steps){
 if(!Number.isFinite(phase)||!Number.isInteger(steps)||steps<1)return phase;
 return Math.floor(Math.max(0,Math.min(1,phase))*steps)/steps;
}
// Residency counters describe the scene, not the driver's free memory. A shared
// geometry/texture is counted once; per-instance drawing/skinning stays separate.
export function measureMobileSceneResources(scene){
 const geometry=new Set(),skeletons=new Set(),visibleSkeletons=new Set(),textures=new Set();
 let residentVertices=0,residentIndices=0,drawVertices=0,drawIndices=0,drawPrimitives=0,skinnedVertices=0,skinnedPrimitives=0,bones=0,textureRGBA8Bytes=0,unknownTextureSizes=0;
 for(const m of scene?.meshes??[]){
  if(m?.isDisposed?.())continue;
  const v=Math.max(0,Number(m.getTotalVertices?.()??0)||0),g=m.geometry;
  const i=Math.max(0,Number(m.getTotalIndices?.()??0)||0);
  if(g&&!geometry.has(g)){geometry.add(g);residentVertices+=v;residentIndices+=i;}
  const visible=m.isVisible!==false&&m.isEnabled?.()!==false&&Number(m.visibility??1)>0;
  if(visible&&v){const parts=Math.max(1,m.subMeshes?.length??1);drawVertices+=v;drawIndices+=i;drawPrimitives+=parts;if(m.skeleton){skinnedVertices+=v;skinnedPrimitives+=parts;visibleSkeletons.add(m.skeleton);}}
  if(m.skeleton&&!skeletons.has(m.skeleton)){skeletons.add(m.skeleton);bones+=m.skeleton.bones?.length??0;}
 }
 for(const t of scene?.skeletons??[]){if(!skeletons.has(t)){skeletons.add(t);bones+=t.bones?.length??0;}}
 const cached=scene?.getEngine?.()?.getLoadedTexturesCache?.()??[];
 for(const t of [...cached,...(scene?.textures??[]).map(t=>t.getInternalTexture?.()??t)]){
  if(!t||textures.has(t))continue;textures.add(t);
  const w=Number(t.width??t.getSize?.()?.width),h=Number(t.height??t.getSize?.()?.height);
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0){unknownTextureSizes++;continue;}
  const faces=t.isCube?6:1,depth=Math.max(1,Number(t.depth)||1);
  // RGBA8-equivalent only; compressed/depth/float allocation, driver overhead
  // and real mipmap residence may differ. No pretend GPU memory ceiling.
  let pixels=w*h;if(t.generateMipMaps!==false){let x=w,y=h;while(x>1||y>1){x=Math.max(1,Math.floor(x/2));y=Math.max(1,Math.floor(y/2));pixels+=x*y;}}
  textureRGBA8Bytes+=pixels*4*faces*depth;
 }
 return {geometries:geometry.size,residentVertices,residentIndices,drawVertices,drawIndices,drawPrimitives,skinnedVertices,skinnedPrimitives,skeletons:skeletons.size,visibleSkeletons:visibleSkeletons.size,bones,textures:textures.size,textureRGBA8Bytes,unknownTextureSizes,animationGroups:scene?.animationGroups?.length??0};
}
export function mobileIdlePhase(phase,budget){
 return budget?.level>=2?0:quantizeIdlePhase(phase,budget?.idlePoseSteps);
}
export function attachMobileRenderBudget(scene,{now=()=>performance.now(),doc=globalThis.document}={}){
 const existing=mobileBudgets.get(scene);if(existing)return existing;
 const engine=scene?.getEngine?.();
 if(!engine?.getHardwareScalingLevel||!engine?.setHardwareScalingLevel||
    !scene?.onAfterRenderObservable?.add||!scene?.onDisposeObservable?.addOnce||
    !engine?.onEndFrameObservable?.add||!engine?.onContextLostObservable?.add||!engine?.onContextRestoredObservable?.add)return null;
 const base=engine.getHardwareScalingLevel();if(!Number.isFinite(base)||base<=0)return null;
 const budget=createMobileRenderBudget();let lost=false,held=false,disposed=false,drawn=false,start=null,last=null,count=0;
 let rosterWorkload=()=>null,lastResources=null,lastWindowFPS=null,longestGapMs=0,previousResources=null;
 // Fixed-size high-water evidence, not a driver memory limit or unbounded log.
 const resourcePeaks=Object.create(null);
 const tracked=['residentVertices','residentIndices','drawVertices','drawIndices','drawPrimitives','skinnedVertices','skinnedPrimitives','skeletons','visibleSkeletons','bones','textures','textureRGBA8Bytes','animationGroups'];
 const handles=[];
 const add=(obs,fn)=>{const h=obs.add(fn);handles.push([obs,h]);};
 const reset=()=>{start=last=null;count=0;longestGapMs=0;drawn=false;lastWindowFPS=null;previousResources=null;budget.resetWindow();};
 const apply=()=>engine.setHardwareScalingLevel(base/budget.scale);
 const state={get level(){return budget.level;},get scale(){return budget.scale;},get idlePoseSteps(){return budget.idlePoseSteps;},get maxConcurrentLoads(){return budget.maxConcurrentLoads;},
  get lastResources(){return lastResources;},
  // Preserve V7 FULL's 0/1/2 completed-draw spacing. If measured FPS
  // recovers to the existing target band, stop adding rest draws to future
  // allocations; an already-armed rest is allowed to finish. Recovery or
  // missing frames reset evidence, so the last validated level is used.
  get loadRestDraws(){return lastWindowFPS!==null&&lastWindowFPS>=27?0:budget.loadRestDraws;},
  setRosterWorkload(fn){rosterWorkload=typeof fn==='function'?fn:()=>null;},
  setRecoveryHeld(value){const next=!!value;if(held!==next){held=next;reset();}},
  setRecoveryGuard(fn){budget.setRecoveryGuard(fn);},
  dispose(){if(disposed)return;disposed=true;for(const [o,h] of handles)o.remove(h);doc?.removeEventListener?.('visibilitychange',reset);mobileBudgets.delete(scene);}};
 mobileBudgets.set(scene,state);
 add(scene.onAfterRenderObservable,()=>{drawn=true;});
 add(engine.onContextLostObservable,()=>{lost=true;reset();});
 add(engine.onContextRestoredObservable,()=>{lost=false;reset();});
 add(engine.onEndFrameObservable,()=>{
  if(disposed)return;
  if(lost||held||budget.isRecoveryBlocked()||doc?.hidden||!drawn){reset();return;}
  drawn=false;const t=now();
  // Missing draws, context recovery and visibility changes already reset
  // this window. A long interval BETWEEN two valid active completed draws
  // is evidence of a stall, not a reason to erase all observed pressure.
  if(!Number.isFinite(t)||(last!==null&&t<last)){reset();return;}
  if(start===null){start=last=t;return;}
  if(last!==null)longestGapMs=Math.max(longestGapMs,t-last);
  last=t;count++;
  const elapsed=t-start;if(elapsed<5000)return;
  lastWindowFPS=count*1000/elapsed;
  // The existing completed-frame cadence also owns the resource snapshot.
  // Diagnostic failure must not interrupt rendering or admission.
  try{
   const current=measureMobileSceneResources(scene),delta={};
   for(const key of tracked){
    const value=current[key];resourcePeaks[key]=Math.max(resourcePeaks[key]??0,value);
    delta[key]=previousResources?value-previousResources[key]:null;
   }
   previousResources=current;
   lastResources={...current,roster:rosterWorkload(),fps:lastWindowFPS,level:budget.level,
    longestCompletedDrawGapMs:longestGapMs,resourcePeaks:{...resourcePeaks},resourceDelta:delta};
   if(globalThis.CardTacticsDiagnostics?.isEnabled?.()===true)
    globalThis.CardTacticsDiagnostics?.push?.('MOBILE_RENDER_RESOURCE_WINDOW',lastResources);
  }catch(_){lastResources=null;}
  if(budget.observe(count,elapsed)){
   apply();
   globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MOBILE_RENDER_BUDGET_DOWN',{level:budget.level,scale:budget.scale,skeletons:scene.skeletons?.length??null,animationGroups:scene.animationGroups?.length??null,textures:scene.textures?.length??null});
  }
  start=t;count=0;longestGapMs=0;
 });
 doc?.addEventListener?.('visibilitychange',reset);
 scene.onDisposeObservable.addOnce(()=>state.dispose());
 apply();return state;
}
