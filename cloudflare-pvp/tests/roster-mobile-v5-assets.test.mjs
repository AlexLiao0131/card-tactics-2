import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../../',import.meta.url);
const report=JSON.parse(readFileSync(new URL('handoff/mobile_v5_asset_report.json',root),'utf8'));
for(const a of report)test(`${a.asset}: verified replacement, all animation targets and accessors in range`,()=>{
 const b=readFileSync(new URL('assets/actors/pilot/'+a.asset,root));
 const sha=createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
 assert.equal(sha,a.replacement_sha);assert.equal(b.length,a.after_bytes);assert.ok(b.length<a.before_bytes);
 assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
 const len=b.readUInt32LE(12),g=JSON.parse(b.toString('utf8',20,20+len));
 assert.equal(g.accessors.length,a.after.accessors);assert.equal(g.bufferViews.length,a.after.views);
 let channels=0;for(const anim of g.animations){for(const s of anim.samplers){assert.ok(g.accessors[s.input]);assert.ok(g.accessors[s.output]);}for(const ch of anim.channels){assert.ok(anim.samplers[ch.sampler]);assert.ok(g.nodes[ch.target.node]);channels++;}}
 assert.equal(channels,a.before.channels);assert.equal(g.skins.reduce((n,s)=>n+s.joints.length,0),a.before.joints);
 const binLen=b.readUInt32LE(20+len);for(const v of g.bufferViews)assert.ok((v.byteOffset??0)+v.byteLength<=binLen);
});
