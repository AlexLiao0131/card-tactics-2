import test from 'node:test';
import assert from 'node:assert/strict';
import {loadNativeSharedTexture,nativeLosslessTextureURL,nativeSharedAsset} from '../../assets/actors/native/resolved-shared-assets.mjs';
const source=new URL('../../assets/actors/native/ophi-v2/lab/reference-model.js',import.meta.url);
const canonical=nativeSharedAsset('./native-assets/steel.png?old=2',source);
const obs=()=>{const listeners=new Set();return {
 listeners,addOnce(fn){listeners.add(fn);return fn;},
 remove(fn){listeners.delete(fn);},
 fire(){for(const fn of [...listeners])fn();listeners.clear();}
};};
const fixture=(mutate=()=>false)=>{
 const scene={onDisposeObservable:obs(),isDisposed:false};
 const owner={onDisposeObservable:obs(),isDisposed(){return this.closed;}};
 const calls=[];
 class Texture{
  static TRILINEAR_SAMPLINGMODE=2;
  constructor(url,scene,noMipmap,invertY,sampling,loaded,failed){
   Object.assign(this,{url,loaded,failed,invertY,sampling,disposed:0});calls.push(this);
   const result=mutate(url);
   if(result===null)return;
   queueMicrotask(()=>result?failed('not decoded'):loaded());
  }
  dispose(){this.disposed++;}
 }
 return {B:{Texture},scene,owner,calls};
};
test('only verified canonical texture paths get immutable URLs',()=>{
 const url=nativeLosslessTextureURL(canonical);
 assert.equal(url.pathname,canonical.pathname.replace(/\.png$/,'.webp'));
 assert.equal(url.search,'?ct2tex=lossless-v1');
 assert.equal(nativeLosslessTextureURL(new URL('https://example.com/steel.png')),null);
 assert.equal(nativeLosslessTextureURL(nativeSharedAsset('./native-assets/model.json',source)),null);
 assert.equal(nativeLosslessTextureURL(nativeSharedAsset('./reference-assets/other.png',source)),null);
});
test('the failed texture is freed before trying the original, and failure is scene-local',async()=>{
 const {B,scene,owner,calls}=fixture(url=>url.includes('.webp'));
 const result=await loadNativeSharedTexture(B,scene,canonical,owner,{invertY:false});
 assert.equal(calls[0].disposed,1);assert.equal(result.url,canonical.href);assert.equal(result.invertY,false);
 assert.equal(scene.onDisposeObservable.listeners.size,0);
 await loadNativeSharedTexture(B,scene,canonical,owner);
 assert.equal(calls.filter(t=>t.url.includes('.webp')).length,1);
 const other={onDisposeObservable:obs(),isDisposed:false};
 await loadNativeSharedTexture(B,other,canonical,owner);
 assert.equal(calls.filter(t=>t.url.includes('.webp')).length,2);
});
test('actor disposal cancels pending texture without starting a fallback',async()=>{
 const {B,scene,owner,calls}=fixture(()=>null);
 const result=loadNativeSharedTexture(B,scene,canonical,owner);
 owner.closed=true;owner.onDisposeObservable.fire();
 await assert.rejects(result,/owner closed/);
 calls[0].failed('late callback');await Promise.resolve();
 assert.equal(calls.length,1);assert.equal(calls[0].disposed,1);
 assert.equal(scene.onDisposeObservable.listeners.size,0);
});

