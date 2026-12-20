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
  get idlePoseSteps(){return level===0?12:6;},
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
export function attachMobileRenderBudget(scene,{now=()=>performance.now(),doc=globalThis.document}={}){
 const existing=mobileBudgets.get(scene);if(existing)return existing;
 const engine=scene?.getEngine?.();
 if(!engine?.getHardwareScalingLevel||!engine?.setHardwareScalingLevel||
    !scene?.onAfterRenderObservable?.add||!scene?.onDisposeObservable?.addOnce||
    !engine?.onEndFrameObservable?.add||!engine?.onContextLostObservable?.add||!engine?.onContextRestoredObservable?.add)return null;
 const base=engine.getHardwareScalingLevel();if(!Number.isFinite(base)||base<=0)return null;
 const budget=createMobileRenderBudget();let lost=false,held=false,disposed=false,drawn=false,start=null,last=null,count=0;
 const handles=[];
 const add=(obs,fn)=>{const h=obs.add(fn);handles.push([obs,h]);};
 const reset=()=>{start=last=null;count=0;drawn=false;budget.resetWindow();};
 const apply=()=>engine.setHardwareScalingLevel(base/budget.scale);
 const state={get level(){return budget.level;},get scale(){return budget.scale;},get idlePoseSteps(){return budget.idlePoseSteps;},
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
  // Background suspension or a missing frame invalidates the current window.
  if(last!==null&&t-last>1000){reset();}
  if(start===null)start=t;last=t;count++;
  const elapsed=t-start;if(elapsed<5000)return;
  if(budget.observe(count,elapsed)){
   apply();
   globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MOBILE_RENDER_BUDGET_DOWN',{level:budget.level,scale:budget.scale,skeletons:scene.skeletons?.length??null,animationGroups:scene.animationGroups?.length??null,textures:scene.textures?.length??null});
  }
  start=t;count=0;
 });
 doc?.addEventListener?.('visibilitychange',reset);
 scene.onDisposeObservable.addOnce(()=>state.dispose());
 apply();return state;
}
