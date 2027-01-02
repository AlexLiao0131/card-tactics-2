import {getSceneGraphicsProfile,getSceneMobileRenderBudget,mobileIdlePhase} from "./graphics-profile.js";
import { shareRosterTemplateGeometry } from '../assets/actors/native/native-resource-lifetime.mjs';
import { ELEVATION_HEIGHT,TILE_SIZE } from "./coordinate-system.js";
// Local battle-test opt-in only. Owns skinned presentation, never gameplay.
import { GROUND_GAIT,MODEL_ROUTES,isCommittedCombatMotion,idleEffectMotion,idleEffectLoopPhase,mobilityMotion,motionBeat,resolveActor,sampleMotionPhase,heldObjectMotion,isWaveSweep,isForcedDisplacement,selectMotion,rosterAssetId,rosterVariantMeshHidden } from "./roster-battle-routes.js";
import {bindIntegratedColin} from "./roster-integrated-colin.js";
import { NATIVE_ROUTES,nativeBattleRoute,loadNativeActor } from "./roster-native-factories.js";
const BAKED_NATIVE_IDS=new Set(['livia','reina','ophi','leon','kahn','colin']);
// Exact native battle frame: [height, floor] read before any pose sampling.
// GLB export includes zero-scale inactive equipment in bind bounding boxes.
const INTEGRATED_NATIVE_FRAME=Object.freeze({"livia":[1.7811965965665877,-0.003967168275266886],"reina":[1.871381247992768,-0.003967168275266886],"ophi":[1.7811964773572981,-0.003967168275266886],"leon":[1.8436888451687992,-0.0039674038998782635],"kahn":[1.8436888451687992,-0.0039674038998782635],"colin":[1.8436888451687992,-0.0039674038998782635]});
const base = new URL('../assets/actors/pilot/',import.meta.url);
let loaderReady,meshoptReady;
// Short fog/reveal reuse window for mobile. Never evict visible users or card warmups.
const MOBILE_FOG_IDLE_LIMIT=2,MOBILE_FOG_IDLE_MS=4000;
// A desktop original-texture GLB is much larger than its mobile variant.
// Keep a short, bounded visibility-reuse lease, not ten unowned templates.
const DESKTOP_FOG_IDLE_LIMIT=2,DESKTOP_FOG_IDLE_MS=8000;
function useMobileFogCache(nav=globalThis.navigator){
 return /Android|iPhone|iPad|iPod/i.test(nav?.userAgent??'')||
  /Mac/i.test(nav?.platform??'')&&(nav?.maxTouchPoints??0)>1;
}
const ASSET_RETRY_DELAYS=[500,1600];
class RosterAssetTransportError extends Error{}
class RosterLoadAbandoned extends Error{}
function isTransientAssetError(error){
 for(let current=error,depth=0;current&&depth<5;current=current.innerError??current.cause,depth++){
  if(current instanceof RosterAssetTransportError)return true;
  // Babylon wraps LoadFileError and exposes the failed XMLHttpRequest.
  // Do not retry missing files, invalid GLBs, animations, or renderer bugs.
  const status=current.request?.status??current.response?.status??current.status;
  if(Number.isInteger(status))return status===0||status===408||status===429||status>=500&&status<=599;
  // Native factories also use Fetch, which can reject without an XHR status.
  const message=current.message;
  if(current.name==='TypeError'&&/^(?:Load failed|Failed to fetch|NetworkError when attempting to fetch resource\.?|Network request failed)$/i.test(message))return true;
  const declared=/^Colin animation HTTP (\d{3})$/.exec(message);
  if(declared){const code=Number(declared[1]);return code===408||code===429||code>=500&&code<=599;}
 }
 return false;
}
function loadScript(name){
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL(name,base).href;
  script.onload=resolve;
  script.onerror=()=>{script.remove?.();reject(new RosterAssetTransportError(name+' unavailable'));};
  document.head.append(script);
 });
}
function enableLoader(){
 // A failed script load must not poison the page-wide loader cache.
 if(!loaderReady)loaderReady=loadScript('loader.js').catch(error=>{
  if(isTransientAssetError(error))loaderReady=null;
  throw error;
 });
 return loaderReady;
}
function enableNativeLoader(){
 if(!meshoptReady)meshoptReady=enableLoader().then(async()=>{
  const asset=new URL('meshopt_decoder.js',base).href;
  if(BABYLON.MeshoptCompression)BABYLON.MeshoptCompression.Configuration.decoder.url=asset;
  if(!globalThis.MeshoptDecoder)await loadScript('meshopt_decoder.js');
  if(!globalThis.MeshoptDecoder?.ready)throw new Error('Meshopt decoder missing');
  await globalThis.MeshoptDecoder.ready;
 }).catch(error=>{
  if(isTransientAssetError(error))meshoptReady=null;
  throw error;
 });
 return meshoptReady;
}



/**
 * Own every queued URL-texture rebuild through completion or cancellation.
 * Babylon 9.40.0 InternalTexture._rebuild() accepts an async callback but
 * attaches only a success handler. Rejecting or abandoning that promise is
 * unsafe, and a late proxy could swap stale GPU hardware into a newer context.
 * Use the same native URL-create/swap contract for ready, reproducible URL
 * textures, not just the canonical roster pool. Non-pooled glTF images and
 * map/UI-scene textures otherwise bypass the bounded queue during restoration.
 * Non-URL, initially unfinished, special lighting and custom-owned textures
 * retain Babylon's native rebuild. Other engine versions remain untouched.
 */
export function attachRosterTextureRecovery(scene, version, textureDirtyFlag){
 if(version!=='9.40.0'||typeof scene?.onDisposeObservable?.addOnce!=='function')return;
 const engine=scene.getEngine();
 if(!engine.onContextLostObservable?.add||!engine.onContextRestoredObservable?.add||
    typeof engine.getLoadedTexturesCache!=='function'||typeof engine.createTexture!=='function')return;
 const prior=new WeakSet(),proxies=new WeakSet(),released=new WeakSet();
 let generation=null,sequence=0,disposed=false;
 const isLive=t=>!!t&&engine.getLoadedTexturesCache().includes(t);
 const lostContext=()=>engine._gl?.isContextLost?.()===true;
 const diagnostics=(type,run,detail={})=>globalThis.CardTacticsDiagnostics?.push?.(type,{
  subsystem:'rosterTextureRecovery',generation:run.id,queued:run.jobs.length,active:run.active.size,
  completed:run.completed,failed:run.failed,canceled:run.canceled,...detail});
 function releaseProxy(proxy){
  // Native _swapAndDie removes a transferred proxy from the cache; disposing
  // that object would destroy the original texture's newly owned hardware.
  if(!proxy||released.has(proxy)||!isLive(proxy))return;
  released.add(proxy);proxy.dispose();
 }
 function restoreHook(texture,hook){
  if(texture._rebuild!==hook.wrapper)return;
  if(hook.own)Object.defineProperty(texture,'_rebuild',hook.own);
  else delete texture._rebuild;
 }
 function clearHooks(run){
  for(const [texture,hook] of run.hooks)restoreHook(texture,hook);
  run.hooks.clear();
 }
 function clearAttempt(job,disposeProxy){
  const a=job.attempt;
  if(!a)return;
  job.attempt=null;a.closed=true;clearTimeout(a.watchdog);
  if(disposeProxy)releaseProxy(a.proxy);
 }
 function stop(reason){
  const run=generation;if(!run)return;
  // Invalidate before disposal: disposal or a decoder may synchronously call
  // back into the old attempt. It is never allowed to publish again.
  generation=null;clearTimeout(run.next);run.next=null;
  run.canceled+=run.hooks.size+run.jobs.length+run.active.size;
  clearHooks(run);run.jobs.length=0;
  for(const job of run.active){clearTimeout(job.retry);clearAttempt(job,true);}
  run.active.clear();
  if(reason)diagnostics('ROSTER_TEXTURE_RECOVERY_ABORTED',run,{reason});
 }
 function queueDrain(run){
  if(generation!==run||!run.resumed||run.next!==null)return;
  run.next=setTimeout(()=>{run.next=null;drain(run);},0);
 }
 function finish(run,job,status){
  if(!run.active.delete(job))return;
  clearTimeout(job.retry);job.retry=null;
  if(status==='success')run.completed++;
  else if(status==='failed')run.failed++;
  else run.canceled++;
  queueDrain(run);
 }
 function valid(run,job){return !disposed&&generation===run&&run.resumed&&!lostContext()&&isLive(job.texture);}
 function load(run,job){
  job.retry=null;
  if(!valid(run,job)){finish(run,job,'canceled');return;}
  const texture=job.texture,a={proxy:null,closed:false,watchdog:null};
  job.attempt=a;job.tries++;
  let creating=true,early=null;
  function settle(ok,result,reason){
   // Native createTexture can call back synchronously, before its return value.
   if(creating){if(!early)early={ok,result,reason};return;}
   if(a.closed){releaseProxy(result);return;}
   if(job.attempt!==a||!valid(run,job)){
    clearAttempt(job,true);releaseProxy(result);finish(run,job,'canceled');return;
   }
   if(ok&&result&&isLive(result)&&typeof result._swapAndDie==='function'){
    try{
     // Same transfer as Babylon 9.40.0's InternalTextureSource.Url branch.
     result._swapAndDie(texture,false);texture.isReady=true;
     clearAttempt(job,false);finish(run,job,'success');return;
    }catch(error){reason=String(error?.message||error);}
   }
   clearAttempt(job,true);releaseProxy(result);
   // Retry an explicit loader failure once, as before. A timed-out decoder
   // may still be running underneath Babylon; do not start another copy.
   if(reason!=='timeout'&&job.tries===1&&valid(run,job)){
    job.retry=setTimeout(()=>load(run,job),0);return;
   }
   texture.isReady=false;
   diagnostics('ROSTER_TEXTURE_REBUILD_FAILED',run,{url:texture.url,reason:reason||'invalid proxy'});
   finish(run,job,'failed');
  }
  try{
   a.proxy=engine.createTexture(texture._originalUrl??texture.url,!texture.generateMipMaps,
    texture.invertY,null,texture.samplingMode,result=>settle(true,result),
    (message,error)=>settle(false,null,String(message||error||'decoder error')),
    texture._buffer,undefined,texture.format,texture._extension,
    undefined,undefined,undefined,texture._useSRGBBuffer);
   if(a.proxy)proxies.add(a.proxy);
  }catch(error){early={ok:false,result:null,reason:String(error?.message||error)};}
  creating=false;
  if(a.closed||generation!==run){releaseProxy(a.proxy);releaseProxy(early?.result);return;}
  if(early){settle(early.ok,early.result,early.reason);return;}
  // A callback-less decoder must not strand the recovery queue indefinitely.
  // This is a liveness watchdog, not a GPU size or frame-rate tuning value.
  a.watchdog=setTimeout(()=>settle(false,null,'timeout'),10000);
 }
 function drain(run){
  if(generation!==run||!run.resumed||lostContext())return;
  while(run.active.size<6&&run.jobs.length){
   const job=run.jobs.shift();
   if(!isLive(job.texture)){run.canceled++;continue;}
   run.active.add(job);load(run,job);
  }
 }
 const lost=engine.onContextLostObservable.add(()=>{
  stop('new context loss');
  if(disposed)return;
  const textures=[...new Set(engine.getLoadedTexturesCache())];
  const run=generation={id:++sequence,hooks:new Map(),jobs:[],active:new Set(),next:null,resumed:false,
   completed:0,failed:0,canceled:0,used:false,reported:false,
   hadBrdf:textures.some(t=>/^data:EnvironmentBRDFTexture\d+$/.test(t.url??''))};
  let pendingURL=0,unmanagedURL=0,pooledURL=0;
  for(const texture of textures){
   if(texture.source!==1||proxies.has(texture))continue;
   const url=texture._originalUrl??texture.url;
   // A GLB image may have an arbitrary synthetic data: name and a retained
   // ArrayBufferView; ordinary external URLs can be reloaded without a buffer.
   // Do not take ownership of special generated BRDF or expired blob sources.
   const reproducible=typeof url==='string'&&url.length>0&&
    !/^data:EnvironmentBRDFTexture\d+$/.test(texture.url??'')&&
    (texture._buffer!=null||!/^(?:data:|blob:)/i.test(url)||/^data:[^,]*,/i.test(url));
   if(texture.onRebuildCallback!=null||typeof texture._rebuild!=='function'||!reproducible){unmanagedURL++;continue;}
   if(!texture.isReady&&!prior.has(texture)){pendingURL++;continue;}
   const hook={own:Object.getOwnPropertyDescriptor(texture,'_rebuild'),wrapper:null};
   hook.wrapper=function(){
    restoreHook(texture,hook);run.hooks.delete(texture);
    if(generation!==run||!isLive(texture))return;
    // Exact readiness/sampler invalidation from the version-pinned native
    // InternalTexture._rebuild. Do not replace the original wrapper/material.
    texture.isReady=false;texture._cachedCoordinatesMode=null;
    texture._cachedWrapU=null;texture._cachedWrapV=null;texture._cachedWrapR=null;
    texture._cachedAnisotropicFilteringLevel=null;
    run.used=true;run.jobs.push({texture,tries:0,attempt:null,retry:null});
   };
   try{texture._rebuild=hook.wrapper;}catch(_){continue;}
   if(texture._rebuild!==hook.wrapper)continue;
   prior.add(texture);run.hooks.set(texture,hook);
   if(/^data:ct2-roster-image\/\d+\/\d+#image0$/.test(texture.url??''))pooledURL++;
  }
  diagnostics('ROSTER_TEXTURE_RECOVERY_BEGIN',run,{scheduled:run.hooks.size,pooledURL,
   otherURL:run.hooks.size-pooledURL,pendingURL,unmanagedURL});
 });
 const isBusy=()=>!!generation&&(!generation.resumed||generation.jobs.length>0||generation.active.size>0||generation.hooks.size>0);
 // The draw gate must be able to finish recovery before any scene.render().
 // Keep the observer for existing callers, but do not require a draw to rebind.
 function prepareFrame(){
  const run=generation;
  if(!run)return !lostContext();
  if(!run.resumed||isBusy()||lostContext())return false;
  if(!run.reported){
   run.reported=true;diagnostics('ROSTER_TEXTURE_RECOVERY_END',run);
  }
  if(!run.used){stop();return true;}
  const brdf=engine.getLoadedTexturesCache().filter(t=>/^data:EnvironmentBRDFTexture\d+$/.test(t.url??''));
  if(run.hadBrdf&&(!brdf.length||brdf.some(t=>!t.isReady||!t._hardwareTexture?.underlyingResource)))return false;
  if(Number.isFinite(textureDirtyFlag))scene.markAllMaterialsAsDirty(textureDirtyFlag);
  scene.resetCachedMaterial?.();engine.wipeCaches?.(true);
  stop();return true;
 }
 const beforeRender=scene.onBeforeRenderObservable?.add?.(prepareFrame);
 const restored=engine.onContextRestoredObservable.add(()=>{
  const run=generation;if(!run||lostContext())return;
  // Babylon calls the observer after native rebuild but before clearing its
  // internal context-lost flag. Start GPU uploads outside that callback.
  clearHooks(run);run.resumed=true;queueDrain(run);
 });
 scene.onDisposeObservable.addOnce(()=>{
  disposed=true;stop('scene disposed');engine.onContextLostObservable.remove(lost);engine.onContextRestoredObservable.remove(restored);
  if(beforeRender!=null)scene.onBeforeRenderObservable.remove(beforeRender);
 });
 return Object.freeze({isBusy,prepareFrame});
}



// Originals remain canonical. Optimize only validated variants and devices
// with a supported GPU block format; other loads keep the normal path.
const COMPRESSED_ROSTER_ROUTES=new Set(["vampire_swordsman","vampire_assassin","vampire_blood_mage","ophi_eagle","cassandra", "cat_thief_hero", "safiya", "elf_shapeshifter", "elf_priest", "imperial_swordsman", "imperial_archer", "imperial_spearman", "imperial_hammer", "nereia", "magda", "sea_crab_guard", "avreshi", "alchemist", "angel_archer_hero", "church_apprentice", "church_bishop", "church_heavy_knight", "church_saint", "church_templar", "church_templar_hero", "elf_guard", "imperial_cavalry", "imperial_heavy_guard", "imperial_mage", "seraphina", "velsa", "viola"]);
const MOBILE512_VARIANTS=new Set(["vampire_swordsman","vampire_assassin","vampire_blood_mage","alchemist", "ancient_treant", "angel_archer_hero", "avreshi", "avreshi_seal", "cassandra", "cat_thief_hero", "church_apprentice", "church_bishop", "church_heavy_knight", "church_saint", "church_templar", "church_templar_hero", "demon_succubus", "demon_warrior", "elf_guard", "elf_priest", "elf_ranger", "elf_shapeshifter", "felguard", "imperial_archer", "imperial_cavalry", "imperial_hammer", "imperial_heavy_guard", "imperial_mage", "imperial_spearman", "imperial_swordsman", "magda", "nereia", "safiya", "sea_crab_guard", "sea_merfolk_spearman", "sea_siren", "sea_tide_mage", "seraphina", "velsa", "viola"]);
// V11 mobile-only RGBA assets; no speculative KTX2 requests.
const MOBILE_CREATURE_RGBA_VARIANTS=new Set(["angel_penitent","angel_penitent_redeemed","angel_judicator","angel_sentinel","angel_soulkeeper","vampire_gargoyle","beast_centaur_shared","beast_foxkin","beast_boarkin","beast_catkin","beast_moon_priest","beast_wolfkin","forest_beast","demon_imp","elf_shapeshifter_bear","lava_stone_giant","ancient_red_dragon","ophi_eagle","avreshi_raven","water_lurker"]);
function chooseCompressedRoster(id,policy,caps){
 if(!COMPRESSED_ROSTER_ROUTES.has(id)||policy==='0')return null;
 if(caps?.astc&&(policy==='1'||policy==='mobile')||caps?.bptc&&policy==='1')
  return id+'-uastc.glb';
 return null;
}
function isKtx2(t){
 const b=t?._buffer;
 return ArrayBuffer.isView(b)&&b[0]===171&&b[1]===75&&b[2]===84&&b[3]===88&&b[4]===32&&b[5]===50&&b[6]===48&&b[7]===187;
}
function hasGpuCompressedRosterTextures(asset){
 let counted=0;
 for(const texture of asset?.textures??[]){
  const t=texture.getInternalTexture?.();
  if(!t)continue;
  const compressed=[0x8e8c,0x8e8d,0x93b0,0x93d0].includes(t._uploadedCompressedFormat);
  if(isKtx2(t)&&(!t.isReady||!compressed))return false;
  if(t.isReady&&compressed)counted++;
 }
 // Some authored variants are not instantiated in every form/pose.
 // Never require an unloaded image, but all used KTX2 images must be compressed.
 return counted>0;
}

let rosterImagePoolSerial=0;
/**
 * Babylon gives embedded glTF images a new URL namespace on every import.
 * Intern identical encoded images for this battle scene so Babylon can reuse
 * the internal GPU allocation. Each material keeps its own Texture wrapper,
 * UV transforms and disposal ownership. Never share canvases/render targets.
 */
export function attachRosterImagePool(scene,pluginActivated,allowRecoveryReuse=false){
 if(!scene?.onDisposeObservable||!pluginActivated?.add||typeof WeakRef!=='function')return;
 const engine=scene.getEngine(),buckets=new Map(),plugins=new Map(),namespace=++rosterImagePoolSerial;
 const watching=new WeakSet(),stopWaiting=new Set();
 let sequence=0,active=true;
 let repair=null;
 const onLoss=allowRecoveryReuse&&engine.onContextLostObservable?.add?.(()=>{
  const live=new Set(engine.getLoadedTexturesCache?.()??[]);
  const originals=new WeakSet();
  for(const list of buckets.values())for(const entry of list){
   const t=entry.internal.deref();if(t&&live.has(t)&&t.isReady)originals.add(t);
  }
  repair={originals,deadline:Infinity};
 });
 const onResume=allowRecoveryReuse&&engine.onContextRestoredObservable?.add?.(()=>{
  if(repair)repair.deadline=performance.now()+4000;
 });
 const observe=loader=>{
  const loaded=loader?.onTextureLoadedObservable;
  if(!loaded?.add||plugins.has(loaded))return;
  const watch=loaded.add(texture=>{
   if(texture.getScene?.()!==scene||typeof texture.updateURL!=='function'||watching.has(texture))return;
   watching.add(texture);
   const own=Object.getOwnPropertyDescriptor(texture,'updateURL');
   const original=texture.updateURL;
   // glTF emits this observer synchronously before its asynchronous first
   // upload. Restore the wrapper method before doing any Babylon work.
   texture.updateURL=function(url,bytes,...tail){
    if(own)Object.defineProperty(this,'updateURL',own);else delete this.updateURL;
    if(!active||typeof url!=='string'||!/^data:.*#image[0-9]+$/.test(url)||
       !(bytes instanceof Uint8Array)||tail.some(v=>v!=null))return original.call(this,url,bytes,...tail);
    // Babylon glTF loadBufferViewAsync returns a view into the GLB binary.
    // Texture.updateURL/createTexture retain that view for context recovery.
    // An image must own only its encoded bytes, not the entire GLB allocation.
    const compact=payload=>payload.byteOffset===0&&payload.byteLength===payload.buffer.byteLength?
      payload:new Uint8Array(payload);
    const keep=()=>original.call(this,url,compact(bytes),...tail);
    const webp=bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80;
    const jpeg=this._mimeType==='image/jpeg'&&bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    const ktx2=this._mimeType==='image/ktx2'&&bytes.length>=68&&
      bytes[0]===0xab&&bytes[1]===0x4b&&bytes[2]===0x54&&bytes[3]===0x58&&
      bytes[4]===0x20&&bytes[5]===0x32&&bytes[6]===0x30&&bytes[7]===0xbb&&
      bytes[8]===0x0d&&bytes[9]===0x0a&&bytes[10]===0x1a&&bytes[11]===0x0a;
    if(!webp&&!jpeg&&!ktx2)return keep(); // Exact same image bytes and GPU settings only.
    const cache=engine.getLoadedTexturesCache?.();
    if(!Array.isArray(cache))return keep();
    const live=new Set(cache);
    // Weak associations do not retain a GLB or a released GPU texture. The
    // original Babylon texture keeps its encoded image for context reloads.
    for(const [key,list] of buckets){
     const remaining=list.filter(x=>x.bytes.deref()&&live.has(x.internal.deref()));
     if(remaining.length)buckets.set(key,remaining);else buckets.delete(key);
    }
    let hash=2166136261;
    for(let i=0;i<bytes.length;i++)hash=Math.imul(hash^bytes[i],16777619);
    const settings=[this.noMipmap,this._noMipmap,this._invertY,this.samplingMode,
     this._useSRGBBuffer,this._format,this.wrapU,this.wrapV,this._mimeType];
    const key=JSON.stringify([bytes.length,hash>>>0,settings]),list=buckets.get(key)||[];
    const matches=list.filter(x=>x.bytes.deref()?.every((value,index)=>value===bytes[index]));
    const loaded=matches.find(x=>x.internal.deref()?.isReady);
    const publish=(reuse)=>{
     const canonical=reuse?.url??('data:ct2-roster-image/'+namespace+'/'+ ++sequence+'#image0');
     // Exact byte/settings match was checked above. Use the canonical compact
     // bytes when available, rather than retain another copy or GLB view.
     const payload=compact(reuse?.bytes.deref()??bytes);
     const result=original.call(this,canonical,payload,...tail);
     const internal=this.getInternalTexture?.();
     if(internal&&(!reuse||internal!==reuse.internal.deref())){
      const record={url:canonical,bytes:new WeakRef(payload),internal:new WeakRef(internal),pending:null};
      if(!internal.isReady&&this.onLoadObservable?.addOnce&&this.onDisposeObservable?.addOnce){
       // Wait for the first decode instead of sharing an unready Babylon cache entry.
       // A failed, disposed or slow owner must never strand the other glTF loader.
       let finish;
       record.pending=new Promise(resolve=>{finish=resolve;});
       let timer,readyObserver,disposeObserver,errorObserver;
       const errors=this.constructor?.OnTextureLoadErrorObservable;
       const settle=()=>{
        if(!record.pending)return;
        record.pending=null;stopWaiting.delete(settle);clearTimeout(timer);
        this.onLoadObservable.remove(readyObserver);
        this.onDisposeObservable.remove(disposeObserver);
        if(errorObserver)errors.remove(errorObserver);
        finish();
       };
       stopWaiting.add(settle);
       readyObserver=this.onLoadObservable.addOnce(settle);
       disposeObserver=this.onDisposeObservable.addOnce(settle);
       if(errors?.add)errorObserver=errors.add(t=>{if(t===this)settle();});
       timer=setTimeout(settle,1200);
      }
      const records=buckets.get(key)??[];
      records.push(record);buckets.set(key,records);
     }
     return result;
    };
    if(loaded)return publish(loaded);
    // A previously shared owner may be rebuilding, not running its first
    // decode. Let that exact compatible owner resume instead of needlessly
    // uploading a second copy in the recovery burst.
    const prior=repair&&performance.now()<repair.deadline&&matches.find(x=>{
     const t=x.internal.deref();return t&&repair.originals.has(t)&&!t.isReady;
    });
    if(prior&&this.onDisposeObservable?.addOnce){
     let timer=null;
     const detach=()=>{
      if(timer!==null){clearTimeout(timer);timer=null;}
      this.onDisposeObservable.remove(dispose);
      stopWaiting.delete(detach);
     };
     const dispose=this.onDisposeObservable.addOnce(detach);
     const later=()=>{
      timer=null;
      if(!active){detach();return;}
      const t=prior.internal.deref(),current=engine.getLoadedTexturesCache?.(),ready=t&&current?.includes(t)&&t.isReady;
      if(!ready&&t&&current?.includes(t)&&repair&&performance.now()<repair.deadline){
       timer=setTimeout(later,25);return;
      }
      detach();
      const fallback=matches.find(m=>{const m0=m.internal.deref();return m0?.isReady&&current?.includes(m0);});
      try{publish(ready?prior:fallback??null);}
      catch(error){if(typeof this._delayedOnError==='function')this._delayedOnError(error?.message||error);else globalThis.reportError?.(error);}
     };
     stopWaiting.add(detach);timer=setTimeout(later,25);return;
    }
    const pending=matches.find(x=>x.pending);
    if(!pending||!this.onDisposeObservable?.addOnce)return publish(null);
    let disposed=false;
    const observer=this.onDisposeObservable.addOnce(()=>{disposed=true;});
    pending.pending.then(()=>{
     this.onDisposeObservable.remove(observer);
     if(!active||disposed)return;
     const internal=pending.internal.deref(),cache=engine.getLoadedTexturesCache?.();
     try{publish(internal?.isReady&&cache?.includes(internal)?pending:null);}
     catch(error){
      // updateURL is void in Babylon; preserve its GLTF error path when replaying it.
      if(typeof this._delayedOnError==='function')this._delayedOnError(error?.message,error);
      else globalThis.reportError?.(error);
     }
    });
   };
  });
  plugins.set(loaded,watch);
  loader.onDisposeObservable?.addOnce?.(()=>{loaded.remove(watch);plugins.delete(loaded);});
 };
 const activation=pluginActivated.add(observe);
 scene.onDisposeObservable.addOnce(()=>{
  active=false;for(const stop of [...stopWaiting])stop();pluginActivated.remove(activation);
  if(onLoss)engine.onContextLostObservable?.remove?.(onLoss);
  if(onResume)engine.onContextRestoredObservable?.remove?.(onResume);
  repair=null;
  for(const [loaded,watch] of plugins)loaded.remove(watch);
  plugins.clear();buckets.clear();
 });
}

// Scene interactions own their visibility separately from the body slot.
export const SCENE_OVERLAY_ROLE='SCENE_OVERLAY';
const waterJoints=[
 ['upperarm_l','leftArmX','leftArmZ'],['upperarm_r','rightArmX','rightArmZ'],
 ['thigh_l','leftLegX'],['thigh_r','rightLegX'],['head','headX'],['spine_03',null,'bodyZ']
];
// These rigs have different names and joint chains. Four upper limbs and the
// head are mandatory; lower limbs are included only when the rig has them.
const fourLegWaterJoints={
 cheetah:[['leg_f_l','fl'],['leg_f_r','fr'],['leg_b_l','hl'],['leg_b_r','hr'],['head','head']],
 bear:[['front_upper_l','fl'],['front_upper_r','fr'],['hind_upper_l','hl'],['hind_upper_r','hr'],
  ['front_lower_l','fll'],['front_lower_r','frr'],['hind_lower_l','hll'],['hind_lower_r','hrr'],['head','head']],
};
for(const role of ['hound','mount']){
 const joints=[];
 for(const side of ['l','r'])for(const [end,axis] of [['front','f'],['back','h']]){
  joints.push([role+':'+end+'upperleg.'+side,axis+side],[role+':'+end+'lowerleg.'+side,axis+side+side]);
 }
 joints.push([role+':head','head']);
 fourLegWaterJoints[role]=joints;
}
// Exact joint aliases observed in the shipped standard, creature, bird,
 // Rigify and articulated prop skeletons. Unknown rigs keep root reaction
 // only; never substitute a different model or invent a skeleton.
const forceJointAliases=[
 [['upperarm_l','arm_l','def-upper_arm.l','wing_arm_l','flipper_l','front_upper_l','fore_thigh_l','leg_f_l'],'leftArmX','leftArmZ'],
 [['upperarm_r','arm_r','def-upper_arm.r','wing_arm_r','flipper_r','front_upper_r','fore_thigh_r','leg_f_r'],'rightArmX','rightArmZ'],
 [['thigh_l','def-thigh.l','hind_upper_l','hind_thigh_l','leg_b_l'],'leftLegX'],
 [['thigh_r','def-thigh.r','hind_upper_r','hind_thigh_r','leg_b_r'],'rightLegX'],
 [['head','def-spine.006'],'headX'],[['spine_03','chest','def-spine.003'],null,'bodyZ'],
 ...Array.from({length:8},(_,i)=>[['arm_'+(i+1)+'_1'],i%2?'rightArmX':'leftArmX',i%2?'rightArmZ':'leftArmZ'])
];
function bindWaterRig(marker,groups,unitId,force=false){
 const B=BABYLON,prefix='roster-'+unitId+'-';
 const ready=groups.get(marker.gait?.ready??marker.spec.idle);
 const nodes=new Map();
 if(force||marker.native||marker.integrated||marker.spec.quadrupedWater){
  // Only nodes referenced by the final meshes' *live* skin palettes.
  // Native outfits can link separate or shared skeletons.
  for(const mesh of marker.slot.getChildMeshes(false)){
   if(mesh.getTotalVertices()===0||!mesh.isEnabled(false))continue;
   for(const bone of mesh.skeleton?.bones??[]){
    const node=bone.getTransformNode?.();
    if(!node)continue;
    const name=(marker.integrated?bone.name.replace(/^ct2-\w+-\d+-/,''):bone.name).replace(prefix,'').toLowerCase();
    if(!nodes.has(name))nodes.set(name,new Set());
    nodes.get(name).add(node);
   }
  }
 }
 if(!nodes.size){
  if(!ready?.targetedAnimations)return null;
  for(const item of ready.targetedAnimations){
   const node=item.target;
   if(!node?.name?.startsWith(prefix))continue;
   const name=node.name.slice(prefix.length).toLowerCase();
   if(!nodes.has(name))nodes.set(name,new Set());
   nodes.get(name).add(node);
  }
 }
 const slotInv=marker.slot.computeWorldMatrix(true).clone().invert();
 const bound=[],quad=marker.spec.quadrupedWater;
 for(const [name,x,z] of quad?fourLegWaterJoints[quad]:force?forceJointAliases:waterJoints){
  const match=Array.isArray(name)?name.map(n=>nodes.get(n)).find(set=>set?.size):nodes.get(name);
  if(!match?.size||!force&&!marker.native&&!marker.integrated&&match.size!==1){if(force)continue;return null;}
  for(const node of match){
   if(!node.rotationQuaternion||!node.parent?.computeWorldMatrix){if(force)continue;return null;}
   const basis=node.parent.computeWorldMatrix(true).multiply(slotInv);
   basis.setTranslationFromFloats(0,0,0);
   const determinant=basis.determinant();
   if(!Number.isFinite(determinant)||Math.abs(determinant)<1e-6){if(force)continue;return null;}
   bound.push({node,x,z,basis,inverse:basis.clone().invert(),prior:B.Quaternion.Identity()});
  }
 }
 if(force&&bound.length<2)return null;
 return {bound,delta:B.Matrix.Identity(),temp:B.Matrix.Identity(),local:B.Matrix.Identity(),rotation:B.Quaternion.Identity(),
  out:B.Quaternion.Identity(),stroke:quad?{}:null,applied:false};
}
function restoreWaterRig(rig){
 if(!rig?.applied)return;
 for(const part of rig.bound)part.node.rotationQuaternion.copyFrom(part.prior);
 rig.applied=false;
}
function sampleFourLegWaterRig(rig,mode,phase,waterBreathing,backwards){
 // Paddling has staggered recovery/power strokes and no ground contact or
 // imported gallop translation. Mount rider stays on its authored saddle pose.
 const p=rig.stroke,sinking=mode==='SINKING'&&!waterBreathing;
 const dive=mode==='DIVING',t=phase*Math.PI*2;
 for(const [key,offset] of fourLegStrokePhases){
  const wave=Math.sin(t+offset),recovery=Math.max(0,Math.cos(t+offset));
  const front=key[0]==='f',amplitude=sinking?.42:dive?.30:front?.47:.36;
  p[key]=wave*amplitude+(front?-.18:.22);
  p[key+key[1]]=-(front?.30:.22)*recovery;
 }
 p.head=(sinking?.29:dive?.09:-.12)+Math.sin(2*t)*.045;
 sampleWaterRig(rig,p,backwards);
}
const fourLegStrokePhases=[['fl',0],['fr',Math.PI],['hl',Math.PI*1.30],['hr',Math.PI*.30]];
function sampleWaterRig(rig,pose,backwards){
 const sign=backwards?-1:1;
 for(const part of rig.bound){
  const target=part.node.rotationQuaternion;
  part.prior.copyFrom(target);
  BABYLON.Matrix.RotationYawPitchRollToRef(0,(pose[part.x]??0)*sign,(pose[part.z]??0)*sign,rig.delta);
  part.basis.multiplyToRef(rig.delta,rig.temp);
  rig.temp.multiplyToRef(part.inverse,rig.local);
  BABYLON.Quaternion.FromRotationMatrixToRef(rig.local,rig.rotation);
  rig.rotation.normalize().multiplyToRef(target,rig.out);
  target.copyFrom(rig.out).normalize();
 }
 rig.applied=true;
}
const bodySourceMeshes=entry=>entry.meshes.filter(m=>m.getTotalVertices?.()>0&&m.metadata?.presentationRole!==SCENE_OVERLAY_ROLE);
// Babylon Vector3 setters mark transforms dirty even when the pose is unchanged.
// Use the existing slot owner and skip only exact no-op writes in quiet idle.
function writeIdleVector(v,x,y,z){
 if(v.x===x&&v.y===y&&v.z===z)return 0;
 v.set(x,y,z);return 1;
}
// Single owner for recovery: hold the existing battle callback (including
// presentation sync, animations and GPU mutations) until the current context
// and previously resident textures are ready. Babylon retains its own engine
// clock; no additional renderer, scene, animation clock or context is created.
export function attachRosterLoadRecoveryBarrier(scene,setHeld,recovery=null){
 const engine=scene?.getEngine?.(),lost=engine?.onContextLostObservable,restored=engine?.onContextRestoredObservable;
 const after=scene?.onAfterRenderObservable,disposed=scene?.onDisposeObservable;
 if(!lost?.add||!restored?.add||!after?.add||!disposed?.addOnce)return;
 let phase=0,generation=0,original=null,installed=false,didRender=false;
 let required=new Set(),checkAt=0,restoreAt=0,reported=false,lastReason=null;
 const canvas=engine.getRenderingCanvas?.();
 let notice=null,visibility=null;
 const diag=(type,data={})=>globalThis.CardTacticsDiagnostics?.push?.(type,{generation,...data});
 const contextLost=()=>engine._contextWasLost===true||engine._gl?.isContextLost?.()===true;
 function hide(){
  if(!canvas?.style)return;
  if(visibility===null)visibility=canvas.style.visibility;
  canvas.style.visibility='hidden';
  if(!notice&&canvas.parentElement&&canvas.ownerDocument?.createElement){
   notice=canvas.ownerDocument.createElement('div');notice.setAttribute('role','status');
   notice.style.cssText='position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;color:#fff;background:#101820;text-align:center;pointer-events:none;z-index:2';
   canvas.parentElement.appendChild(notice);
  }
  if(notice)notice.textContent='圖形資源恢復中…';
 }
 function show(){
  if(visibility!==null&&canvas?.style){canvas.style.visibility=visibility;visibility=null;}
  notice?.remove();notice=null;
 }
 function release(){phase=0;required.clear();show();setHeld(false);diag('WEBGL_DRAW_GATE_RELEASED');}
 function wait(reason,detail={}){
  if(lastReason!==reason){lastReason=reason;diag('WEBGL_DRAW_GATE_WAIT',{reason,...detail});}
  // Status only: never force a draw or trigger another context reset on timeout.
  if(!reported&&performance.now()-restoreAt>=10000){
   reported=true;diag('WEBGL_DRAW_GATE_STALLED',{reason,...detail});
   if(notice)notice.textContent='圖形資源尚未恢復。可等待恢復，或離開戰鬥後重新進入。';
  }
 }
 function guardedDraw(){
  if(phase===3)return;
  if(phase===0){original();return;}
  if(phase!==2||contextLost())return;
  // Readiness probes only during recovery, at a bounded cadence. No polling
  // the GPU while the asynchronous upload queue is still busy.
  const now=performance.now();if(now<checkAt)return;checkAt=now+100;
  const epoch=generation;
  try{
   if(recovery?.isBusy()||recovery?.prepareFrame?.()===false){wait('texture queue');return;}
   const live=new Set(engine.getLoadedTexturesCache());
   let pending=0;
   for(const texture of required){
    if(!live.has(texture)){required.delete(texture);continue;}
    if(!texture.isReady||!texture._hardwareTexture?.underlyingResource)pending++;
   }
   if(pending){wait('resident textures',{pending});return;}
   if(!scene.isReady(true)){wait('scene or render targets');return;}
   if(contextLost()||generation!==epoch||phase!==2)return;
  }catch(error){wait('readiness check failed',{message:String(error?.message||error)});return;}
  didRender=false;
  // Re-enter the exact original callback, not a simplified second renderer.
  // Its first frame still owns shadow, snapshot, HUD and draw timing.
  try{original();}
  catch(error){wait('first recovered frame failed',{message:String(error?.message||error)});return;}
  if(generation!==epoch||phase!==2||contextLost()||!didRender)return;
  // The original callback may publish a newer battle snapshot, which can
  // introduce fresh geometry or shader variants. Keep the canvas concealed
  // if the completed recovery frame is no longer ready to be presented.
  try{
   if(recovery?.isBusy()||!scene.isReady(true)){wait('recovered frame resources');return;}
   if(contextLost()||generation!==epoch||phase!==2)return;
  }catch(error){wait('recovered frame check failed',{message:String(error?.message||error)});return;}
  release();
 }
 const lostObserver=lost.add(()=>{
  if(phase===3)return;
  phase=1;generation++;didRender=false;setHeld(true);
  // Only a scene which owns the sole existing battle callback may replace it.
  // The pinned Babylon public loop APIs are not available in older test mocks.
  if(!installed&&Array.isArray(engine.activeRenderLoops)&&engine.activeRenderLoops.length===1&&
    typeof engine.stopRenderLoop==='function'&&typeof engine.runRenderLoop==='function'&&
    typeof engine.getLoadedTexturesCache==='function'&&typeof scene.isReady==='function'){
   original=engine.activeRenderLoops[0];engine.stopRenderLoop(original);engine.runRenderLoop(guardedDraw);installed=true;
  }
  if(!installed){diag('WEBGL_DRAW_GATE_UNAVAILABLE');return;}
  // Keep the unresolved original owners across repeated losses, excluding
  // temporary textures and wrappers which are already retired from the cache.
  const live=new Set(engine.getLoadedTexturesCache());
  required=new Set([...required].filter(t=>live.has(t)));
  for(const texture of live)if(texture.isReady&&texture.source!==2&&texture._hardwareTexture?.underlyingResource)required.add(texture);
  hide();diag('WEBGL_DRAW_GATE_HELD',{resident:required.size});
 });
 const restoredObserver=restored.add(()=>{
  if(phase!==1)return;phase=2;checkAt=0;restoreAt=performance.now();reported=false;lastReason=null;
 });
 const afterFrame=after.add(()=>{
  if(phase!==2||contextLost()||recovery?.isBusy())return;
  if(installed){didRender=true;return;}
  release();
 });
 disposed.addOnce(()=>{
  phase=3;required.clear();show();after.remove(afterFrame);lost.remove(lostObserver);restored.remove(restoredObserver);
  if(installed)engine.stopRenderLoop(guardedDraw);original=null;
 });
}
export class RosterRenderPilot{
 constructor(owner){
  this.owner=owner;this.scene=owner.scene;this.graphicsProfile=getSceneGraphicsProfile(this.scene);this.cache=new Map();this.pending=[];this.running=0;this.warming=null;this.weatherModelAttaches=[];
  this.mobileFogCache=useMobileFogCache();this.fogExpiryTimer=null;
  const budget=getSceneMobileRenderBudget(this.scene);
  budget?.setRecoveryGuard(()=>this.holdingNewModelLoads===true||this.closed===true);
  budget?.setRosterWorkload(()=>({templates:this.cache.size,liveTemplateUsers:[...this.cache.values()].reduce((n,x)=>n+x.users,0),pending:this.pending.length,running:this.running,waitingAttaches:this.weatherModelAttaches.length,restDraws:this.weatherModelRestDraws??0,restDrawsConsumed:this.weatherModelRestDrawsConsumed??0,actors:this.owner.entries?.size??null,idleSampleRequests:this.idleSampleRequests??0,idleSamplesSkipped:this.idleSamplesSkipped??0,idleTransformWritesSkipped:this.idleTransformWritesSkipped??0}));
  this.warmEnabled=this.graphicsProfile?.id!=='performance'&&typeof location!=='undefined'&&new URLSearchParams(location.search).get('deployWarm')!=='0';
  const textureChoice=typeof location==='undefined'?null:new URLSearchParams(location.search).get('texturePilot');
  this.compressedTexturePolicy=textureChoice==='0'?'0':textureChoice==='1'?'1':this.mobileFogCache?'mobile':'desktop';
  this.failedCompressedRoster=new Set();
  // Original factories remain available for deliberate emergency rollback.
  // Normal play uses the integrated assets without needing a URL flag.
  this.bakedNative=typeof location!=='undefined'&&new URLSearchParams(location.search).get('integratedSix')!=='0';
  this.enabled=typeof location!=='undefined'&&location.pathname.endsWith('/battletestindex.html')&&new URLSearchParams(location.search).get('rosterPilot')==='1'||typeof location!=='undefined'&&(/\/(?:index\.html|multiplayer\.html)?$/.test(location.pathname));
  if(this.enabled)attachRosterImagePool(this.scene,globalThis.BABYLON?.SceneLoader?.OnPluginActivatedObservable,
   this.mobileFogCache&&this.graphicsProfile?.id==='performance');
  if(this.enabled&&this.mobileFogCache){
   const recovery=attachRosterTextureRecovery(this.scene,globalThis.BABYLON?.Engine?.Version,globalThis.BABYLON?.Material?.TextureDirtyFlag);
   attachRosterLoadRecoveryBarrier(this.scene,held=>{
    this.holdingNewModelLoads=held;
    getSceneMobileRenderBudget(this.scene)?.setRecoveryHeld(held);
    if(!held){
     // A restored context needs a new completed scene draw before any new
     // queued import, even when the pre-loss batch had already drawn.
     if(this.serialModelBudget()&&(this.pending.length||this.weatherModelAttaches.length||this.running)){
      this.weatherModelBatch=true;this.weatherModelDrawPending=true;
     }
     for(const waiter of this.recoveryWaiters?.splice(0)??[])waiter.resolve();
     this.flush();
    }
   },recovery);
  }
  this.scene?.onDisposeObservable?.add?.(()=>{
   this.closed=true;clearTimeout(this.fogExpiryTimer);this.fogExpiryTimer=null;this.warming=null;for(const value of this.cache.values())value.promise.then(c=>c.dispose()).catch(()=>{});
   this.cache.clear();for(const job of this.pending.splice(0))job.reject(new Error('Battle scene closed'));
   for(const waiter of this.recoveryWaiters?.splice(0)??[])waiter.reject(new Error('Battle scene closed'));
   // Deferred native imports have no template cache owner. Let their own
   // attachment guard release them; never publish a slot after scene closure.
   for(const run of this.weatherModelAttaches.splice(0))run();
  });
 }
 configureMapLoadPressure(tileCount){
  this.mobileLargeMapSerial=this.enabled&&this.mobileFogCache&&
   this.graphicsProfile?.id==="performance"&&tileCount>=32*22;
  return this.mobileLargeMapSerial;
 }
 // Mobile performance admits at most one model import and one attachment
 // at a completed-draw boundary, on ALL map sizes, not just XL. Tests and
 // desktop profiles without an installed budget retain their original route.
 serialModelBudget(){
  return !!(this.mobileLargeMapSerial||(this.enabled&&this.mobileFogCache&&getSceneMobileRenderBudget(this.scene)?.maxConcurrentLoads===1));
 }
 schedule(load){
  if(this.closed)return Promise.reject(new Error('Battle scene closed'));
  if(this.serialModelBudget()&&!this.weatherModelBatch)this.beginWeatherModelBatch();
  return new Promise((resolve,reject)=>{
   this.pending.push({load,resolve,reject,order:this.nextLoadOrder=(this.nextLoadOrder??0)+1});this.flush();
  });
 }
 beginWeatherModelBatch(){
  if(this.enabled&&this.mobileFogCache&&this.graphicsProfile?.id==="performance"&&!this.closed){
   this.weatherModelBatch=true;this.weatherModelDrawPending=true;
  }
 }
 // Rendering pressure changes the gap between jobs, not the set of visible
 // units or game rules. At most two extra completed draws at level 2.
 // No timer, assumed VRAM capacity, or waiting for a target FPS to return.
 armMobileModelRest(){
  if(!this.serialModelBudget())return;
  this.weatherModelCooling=true;
  this.weatherModelRestDraws=Math.max(this.weatherModelRestDraws??0,getSceneMobileRenderBudget(this.scene)?.loadRestDraws??0);
 }
 finishWeatherModelFrame(){
  if(this.closed||this.holdingNewModelLoads)return;
  if((this.weatherModelRestDraws??0)>0){this.weatherModelRestDraws--;this.weatherModelRestDrawsConsumed=(this.weatherModelRestDrawsConsumed??0)+1;return;}
  if(!this.weatherModelBatch&&!this.weatherModelAttaches.length&&!this.weatherModelCooling)return;
  const firstDraw=this.weatherModelDrawPending;
  this.weatherModelDrawPending=false;
  this.weatherModelCooling=false;
  if(this.weatherModelAttaches.length){
   // A fog reveal may hit a warm template, skipping the import queue.
   // Publish at most one waiting model after each completed battle draw.
   this.weatherModelCooling=true;
   this.armMobileModelRest();
   this.weatherModelAttaches.shift()();
   return;
  }
  if(!firstDraw&&!this.running&&!this.pending.length)this.weatherModelBatch=false;
  this.flush();
 }
 stageWeatherModelAttach(attach){
  if(this.closed||(!this.weatherModelBatch&&!this.holdingNewModelLoads&&!this.weatherModelAttaches.length&&!this.weatherModelCooling))return attach();
  return new Promise((resolve,reject)=>{
   this.weatherModelAttaches.push(()=>{
    try{resolve(attach());}catch(error){reject(error);}
   });
  });
 }
 flush(){
  if(this.weatherModelDrawPending||this.weatherModelCooling||this.weatherModelAttaches.length)return;
  const concurrency=this.weatherModelBatch||this.serialModelBudget()?1:2;
  for(;!this.closed&&!this.holdingNewModelLoads&&this.running<concurrency&&this.pending.length;){
   const job=this.pending.shift();this.running++;
   let deferred=false;
   Promise.resolve().then(()=>{
    if(this.closed)throw Error('Battle scene closed');
    if(this.holdingNewModelLoads){deferred=true;this.pending.push(job);this.pending.sort((a,b)=>a.order-b.order);return;}
    return job.load();
   }).then(value=>{if(!deferred)job.resolve(value);},job.reject).finally(()=>{
    this.running--;
    // Even a failed import may have allocated temporary GPU resources.
    // Continue at the existing completed-frame boundary, not this microtask.
    if(!this.closed)this.armMobileModelRest();
    this.flush();
   });
  }
 }
 retireTemplate(id,rec){
  id=rosterAssetId(id);
  if(rec.users!==0||rec===this.warming?.rec||this.cache.get(id)!==rec)return false;
  this.cache.delete(id);
  rec.promise.then(asset=>asset.dispose()).catch(()=>{});
  return true;
 }
 pruneMobileFog(now=performance.now()){
  if(this.closed)return;
  clearTimeout(this.fogExpiryTimer);this.fogExpiryTimer=null;
  if(this.mobileFogCache&&this.graphicsProfile?.id==='performance'){
   // Completed, unused templates need no mobile GPU lease.
   // In-flight generations can still be joined by a new visible consumer.
   for(const [id,rec] of this.cache)
    if(rec.fogIdleAt!=null&&rec.settled)this.retireTemplate(id,rec);
   return;
  }
  const limit=this.mobileFogCache?MOBILE_FOG_IDLE_LIMIT:DESKTOP_FOG_IDLE_LIMIT;
  const expiry=this.mobileFogCache?MOBILE_FOG_IDLE_MS:DESKTOP_FOG_IDLE_MS;
  const idle=[...this.cache].filter(([,rec])=>rec.users===0&&rec!==this.warming?.rec&&rec.fogIdleAt!=null&&(this.mobileFogCache||rec.settled));
  idle.sort((a,b)=>a[1].fogIdleAt-b[1].fogIdleAt);
  while(idle.length&&(idle.length>limit||now-idle[0][1].fogIdleAt>=expiry)){
   this.retireTemplate(...idle.shift());
  }
  if(idle.length)this.fogExpiryTimer=setTimeout(()=>this.pruneMobileFog(),
   Math.max(1,Math.ceil(idle[0][1].fogIdleAt+expiry-now)));
 }
 prune(){
  if(this.enabled&&this.mobileFogCache&&getSceneMobileRenderBudget(this.scene)?.maxConcurrentLoads===1){
   // All settled unowned mobile templates are reclaimable; never evict a
   // visible unit, a pending import or the explicitly owned warm template.
   for(const [id,rec] of this.cache)if(rec.settled&&rec.users===0)this.retireTemplate(id,rec);
   return;
  }
  if(this.cache.size<=10)return;
  for(const [id,rec] of this.cache){
   if(rec.users===0&&rec!==this.warming?.rec&&
      (this.graphicsProfile?.id!=='performance'||rec.settled)){
    this.cache.delete(id);rec.promise.then(c=>c.dispose()).catch(()=>{});
    if(this.cache.size<=10)break;
   }
  }
 }
 async waitForModelRecovery(){
  while(this.holdingNewModelLoads&&!this.closed){
   await new Promise((resolve,reject)=>(this.recoveryWaiters??=[]).push({resolve,reject}));
  }
  if(this.closed)throw Error('Battle scene closed');
 }
 async loadRosterAsset(id,needed=()=>true){
  if(this.closed)throw Error('Battle scene closed');
  const load=async filename=>{
   while(this.holdingNewModelLoads&&!this.closed)await this.waitForModelRecovery();
   if(this.closed)throw Error('Battle scene closed');
   if(!needed())throw new RosterLoadAbandoned('No current actor needs this model');
   return BABYLON.SceneLoader.LoadAssetContainerAsync(base.href,filename,this.scene);
  };
  // On mobile XL, a failed or rejected candidate can leave driver work in
  // flight. Reuse the existing completed-draw queue before the next variant.
  // No timer, guessed memory ceiling, or second rendering clock.
  const afterRejectedCandidate=async()=>{
   if(this.serialModelBudget())await this.stageWeatherModelAttach(()=>{});
   if(this.closed)throw Error('Battle scene closed');
   if(!needed())throw new RosterLoadAbandoned('No current actor needs this model');
  };
  const profile=this.graphicsProfile;
  const integrated=this.bakedNative&&BAKED_NATIVE_IDS.has(id);
  const mobileCreature=profile?.id==='performance'&&this.mobileFogCache&&MOBILE_CREATURE_RGBA_VARIANTS.has(id);
  if(integrated){
   if(profile?.id!=='performance')return load(id+'-integrated.glb');
   const caps=this.scene.getEngine().getCaps();
   if(this.compressedTexturePolicy!=='0'&&(caps.astc||caps.bptc&&this.compressedTexturePolicy==='1')&&!this.failed512Roster?.has(id)){
    let asset=null;
    try{
     asset=await load(id+'-integrated-mobile512.glb');
     if(this.closed||!hasGpuCompressedRosterTextures(asset))throw Error('Integrated mobile texture validation failed');
     return asset;
    }catch(error){
     asset?.dispose();
     if(this.closed||error instanceof RosterLoadAbandoned)throw error;
     (this.failed512Roster??=new Set()).add(id);
     await afterRejectedCandidate();
    }
   }
   // Browsers without the verified GPU format still get the same new model, at
   // 512 pixels, instead of the desktop textures or the obsolete actor.
   return load(id+'-integrated-mobile512-rgba.glb');
  }
  if(profile?.id==='performance'&&this.mobileFogCache&&this.compressedTexturePolicy!=='0'&&MOBILE512_VARIANTS.has(id)&&!this.failed512Roster?.has(id)){
   const caps=this.scene.getEngine?.()?.getCaps?.();
   if(caps?.astc||caps?.bptc&&this.compressedTexturePolicy==='1'){
    let candidate=null;
    try{
     candidate=await load(id+'-mobile512.glb');
     if(this.closed)throw Error('Battle scene closed');
     if(!hasGpuCompressedRosterTextures(candidate))throw Error('Mobile 512 did not stay GPU compressed');
     globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_MOBILE_512_READY',{character:id});
     return candidate;
    }catch(error){
     candidate?.dispose?.();
     if(this.closed||error instanceof RosterLoadAbandoned)throw error;
     (this.failed512Roster??=new Set()).add(id);
     await afterRejectedCandidate();
    }
   }
  }

  // Keep the same model and lower texture ceiling when KTX2 is unavailable.
  // Only an actual failure of the RGBA asset may reach the legacy fallback.
  const loadMobileRgba=async()=>{
   try{
    const asset=await load(id+'-mobile512-rgba.glb');
    if(this.closed){asset.dispose();throw Error('Battle scene closed');}
    globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_MOBILE_512_RGBA_READY',{character:id});
    return asset;
   }catch(error){
    if(this.closed||error instanceof RosterLoadAbandoned)throw error;
    globalThis.CardTacticsDiagnostics?.push?.('ROSTER_MOBILE_512_RGBA_FAILED',{character:id});
    // The mobile variant is a resource ceiling, not just a preference.
    // A real transport failure is still eligible for the existing retry;
    // a validation/decoder error must not escalate to the larger desktop GLB.
    throw error;
   }
  };
  // Eagle already has a GPU-compressed original. Preserve that route on
  // supported devices; only its uncompressed fallback uses the new asset.
  if(profile?.id==='performance'&&this.mobileFogCache&&(MOBILE512_VARIANTS.has(id)||MODEL_ROUTES[id]?.mobileRgba)||mobileCreature&&id!=='ophi_eagle')return loadMobileRgba();

  const caps=id==='viola'&&profile?.id==='performance'?this.scene.getEngine?.()?.getCaps?.():null;
  if(id==='viola'&&profile?.id==='performance'&&(caps?.astc||caps?.bptc)&&!this.failedMobileGpuRoster?.has(id)){
   let gpu=null;
   try{
    gpu=await load(id+'-mobile-uastc.glb');
    if(this.closed){gpu.dispose();gpu=null;throw Error('Battle scene closed');}
    if(!hasGpuCompressedRosterTextures(gpu))throw Error('Mobile texture not GPU compressed');
    globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_COMPRESSED_READY',{character:id});
    return gpu;
   }catch(error){
    gpu?.dispose?.();if(this.closed||error instanceof RosterLoadAbandoned)throw error;
    (this.failedMobileGpuRoster??=new Set()).add(id);
    // Prefer the same 1K source instead of retrying the larger compressed source.
   }
  }
  if(id==='viola'&&profile?.id==='performance'&&!this.failedMobileSizedRoster?.has(id)){
   let sized=null;
   try{
    sized=await load(id+'-mobile.glb');
    if(this.closed){sized.dispose();sized=null;throw Error('Battle scene closed');}
    return sized;
   }catch(error){
    sized?.dispose?.();if(this.closed||error instanceof RosterLoadAbandoned)throw error;
    (this.failedMobileSizedRoster??=new Set()).add(id);
    globalThis.CardTacticsDiagnostics?.push?.('ROSTER_SMALL_TEXTURE_FALLBACK',{character:id});
   }
  }
  const candidate=this.failedCompressedRoster.has(id)||id==='ophi_eagle'&&!this.mobileFogCache?null:
   (this.compressedTexturePolicy==='mobile'||this.compressedTexturePolicy==='1')?
    chooseCompressedRoster(id,this.compressedTexturePolicy,this.scene.getEngine?.()?.getCaps?.()):null;
  if(candidate){
   let asset=null;
   try{
    asset=await load(candidate);
    if(this.closed){asset.dispose();asset=null;throw Error('Battle scene closed');}
    if(hasGpuCompressedRosterTextures(asset)){
     globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_COMPRESSED_READY',{character:id});
     return asset;
    }
    throw Error('GPU compressed texture not available');
   }catch(error){
    asset?.dispose?.();
    if(this.closed||error instanceof RosterLoadAbandoned)throw error;
    this.failedCompressedRoster.add(id);
    globalThis.CardTacticsDiagnostics?.push?.('ROSTER_COMPRESSED_FALLBACK',{character:id});
    await afterRejectedCandidate();
   }
  }
  if(mobileCreature)return loadMobileRgba();
  return load(id+'.glb');
 }
 assetRecord(id){
   id=rosterAssetId(id);
   let rec=this.cache.get(id);
   if(!rec){
    rec={users:0,promise:null};
    const owners=rec;
    // Desktop targeting may explicitly warm a template before a unit owns it.
    const needed=()=>owners.users>0||(this.warming?.rec===owners&&!this.warming.canceled);
    const load=()=>{
     if(!needed())
      throw new RosterLoadAbandoned('No current actor needs this model');
     return enableLoader().then(()=>{
      if(!needed())
       throw new RosterLoadAbandoned('No current actor needs this model');
      return this.loadRosterAsset(id,needed);
     });
    };
    rec.promise=this.schedule(()=>Promise.resolve().then(load).then(asset=>{
     try{
      if(this.closed)throw Error('Battle scene closed');
      if(this.bakedNative&&id==='colin'){
       // Generated glTF doubleSided also enables two-sided normals. Preserve the
       // original Babylon lighting for the authored shield, cloth and skin.
       const oneSidedLighting=new Set(['colin-skin','colin-ear-ridge','colin-forged-steel','colin-forest-lacquer','colin-pine-weave']);
       for(const mat of asset.materials)if(oneSidedLighting.has(mat.name))mat.twoSidedLighting=false;
      }
      shareRosterTemplateGeometry(asset,this.scene);return asset;
     }catch(error){asset.dispose();throw error;}
    }));
    // Remove only the failed generation; another entry may have replaced it.
    const pending=rec;
    const settle=()=>{
     pending.settled=true;
     if(!this.closed&&pending.fogIdleAt!=null){
      if(this.mobileFogCache&&this.graphicsProfile?.id==='performance')this.retireTemplate(id,pending);
      else if(!this.mobileFogCache)this.pruneMobileFog();
     }
    };
    rec.promise=rec.promise.then(asset=>{settle();return asset;}).catch(error=>{
     settle();
     if((error instanceof RosterLoadAbandoned||isTransientAssetError(error))&&this.cache.get(id)===pending)this.cache.delete(id);
     throw error;
    });
   }else this.cache.delete(id);
   this.cache.set(id,rec);
   return rec;
 }
 warmConfirmedCard(card){
  const id=card?.characterId;
  if(this.closed||!this.enabled||!this.warmEnabled||card?.type!=='CHARACTER'||!Object.hasOwn(MODEL_ROUTES,id)||Object.hasOwn(NATIVE_ROUTES,id))return false;
  if(id==='avreshi'||id==='elf_shapeshifter'||this.warming||this.running||this.pending.length||this.cache.size>=10||this.cache.has(rosterAssetId(id)))return false;
  const assetId=rosterAssetId(id),rec=this.assetRecord(assetId),warm=this.warming={id:assetId,rec,canceled:false,ready:false};
  rec.promise.then(()=>{
   if(this.closed||this.warming!==warm)return;
   warm.ready=true;if(warm.canceled)this.cancelConfirmedCard();
  },()=>{
   if(this.closed||this.warming!==warm)return;
   this.warming=null;
   if(!rec.users&&this.cache.get(assetId)===rec)this.cache.delete(assetId);
  });
  return true;
 }
 cancelConfirmedCard(){
  const warm=this.warming;
  if(this.closed||!warm)return;
  warm.canceled=true;
  if(!warm.ready)return;
  this.warming=null;
  if(!warm.rec.users&&this.cache.get(warm.id)===warm.rec){
   this.cache.delete(warm.id);warm.rec.promise.then(asset=>asset.dispose()).catch(()=>{});
  }
 }
 canDeferLegacyBody(unit,kind){
  if(!this.enabled||this.closed||!this.mobileFogCache||this.graphicsProfile?.id!=='performance'||
    unit.monsterId||!['CAPSULE','FIGURE','BIRD'].includes(kind))return false;
  const id=resolveActor(unit),spec=Object.hasOwn(NATIVE_ROUTES,id)?NATIVE_ROUTES[id]:
    Object.hasOwn(MODEL_ROUTES,id)?MODEL_ROUTES[id]:null;
  // Transport and actors without a supported idle keep all their original anchors.
  return !!spec&&!spec.mobility&&(kind!=='BIRD'||!!spec.fly)&&!!selectMotion(spec,unit,'IDLE',{},spec.gait??GROUND_GAIT[id]);
 }
 revealLegacyBody(entry){
  const k=entry.rosterPilot;
  if(entry.legacyBodyDeferred){
   // Track only the nodes created by materializing an initially deferred body.
   // Never infer ownership from names, or dispose the unit's root/overlay.
   const root=entry.root;
   const track=this.serialModelBudget()&&k?.status==='loaded'&&
    ['CAPSULE','FIGURE','BIRD'].includes(entry.kind)&&entry.meshes.length===0&&
    typeof root?.getDescendants==='function';
   const before=track?new Set(root.getDescendants(false)):null;
   this.owner.materializeDeferredBody(entry);
   if(before){
    const nodes=new Set(root.getDescendants(false).filter(n=>!before.has(n)));
    if(nodes.size&&entry.meshes.every(m=>nodes.has(m)))
     k.deferredLegacyOwned={root,nodes,meshes:[...entry.meshes],figureParts:entry.figureParts,birdParts:entry.birdParts};
   }
  }
  if(k)k.source=bodySourceMeshes(entry);
 }
 retireDeferredLegacyBody(entry){
  const k=entry.rosterPilot,o=k?.deferredLegacyOwned;
  if(!o||entry.root!==o.root||entry.legacyBodyDeferred||
   entry.figureParts!==o.figureParts||entry.birdParts!==o.birdParts||
   entry.meshes.length!==o.meshes.length||entry.meshes.some((m,i)=>m!==o.meshes[i]))return false;
  // If another presentation owner has attached anything to the legacy rig,
  // keep it until normal unit disposal. Never destroy shared materials.
  const live=new Set(o.root.getDescendants(false));
  if([...o.nodes].some(n=>!live.has(n)||n.isDisposed?.()||
    typeof n.getDescendants!=='function'||n.getDescendants(false).some(c=>!o.nodes.has(c))))return false;
  const roots=[...o.nodes].filter(n=>!o.nodes.has(n.parent));
  if(!roots.length||roots.some(n=>n.parent!==o.root))return false;
  for(const node of roots)node.dispose(false,false);
  entry.meshes=[];
  if(entry.kind==='FIGURE')entry.figureParts={};
  if(entry.kind==='BIRD')entry.birdParts={};
  entry.poseResetParts=this.owner.visualPoseResetParts(entry);
  entry.legacyBodyDeferred=true;k.source=[];k.deferredLegacyOwned=null;
  globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_LEGACY_BODY_RETIRED',{character:k.id});
  return true;
 }
 create(entry,unit,attempt=0){
  const id=resolveActor(unit);
  if(!this.enabled||!id||!Object.hasOwn(MODEL_ROUTES,id)&&!Object.hasOwn(NATIVE_ROUTES,id))return;
  if(this.serialModelBudget()&&!this.weatherModelBatch)this.beginWeatherModelBatch();
  const fromNative=Object.hasOwn(NATIVE_ROUTES,id),integrated=fromNative&&this.bakedNative&&BAKED_NATIVE_IDS.has(id);
  const native=fromNative&&!integrated,spec=fromNative?nativeBattleRoute(id,integrated):MODEL_ROUTES[id],owner=this.owner;
  const marker=entry.rosterPilot={id,spec,integrated,gait:spec.gait??GROUND_GAIT[id],disposed:false,status:'loading',slot:null,imported:null,active:null};
  // Only hide a model that can actually replace the old idle appearance.
  // Unsupported actors (e.g. an airborne unit without a fly clip) are unchanged.
  marker.source=bodySourceMeshes(entry);
  const deployIdle=attempt===0&&!unit.monsterId?selectMotion(spec,unit,'IDLE',{},marker.gait):null;
  if(deployIdle){
   entry.deployModelIdle=deployIdle;
   entry.deployModelPending=true;entry.deployModelStart=performance.now();
  }
  if(entry.deployModelPending)for(const m of marker.source)m.isVisible=false;
  globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_LOAD_REQUEST',{character:id});
  let promise;
  if(native){promise=this.schedule(()=>{
   const mustExist=()=>{if(this.closed||marker.disposed||entry.rosterPilot!==marker||owner.entries.get(unit.id)!==entry)
    throw new RosterLoadAbandoned('Actor is no longer visible');};
   mustExist();
   return enableNativeLoader().then(async()=>{
    while(this.holdingNewModelLoads&&!this.closed)await this.waitForModelRecovery();
    if(this.closed)throw Error('Battle scene closed');
    mustExist();return loadNativeActor(id,this.scene);
   });
  });}
  else{
   const rec=this.assetRecord(id);if(this.warming?.rec===rec)this.warming=null;rec.users++;rec.fogIdleAt=null;marker.cacheRec=rec;promise=rec.promise;this.prune();this.pruneMobileFog();
  }
  promise.then(asset=>this.stageWeatherModelAttach(()=>{
   if(this.closed||marker.disposed||entry.rosterPilot!==marker||owner.entries.get(unit.id)!==entry){if(native)asset.dispose();return;}
   let groups;
   marker.slot=new BABYLON.TransformNode(`roster-skin-${unit.id}`,this.scene);
   if(native){
    marker.native=asset;marker.slot.setEnabled(false);asset.root.parent=marker.slot;asset.root.setEnabled(true);
    groups=new Map(Object.entries(asset.clips).map(([name,c])=>[name,{from:0,to:c.duration,start(){},pause(){},stop(){},goToFrame(t,context){asset.sample(name,t,context);}}]));
   }else{
    // Template managers and managers already present belong to other owners.
    const originalMorphs=new Set([...(this.scene.morphTargetManagers??[]),...(asset.morphTargetManagers??[]),
      ...(asset.meshes??[]).map(m=>m.morphTargetManager).filter(Boolean)]);
    const imported=asset.instantiateModelsToScene(n=>`roster-${unit.id}-${n}`,false,{doNotInstantiate:true});
    marker.imported=imported;for(const n of imported.rootNodes)n.parent=marker.slot;
    const attachedMorphs=new Set(marker.slot.getChildMeshes(false).map(m=>m.morphTargetManager).filter(Boolean));
    marker.ownedMorphs=[...(this.scene.morphTargetManagers??[])].filter(m=>!originalMorphs.has(m)&&attachedMorphs.has(m));
    groups=new Map(imported.animationGroups.map(g=>[g.name.replace(`roster-${unit.id}-`,''),g]));
    imported.animationGroups.forEach(g=>g.stop());
   }
   const geometry=marker.slot.getChildMeshes(false).filter(m=>m.getTotalVertices()>0);
   for(const m of geometry)if(rosterVariantMeshHidden(spec,m.name,`roster-${unit.id}-`))m.setEnabled(false);
   const visibleGeometry=geometry.filter(m=>m.isEnabled(false));
   const mapped=[spec.attack,spec.idle,spec.walk,spec.fly,spec.swim,spec.hurt,spec.dodge,spec.parry,spec.block,spec.death,marker.gait?.ready,marker.gait?.walk,...Object.values(spec.skills||{}),...Object.values(spec.walkClips||{}),...Object.values(spec.skillStateClips||{}).flatMap(Object.values),...Object.values(spec.skillVariantMotions||{}).flatMap(variants=>Object.values(variants).map(row=>row.clip)),...Object.values(spec.travelClips||{}),...Object.values(spec.mobility?.travel||{}),...Object.values(spec.stanceEffects||{}).map(row=>row.clip),...(spec.idleEffects??[]).map(row=>row.clip),...Object.values(spec.mobility?.rest||{}),spec.mobility?.support,spec.heldObject?.idle,spec.heldObject?.walk,...Object.values(spec.heldObject?.skills||{})].filter(Boolean);
   if(!mapped.every(name=>groups.has(name))||!geometry.length)throw new Error('Missing clip or model geometry');
   if(spec.heldObject&&[spec.heldObject.idle,spec.heldObject.walk,...Object.values(spec.heldObject.skills||{})].some(name=>!groups.get(name)?.targetedAnimations?.some(a=>a.target?.name?.endsWith('-'+spec.heldObject.socket))))throw new Error('Missing held-object motion socket');
   const body=visibleGeometry.filter(m=>!/war_maul|gear-axe|centaur_axe_weapon|claw|bow|shield|sword/i.test(m.name));
   // Animated clones can inherit a template's pose-dependent bounding box.
   // Measure the first ordinary actor from authored, unskinned vertices and
   // keep only its scalar bind-space extent per variant/template generation.
   // The native and special waterline routes retain their existing contract.
   const bindKey=!native&&!integrated&&!spec.waterlineMesh&&!unit.monsterId&&entry.kind!=='AQUATIC_MONSTER'&&geometry.every(m=>typeof m.refreshBoundingInfo==='function')?id:null;
   const bindCache=bindKey&&marker.cacheRec?(marker.cacheRec.bindSpaceExtents??=new Map()):null;
   let bindExtent=bindCache?.get(bindKey);
   for(const m of geometry){
    if(bindCache&&!bindExtent)m.refreshBoundingInfo(false,false);
    m.computeWorldMatrix(true);m.isPickable=false;m.metadata={kind:'unit-part',unitId:unit.id,rosterPilot:true,castShadow:false};
   }
   if(!bindExtent){
    const {min,max}=BABYLON.Mesh.MinMax(body.length?body:geometry);
    const measured=max.y-min.y;
    if(!Number.isFinite(measured)||measured<.25||measured>12)throw new Error('GLB bounds invalid');
    bindExtent=[measured,min.y];if(bindCache)bindCache.set(bindKey,bindExtent);
   }
   const [ht,floor]=integrated?INTEGRATED_NATIVE_FRAME[id]:bindExtent;
   // Preserve the existing entry height and ground point, independent of GLB export dimensions.
   marker.scale=(entry.height||ht)/ht;marker.ground=floor*marker.scale;
   if(spec.waterlineMesh){
    // GLTFLoader splits the authored head by material. Measure all of those
    // primitives together, not the legs or the floor of the full model.
    const prefix='roster-'+unit.id+'-'+spec.waterlineMesh;
    const head=visibleGeometry.filter(m=>m.name===prefix||m.name.startsWith(prefix+'_primitive'));
    if(!head.length)throw new Error('Missing model waterline mesh');
    const bounds=BABYLON.Mesh.MinMax(head);
    const midY=(bounds.min.y+bounds.max.y)/2;
    if(!Number.isFinite(midY)||bounds.max.y<=bounds.min.y)throw new Error('Invalid model waterline');
    marker.waterline=midY*marker.scale;
   }
   marker.slot.scaling.setAll(marker.scale);
   // The GLB right-handed axis conversion can reverse model-forward in the game scene.
   // Measure the toe direction from the actual cloned bind transforms, never from a camera.
   if(marker.gait&&!native&&!integrated){
    const joints=new Set([...groups.values()].flatMap(g=>(g.targetedAnimations||[]).map(a=>a.target)));
    const joint=n=>[...joints].find(x=>x.name?.endsWith('-'+n));
    const foot=joint('foot_l'),toe=joint('ball_l');
    foot?.computeWorldMatrix(true);toe?.computeWorldMatrix(true);
    if(!foot||!toe)throw new Error('Cannot establish gait model forward');
    // Measure orientation in the actor's bind-space units. The battle
    // presentation scale and a restored/parented world matrix are not the gait.
    const inverse=marker.slot.computeWorldMatrix(true).clone().invert();
    const p=BABYLON.Vector3.TransformCoordinates(foot.getAbsolutePosition(),inverse);
    const q=BABYLON.Vector3.TransformCoordinates(toe.getAbsolutePosition(),inverse);
    const dx=q.x-p.x,dz=q.z-p.z;
    const length=Math.hypot(dx,dz),originalZ=toe.getAbsolutePosition().z-foot.getAbsolutePosition().z;
    const originalAccepted=Number.isFinite(originalZ)&&Math.abs(originalZ)>=.035;
    const scaleIndependent=Number.isFinite(length)&&length>=.035&&Math.abs(dz)/length>=.75;
    const retainedYaw=marker.cacheRec?.verifiedGaitYaw;
    if(originalAccepted||scaleIndependent){
     marker.gaitYaw=(originalAccepted?originalZ:dz)<0?Math.PI:0;
     if(marker.cacheRec)marker.cacheRec.verifiedGaitYaw=marker.gaitYaw;
    }else if(retainedYaw===0||retainedYaw===Math.PI){
     // A clone made right after graphics restore may not have refreshed its
     // world transforms; immutable asset identity owns the verified basis.
     marker.gaitYaw=retainedYaw;
    }else{
     // An unverified gait is not a model-load failure. Keep the native ready
     // pose and let the existing committed path own movement and facing.
     marker.gait={...marker.gait,walk:null};
     globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_GAIT_UNVERIFIED',{character:id});
    }
    marker.stepNodes=[...joints].filter(x=>/-(pelvis|thigh_[lr]|calf_[lr]|foot_[lr]|ball_[lr])$/.test(x.name));
   }
   if(marker.gait&&fromNative){
    // Native factories expose the actual linked feet, not Babylon
    // AnimationGroups. Do not alter the accepted attack's world facing.
    const joints=integrated?new Map(marker.slot.getDescendants(false).map(node=>[
     node.name.match(/-ct2-[a-z]+-\d+-(.+)$/)?.[1],node
    ]).filter(([name])=>name)):asset.loaded?.[0]?.map;
    const foot=joints?.get('foot_l'),toe=joints?.get('ball_l');
    foot?.computeWorldMatrix(true);toe?.computeWorldMatrix(true);
    const dz=toe&&foot?toe.getAbsolutePosition().z-foot.getAbsolutePosition().z:0;
    if(Math.abs(dz)>=.035)marker.nativeWalkYaw=dz<0?Math.PI:0;
    else marker.gait=null; // old authoritative locomotion stays available
   }
   if(integrated&&spec.mobility?.support){
    marker.integratedSupport=bindIntegratedColin(marker.slot);
    if(!marker.integratedSupport)throw Error('Integrated shield support bind failed');
   }
   if(integrated&&spec.bowRelease){
    const string=geometry.find(mesh=>mesh.name.endsWith('-Livia-bow-string'));
    if(!string)throw Error('Integrated bow release socket missing');
    // Ophi and Reina's shared retargeted Shot at phase .63 has identical measured nock. glTF mirrors local X.
    const nock=new BABYLON.Vector3(-.03341768280118249,-.5706769678885836,.04783283538404392);
    marker.integratedBowSocket=()=>{
     const world=string.computeWorldMatrix(true);
     return BABYLON.Vector3.TransformCoordinates(nock,world);
    };
   }
   if(spec.bowRelease?.socketBone){
    const targets=groups.get(spec.bowRelease.clip)?.targetedAnimations??[];
    const joint=targets.map(a=>a.target).find(n=>n?.name?.endsWith('-'+spec.bowRelease.socketBone)&&typeof n.getAbsolutePosition==='function');
    if(joint)marker.integratedBowSocket=()=>{joint.computeWorldMatrix(true);return joint.getAbsolutePosition().clone();};
    else globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_BOW_SOCKET_UNVERIFIED',{character:id});
   }
   if(spec.proceduralHumanoidWater||spec.quadrupedWater){
    marker.waterRig=bindWaterRig(marker,groups,unit.id);
    if(marker.waterRig)marker.waterPose={mode:null};
    else globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_WATER_RIG_UNVERIFIED',{character:id});
   }
   marker.slot.setEnabled(false);
   marker.groups=groups;marker.geometry=geometry;marker.source=bodySourceMeshes(entry);
   marker.status='loaded';
   globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_ATTACH_READY',{character:id});
  })).catch(error=>{
   if(this.closed||marker.disposed||entry.rosterPilot!==marker||owner.entries.get(unit.id)!==entry)return;
   marker.error=String(error?.message||error);marker.status='fallback';
   globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_LOAD_FAILED',{character:id});
   globalThis.CardTacticsDiagnostics?.push?.('ROSTER_LOAD_ERROR',{character:id,reason:marker.error.slice(0,180)});
   const delay=ASSET_RETRY_DELAYS[attempt];
   const retry=!this.closed&&delay!=null&&isTransientAssetError(error);
   // Retire the failed clone first. Other users of a shared template retain
   // their lease. Do not allocate a replacement body inside a lost context.
   this.drop(entry,false,retry,!retry);
   if(!retry){
    const fallback=()=>{
     if(this.closed||marker.disposed||entry.rosterPilot!==marker||owner.entries.get(unit.id)!==entry)return;
     this.revealLegacyBody(entry);this.finishDeployRead(entry,'fallback');
     globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_LEGACY_LOAD_FALLBACK',{character:id});
     globalThis.CardTacticsRenderer?.syncShadows?.();
    };
    if(this.serialModelBudget()||this.holdingNewModelLoads){
     Promise.resolve().then(()=>this.stageWeatherModelAttach(fallback)).catch(error=>{
      globalThis.CardTacticsDiagnostics?.push?.('ROSTER_LEGACY_BUILD_ERROR',{character:id,reason:String(error?.message||error).slice(0,180)});
     });
    }else fallback();
   }
   if(retry){
    marker.status='retry_wait';
    marker.retryTimer=setTimeout(()=>{
     marker.retryTimer=null;
     if(this.closed||marker.disposed||entry.rosterPilot!==marker||owner.entries.get(unit.id)!==entry)return;
     this.create(entry,entry.lastUnit??unit,attempt+1);
    },delay);
   }
  });
 }
 // Only enroll a verified native socket. Non-pilot units and group support
 // shots keep the established projectile route, including visibility filtering.
 bowReleaseRoute(entry,event){
  const k=entry?.rosterPilot,r=k?.spec?.bowRelease;
  return k?.status==='loaded'&&(k.native?.bowNock||k.integratedBowSocket)&&
   (r?.skillId===event.skillId||r?.skillIds?.includes(event.skillId))&&
   Number.isSafeInteger(event.sequence)&&!event.preview?r:null;
 }
 bowReleaseCapture(entry,shot){
  const k=entry?.rosterPilot;
  const sample=k?.bowReleaseSample;
  if(sample?.sequence!==shot.sequence)return null;
  return sample.contacts?.[shot.shotIndex??0]??null;
 }
 // Low frame rates can skip across the entire contact. Use the last active
 // slot from this exact event before UnitRenderer advances to another pose.
 // Never sample a clip which did not get to render or a different event.
 captureBowRelease(entry,active,now,through=null){
  const k=entry?.rosterPilot,event=active?.event;
  const release=event&&this.bowReleaseRoute(entry,event);
  if(!release)return;
  const count=k.spec.repeatSkills?.includes(event.skillId)?Math.max(1,Math.floor(Number(event.hitCount)||1)):1;
  const performed=Math.min(count,Math.max(0,Math.floor(Number(event.performedContacts??count))));
  const limit=Math.min(performed,through??performed);
  const sample=k.bowReleaseSample?.sequence===event.sequence?k.bowReleaseSample:{sequence:event.sequence,contacts:[]};
  if(sample.contacts.length>=limit)return;
  let point=null;
  const clip=k.activeTicket===active&&k.clipName===release.clip?k.active:null;
  if(clip){
   clip.goToFrame(clip.from+release.phase*(clip.to-clip.from));
   if(k.integratedBowSocket)point=k.integratedBowSocket();
   else{
    const string=k.native.props.find(p=>p.bow&&p.updateString)?.mesh;
    const nock=k.native.bowNock();
    if(string&&Array.isArray(nock)&&nock.length===3&&nock.every(Number.isFinite)){
     string.computeWorldMatrix(true);
     point=BABYLON.Vector3.TransformCoordinates(new BABYLON.Vector3(...nock),string.getWorldMatrix());
    }
   }
   if(point&&![point.x,point.y,point.z].every(Number.isFinite))point=null;
  }
  // A dropped frame may cross more than one identical draw. Reuse the
  // sampled nock only within this committed event and retain each contact's
  // own time (never a new gameplay projectile or a second model).
  for(let i=sample.contacts.length;i<limit;i++){
   sample.contacts.push({sequence:event.sequence,point:point?.clone()??null,
    time:active.startedAt+active.duration*(i+.5)/count});
  }
  k.bowReleaseSample=sample;
 }
 finishDeployRead(entry,result){
  if(!entry.deployModelPending)return;
  entry.deployModelPending=false;
  const ms=Math.round(performance.now()-entry.deployModelStart);
  globalThis.CardTacticsDiagnostics?.recordPerf?.(result==='ready'?'deployment.modelVisible':'deployment.modelFallback',ms);
  globalThis.CardTacticsDiagnostics?.push?.('DEPLOY_MODEL',{character:entry.lastUnit?.characterId,result,ms});
 }
 usesAuthoredDeath(entry,unit,event){
  const k=entry?.rosterPilot;
  return k?.status==='loaded'&&k.groups.has(selectMotion(k.spec,unit,'DEATH',event,k.gait));
 }
 tick(entry,unit,state,progress,event,active,now,shieldSupport=null){
  const k=entry.rosterPilot;if(k?.status!=='loaded')return;
  const hadWaterPose=k.waterRig?.applied===true;
  restoreWaterRig(k.waterRig);
  if(k.forceRig!==k.waterRig)restoreWaterRig(k.forceRig);
  const forced=isForcedDisplacement(event)&&!isWaveSweep(event);
  const authoredMobility=mobilityMotion(k.spec,unit,state,event,Boolean(shieldSupport));
  const heldMotion=heldObjectMotion(k.spec,unit,state,event);
  const name=forced?selectMotion(k.spec,unit,state,event,k.gait):heldMotion??authoredMobility??selectMotion(k.spec,unit,state,event,k.gait);
  const authoredForce=forced&&k.groups.has(name);
  const committed=event?.type==='UNIT_ANIMATION'&&event.state===state&&event.unitId===unit?.id&&
    Number.isSafeInteger(event.sequence)&&event.sequence>0&&!event.preview;
  const shieldMotion=['SHIELD_BOAT','SHIELD_SNOW_SLED','SHIELD_ICE_SLED'].includes(event?.kind)||
    ['BOAT','SNOW_SLED','ICE_SLED','BOARD_READY'].includes(unit?.shieldMobilityMode);
  const eligible=!shieldMotion&&(!unit?.heldObjectType||!!heldMotion)&&!unit?.shieldRidingOn&&!unit?.shieldPassengerId&&!unit?.aquaticStranded;
  const defense=['HURT','DODGE','PARRY','BLOCK'].includes(state);
  const combat=isCommittedCombatMotion(state,event);
  // A late movement or death clip is still safe to sample at the correct phase.
  // Only combat contacts may skip an authored wind-up they did not display.
  if(active&&k.activeTicket!==active){
   k.activeTicket=active;k.skipTicket=(state==='ATTACK'||state==='CAST')&&progress>.16&&!(event?.preview===true&&name===k.spec.swim&&name!=null);
  }
  if(!active){k.activeTicket=null;k.skipTicket=false;}
  let chosen=k.skipTicket?null:name;
  if(k.integrated&&['livia','reina'].includes(k.id)){
   const variant=chosen+'__'+(k.integratedWeapon??'bow');
   if(k.groups.has(variant))chosen=variant;
  }
  const holdingPrevious=committed&&eligible&&(defense||combat)&&!k.groups.has(chosen)&&
    k.show&&k.active&&k.groups.get(k.clipName)===k.active;
  if(holdingPrevious)chosen=k.clipName;
  // Special movement still uses UnitRenderer's authored path/easing. Sample
  // the current vertical mode's neutral pose instead of inserting ground gait
  // into e.g. a teleport, forced push, or aerial traversal. Procedural death
  // also keeps the body and the existing fall/sink/disposal, not a borrowed Die.
  const fallback=committed&&eligible&&(state==='WALK'||state==='DEATH')&&!k.groups.has(chosen);
  // Passive displacement owns its reaction pose even after the final water-state snapshot changes.
  // A submerged unit without an authored swim/hurt clip still uses the loaded neutral rig.
  if(fallback){
   const neutral=selectMotion(k.spec,unit,'IDLE',{},k.gait);
   chosen=forced&&!k.groups.has(neutral)?(k.gait?.ready??k.spec.idle??neutral):neutral;
  }
  // Reuse the existing aquatic pose, not a silent ground loop. Authored
  // combat contacts and the non-humanoid waterline rig remain unchanged.
  const waterMode=unit?.verticalMode,quad=k.waterRig?.stroke,swept=committed&&eligible&&isWaveSweep(event);
  if(swept)chosen=k.gait?.ready??k.spec.idle??chosen;
  const aquatic=!forced&&!swept&&k.waterRig&&eligible&&['SWIMMING','DIVING','SINKING'].includes(waterMode)&&
   (state==='IDLE'||state==='WALK'||state==='DEATH'||defense&&(quad||k.waterPose.mode)&&!k.groups.has(name));
  if(aquatic)chosen=k.gait?.ready??k.spec.idle;
  // If the GLB arrives during an unsupported action, make its first appearance
  // in the authored idle pose, not as one frame of the old body.
  if(entry.deployModelPending&&!k.groups.has(chosen))chosen=entry.deployModelIdle;
  // Unsupported gestures keep their existing authoritative transform and VFX.
  // A migrated actor with valid geometry does not flash the legacy body just
  // because there is no dedicated animation for that one event.
  const neutralIntegrated=(k.integrated||k.spec.keepModelOnUnsupportedCombat&&committed&&eligible&&combat)&&!k.groups.has(chosen);
  if(neutralIntegrated)chosen=k.gait?.ready??k.spec.idle;
  // A late *mapped* clip can lose its wind-up before the model becomes visible.
  // Keep a verified ready pose instead of allocating a second rig for that
  // case. Actual unsupported skills, preview, transport and special mobility
  // retain their existing procedural path and weapon sockets.
  const neutralCandidate=this.serialModelBudget()&&entry.legacyBodyDeferred&&
   eligible&&!event?.preview&&!shieldSupport&&!k.spec.mobility&&
   !['SWIMMING','DIVING','SINKING'].includes(waterMode)&&
   (state==='IDLE'||(k.skipTicket&&k.groups.has(name)))&&
   !k.groups.has(chosen)?selectMotion(k.spec,unit,'IDLE',{},k.gait):null;
  const neutralMobile=neutralCandidate!=null&&k.groups.has(neutralCandidate);
  if(neutralMobile)chosen=neutralCandidate;
  const clip=k.groups.get(chosen);
  if(clip)this.finishDeployRead(entry,'ready');
  const use=!!clip;
  if(!use&&entry.legacyBodyDeferred&&!entry.deployModelPending)this.revealLegacyBody(entry);
  let shadowMembershipChanged=k.show!==use;
  if(shadowMembershipChanged){
   if(!use)globalThis.CardTacticsDiagnostics?.resourceBoundary?.('MODEL_LEGACY_MOTION_FALLBACK',{character:k.id});
   k.show=use;k.slot.setEnabled(use);for(const m of k.source)m.isVisible=!use;
  }
  if(use&&state==='IDLE'&&!active&&eligible&&!shieldSupport&&!k.spec.mobility&&
   !['SWIMMING','DIVING','SINKING'].includes(waterMode)&&
   !(this.owner?.animationQueues?.get(unit.id)?.length)&&k.deferredLegacyOwned){
   if(this.retireDeferredLegacyBody(entry))shadowMembershipChanged=true;
  }
  if(shadowMembershipChanged)globalThis.CardTacticsRenderer?.syncShadows?.();
  if(!use){
   this.owner?.restoreHeldBoulder?.(entry);
   if(active&&this.bowReleaseRoute(entry,event)&&k.bowReleaseSample?.sequence!==event.sequence){
    k.activeTicket=null;
    this.captureBowRelease(entry,active,now);
   }
   k.active?.stop();k.active=null;k.clipName=null;k.sampledClip=null;k.sampledFrame=null;return;
  }
  if(k.active!==clip){
   const previous=k.clipName,quiet=new Set([k.gait?.walk,k.gait?.ready,k.spec.idle]);
   k.blend=k.stepNodes&&previous&&quiet.has(previous)&&quiet.has(chosen)?{
    until:now+100,from:k.stepNodes.map(n=>[n,n.position.clone(),n.rotationQuaternion?.clone()])
   }:null;
   k.active?.stop();k.active=clip;k.sampledClip=null;k.sampledFrame=null;clip.start(false);clip.pause();
  }
  k.clipName=chosen;
  if(k.integrated&&['livia','reina'].includes(k.id)&&!chosen.includes('__'))
   k.integratedWeapon=['Slash','Parry','Block'].includes(chosen)?'sword':'bow';
  // No parallel timer: the live UnitRenderer owns phase, facing and ground motion.
  const budget=getSceneMobileRenderBudget(this.scene);
  // Water-capable rigs are eligible on land only when no procedural water
  // pose was just restored. The first frame out of water samples fully.
  // Do not idle-hold special, flying, transporting, preview or active rigs.
  const quietIdle=state==='IDLE'&&!active&&!event?.preview&&eligible&&
   !k.native&&!hadWaterPose&&!k.integratedSupport&&!k.blend&&!shieldSupport&&
   !k.spec.mobility&&!k.spec.flightCycleMs&&entry.kind!=='AQUATIC_MONSTER'&&
   (!waterMode||['GROUND','GROUNDED','LAND'].includes(waterMode))&&
   !(this.owner?.animationQueues?.get(unit.id)?.length);
  const cheapIdle=!!budget&&quietIdle;
  const sourcePoint=entry.root.position;
  if(quietIdle){
   const rotation=entry.root.rotation,scale=k.scale*entry.baseScale;
   let writes=writeIdleVector(k.slot.position,sourcePoint.x,sourcePoint.y-(k.ground*entry.baseScale+(entry.kind==='CAPSULE'?entry.height/2:0)),sourcePoint.z);
   writes+=writeIdleVector(k.slot.rotation,rotation.x,rotation.y+(k.gaitYaw??0),rotation.z);
   writes+=writeIdleVector(k.slot.scaling,scale,scale,scale);
   this.idleTransformWritesSkipped=(this.idleTransformWritesSkipped??0)+3-writes;
  }else{
  k.slot.position.copyFrom(sourcePoint);
  if(state==='WALK'&&!fallback&&chosen===k.gait?.walk){
   // The original block-model bounce is already built into the skinned gait.
   // Use the renderer's interpolated ground marker rather than applying it twice.
   k.slot.position.y=entry.facingMarker.root.position.y+Number(entry.lift||0)-k.ground*entry.baseScale;
  }else if(entry.kind==='AQUATIC_MONSTER'&&k.waterline!=null&&!unit?.aquaticStranded){
   // UnitRenderer's root is already on the interpolated water surface, not the
   // bottom. The mantle bisects that plane; dive follows the existing pose blend.
   k.slot.position.y-=(k.waterline+entry.height*entry.diveBlend)*entry.baseScale;
   if(state==='HURT')k.slot.position.y+=entry.waterRecoil??0;
  }else k.slot.position.y-=k.ground*entry.baseScale+(entry.kind==='CAPSULE'?entry.height/2:0);
  k.slot.rotation.copyFrom(entry.root.rotation);
  if(aquatic&&!quad&&entry.kind==="CAPSULE"&&k.waterPose.mode)k.slot.rotation.x+=k.waterPose.pitch;
  k.slot.rotation.y+=k.gaitYaw??0;
  if(aquatic||authoredMobility||state==='WALK'&&!fallback&&chosen===k.gait?.walk)k.slot.rotation.y+=k.nativeWalkYaw??0;
  if(((fallback||neutralIntegrated||neutralMobile)&&state==='DEATH'||(holdingPrevious||neutralMobile)&&defense)&&entry.root.scaling){
   const s=entry.root.scaling;
   k.slot.scaling.set(s.x*k.scale,s.y*k.scale,s.z*k.scale);
  }else k.slot.scaling.setAll(k.scale*entry.baseScale);
  }
  const opacity=k.source[0]?.visibility??entry.visualOpacity??1;
  for(const mesh of k.geometry)if(!quietIdle||mesh.visibility!==opacity)mesh.visibility=opacity;
  const p=Math.min(1,Math.max(0,progress));
  let phase=authoredMobility===k.spec.mobility?.support&&shieldSupport?Math.max(0,Math.min(1,(now-shieldSupport.startedAt)/shieldSupport.duration)):sampleMotionPhase(k.spec,state,event,p,unit);
  if(k.spec.flightCycleMs&&chosen===k.spec.fly)phase=(now%k.spec.flightCycleMs)/k.spec.flightCycleMs;
  const idleLoop=state==='IDLE'?idleEffectMotion(k.spec,unit):null;
  const loopPhase=idleEffectLoopPhase(idleLoop,chosen,k,now);
  if(loopPhase!=null)phase=loopPhase;
  if(swept||aquatic||neutralIntegrated||neutralMobile||fallback&&state==='DEATH'||forced&&!authoredForce)phase=0;
  // Keep the previous swimming pose during the short waterline recoil.
  if(holdingPrevious||state==='HURT'&&chosen===k.spec.hurt&&chosen===k.spec.swim)phase=k.lastPhase??0;
  if(state==='WALK'&&!fallback&&chosen===k.gait?.walk){
   const path=event.path||[],legs=Math.max(0,path.length-1),track=p*legs,seg=Math.min(legs-1,Math.floor(track));
   if(seg>=0){
    let distance=0;
    for(let i=0;i<=seg;i++)distance+=Math.hypot(Number(path[i+1].x)-Number(path[i].x),Number(path[i+1].y)-Number(path[i].y))*TILE_SIZE*(i<seg?1:track-seg);
    phase=(distance/Math.max(.01,k.gait.travel*k.scale*entry.baseScale))%1;
   }
  }
  const release=active&&this.bowReleaseRoute(entry,event);
  if(release){
   const repeat=k.spec.repeatSkills?.includes(event.skillId),beat=motionBeat(event,p);
   const completed=repeat?beat.index+(beat.finished||beat.phase>=.5?1:0):
    (chosen!==release.clip||phase>=release.phase?1:0);
   if(completed>0)this.captureBowRelease(entry,active,now,completed);
  }
  // Spear flight uses the same committed receipt and the real authored grip.
  const thrown=k.spec.throwRelease;
  const throwing=active&&committed&&thrown&&thrown.skillId===event.skillId&&chosen===thrown.clip;
  if(throwing&&phase>=thrown.phase){
   if(k.throwReleaseSample?.sequence!==event.sequence){
    clip.goToFrame(clip.from+thrown.phase*(clip.to-clip.from));
    const hand=clip.targetedAnimations?.map(a=>a.target).find(n=>n?.name?.endsWith('-'+thrown.hand));
    // A static weapon grip is a more exact origin than the hand joint.
    const weapon=k.geometry.find(mesh=>mesh.name.includes('-'+thrown.mesh));
    let grip=weapon?.parent;
    while(thrown.socket&&grip&&grip!==k.slot&&!grip.name?.endsWith('-'+thrown.socket))grip=grip.parent;
    if(!thrown.socket||!grip||grip===k.slot)grip=hand;
    grip?.computeWorldMatrix(true);
    const point=grip?.getAbsolutePosition?.()?.clone();
    k.throwReleaseSample={sequence:event.sequence,point:point&&[point.x,point.y,point.z].every(Number.isFinite)?point:null,time:active.startedAt+active.duration*.5};
   }
   // The ordinary opacity pass restores the held weapon on the next pose.
   for(const mesh of k.geometry)if(mesh.name.includes('-'+thrown.mesh))mesh.visibility=0;
  }
  const frame=clip.from+phase*(clip.to-clip.from);
  let sampledPhase=phase;
  const via=shieldSupport?.event?.path?.[1];
  if((k.native||k.integratedSupport)&&chosen===k.spec.mobility?.support&&shieldSupport?.event?.path?.length===3&&via&&Number.isFinite(via.z)){
   const contactY=via.z*ELEVATION_HEIGHT;
   const height=(contactY-k.slot.position.y)/k.slot.scaling.y;
   if(k.native)clip.goToFrame(frame,{supportHeight:height});
   else{clip.goToFrame(frame);k.integratedSupport(height,phase);}
  }else{
   if(cheapIdle)sampledPhase=mobileIdlePhase(phase,budget);
   const sampleFrame=cheapIdle?clip.from+sampledPhase*(clip.to-clip.from):frame;
   const stableSample=cheapIdle||this.mobileLargeMapSerial&&!k.integrated&&!k.native&&!k.waterRig&&!k.integratedSupport&&!k.blend&&!shieldSupport&&(holdingPrevious||neutralMobile);
   const needsSample=!stableSample||k.sampledClip!==clip||!Object.is(k.sampledFrame,sampleFrame);
   if(cheapIdle){
    this.idleSampleRequests=(this.idleSampleRequests??0)+1;
    if(!needsSample)this.idleSamplesSkipped=(this.idleSamplesSkipped??0)+1;
   }
   if(needsSample)clip.goToFrame(sampleFrame);
   k.sampledClip=stableSample?clip:null;k.sampledFrame=stableSample?sampleFrame:null;
  }
  if(forced&&!authoredForce&&k.forcePose){
   // Reuse the same existing quaternion pose sampler for a passive force,
   // attaching lazily only if this loaded actor has no authored hurt clip.
   if(k.forceRig===undefined){try{k.forceRig=k.waterRig||bindWaterRig(k,k.groups,unit.id,true);}catch{k.forceRig=null;}}
   if(k.forceRig)sampleWaterRig(k.forceRig,k.forcePose,(k.gaitYaw??k.nativeWalkYaw)===Math.PI);
  }else if(swept&&k.waterRig&&k.waterPose?.mode==='WAVE_SWEEP'){
   sampleWaterRig(k.waterRig,k.waterPose,(k.gaitYaw??k.nativeWalkYaw)===Math.PI);
  }else if(aquatic){
   const backwards=(k.gaitYaw??k.nativeWalkYaw)===Math.PI;
   if(quad){
    const legs=Math.max(1,(event.path?.length??1)-1);
    const cycle=state==='WALK'?p*legs:(now%1300)/1300;
    sampleFourLegWaterRig(k.waterRig,waterMode,cycle,unit?.waterBreathing,backwards);
   }else if(k.waterPose.mode)sampleWaterRig(k.waterRig,k.waterPose,backwards);
  }
  // One prop mesh already owned by UnitRenderer. Its native socket follows
  // the imported arm; no duplicated model, material, texture, or stone mesh.
  const prop=k.spec.heldObject,rock=entry.heldBoulder;
  if(rock&&heldMotion&&chosen===heldMotion&&prop){
   const hand=clip.targetedAnimations?.map(a=>a.target).find(n=>n?.name?.endsWith('-'+prop.socket));
   if(hand){
    const scale=Math.max(.01,k.scale);
    // No per-frame reparenting or transform allocations for a stable grip.
    if(rock.parent!==hand||entry.heldBoulderNativeScale!==scale){
      const radius=.475/scale;
      rock.parent=hand;rock.position.set(prop.offset[0]*radius,prop.offset[1]*radius,prop.offset[2]*radius);rock.scaling.set(1/scale,.83/scale,.92/scale);
      entry.heldBoulderNativeScale=scale;
    }
    const released=active&&committed&&event.presentationObject?.type===prop.type&&phase>=prop.releasePhase;
    if(released&&k.heldObjectReleaseSample?.sequence!==event.sequence){
      clip.goToFrame(clip.from+prop.releasePhase*(clip.to-clip.from));hand.computeWorldMatrix(true);rock.computeWorldMatrix(true);
      const point=rock.getAbsolutePosition().clone();
      k.heldObjectReleaseSample={sequence:event.sequence,objectId:event.presentationObject.id,point:[point.x,point.y,point.z].every(Number.isFinite)?point:null,time:active.startedAt+active.duration*prop.releasePhase};
      clip.goToFrame(frame);
    }
    rock.setEnabled(!released);rock.isVisible=!released;
   }else this.owner?.restoreHeldBoulder?.(entry);
  }else this.owner?.restoreHeldBoulder?.(entry);
  k.lastPhase=sampledPhase;
  if(k.blend){
   const w=1-Math.max(0,Math.min(1,(k.blend.until-now)/100));
   if(w>=1)k.blend=null;else for(const [n,p,q] of k.blend.from){
    n.position.copyFrom(BABYLON.Vector3.Lerp(p,n.position,w));
    if(q&&n.rotationQuaternion)n.rotationQuaternion.copyFrom(BABYLON.Quaternion.Slerp(q,n.rotationQuaternion,w));
   }
  }
 }
 drop(entry,deleted=true,keepHidden=false,retireUnused=false){
  const k=entry?.rosterPilot;if(!k)return;k.disposed=deleted;
  if(k.retryTimer!=null){clearTimeout(k.retryTimer);k.retryTimer=null;}
  this.owner?.restoreHeldBoulder?.(entry);
  k.active?.stop();if(!keepHidden&&k.source)for(const m of k.source)m.isVisible=true;
  k.imported?.dispose();k.imported=null;
  k.native?.dispose();k.native=null;
  k.slot?.dispose();k.slot=null;
  // A fallback marker intentionally remains on the living entry for its error,
  // retry and deploy state. It must not also retain the retired import tree.
  // The legacy body is owned by UnitRenderer; only drop references here.
  // Preserve bowReleaseSample (a copied point for an already committed shot).
  k.show=false;k.active=null;k.activeTicket=null;k.clipName=null;
  k.sampledClip=null;k.sampledFrame=null;k.groups=null;k.geometry=null;
  k.stepNodes=null;k.blend=null;k.waterRig=null;k.waterPose=null;k.forceRig=null;k.forcePose=null;
  k.integratedSupport=null;k.integratedBowSocket=null;k.deferredLegacyOwned=null;
  k.source=null;
  if(deleted)k.status='disposed';
  // InstantiatedEntries disposes nodes, skeletons and groups, not morph managers.
  // Retire only exact instance-owned managers after all owner meshes are gone.
  const ownedMorphs=k.ownedMorphs??[];
  k.ownedMorphs=null;
  if(ownedMorphs.length&&!this.scene.isDisposed){
   // Bound scratch space to this instance, even with thousands of unrelated tracks.
   const candidates=new Set(ownedMorphs);
   for(const mesh of this.scene.meshes)candidates.delete(mesh.morphTargetManager);
   const unused=new Set();
   for(const m of candidates){
    if(!this.scene.morphTargetManagers.includes(m)){candidates.delete(m);continue;}
    for(let i=0;i<m.numTargets;i++)unused.add(m.getTarget(i));
   }
   for(const group of this.scene.animationGroups){
    if(!unused.size)break;
    for(const track of group.targetedAnimations??[])unused.delete(track.target);
   }
   // One animation target can be referenced by more than one manager.
   managers:for(const m of candidates){
    for(let i=0;i<m.numTargets;i++)if(!unused.has(m.getTarget(i)))continue managers;
    m.dispose();
   }
  }
  const rec=k.cacheRec;
  if(rec){
   rec.users--;k.cacheRec=null;
   // Death releases immediately; a visibility-only removal can briefly reuse its template.
   if(retireUnused)this.retireTemplate(k.id,rec);
   else if(rec.users===0&&(deleted||this.graphicsProfile?.id==='performance'))rec.fogIdleAt=performance.now();
   this.prune();this.pruneMobileFog();
  }
 }
}
