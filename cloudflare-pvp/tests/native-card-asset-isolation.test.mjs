import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const nativeRoot=new URL('../../assets/actors/native/',import.meta.url);
const gameGlobals=['VISUALS','VisualDatabase','LOADOUTS','LoadoutDatabase','CARDS','CardDatabase','CardTacticsHeroCard'];
test('native rig imports cannot replace production databases or install a page-wide image error handler',async()=>{
 const prevDocument=globalThis.document;
 const previous=new Map(gameGlobals.map(key=>[key,globalThis[key]]));
 const owners=Object.fromEntries(gameGlobals.map(key=>[key,Object.freeze({owner:key})]));
 const listeners=[];
 Object.assign(globalThis,owners);
 globalThis.document={baseURI:'https://example.test/game/',addEventListener:(...a)=>listeners.push(a)};
 try{
  for(const asset of ['ophi-v2/op-model.mjs','reina/reference-model.js','colin/colin.mjs','leon/op-model.mjs','kahn/op-model.mjs','livia/reference-model.js']){
   await import(new URL(asset,nativeRoot));
   for(const key of gameGlobals)assert.equal(globalThis[key],owners[key],asset+' clobbered '+key);
   assert.equal(listeners.length,0,asset+' installed a document listener');
  }
 }finally{
  if(prevDocument===undefined)delete globalThis.document;else globalThis.document=prevDocument;
  for(const [key,v] of previous)if(v===undefined)delete globalThis[key];else globalThis[key]=v;
 }
});
test('all native asset source files keep production globals read-only',()=>{
 const root=fileURLToPath(nativeRoot);
 const files=readdirSync(root,{recursive:true}).filter(p=>/\.(?:m?js)$/.test(p));
 const keys=gameGlobals.join('|');
 const write=new RegExp(String.raw`\b(?:globalThis|window)\s*(?:\.\s*(?:${keys})|\[\s*['"](?:${keys})['"]\s*\])\s*=(?!=)`);
 assert.ok(files.length>20);
 for(const f of files)assert.doesNotMatch(readFileSync(resolve(root,f),'utf8'),write,f);
});
