import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {RosterRenderPilot as Pilot} from '../../js/roster-render-pilot.js';
const asset=n=>readFileSync(new URL('../../assets/actors/pilot/'+n+'.glb',import.meta.url));
const hash=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const parse=b=>{assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);const n=b.readUInt32LE(12);assert.equal(b.readUInt32LE(16),0x4e4f534a);return {j:JSON.parse(b.toString('utf8',20,20+n)),raw:b.subarray(28+n)};};
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};const sizes={5121:1,5123:2,5125:4,5126:4};
function elements({j,raw},i){const a=j.accessors[i],v=j.bufferViews[a.bufferView],size=widths[a.type]*sizes[a.componentType],stride=v.byteStride??size,offset=(v.byteOffset??0)+(a.byteOffset??0);assert.ok(offset+(a.count-1)*stride+size<=raw.length);assert.ok(!a.sparse);return Array.from({length:a.count},(_,n)=>raw.subarray(offset+n*stride,offset+n*stride+size));}
const eq=(a,b)=>assert.deepEqual(Buffer.concat(a),Buffer.concat(b));
const indices=(d,i)=>elements(d,i).map(x=>x.length===2?x.readUInt16LE():x.readUInt32LE());
const original=asset('water_lurker'),candidate=asset('water_lurker-mobile512-rgba'),a=parse(original),b=parse(candidate);
const primitives=d=>d.j.meshes.flatMap(m=>m.primitives);
test('official source SHA, 51 to five primitives with all triangle and vertex counts unchanged',()=>{
 assert.equal(hash(original),'d49e77b2dd3a2488622f112fbb72b0321ced3368');assert.equal(hash(candidate),'9b06e95f50b5db344be08783de59ff565992d7d8');assert.equal(createHash('sha256').update(a.raw.subarray(0,1099736)).digest('hex'),'1c574afcb9e3a0940693746e580d5c1d81407343f90dd972730aeee121cfdaa6');assert.equal(createHash('sha256').update(b.raw.subarray(0,843508)).digest('hex'),'21ce7da2f591c838c524f71af34fef2e7c6bf124691333f0e33a4e156cb42607');assert.equal(primitives(a).length,51);assert.equal(primitives(b).length,5);
 for(const key of ['POSITION','indices']){const count=d=>primitives(d).reduce((n,p)=>n+d.j.accessors[key==='indices'?p.indices:p.attributes[key]].count,0);assert.equal(count(a),count(b));}
});
test('head mesh, material and vertex data are byte identical including waterline identity',()=>{
 assert.deepEqual(a.j.nodes[25],b.j.nodes[25]);assert.equal(b.j.nodes[25].name,'Octopus mesh');assert.deepEqual(a.j.materials,b.j.materials);
 for(let i=0;i<3;i++){const x=a.j.meshes[0].primitives[i],y=b.j.meshes[0].primitives[i];assert.equal(x.material,y.material);eq(elements(a,x.indices),elements(b,y.indices));for(const k of Object.keys(x.attributes))eq(elements(a,x.attributes[k]),elements(b,y.attributes[k]));}
});
test('24 source arm segments preserve exact per-material triangle winding, all attributes and weights',()=>{
 for(const mat of [0,1]){const p=b.j.meshes[1].primitives.find(p=>p.material===mat);let vo=0,io=0;const ind=indices(b,p.indices);const parts=a.j.meshes.slice(1).map(m=>m.primitives.find(p=>p.material===mat));assert.equal(parts.length,24);
  for(const x of parts){const vc=a.j.accessors[x.attributes.POSITION].count,xi=indices(a,x.indices);assert.deepEqual(ind.slice(io,io+xi.length).map(n=>n-vo),xi);for(const k of Object.keys(x.attributes))eq(elements(a,x.attributes[k]),elements(b,p.attributes[k]).slice(vo,vo+vc));vo+=vc;io+=xi.length;}
  assert.equal(vo,b.j.accessors[p.attributes.POSITION].count);assert.equal(io,ind.length);assert.ok(ind.every(i=>i>=0&&i<vo));
 }
});
test('all 50 named nodes, 25 joint transforms and inverse binds, 77 original channels and four new authored clips preserved',()=>{
 assert.deepEqual(a.j.nodes.map(n=>n.name),b.j.nodes.map(n=>n.name));assert.deepEqual(a.j.nodes.slice(0,27),b.j.nodes.slice(0,27));assert.deepEqual(a.j.scenes,b.j.scenes);
 const as=a.j.skins[0],bs=b.j.skins[0];assert.equal(bs.joints.length,25);assert.deepEqual(as.joints,bs.joints);assert.equal(as.skeleton,bs.skeleton);eq(elements(a,as.inverseBindMatrices),elements(b,bs.inverseBindMatrices));
 assert.deepEqual(a.j.animations.map(x=>x.name),b.j.animations.map(x=>x.name));assert.equal(b.j.animations.slice(0,3).reduce((n,x)=>n+x.channels.length,0),77);assert.deepEqual(b.j.animations.slice(3).map(x=>x.name),["TentacleLash","TentacleBind","TentacleSink","InkExpel"]);assert.equal(b.j.animations.slice(3).reduce((n,x)=>n+x.channels.length,0),100);for(let i=0;i<7;i++){const x=a.j.animations[i],y=b.j.animations[i];assert.deepEqual(x.channels,y.channels);for(let z=0;z<x.samplers.length;z++){const p=x.samplers[z],q=y.samplers[z];assert.equal(p.interpolation,q.interpolation);for(const k of ['input','output'])eq(elements(a,p[k]),elements(b,q[k]));}}
});
test('textures and sampling unchanged, old mesh-only nodes not animation targets',()=>{
 assert.deepEqual(a.j.textures,b.j.textures);assert.deepEqual(a.j.samplers,b.j.samplers);const img=(d,i)=>{const v=d.j.bufferViews[d.j.images[i].bufferView];return d.raw.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);};for(let i=0;i<2;i++)assert.deepEqual(img(a,i),img(b,i));
 assert.ok(a.j.animations.every(x=>x.channels.every(c=>c.target.node<25)));assert.ok(b.j.nodes.slice(27).every(n=>Object.keys(n).length===1));
});
function fixture(t,profile='performance',mobile=true,fail=false){const requests=[],old=globalThis.BABYLON; t.after(()=>{globalThis.BABYLON=old;});globalThis.BABYLON={SceneLoader:{async LoadAssetContainerAsync(base,file){requests.push(file);if(fail)throw Error('offline');return {file,textures:[],dispose(){}};}}};const pilot=Object.assign(Object.create(Pilot.prototype),{graphicsProfile:{id:profile},mobileFogCache:mobile,scene:{getEngine:()=>({getCaps:()=>({astc:true})})},failedCompressedRoster:new Set(),bakedNative:true,compressedTexturePolicy:'mobile',serialModelBudget:()=>mobile});return {requests,load:(id='water_lurker',needed=()=>true)=>pilot.loadRosterAsset(id,needed)};}
test('mobile-only octopus route chooses the exact merged asset, not a missing compressed file',async t=>{const f=fixture(t);assert.equal((await f.load()).file,'water_lurker-mobile512-rgba.glb');assert.deepEqual(f.requests,['water_lurker-mobile512-rgba.glb']);});
test('desktop quality and mobile high quality keep the original asset',async t=>{for(const [p,m] of [['performance',false],['high',true]]){const f=fixture(t,p,m);assert.equal((await f.load()).file,'water_lurker.glb');assert.deepEqual(f.requests,['water_lurker.glb']);}});
test('failed mobile model cannot escalate to desktop or load after the actor is retired',async t=>{const f=fixture(t,'performance',true,true);await assert.rejects(f.load(),/offline/);await assert.rejects(f.load('water_lurker',()=>false),/No current actor needs/);assert.deepEqual(f.requests,['water_lurker-mobile512-rgba.glb']);});
