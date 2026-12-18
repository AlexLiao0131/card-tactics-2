import {getSceneGraphicsProfile} from "../../../js/graphics-profile.js";
const expected="01cf95f871905175ab974cf5c92c57db42fb5f89ecc691cfc60735ba4acf131c";
const inFlight=new WeakMap();
export async function getMobileChainmail(scene,fetcher=globalThis.fetch,crypt=globalThis.crypto){
 if(getSceneGraphicsProfile(scene).roleTextureVariant!=="mobile"||typeof fetcher!=="function"||!crypt?.subtle)return null;
 if(inFlight.has(scene))return inFlight.get(scene);
 const task=(async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
  try{
   const url=new URL("./colin/lab/reference-assets/colin-mail-mobile.glb",import.meta.url);
   const response=await fetcher(url,{signal:controller.signal,cache:"default"});if(!response.ok)return null;
   const buf=await response.arrayBuffer();
   const sha=Array.from(new Uint8Array(await crypt.subtle.digest("SHA-256",buf)),x=>x.toString(16).padStart(2,"0")).join("");
   return sha===expected?buf:null;
  }catch{return null;}finally{clearTimeout(timer);}
 })();
 inFlight.set(scene,task);try{return await task;}finally{if(inFlight.get(scene)===task)inFlight.delete(scene);}
}
