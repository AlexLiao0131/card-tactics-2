import {nativeSharedAsset} from "../assets/actors/native/resolved-shared-assets.mjs";

// Only the size-tested Reina opening asset set; do not instantiate a hidden rig.
const openingReinaBytes=4_500_000;
const openingReinaCard="reina_card";
const openingReinaFiles=["motion","head","outfit","hair","blouse","braid"].map(
  key=>nativeSharedAsset(`../assets/actors/native/reina/reference-assets/${key}.glb`,import.meta.url).href
);
let activeWarmup=null;

export async function warmOfflineOpeningBytes({
  playerHand,enemyHand,eligible,signal,fetchAsset=globalThis.fetch
}){
  // The offline runtime already owns these two arrays. Never send card IDs
  // anywhere or inspect a remote/PvP opponent view.
  if(![playerHand,enemyHand].some(hand=>Array.isArray(hand)&&hand.includes(openingReinaCard)))
    return {status:"skipped",bytes:0,files:0};
  let bytes=0,files=0;
  try{
    for(const url of openingReinaFiles){
      if(signal.aborted||!eligible())return {status:"cancelled",bytes,files};
      // Use the same local URLs and HTTP cache as reference-model.js. Do not
      // keep ArrayBuffers, decode GLBs, compile shaders or hold new GPU assets.
      const response=await fetchAsset(url,{cache:"default",mode:"cors",
        credentials:"same-origin",redirect:"error",priority:"low",signal});
      if(!response.ok||!response.body)return {status:"unavailable",bytes,files};
      const declared=Number(response.headers.get("Content-Length"));
      if(bytes+declared>openingReinaBytes){
        await response.body.cancel();return {status:"limit",bytes,files};
      }
      const reader=response.body.getReader();
      try{
        for(;;){
          if(signal.aborted||!eligible()){
            await reader.cancel();return {status:"cancelled",bytes,files};
          }
          const {done,value}=await reader.read();
          if(done)break;
          if(bytes+value.byteLength>openingReinaBytes){
            await reader.cancel();return {status:"limit",bytes,files};
          }
          bytes+=value.byteLength;
        }
      }finally{reader.releaseLock();}
      files++;
    }
    return {status:"ready",bytes,files};
  }catch{
    return {status:!signal.aborted&&eligible()?"unavailable":"cancelled",bytes,files};
  }
}

export function scheduleOfflineOpeningWarm({playerHand,enemyHand,eligible}){
  activeWarmup?.abort();
  if(![playerHand,enemyHand].some(hand=>Array.isArray(hand)&&hand.includes(openingReinaCard))||
    new URLSearchParams(globalThis.location?.search||"").get("offlineOpeningWarm")==="0"||
    globalThis.navigator?.connection?.saveData)return;
  if(typeof globalThis.fetch!=="function"||typeof globalThis.AbortController!=="function")return;
  const controller=new AbortController(),signal=controller.signal;
  activeWarmup=controller;
  let observer=null,deadline=null,cleaned=false;
  const canRun=()=>!document.hidden&&eligible();
  const stop=()=>controller.abort();
  const onVisibility=()=>{if(!canRun())stop();};
  const cleanup=()=>{
    if(cleaned)return;
    cleaned=true;
    document.removeEventListener("visibilitychange",onVisibility);
    window.removeEventListener("pagehide",stop);
    window.removeEventListener("cardtactics:battle-render",onVisibility);
    observer?.disconnect();
    clearTimeout(deadline);
    if(activeWarmup===controller)activeWarmup=null;
  };
  signal.addEventListener("abort",cleanup,{once:true});
  document.addEventListener("visibilitychange",onVisibility);
  window.addEventListener("pagehide",stop,{once:true});
  // Existing local render notices also fire when a real card enters targeting.
  window.addEventListener("cardtactics:battle-render",onVisibility);
  // A screen change cannot leave work in the background, and the entry
  // requestAnimationFrame still creates/resizes the existing renderer first.
  const screen=document.getElementById("battleScreen");
  if(screen&&typeof MutationObserver==="function"){
    observer=new MutationObserver(()=>{if(!canRun())stop();});
    observer.observe(screen,{attributes:true,attributeFilter:["class"]});
  }
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(signal.aborted||!canRun()){stop();return;}
    const started=performance.now();
    deadline=setTimeout(stop,7000);
    void warmOfflineOpeningBytes({playerHand,enemyHand,signal,eligible:canRun}).then(result=>{
      if(!signal.aborted&&canRun()){
        const diagnostics=globalThis.CardTacticsDiagnostics;
        diagnostics?.recordPerf?.("deployment.openingByteWarm",performance.now()-started);
        diagnostics?.push?.("OPENING_BYTE_WARM",result);
      }
    }).finally(cleanup);
  }));
}
