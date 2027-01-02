import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const names=new Set(['Catkin Eye_L','Catkin Eye_R','Catkin Head','Catkin Whiskers_L','Catkin Whiskers_R']);
for(const name of ['beast_catkin.glb','beast_catkin-mobile512-rgba.glb'])test(`${name}: all facial meshes remain rigidly attached to the actual animated Head bone`,()=>{
 const glb=readFileSync(new URL('../../assets/actors/pilot/'+name,import.meta.url));const jl=glb.readUInt32LE(12);const d=JSON.parse(glb.subarray(20,20+jl).toString());const bin=28+jl;
 const skin=d.skins[0],head=skin.joints.findIndex(i=>d.nodes[i].name==='Head');assert.ok(head>=0);let found=0;
 for(const n of d.nodes.filter(n=>names.has(n.name))){assert.equal(n.skin,0);found++;for(const p of d.meshes[n.mesh].primitives){const a=d.accessors[p.attributes.JOINTS_0],v=d.bufferViews[a.bufferView],base=bin+(v.byteOffset||0)+(a.byteOffset||0),stride=v.byteStride||4;assert.equal(a.componentType,5121);for(let i=0;i<a.count;i++)assert.equal(glb[base+i*stride],head,`${n.name} vertex ${i}`);}}
 assert.equal(found,names.size);
});
