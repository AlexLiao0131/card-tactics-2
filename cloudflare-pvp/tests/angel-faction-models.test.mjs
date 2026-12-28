import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {SkillDatabase} from '../../js/skill-database.js';
import '../../js/loadout-database.js';
import {MODEL_ROUTES,resolveActor,selectMotion} from '../../js/roster-battle-routes.js';
import {VisualDatabase} from '../../js/visual-database.js';
import '../../js/card-database.js';
const ids=['angel_penitent','angel_penitent_redeemed','angel_judicator','angel_sentinel','angel_soulkeeper'];
const cards=['angel_penitent','angel_judicator','angel_sentinel','angel_soulkeeper'];
function glb(path){
 const b=fs.readFileSync(new URL('../../assets/actors/pilot/'+path,import.meta.url));
 assert.equal(b.readUInt32LE(0),0x46546c67);const n=b.readUInt32LE(12);
 return {j:JSON.parse(b.subarray(20,20+n)),binary:b.subarray(28+n),bytes:b.length};
}
function pngOrJpegDims(b){
 if(b.readUInt32BE(0)===0x89504e47)return [b.readUInt32BE(16),b.readUInt32BE(20)];
 if(b.readUInt16BE(0)===0xffd8){
  let i=2;while(i<b.length-9){
   if(b[i++]!==255)continue;const marker=b[i++];if(marker===0xd8||marker===0xd9)continue;
   const len=b.readUInt16BE(i);if([0xc0,0xc1,0xc2,0xc3].includes(marker))return [b.readUInt16BE(i+5),b.readUInt16BE(i+3)];
   if(len<2)break;i+=len;
  }
 }
 if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'){
  const kind=b.subarray(12,16).toString();
  if(kind==='VP8X')return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];
  if(kind==='VP8 ')return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];
  if(kind==='VP8L'){const bits=b.readUInt32LE(21);return [1+(bits&0x3fff),1+((bits>>>14)&0x3fff)];}
 }
 throw Error('unsupported texture image');
}
test('Angel wingless, redemption and three flyers resolve the distinct authored model routes',()=>{
 assert.equal(resolveActor({characterId:'angel_penitent',currentForm:'PENITENT'}),'angel_penitent');
 assert.equal(resolveActor({characterId:'angel_penitent',currentForm:'REDEEMED'}),'angel_penitent_redeemed');
 assert.equal(resolveActor({characterId:'angel_penitent',visualId:'angel_penitent_redeemed'}),'angel_penitent_redeemed');
 for(const id of ids){
  const spec=MODEL_ROUTES[id];assert.ok(spec);const {j,binary,bytes}=glb(id+'-mobile512-rgba.glb');
  const clips=new Set(j.animations.map(a=>a.name));for(const clip of [...Object.values(spec.skills||{}),spec.idle,spec.walk,spec.hurt,spec.block,spec.dodge,spec.death,spec.fly].filter(Boolean))assert.ok(clips.has(clip),id+' '+clip);
  assert.equal(selectMotion(spec,{verticalMode:'FLYING'},'IDLE',{}),id==='angel_penitent'?null:'CT2_Angel_Airborne');
  const visited=new Set(),todo=[...j.scenes[j.scene??0].nodes];let tris=0,draws=0;
  while(todo.length){const i=todo.pop();if(visited.has(i))continue;visited.add(i);
   const n=j.nodes[i];todo.push(...(n.children||[]));if(n.mesh!==undefined)for(const p of j.meshes[n.mesh].primitives){tris+=j.accessors[p.indices??p.attributes.POSITION].count/3;draws++}}
  assert.ok(tris<=22500,id+' '+tris);assert.ok(draws<=26,id+' '+draws);assert.ok(bytes<3_500_000,id+' bytes '+bytes);
  for(const img of j.images){const bv=j.bufferViews[img.bufferView],offset=bv.byteOffset||0;const d=pngOrJpegDims(binary.subarray(offset,offset+bv.byteLength));assert.ok(Math.max(...d)<=512,id+' '+d);}
  const desktop=glb(id+'.glb');const desktopClips=new Set(desktop.j.animations.map(a=>a.name));
  for(const clip of clips)assert.ok(desktopClips.has(clip),id+' desktop '+clip);
  assert.ok(desktop.j.images.some(i=>{const v=desktop.j.bufferViews[i.bufferView],o=v.byteOffset||0;return Math.max(...pngOrJpegDims(desktop.binary.subarray(o,o+v.byteLength)))>=1024;}),id+' desktop resolution');
  const wingBones=j.nodes.filter(n=>n.name?.startsWith('Wing-'));assert.equal(wingBones.length,id==='angel_penitent'?0:6);
 }
});
test('four distinct transparent card originals, registered Angel scenery, 1024x1536',()=>{
 for(const id of cards){
  const path='assets/images/cards/units/'+id+'.png';assert.equal(VisualDatabase.card(id+'_card').art,path);
  const b=fs.readFileSync(new URL('../../'+path,import.meta.url));assert.deepEqual(pngOrJpegDims(b),[1024,1536]);assert.equal(b[25],6);
  assert.ok(VisualDatabase.characterCardScenery(CardDatabase.get(id+'_card')).endsWith('/angel-sky-sanctuary.webp'));
 }
});


test('actual card skill presentation has exact Traditional Chinese, English and Japanese translations',()=>{
 const before=globalThis.document,prior=globalThis.CT2SkillPresentation;
 try{
  const source=fs.readFileSync(new URL('../../js/ct2-skill-presentation.js',import.meta.url),'utf8');
  const checked=[['angel_penitent_slash',false],['angel_redemption',false],['angel_judicator_thrust',false],['angel_sentinel_shot',false],['angel_soulkeeper_bolt',false],['angel_rescue_wounded',false],['ANGEL_ATONEMENT',true],['ANGEL_SKY_WATCH',true]];
  for(const lang of ['en','ja']){
   globalThis.document={documentElement:{lang}};vm.runInThisContext(source);
   for(const [id,passive] of checked){
    const skill=passive?SkillDatabase.getPassive(id):SkillDatabase.get(id);
    const detail=SkillDatabase.inspect(skill);
    if(id==='angel_rescue_wounded'){assert.ok(!detail.description.includes('不結束本次行動'));assert.ok(detail.description.includes('消耗本次行動'));}
    const localized=globalThis.CT2SkillPresentation.inspectView(detail);
    assert.ok(localized.title&&localized.description,lang+' '+id);
    assert.ok(globalThis.CT2SkillLocaleCatalog[lang].descriptions[detail.description],lang+' '+id+' missing description');
    assert.ok(!/[\u3400-\u9fff]/.test(localized.description)||lang==='ja',lang+' '+id+' untranslated');
   }
  }
 }finally{globalThis.document=before;globalThis.CT2SkillPresentation=prior;}
});
