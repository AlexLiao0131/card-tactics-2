const KEY="ct2.graphics.profile.v1";
const scenes=new WeakMap();
const HIGH=Object.freeze({id:"high",roleTextureVariant:"original",shadowSize:2048,grassClumpBudget:896});
const PERFORMANCE=Object.freeze({id:"performance",roleTextureVariant:"mobile",shadowSize:512,grassClumpBudget:448});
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
 const mode=chooseGraphicsProfile(getGraphicsPreference(storage),nav);scenes.set(scene,mode);return mode;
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
