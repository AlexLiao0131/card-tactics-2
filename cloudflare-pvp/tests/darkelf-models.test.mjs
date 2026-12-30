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

import {VisualDatabase} from '../../js/visual-database.js';
test('all twelve faction magic cards use authored PNG sources of the existing Pages image pipeline',()=>{
 const rows=[["spell_imperial_hold_line", "spell_imperial_hold_line.png"], ["spell_imperial_flank_order", "spell_imperial_flank_order.png"], ["spell_sea_floodbank", "spell_sea_floodbank.png"], ["spell_sea_redirect", "spell_sea_redirect.png"], ["spell_vampire_blood_trace", "spell_vampire_blood_trace.png"], ["spell_vampire_pact_ward", "spell_vampire_pact_ward.png"], ["spell_angel_last_mercy", "spell_angel_last_mercy.png"], ["spell_angel_sky_edict", "spell_angel_sky_edict.png"], ["spell_demon_doom_mark", "spell_demon_doom_mark.png"], ["spell_demon_contract_call", "spell_demon_contract_call.png"], ["darkelf_veil_card", "darkelf_veil.png"], ["darkelf_sever_card", "darkelf_sever.png"]];
 for(const [id,file] of rows){
  assert.equal(VisualDatabase.card(id)?.art,'assets/images/cards/spells/'+file);
  const image=fs.readFileSync(new URL('../../assets/images/cards/spells/'+file,import.meta.url));
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),512);
  assert.equal(image.readUInt32BE(20),768);
 }
});

test('all five Dark Elf collectible portraits share the authored full-size card art route',()=>{
 for(const name of ['oathblade','wayfarer','hexarcher','veilweaver','bondbreaker']){
  const id='darkelf_'+name;
  assert.equal(VisualDatabase.card(id+'_card')?.art,'assets/images/cards/units/'+id+'.png');
  const image=fs.readFileSync(new URL('../../assets/images/cards/units/'+id+'.png',import.meta.url));
  assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16),1024);
  assert.equal(image.readUInt32BE(20),1536);
  assert.equal(image[25],6,'Dark Elf portrait must have true RGBA transparency');
 }
});
