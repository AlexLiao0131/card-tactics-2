import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
const src=readFileSync(new URL('../../js/roster-render-pilot.js',import.meta.url),'utf8');
const helper=src.slice(src.indexOf('const COMPRESSED_ROSTER_ROUTES='),src.indexOf('let rosterImagePoolSerial='));
const load=src.slice(src.search(/\n async loadRosterAsset\(/),src.indexOf('\n assetRecord(id){'));
function setup({cap={astc:true},policy="mobile",fail=false,compress=true}={}){
 const requests=[],fallback=[],disposals=[];
 const home={serialModelBudget:RosterRenderPilot.prototype.serialModelBudget,compressedTexturePolicy:policy,failedCompressedRoster:new Set(),scene:{getEngine:()=>({getCaps:()=>cap})}};
 const first={textures:[1].map(()=>{const data={isReady:true,width:1024,height:1024,_buffer:new Uint8Array([171,75,84,88,32,50,48,187]),_uploadedCompressedFormat:compress?0x93d0:null};return {getInternalTexture:()=>data};}),dispose(){disposals.push('candidate');}};
 const second={original:true};
 const BABYLON={SceneLoader:{async LoadAssetContainerAsync(_base,file){
  requests.push(file);
  if(file.endsWith('-uastc.glb')){if(fail)throw Error('missing');return first;}
  return second;
 }}};
 const run=vm.runInNewContext(helper+'\n({'+load+'}).loadRosterAsset',{base:{href:'fixture/'},BABYLON,RosterLoadAbandoned:class extends Error {},CardTacticsDiagnostics:{push:(name)=>fallback.push(name)}});
 return {requests,fallback,disposals,home,first,second,run:id=>run.call(home,id)};
}
test('desktop opt-in needs supported capabilities and loads the compressed model only',async()=>{
 const a=setup({cap:{bptc:true},policy:"1"});assert.equal(await a.run('cassandra'),a.first);
 assert.deepEqual(a.requests,['cassandra-uastc.glb']);assert.deepEqual(a.disposals,[]);
});
test('default route and unsupported devices use the original with no probe download',async()=>{
 for(const options of [{policy:"0"},{cap:{etc2:true}},{cap:{bptc:true},policy:"desktop"}]){
  const a=setup(options);assert.equal(await a.run('cassandra'),a.second);assert.deepEqual(a.requests,['cassandra.glb']);
 }
});
test('transport failure falls back and cannot repeat trial requests in that battle',async()=>{
 const a=setup({fail:true});assert.equal(await a.run('cassandra'),a.second);assert.equal(await a.run('cassandra'),a.second);
 assert.deepEqual(a.requests,['cassandra-uastc.glb','cassandra.glb','cassandra.glb']);assert.equal(a.fallback.length,1);
});
test('compressed file decoded uncompressed is disposed and falls back',async()=>{
 const a=setup({compress:false});assert.equal(await a.run('cassandra'),a.second);assert.deepEqual(a.disposals,['candidate']);
});
test('disposed battle does not start the fallback',async()=>{
 const a=setup();const pending=a.run('cassandra');a.home.closed=true;
 await assert.rejects(pending,/Battle scene closed/);
 assert.deepEqual(a.requests,['cassandra-uastc.glb']);assert.deepEqual(a.disposals,['candidate']);
 const closed=setup();closed.home.closed=true;
 await assert.rejects(closed.run('cassandra'),/Battle scene closed/);
 assert.deepEqual(closed.requests,[]);
});

test('mobile with ASTC uses the formal route without needing a special link',async()=>{
 const a=setup();
 assert.equal(await a.run('cassandra'),a.first);
 assert.deepEqual(a.requests,['cassandra-uastc.glb']);
});
test('desktop normal route does not add a compressed request',async()=>{
 const a=setup({cap:{bptc:true},policy:'desktop'});
 assert.equal(await a.run('cassandra'),a.second);
 assert.deepEqual(a.requests,['cassandra.glb']);
});

test('an original-path scene needs no GPU capabilities provider',async()=>{
 const a=setup({policy:'desktop'});
 delete a.home.scene.getEngine;
 assert.equal(await a.run('cassandra'),a.second);
 assert.deepEqual(a.requests,['cassandra.glb']);
});
