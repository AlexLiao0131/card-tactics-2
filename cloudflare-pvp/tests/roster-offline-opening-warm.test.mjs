import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {scheduleOfflineOpeningWarm,warmOfflineOpeningBytes} from '../../js/offline-opening-native-warm.js';

function mockAssets(){
 const seen=[];
 let outstanding=false;
 const fetchAsset=async(url,{cache,signal,priority,...options})=>{
  assert.equal(cache,'default');assert.equal(priority,'low');
  assert.equal(options.redirect,'error');
  assert.ok(signal instanceof AbortSignal);
  assert.ok(!outstanding,'the previous response must be consumed before the next fetch');
  outstanding=true;seen.push(url);
  const filename=new URL(url).pathname.split('/').at(-1);
  const asset=await readFile(new URL('../../assets/actors/native/reina/reference-assets/'+filename,import.meta.url));
  let step=0;
  return {ok:true,headers:new Headers({'Content-Length':String(asset.byteLength)}),body:new ReadableStream({
   pull(controller){if(step++===0)controller.enqueue(asset);else{outstanding=false;controller.close();}},
   cancel(){outstanding=false;}
  })};
 };
 return {seen,fetchAsset};
}

test('known opening Reina on either local side warms one exact six-file set, deduplicating both hands',async()=>{
 for(const [playerHand,enemyHand] of [[[],['reina_card']],[['reina_card'],[]],[['reina_card'],['reina_card']]]){
  const {seen,fetchAsset}=mockAssets();
  const result=await warmOfflineOpeningBytes({playerHand,enemyHand,eligible:()=>true,
    signal:new AbortController().signal,fetchAsset});
  assert.deepEqual(result,{status:'ready',bytes:4_437_764,files:6});
  assert.equal(new Set(seen).size,6);
  for(const url of seen)assert.match(url,/\/assets\/actors\/native\/reina\/reference-assets\/(head|outfit|hair|motion|blouse|braid)\.glb$/);
 }
});

test('no speculation on other roles, new session, or hidden/cancelled battle',async()=>{
 for(const [hand,eligible,cancel] of [[['livia_card'],true,false],[['reina_card'],false,false],[['reina_card'],true,true]]){
  const controller=new AbortController();if(cancel)controller.abort();
  const {seen,fetchAsset}=mockAssets();
  const result=await warmOfflineOpeningBytes({playerHand:hand,enemyHand:[],eligible:()=>eligible,
    signal:controller.signal,fetchAsset});
  assert.equal(result.status,hand[0]==='livia_card'?'skipped':'cancelled');
  assert.deepEqual(seen,[]);
 }
});

test('prewarm neither retries nor holds a payload past its byte budget',async()=>{
 const args={playerHand:['reina_card'],eligible:()=>true,signal:new AbortController().signal};
 let requests=0;
 await assert.doesNotReject(async()=>{
  const result=await warmOfflineOpeningBytes({...args,fetchAsset:async()=>{requests++;throw Error('offline');}});
  assert.deepEqual(result,{status:'unavailable',bytes:0,files:0});
 });
 assert.equal(requests,1);
 for(const declared of [null,'5000000']){
  requests=0;
  const headers=new Headers();if(declared)headers.set('Content-Length',declared);
  const result=await warmOfflineOpeningBytes({...args,fetchAsset:async()=>{
   requests++;
   return {ok:true,headers,body:new ReadableStream({start(s){s.enqueue(new Uint8Array(4_500_001));s.close();}})};
  }});
  assert.deepEqual(result,{status:'limit',bytes:0,files:0});
  assert.equal(requests,1);
 }
});

test('real startBattle hook is gated to classic offline local AI only',async()=>{
 const source=await readFile(new URL('../../js/shell-ui.js',import.meta.url),'utf8');
 assert.match(source,/deckReturn==="pvpRoomScreen"[\s\S]+return;[\s\S]+document\.body\.dataset\.battleMode='LOCAL';/);
 assert.match(source,/this\.runtime\.resetBattle\(\);\s+this\.show\("battleScreen"\);[\s\S]+if\(versus&&!this\.geminiWanted&&\$\("versusMode"\)\?\.value==="PVP"&&\$\("versusPartner"\)\?\.value==="AI"\)\{/);
 assert.match(source,/eligible:\(\)=>this\.runtime\.getCardState\(\)===opening[\s\S]+!this\.pvp\?\.isBattleActive\?\.\(\)/);
});

test('keeping the hand lets warm continue, but selecting a real card immediately cancels network work',async()=>{
 const previous={window:globalThis.window,document:globalThis.document,fetch:globalThis.fetch,
   requestAnimationFrame:globalThis.requestAnimationFrame};
 const frames=[];
 const window=new EventTarget(),document=Object.assign(new EventTarget(),{hidden:false,getElementById:()=>null});
 let eligible=true,requestSignal=null,requested=0;
 try{
  Object.assign(globalThis,{window,document,requestAnimationFrame:fn=>frames.push(fn),fetch:(_url,{signal})=>{
   requestSignal=signal;requested++;
   return new Promise((_,reject)=>{signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});});
  }});
  scheduleOfflineOpeningWarm({playerHand:['reina_card'],enemyHand:[],eligible:()=>eligible});
  assert.equal(requested,0,'initial battle presentation is not blocked');
  frames.shift()();frames.shift()();
  assert.equal(requested,1);
  window.dispatchEvent(new Event('cardtactics:battle-render'));
  assert.equal(requestSignal.aborted,false,'a harmless keep/opening render does not abort');
  eligible=false;window.dispatchEvent(new Event('cardtactics:battle-render'));
  assert.equal(requestSignal.aborted,true);
  await Promise.resolve();
  assert.equal(requested,1);
 }finally{Object.assign(globalThis,previous);}
});
