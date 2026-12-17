import test from 'node:test';
import assert from 'node:assert/strict';
import {attachRosterImagePool} from '../../js/roster-render-pilot.js';

class Observable{
 watchers=new Set();
 add(fn){this.watchers.add(fn);return fn;}
 addOnce(fn){const wrapped=(...args)=>{this.remove(wrapped);fn(...args);};return this.add(wrapped);}
 remove(fn){this.watchers.delete(fn);}
 emit(x){for(const fn of [...this.watchers])fn(x);}
}
const webp=(v)=>Uint8Array.of(82,73,70,70,0,0,0,0,87,69,66,80,v);
const setup=()=>{
 const cache=[],engine={getLoadedTexturesCache:()=>cache};
 const scene={getEngine:()=>engine,onDisposeObservable:new Observable()};
 const activation=new Observable(),loaded=new Observable(),disposed=new Observable();
 attachRosterImagePool(scene,activation);
 activation.emit({onTextureLoadedObservable:loaded,onDisposeObservable:disposed});
 class Texture{
  constructor({srgb=false,wrap=1,owner=scene}={}){this.owner=owner;this._useSRGBBuffer=srgb;this.wrapU=wrap;this.wrapV=wrap;}
  getScene(){return this.owner;}
  getInternalTexture(){return this.internal;}
  updateURL(url,bytes){this.internal=cache.find(x=>x.url===url);
   if(!this.internal){this.internal={url,bytes,isReady:true,refs:0};cache.push(this.internal);}
   this.internal.refs++;
  }
  dispose(){if(--this.internal.refs===0)cache.splice(cache.indexOf(this.internal),1);}
 }
 const upload=(url,bytes,options)=>{const t=new Texture(options);loaded.emit(t);t.updateURL(url,bytes);return t;};
 return {scene,activation,loaded,disposed,upload,cache};
};

test('one actual GPU image for identical WebP bytes and sampler/color-space settings',()=>{
 const {upload,cache}=setup(),a=upload('data:a#image2',webp(1)),b=upload('data:b#image4',webp(1));
 assert.notEqual(a,b);assert.equal(a.internal,b.internal);assert.equal(cache.length,1);
 assert.equal(Object.hasOwn(a,'updateURL'),false);
 a.dispose();assert.equal(cache.length,1);assert.equal(b.internal.refs,1);
 b.dispose();assert.equal(cache.length,0);
 const c=upload('data:c#image4',webp(1));
 assert.notEqual(a.internal,c.internal);
});
test('different encoded bytes, color space or sampler remain distinct',()=>{
 const {upload,cache}=setup();
 const a=upload('data:a#image2',webp(1)),b=upload('data:b#image4',webp(2)),
  c=upload('data:c#image2',webp(1),{srgb:true}),d=upload('data:d#image0',webp(1),{wrap:2});
 assert.equal(new Set([a.internal,b.internal,c.internal,d.internal]).size,4);
 assert.equal(cache.length,4);
});
test('ignore external images, other codecs, other scenes and detached plugins',()=>{
 const {upload,scene,loaded,disposed,activation}=setup();
 for(const [url,bytes,opt] of [
  ['https://example.invalid/test.webp',webp(1),{}],
  ['data:a#image0',Uint8Array.of(1,2,3),{}],
  ['data:b#image0',webp(1),{owner:{}}],
 ]){
  assert.equal(upload(url,bytes,opt).internal.url,url);
 }
 disposed.emit();assert.equal(loaded.watchers.size,0);
 scene.onDisposeObservable.emit();assert.equal(activation.watchers.size,0);
});
