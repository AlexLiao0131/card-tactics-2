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

import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('handoff/actor-corset-regression.json',root),'utf8'));
function glb(file){const raw=readFileSync(new URL('assets/actors/pilot/'+file,root));const n=raw.readUInt32LE(12);return {g:JSON.parse(raw.subarray(20,20+n).toString()),b:raw.subarray(28+n)}}
function positionBuffer(g,b,i){const a=g.accessors[i],v=g.bufferViews[a.bufferView];assert.equal(a.type,'VEC3');assert.equal(a.componentType,5126);const result=Buffer.alloc(a.count*12),base=(v.byteOffset||0)+(a.byteOffset||0),stride=v.byteStride||12;for(let i=0;i<a.count;i++)b.copy(result,i*12,base+i*stride,base+i*stride+12);return result;}
function indexBuffer(g,b,i){const a=g.accessors[i],v=g.bufferViews[a.bufferView],base=(v.byteOffset||0)+(a.byteOffset||0),n={5121:1,5123:2,5125:4}[a.componentType];assert.ok(n);const result=Buffer.alloc(a.count*4),stride=v.byteStride||n;for(let i=0;i<a.count;i++)result.writeUInt32LE(b.readUIntLE(base+i*stride,n),i*4);return result;}
const sha=b=>createHash('sha256').update(b).digest('hex');
for(const row of manifest.assets)test(`${row.file}: canonical fitted corset ${row.material||row.node} cannot regress`,()=>{
 const {g,b}=glb(row.file),seen=new Set();function walk(i){if(seen.has(i))return;seen.add(i);for(const c of g.nodes[i].children||[])walk(c)}for(const i of g.scenes[g.scene||0].nodes)walk(i);
 const live=[...seen].map(i=>g.nodes[i]);for(const name of row.forbidLiveNodes)assert.ok(!live.some(n=>n.name===name),`obsolete garment visible: ${name}`);
 const found=live.filter(n=>n.name===row.node&&n.mesh!=null);assert.equal(found.length,1,'canonical garment must be reachable exactly once');const ps=g.meshes[found[0].mesh].primitives.filter(p=>row.material==null||g.materials[p.material].name===row.material);assert.equal(ps.length,row.primitives.length);
 for(let i=0;i<ps.length;i++){const p=ps[i],expected=row.primitives[i];assert.equal(g.materials[p.material].name,expected.material);assert.equal(g.accessors[p.attributes.POSITION].count,expected.vertices);assert.equal(g.accessors[p.indices].count/3,expected.triangles);assert.equal(sha(positionBuffer(g,b,p.attributes.POSITION)),expected.positionHash,'fitted geometry changed: review actual front/side/back and all quality versions before updating manifest');assert.equal(sha(indexBuffer(g,b,p.indices)),expected.indexHash,'garment seam topology changed');}
});
// Guard the requested silhouette features in every real GLB variant. The model-only
// decision is not a gameplay flying-trait change. Revisions require visual review.
{
 const readAsset=(name)=>{const raw=readFileSync(new URL('../../assets/actors/pilot/'+name,import.meta.url));const len=raw.readUInt32LE(12);return {g:JSON.parse(raw.subarray(20,20+len).toString()),b:raw.subarray(28+len)}};
 const val=(g,b,i,v,k)=>{const a=g.accessors[i],view=g.bufferViews[a.bufferView],sizes={5121:1,5122:2,5123:2,5125:4,5126:4},n=sizes[a.componentType],count={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],off=(view.byteOffset||0)+(a.byteOffset||0)+v*(view.byteStride||n*count)+k*n;return a.componentType===5126?b.readFloatLE(off):a.componentType===5122?b.readInt16LE(off):b.readUIntLE(off,n)};
 for(const suffix of ['','-mobile512','-mobile512-rgba'])test(`demon warrior ${suffix||'high'}: visible left and right chitin wings retain shared spine skin`,()=>{
  const {g,b}=readAsset('demon_warrior'+suffix+'.glb');const n=g.nodes.find(n=>n.name==='Ranger_Body'&&n.mesh!=null);assert.ok(n);const p=g.meshes[n.mesh].primitives[0];assert.ok(p.attributes.COLOR_0!=null,'wing and existing body share one primitive');const pos=p.attributes.POSITION,j=p.attributes.JOINTS_0,w=p.attributes.WEIGHTS_0;assert.equal(g.accessors[pos].count,2277);const skin=g.skins[n.skin],spine=skin.joints.findIndex(i=>g.nodes[i].name==='spine_03');assert.ok(spine>=0);let min=Infinity,max=-Infinity,maxY=-Infinity;
  for(let i=1725;i<2277;i++){min=Math.min(min,val(g,b,pos,i,0));max=Math.max(max,val(g,b,pos,i,0));maxY=Math.max(maxY,val(g,b,pos,i,1));assert.equal(val(g,b,j,i,0),spine);assert.equal(val(g,b,w,i,0),g.accessors[w].normalized?255:1);}
  assert.ok(min<-.73&&max>.73&&maxY>1.90,'both visible wings must remain');
 });
 for(const suffix of ['','-mobile512','-mobile512-rgba','-uastc'])test(`Velsa ${suffix||'high'}: short hair stays above shoulder and follows Head`,()=>{
  const {g,b}=readAsset('velsa'+suffix+'.glb');const n=g.nodes.find(n=>n.name==='lavender tired side-swept hair'&&n.mesh!=null);assert.ok(n);const p=g.meshes[n.mesh].primitives[0];const pos=p.attributes.POSITION,j=p.attributes.JOINTS_0,w=p.attributes.WEIGHTS_0,head=g.skins[n.skin].joints.findIndex(i=>g.nodes[i].name==='Head');assert.ok(head>=0);assert.equal(g.accessors[pos].count,3114);let low=Infinity,high=-Infinity;
  for(let i=0;i<g.accessors[pos].count;i++){const y=val(g,b,pos,i,1);low=Math.min(low,y);high=Math.max(high,y);assert.equal(val(g,b,j,i,0),head);assert.ok(Math.abs(val(g,b,w,i,0)-1)<1e-6);for(let k=1;k<4;k++)assert.equal(val(g,b,w,i,k),0);}
  assert.ok(low>=1.489&&low<1.50&&high>1.80,'hair must be short, not an oversized helmet');
 });
}
