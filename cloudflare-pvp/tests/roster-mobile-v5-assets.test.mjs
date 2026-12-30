// V7 supersedes the V6 hashes, but retains this test filename for CI callers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {staticMotionReceipt,finalClipCount} from './mobile-static-motion-receipt.mjs';
const root=new URL('../../',import.meta.url);
const report=JSON.parse(readFileSync(new URL('handoff/mobile_v7_asset_report.json',root),'utf8'));
// Preserve the V7 geometry baseline and pin the later authored Parry-only asset revision.
const parryReport=JSON.parse(readFileSync(new URL('handoff/livia_parry_asset_report.json',root),'utf8'));
const supportReport=JSON.parse(readFileSync(new URL('handoff/native_support_motion_asset_report.json',root),'utf8'));
const songReport=JSON.parse(readFileSync(new URL('handoff/elf_song_asset_report.json',root),'utf8'));
const motionUpdates=[...parryReport.assets,...supportReport,...songReport];
const meleeUpdates=new Map(JSON.parse(readFileSync(new URL('handoff/melee-motion-assets.json',root),'utf8')).filter(r=>r.clips.length).map(r=>[r.file,r]));
for(const file of meleeUpdates.keys())assert.equal(motionUpdates.some(step=>step.file===file),false,'overlapping motion receipt '+file);
const typeSize={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16},componentSize={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
for(const row of report)test(`${row.asset}: GLB, skin palette, geometry indices and animation references valid`,()=>{
 const b=readFileSync(new URL('assets/actors/pilot/'+row.asset,root));
 const sha=createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
 const melee=meleeUpdates.get(row.asset),chain=melee?[melee]:motionUpdates.filter(u=>u.file===row.asset),update=chain.at(-1),expectedClips=[];
 let expectedSHA=row.sha1,expectedBytes=row.bytes_after,expectedChannels=row.after.channels;
 for(const step of chain){
  assert.equal(step.oldSha1,expectedSHA);assert.equal(step.oldBytes,expectedBytes);assert.equal(step.oldChannels,expectedChannels);assert.equal(step.newBytes-step.oldBytes,step.delta);
  if(step===melee){assert.ok(step.delta<=0);expectedChannels=step.newChannels;expectedClips.push(...step.clips.map(name=>({name})));expectedSHA=step.newSha1;expectedBytes=step.newBytes;continue;}
  const clips=step.clips??[{name:'Parry',channels:step.parryChannels,samplers:step.parrySamplers}];
  expectedClips.push(...clips);expectedChannels+=clips.reduce((sum,c)=>sum+c.channels,0);if(step.newChannels!=null)assert.equal(step.newChannels,expectedChannels);
  expectedSHA=step.newSha1;expectedBytes=step.newBytes;
 }
 const staticReceipt=staticMotionReceipt(row.asset,b,update?.newSHA256??null);
 if(staticReceipt){
  assert.equal(staticReceipt.gitBlobBefore,expectedSHA);assert.equal(staticReceipt.beforeBytes,expectedBytes);assert.equal(staticReceipt.channelsBefore,expectedChannels);
  expectedSHA=staticReceipt.gitBlobAfter;expectedBytes=staticReceipt.afterBytes;expectedChannels=staticReceipt.channelsAfter;
 }else if(update)assert.equal(createHash('sha256').update(b).digest('hex'),update.newSHA256);
 assert.equal(sha,expectedSHA);assert.equal(b.length,expectedBytes);assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
 const len=b.readUInt32LE(12),g=JSON.parse(b.toString('utf8',20,20+len)),binLen=b.readUInt32LE(20+len),bin=b.subarray(28+len,28+len+binLen);
 assert.equal(g.buffers.length,1);assert.ok(g.buffers[0].byteLength<=bin.length);
 for(const v of g.bufferViews){assert.equal(v.buffer,0);assert.ok((v.byteOffset??0)+v.byteLength<=binLen);}
 for(const a of g.accessors){const v=g.bufferViews[a.bufferView];assert.ok(v);const width=typeSize[a.type]*componentSize[a.componentType];assert.ok(width);assert.ok((a.byteOffset??0)+Math.max(0,a.count-1)*(v.byteStride??width)+width<=v.byteLength);}
 function unsigned(ai,i,k=0){const a=g.accessors[ai],v=g.bufferViews[a.bufferView],n=componentSize[a.componentType],w=n*typeSize[a.type],o=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??w)+k*n;return n===1?bin.readUInt8(o):n===2?bin.readUInt16LE(o):bin.readUInt32LE(o)}
 for(const skin of g.skins){assert.equal(g.accessors[skin.inverseBindMatrices].count,skin.joints.length);for(const j of skin.joints)assert.ok(g.nodes[j]);assert.equal(new Set(skin.joints).size,skin.joints.length)}
 let triangles=0,verts=0,primitives=0;
 for(const n of g.nodes){if(n.mesh==null)continue;const mesh=g.meshes[n.mesh];assert.ok(mesh);
  for(const q of mesh.primitives){primitives++;const v=g.accessors[q.attributes.POSITION].count;verts+=v;const ix=g.accessors[q.indices];assert.ok(ix);triangles+=ix.count/3;
   for(let i=0;i<ix.count;i++)assert.ok(unsigned(q.indices,i)<v);
   for(const ai of Object.values(q.attributes))assert.equal(g.accessors[ai].count,v);
   if(n.skin!=null){const palette=g.skins[n.skin].joints.length;for(const [k,ai] of Object.entries(q.attributes))if(k.startsWith('JOINTS_'))for(let i=0;i<v;i++)for(let j=0;j<4;j++)assert.ok(unsigned(ai,i,j)<palette);}
  }
 }
 for(const anim of g.animations){for(const s of anim.samplers){assert.ok(g.accessors[s.input]);assert.ok(g.accessors[s.output]);}for(const ch of anim.channels){assert.ok(anim.samplers[ch.sampler]);assert.ok(g.nodes[ch.target.node]);}}
 assert.equal(g.animations.reduce((n,a)=>n+a.channels.length,0),expectedChannels);
 if(update){for(const expected of expectedClips){const clip=g.animations.filter(a=>a.name===expected.name);assert.equal(clip.length,1);if(expected.channels!=null)assert.equal(clip[0].channels.length,finalClipCount(staticReceipt,expected.name,expected.channels));if(expected.samplers!=null)assert.equal(clip[0].samplers.length,finalClipCount(staticReceipt,expected.name,expected.samplers,'samplers'));}if(!melee){assert.equal(g.meshes.length,update.meshCount);assert.equal(g.skins.length,update.skinCount);assert.equal(g.materials.length,update.materialCount);assert.equal(g.textures.length,update.textureCount);}}
 assert.equal(triangles,row.after.triangles);assert.equal(verts,row.after.vertices);assert.equal(primitives,row.after.draw_primitives);assert.equal(g.skins.reduce((n,s)=>n+s.joints.length,0),row.after.palette_joints);
 assert.ok(row.after.triangles<=row.before.triangles);assert.ok(row.after.draw_primitives<=row.before.draw_primitives);assert.ok(row.after.palette_joints<=row.before.palette_joints);
});
