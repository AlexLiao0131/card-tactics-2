import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import test from 'node:test';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
function fixture(t,{caps={},profile='performance',mobile=true,policy='mobile',fail=[],abandon=false}={}){
 const calls=[],events=[],assets=[];
 const old=globalThis.BABYLON, diag=globalThis.CardTacticsDiagnostics;
 t.after(()=>{globalThis.BABYLON=old;globalThis.CardTacticsDiagnostics=diag;});
 globalThis.CardTacticsDiagnostics={resourceBoundary:(e)=>events.push(e),push:(e)=>events.push(e)};
 const roster={serialModelBudget:RosterRenderPilot.prototype.serialModelBudget,graphicsProfile:{id:profile},mobileFogCache:mobile,scene:{getEngine:()=>({getCaps:()=>caps})},failedCompressedRoster:new Set(),bakedNative:true,compressedTexturePolicy:policy};
 globalThis.BABYLON={SceneLoader:{async LoadAssetContainerAsync(base,file){
  calls.push(file);
  if(fail.includes(file))throw Error('fixture failure');
  const asset={file,dispose(){this.disposed=true;},textures:[]};assets.push(asset);return asset;
 }}};
 return {calls,events,assets,roster,load:(id)=>RosterRenderPilot.prototype.loadRosterAsset.call(roster,id,()=>!abandon)};
}
test('no GPU block compression still loads the same 512 roster before any desktop model',async t=>{
 const f=fixture(t);
 assert.equal((await f.load('sea_siren')).file,'sea_siren-mobile512-rgba.glb');
 assert.deepEqual(f.calls,['sea_siren-mobile512-rgba.glb']);
 assert.deepEqual(f.events,['MODEL_MOBILE_512_RGBA_READY']);
});
test('ASTC loader failures or uploads not verified compressed fall back to RGBA before desktop',async t=>{
 const f=fixture(t,{caps:{astc:true}});
 assert.equal((await f.load('elf_ranger')).file,'elf_ranger-mobile512-rgba.glb');
 assert.equal(f.assets[0].disposed,true);
 assert.equal(f.roster.failed512Roster.has('elf_ranger'),true);
 assert.deepEqual(f.calls,['elf_ranger-mobile512.glb','elf_ranger-mobile512-rgba.glb']);
});
test('texture pilot off still caps decoded mobile texture size',async t=>{
 const f=fixture(t,{caps:{astc:true},policy:'0'});
 assert.equal((await f.load('viola')).file,'viola-mobile512-rgba.glb');
});
test('existing desktop, small monsters and integrated models keep their own routes',async t=>{
 const f=fixture(t,{profile:'quality',mobile:false,policy:'desktop'});
 assert.equal((await f.load('elf_ranger')).file,'elf_ranger.glb');
 assert.equal((await f.load('livia')).file,'livia-integrated.glb');
 f.roster.graphicsProfile={id:'performance'};f.roster.mobileFogCache=true;
 assert.equal((await f.load('livia')).file,'livia-integrated-mobile512-rgba.glb');
 assert.equal((await f.load('water_lurker')).file,'water_lurker-mobile512-rgba.glb');
});
test('a failed RGBA fetch records the error without escalating to a desktop GLB',async t=>{
 const f=fixture(t,{fail:['sea_siren-mobile512-rgba.glb']});
 await assert.rejects(f.load('sea_siren'),/fixture failure/);
 assert.deepEqual(f.calls,['sea_siren-mobile512-rgba.glb']);
 assert.deepEqual(f.events,['ROSTER_MOBILE_512_RGBA_FAILED']);
});
test('retired units do not trigger a fallback download',async t=>{
 const f=fixture(t,{abandon:true});
 await assert.rejects(f.load('sea_siren'),{message:'No current actor needs this model'});
 assert.deepEqual(f.calls,[]);
});
test('every standard mobile route ships a fallback GLB and all fallback texture URLs',()=>{
 const pilot=readFileSync(new URL('../../js/roster-render-pilot.js',import.meta.url),'utf8');
 const ids=JSON.parse(/MOBILE512_VARIANTS=new Set\((\[[^\]]+\])\)/.exec(pilot)[1]);
 assert.deepEqual(ids,["vampire_swordsman","vampire_assassin","vampire_blood_mage","alchemist","ancient_treant","angel_archer_hero","avreshi","avreshi_seal","cassandra","cat_thief_hero","church_apprentice","church_bishop","church_heavy_knight","church_saint","church_templar","church_templar_hero","demon_succubus","demon_warrior","elf_guard","elf_priest","elf_ranger","elf_shapeshifter","felguard","imperial_archer","imperial_cavalry","imperial_hammer","imperial_heavy_guard","imperial_mage","imperial_spearman","imperial_swordsman","magda","nereia","safiya","sea_crab_guard","sea_merfolk_spearman","sea_siren","sea_tide_mage","seraphina","velsa","viola"]);
 const base=new URL('../../assets/actors/pilot/',import.meta.url);
 for(const id of ids){
  const bytes=readFileSync(new URL(id+'-mobile512-rgba.glb',base));assert.equal(bytes.toString('ascii',0,4),'glTF');
  const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  assert.ok(!gltf.extensionsRequired?.includes('KHR_texture_basisu'));
  for(const im of gltf.images){
   assert.match(im.uri,/^shared-512-rgba\/[0-9a-f]{32}\.png$/);
   const path=new URL(im.uri,base);assert.ok(existsSync(path));
   const png=readFileSync(path);
   assert.ok(Math.max(png.readUInt32BE(16),png.readUInt32BE(20))<=512);
  }
 }
});
