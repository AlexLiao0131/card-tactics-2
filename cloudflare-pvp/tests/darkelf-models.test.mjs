import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MODEL_ROUTES,GROUND_GAIT,selectMotion} from '../../js/roster-battle-routes.js';
import {LOADOUTS} from '../../js/loadout-database.js';
const base=new URL('../../assets/actors/pilot/',import.meta.url);
for(const [role,bone,prop] of [['oathblade','hand_r','sword_1h'],['wayfarer','hand_r','sword_1h'],
  ['hexarcher','hand_l','gear_imperial_bow'],['veilweaver','hand_l','gear_staff'],['bondbreaker','hand_l','gear_staff']]){
 const id='darkelf_'+role,spec=MODEL_ROUTES[id],gait=GROUND_GAIT[id];
 for(const mobile of [false,true])test(id+(mobile?' mobile':' desktop'),()=>{
   const filename=id+(mobile?'-mobile512-rgba':'')+'.glb',buf=fs.readFileSync(new URL(filename,base));
   assert.equal(buf.readUInt32LE(8),buf.length);
   const n=buf.readUInt32LE(12),d=JSON.parse(buf.subarray(20,20+n).toString());
   const primitives=d.meshes.flatMap(m=>m.primitives);
   const tris=primitives.reduce((sum,p)=>sum+d.accessors[p.indices].count/3,0);
   assert.ok(tris>=18000&&tris<=22000);
   assert.ok(d.materials.length<=7&&primitives.length<=11);
   assert.ok(d.nodes.find(node=>node.name===bone).children.some(i=>d.nodes[i].name===prop));
   for(const img of d.images){
     const png=fs.readFileSync(new URL(img.uri,base));
     assert.ok(Math.max(png.readUInt32BE(16),png.readUInt32BE(20))<=512);
   }
   const skills=LOADOUTS[id+'_default'].skillIds;
   assert.equal(spec.keepModelOnUnsupportedCombat,true);
   const reactions=['HURT','BLOCK','DODGE','DEATH'].map(state=>selectMotion(spec,{characterId:id},state,{},gait));
   assert.deepEqual(reactions,['CT2_Common_Hurt','CT2_Common_Block','CT2_Common_Dodge','CT2_Common_Death']);
   const motions=[...reactions,selectMotion(spec,{characterId:id},'IDLE',{},gait),
     selectMotion(spec,{characterId:id},'WALK',{},gait),
     ...skills.map(skillId=>selectMotion(spec,{characterId:id},'ATTACK',{skillId},gait))];
   for(const clip of motions)assert.ok(clip&&d.animations.some(a=>a.name===clip&&a.channels.length),String(clip));
   for(const v of d.bufferViews)assert.ok(v.byteOffset+v.byteLength<=d.buffers[0].byteLength);
   console.log(filename,tris,d.materials.length,primitives.length,d.animations.map(a=>a.channels.length),buf.length);
 });
}
