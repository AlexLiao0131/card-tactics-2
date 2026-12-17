import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {nativeSharedAsset} from '../../assets/actors/native/resolved-shared-assets.mjs';
import {warmOfflineOpeningBytes} from '../../js/offline-opening-native-warm.js';
const base=new URL('../../assets/actors/native/', import.meta.url);
const keys=['motion','head','outfit','hair','blouse','braid'];
const forKey=(actor,key)=>new URL(actor+'/reference-assets/'+key+'.glb',base);
test('the three rigs share only byte-identical inputs',async()=>{
 let sharedBytes=0;
 for(const actor of ['reina','ophi-v2/lab']){
  for(const key of keys){
   const src=forKey(actor,key), expected=forKey('livia',key);
   const canon=nativeSharedAsset('./'+key+'.glb',src);
   assert.equal(canon.href,expected.href);
   const [original,shared]=await Promise.all([readFile(src),readFile(canon)]);
   assert.deepEqual(original,shared);
   sharedBytes+=original.length;
  }
 }
 assert.equal(sharedBytes,8875528);
 const male=forKey('leon/lab','head');
 assert.equal(nativeSharedAsset('./head.glb',male).href,male.href);
});
test('Reina prefetch requests the canonical deployment URLs',async()=>{
 const seen=[];
 const result=await warmOfflineOpeningBytes({playerHand:['reina_card'],enemyHand:[],eligible:()=>true,
  signal:new AbortController().signal,fetchAsset:async url=>{seen.push(url);return new Response(new Uint8Array([1]));}});
 assert.deepEqual(seen,keys.map(key=>forKey('livia',key).href));
 assert.deepEqual(result,{status:'ready',bytes:6,files:6});
});
