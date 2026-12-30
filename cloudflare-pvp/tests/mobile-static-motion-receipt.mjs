import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const rows=JSON.parse(readFileSync(new URL('../../handoff/mobile-static-motion-assets.json',import.meta.url),'utf8'));
const defaults={translation:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]};
const protect=/(^|[-_ ])(root|armature|head|spine_03|upperarm_[lr]|thigh_[lr])($|[-_ ])|bow|sword|weapon|quiver|sheath|cape|lining|braid|hair|pony|hand|palm|hilt|grip|socket|anchor|staff|arrow|blade|knife|dagger|hammer|shield|buckler|cloth|chainmail|pendant|brooch|calibration|eye|brow|hood|foot|ball_[lr]/i;
const sha=b=>createHash('sha256').update(b).digest('hex');
export function staticMotionReceipt(file,b,oldSHA256=null){
 const r=rows.find(x=>x.file===file&&x.channelsBefore!==x.channelsAfter);
 if(!r)return null;
 if(oldSHA256)assert.equal(r.sha256Before,oldSHA256);
 assert.equal(r.sha256After,sha(b));assert.equal(r.afterBytes,b.length);
 assert.equal(r.gitBlobAfter,createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'));
 assert.ok(r.allNonAnimationJsonAndBinaryIdentical&&r.beforeBytes>r.afterBytes&&r.channelsBefore>r.channelsAfter);
 const n=b.readUInt32LE(12),g=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(n+28);
 assert.equal(sha(bin),r.binarySHA256);
 const read=i=>{const a=g.accessors[i],v=g.bufferViews[a.bufferView],w={SCALAR:1,VEC3:3,VEC4:4}[a.type];
  assert.equal(a.componentType,5126);assert.ok(w&&!a.sparse&&!v.extensions);
  const off=(a.byteOffset??0)+(v.byteOffset??0);return Array.from({length:a.count},(_,k)=>Array.from({length:w},(_,j)=>bin.readFloatLE(off+k*(v.byteStride??w*4)+j*4)));};
 const jointSet=new Set(g.skins.flatMap(s=>s.joints));
 const removed=new Map();
 const exact=(node,path,output)=>{const bind=g.nodes[node][path]??defaults[path];assert.ok(bind);assert.ok(read(output).every(v=>v.length===bind.length&&v.every((x,i)=>x===bind[i])),'nonconstant or nonbind '+node+':'+path);};
 assert.equal(g.animations.length,r.clipDetails.length);
 for(const rec of r.clipDetails){
  const a=g.animations.find(x=>x.name===rec.clip);assert.ok(a);
  assert.equal(a.channels.length,rec.channelsAfter);assert.equal(a.samplers.length,rec.samplersAfter);
  assert.equal(rec.channelsBefore-rec.channelsAfter,rec.removed);assert.equal(rec.removed,rec.prunedTracks.length);
  for(const [node,path,input,output,interpolation] of rec.prunedTracks){
   const n=g.nodes[node];assert.ok(n&&!n.matrix);assert.ok(!protect.test(n.name?.replace(/^ct2-[a-z]+-\d+-/i,'')));
   assert.ok(path!=='rotation'||(!jointSet.has(node)&&n.rotation!=null));
   assert.ok(['STEP','LINEAR'].includes(interpolation));assert.equal(read(input).length,read(output).length);
   exact(node,path,output);removed.set(node+':'+path,[node,path]);
  }
  const times=a.channels.flatMap(c=>read(a.samplers[c.sampler].input).map(v=>v[0]));
  assert.deepEqual([Math.min(...times),Math.max(...times)],r.durations[rec.clip]);
 }
 // Any remaining channel targeting a purged property must be equally constant
 // in every clip, so no prior clip can leave a nonbind value behind.
 for(const a of g.animations)for(const c of a.channels){
  const {node,path}=c.target;if(!removed.has(node+':'+path))continue;
  const s=a.samplers[c.sampler];assert.ok(['STEP','LINEAR'].includes(s.interpolation??'LINEAR'));exact(node,path,s.output);
 }
 assert.equal(r.channelsBefore,r.clipDetails.reduce((n,c)=>n+c.channelsBefore,0));
 assert.equal(r.channelsAfter,g.animations.reduce((n,a)=>n+a.channels.length,0));
 return r;
}
export function finalClipCount(receipt,name,original,field='channels'){
 if(!receipt)return original;
 const rec=receipt.clipDetails.find(c=>c.clip===name);assert.ok(rec);
 assert.equal(rec[field+'Before'],original);return rec[field+'After'];
}
