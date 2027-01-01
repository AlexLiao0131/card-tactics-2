const KEY="ct2.graphics.profile.v1";
const scenes=new WeakMap();
const HIGH=Object.freeze({id:"high",roleTextureVariant:"original",shadowSize:2048,grassClumpBudget:896,magicParticleSystems:4,magicParticlesPerSystem:24,tsunamiSprayMax:18,detailTextureSize:512});
const PERFORMANCE=Object.freeze({id:"performance",roleTextureVariant:"mobile",shadowSize:512,grassClumpBudget:448,magicParticleSystems:2,magicParticlesPerSystem:12,tsunamiSprayMax:8,detailTextureSize:128});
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
// Babylon 9.40's own light compiler reserves four uniform blocks and clamps
// lights against this capability, but its WebGL engine does not publish the
// per-stage limit. Query actual WebGL2 hardware before materials compile.
// Never guess a cap from UA or lower an already stricter engine limit.
export function publishWebGLUniformBufferStageCap(engine){
 const gl=engine?._gl,caps=engine?.getCaps?.();
 if(engine?.webGLVersion!==2||engine?.supportsUniformBuffers!==true||!gl?.getParameter||!caps||
   gl.MAX_VERTEX_UNIFORM_BLOCKS==null||gl.MAX_FRAGMENT_UNIFORM_BLOCKS==null)return null;
 try{
  const vertex=gl.getParameter(gl.MAX_VERTEX_UNIFORM_BLOCKS),fragment=gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_BLOCKS);
  if(!Number.isInteger(vertex)||vertex<=0||!Number.isInteger(fragment)||fragment<=0)return null;
  const old=caps.maxUniformBuffersPerShaderStage;
  const observed=Math.min(vertex,fragment);
  caps.maxUniformBuffersPerShaderStage=Number.isInteger(old)&&old>0?Math.min(old,observed):observed;
  return caps.maxUniformBuffersPerShaderStage;
 }catch{return null;}
}
// Keep the scene's spatial strongest-light selection in the very same budget
// as Babylon's PrepareDefinesForLights; unrelated material settings are intact.
export function getSceneLightShaderCapacity(scene,authored){
 const cap=scene?.getEngine?.()?.getCaps?.()?.maxUniformBuffersPerShaderStage;
 const limit=Number.isInteger(cap)&&cap>0?Math.max(1,cap-4):Infinity;
 return Math.min(Number.isFinite(authored)?Math.max(0,Math.floor(authored)):Infinity,limit);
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
// CSS-pixel quality tier, not devicePixelRatio. Never enable full Retina
// buffers as a reaction to a fast frame window.
const MOBILE_SHARP_SCALE=1;
const MOBILE_SHARP_MAX_PIXELS=450000;
const RECOVERY_WINDOWS=4, RECOVERY_COOLDOWN_WINDOWS=6;
export function createMobileRenderBudget(){
 let level=0,sharp=false,slowWindows=0,fastWindows=0,cooldown=0,blocked=()=>false;
 const scale=()=>sharp?MOBILE_SHARP_SCALE:MOBILE_SCALES[level];
 const changed=()=>{slowWindows=fastWindows=0;cooldown=RECOVERY_COOLDOWN_WINDOWS;return true;};
 return {
  get level(){return level;},get scale(){return scale();},
  get idlePoseSteps(){return level===0?12:level===1?6:1;},
  get maxConcurrentLoads(){return 1;},
  get loadRestDraws(){return level;},
  resetWindow(){slowWindows=fastWindows=0;},
  setRecoveryGuard(fn){blocked=typeof fn==="function"?fn:()=>false;},
  isRecoveryBlocked(){return blocked();},
  observe(count,wallMs,{allowRestore=false,allowSharp=false,sharpFits=true,longestGapMs=Infinity}={}){
   if(blocked()||!Number.isFinite(count)||!Number.isFinite(wallMs)||count<=0||wallMs<4500){slowWindows=fastWindows=0;return false;}
   // If orientation or viewport changes enlarge the optional tier, retreat
   // without waiting for FPS degradation. The original tiers remain intact.
   if(sharp&&!sharpFits){sharp=false;return changed();}
   if(cooldown>0)cooldown--;
   const fps=count*1000/wallMs;
   if(fps<27){
    fastWindows=0;
    if(++slowWindows<2)return false;
    if(sharp){sharp=false;return changed();}
    if(level<MOBILE_SCALES.length-1){level++;return changed();}
    slowWindows=0;return false;
   }
   slowWindows=0;
   const next=level>0?MOBILE_SCALES[level-1]:!sharp&&allowSharp&&sharpFits?MOBILE_SHARP_SCALE:null;
   // Require margin for the *next* raster area, plus sustained uninterrupted
   // draws. Recovery never outruns model allocation or resource growth.
   const headroom=next!==null&&fps>=Math.max(44,30*(next/scale())**2+4);
   if(!allowRestore||!headroom||!Number.isFinite(longestGapMs)||longestGapMs>80||cooldown>0){fastWindows=0;return false;}
   if(++fastWindows<RECOVERY_WINDOWS)return false;
   if(level>0)level--;else sharp=true;
   return changed();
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
  let allowRestore=false;
  try{
   const current=measureMobileSceneResources(scene),delta={};
   for(const key of tracked){
    const value=current[key];resourcePeaks[key]=Math.max(resourcePeaks[key]??0,value);
    delta[key]=previousResources?value-previousResources[key]:null;
   }
   const roster=rosterWorkload();
   allowRestore=!!previousResources&&roster!=null&&
    ['pending','running','waitingAttaches','restDraws'].every(key=>roster[key]===0)&&
    tracked.every(key=>Number.isFinite(delta[key])&&delta[key]<=0);
   previousResources=current;
   lastResources={...current,roster,fps:lastWindowFPS,level:budget.level,
    longestCompletedDrawGapMs:longestGapMs,resourcePeaks:{...resourcePeaks},resourceDelta:delta};
   if(globalThis.CardTacticsDiagnostics?.isEnabled?.()===true)
    globalThis.CardTacticsDiagnostics?.push?.('MOBILE_RENDER_RESOURCE_WINDOW',lastResources);
  }catch(_){lastResources=null;}
  const canvas=engine.getRenderingCanvas?.();
  const cssPixels=Number(canvas?.clientWidth)*Number(canvas?.clientHeight);
  const sharpFits=Number.isFinite(cssPixels)&&cssPixels>0&&cssPixels/(base*base)<=MOBILE_SHARP_MAX_PIXELS;
  const priorScale=budget.scale;
  if(budget.observe(count,elapsed,{allowRestore,allowSharp:sharpFits,sharpFits,longestGapMs})){
   apply();
   globalThis.CardTacticsDiagnostics?.resourceBoundary?.(budget.scale>priorScale?'MOBILE_RENDER_BUDGET_UP':'MOBILE_RENDER_BUDGET_DOWN',{level:budget.level,scale:budget.scale,skeletons:scene.skeletons?.length??null,animationGroups:scene.animationGroups?.length??null,textures:scene.textures?.length??null});
  }
  start=t;count=0;longestGapMs=0;
 });
 doc?.addEventListener?.('visibilitychange',reset);
 scene.onDisposeObservable.addOnce(()=>state.dispose());
 apply();return state;
}
