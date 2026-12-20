import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../js/babylon-renderer.js',import.meta.url),'utf8');
const hook=source.slice(source.indexOf('export function attachMobileBoneTextures'),source.indexOf('const SKY_PROFILES'));
const {attachMobileBoneTextures:attach}=await import('data:text/javascript;base64,'+Buffer.from(hook).toString('base64'));
const fixture=()=>{
 const calls=[], obs=()=>({f:null,add(fn){return this.f=fn},addOnce(fn){return this.f=fn},remove(fn){if(this.f===fn)this.f=null;}});
 const obj={}, raw={source:3,_hardwareTexture:{underlyingResource:obj}};
 const gl={TEXTURE_2D:1,RGBA32F:2,RGBA:3,FLOAT:4,TEXTURE_BINDING_2D:5,
 isContextLost:()=>false,getParameter:()=>obj,texImage2D(...a){calls.push(['full',...a]);},texSubImage2D(...a){calls.push(['sub',...a]);}};
 const engine={_gl:gl,webGLVersion:2,onContextLostObservable:obs(),onContextRestoredObservable:obs(),updateRawTexture(t,data){gl.texImage2D(1,0,2,data.length/4,1,0,3,4,data);}};
 const scene={getEngine:()=>engine,onDisposeObservable:obs()};
 class Skeleton {constructor(owner){this.owner=owner} getScene(){return this.owner} prepare(data){engine.updateRawTexture(raw,data);}}
 return {B:{Engine:{Version:'9.40.0'},Skeleton},engine,scene,calls};
};
test('reuses only the same scoped buffer and resets after restore and disposal',()=>{
 const {B,engine,scene,calls}=fixture(), empty=new Float32Array(16);
 const fallback=new B.Skeleton({}), sk=new B.Skeleton(scene);
 assert.equal(attach(scene,B),true);
 sk.prepare(empty); sk.prepare(empty); fallback.prepare(empty);
 sk.prepare(new Float32Array(20)); sk.prepare(new Float32Array(20));
 engine.onContextRestoredObservable.f(); sk.prepare(empty);
 scene.onDisposeObservable.f();sk.prepare(empty);
 assert.deepEqual(calls.map(x=>x[0]),['full','sub','full','full','sub','full','full']);
});
test('unknown Babylon versions stay unchanged',()=>{
 const {B,scene,calls}=fixture();B.Engine.Version='later';
 assert.equal(attach(scene,B),false);const s=new B.Skeleton(scene);s.prepare(new Float32Array(16));s.prepare(new Float32Array(16));
 assert.deepEqual(calls.map(x=>x[0]),['full','full']);
});
