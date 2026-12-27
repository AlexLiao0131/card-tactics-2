import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RosterRenderPilot as Pilot} from '../../js/roster-render-pilot.js';
const src=readFileSync(new URL('../../js/roster-render-pilot.js',import.meta.url),'utf8');
const ids=JSON.parse(/MOBILE_CREATURE_RGBA_VARIANTS=new Set\((\[[^\]]+\])\)/.exec(src)[1]);
function fixture(t,{caps={},profile='performance',mobile=true,policy='mobile',fail=[],abandon=false,validCompressed=true}={}){
 const calls=[],events=[],assets=[];let recoveryDraws=0;
 const old=globalThis.BABYLON,diag=globalThis.CardTacticsDiagnostics;
 t.after(()=>{globalThis.BABYLON=old;globalThis.CardTacticsDiagnostics=diag;});
 globalThis.CardTacticsDiagnostics={resourceBoundary:(e)=>events.push(e),push:(e)=>events.push(e)};
 const p=Object.assign(Object.create(Pilot.prototype),{graphicsProfile:{id:profile},mobileFogCache:mobile,scene:{getEngine:()=>({getCaps:()=>caps})},failedCompressedRoster:new Set(),bakedNative:true,compressedTexturePolicy:policy,serialModelBudget:()=>mobile,stageWeatherModelAttach:async fn=>{recoveryDraws++;fn()}});
 globalThis.BABYLON={SceneLoader:{async LoadAssetContainerAsync(base,file){calls.push(file);if(fail.includes(file))throw Error('fixture failure');const a={file,dispose(){this.disposed=true},textures:file.endsWith('-uastc.glb')&&validCompressed?[{getInternalTexture:()=>({isReady:true,_uploadedCompressedFormat:0x93b0})}]:[]};assets.push(a);return a;}}};
 return {p,calls,events,assets,load:id=>p.loadRosterAsset(id,()=>!abandon),draws:()=>recoveryDraws};
}
test('every shipped V11 route loads exactly the bounded RGBA mobile GLB, without requesting absent KTX2',async t=>{
 const f=fixture(t,{caps:{astc:true}});for(const id of ids.filter(x=>x!=='ophi_eagle'))assert.equal((await f.load(id)).file,id+'-mobile512-rgba.glb');assert.deepEqual(f.calls,ids.filter(x=>x!=='ophi_eagle').map(x=>x+'-mobile512-rgba.glb'));
});
test('new creature variants never change desktop/high quality or desktop performance route',async t=>{
 const f=fixture(t,{mobile:false,profile:'performance',policy:'desktop'});for(const id of ids)assert.equal((await f.load(id)).file,id+'.glb');f.p.mobileFogCache=true;f.p.graphicsProfile={id:'high'};f.p.compressedTexturePolicy='0';for(const id of ids)assert.equal((await f.load(id)).file,id+'.glb');
});
test('RGBA failure rejects without importing desktop model',async t=>{const f=fixture(t,{fail:['forest_beast-mobile512-rgba.glb']});await assert.rejects(f.load('forest_beast'),/fixture failure/);assert.deepEqual(f.calls,['forest_beast-mobile512-rgba.glb']);assert.deepEqual(f.events,['ROSTER_MOBILE_512_RGBA_FAILED']);});
test('retired actor cancels new creature fetch before loader call',async t=>{const f=fixture(t,{abandon:true});await assert.rejects(f.load('demon_imp'),/No current actor needs this model/);assert.deepEqual(f.calls,[]);});
test('existing GPU compressed eagle route is retained when validated',async t=>{const f=fixture(t,{caps:{astc:true}});assert.equal((await f.load('ophi_eagle')).file,'ophi_eagle-uastc.glb');assert.deepEqual(f.calls,['ophi_eagle-uastc.glb']);});
test('eagle unsupported GPU uses bounded RGBA fallback when candidate ships',async t=>{const f=fixture(t);assert.equal((await f.load('ophi_eagle')).file,ids.includes('ophi_eagle')?'ophi_eagle-mobile512-rgba.glb':'ophi_eagle.glb');});
test('eagle GPU rejection disposes asset and waits before RGBA fallback',async t=>{const f=fixture(t,{caps:{astc:true},validCompressed:false});const a=await f.load('ophi_eagle');assert.equal(a.file,ids.includes('ophi_eagle')?'ophi_eagle-mobile512-rgba.glb':'ophi_eagle.glb');assert.equal(f.assets[0].disposed,true);assert.equal(f.draws(),1);});
test('original 37-route table plus three blood-faction routes; low-poly routes unchanged; V12 octopus mobile batch',async t=>{const f=fixture(t);const old=JSON.parse(/MOBILE512_VARIANTS=new Set\((\[[^\]]+\])\)/.exec(src)[1]);assert.deepEqual(old,["vampire_swordsman","vampire_assassin","vampire_blood_mage","alchemist","ancient_treant","angel_archer_hero","avreshi","avreshi_seal","cassandra","cat_thief_hero","church_apprentice","church_bishop","church_heavy_knight","church_saint","church_templar","church_templar_hero","demon_succubus","demon_warrior","elf_guard","elf_priest","elf_ranger","elf_shapeshifter","felguard","imperial_archer","imperial_cavalry","imperial_hammer","imperial_heavy_guard","imperial_mage","imperial_spearman","imperial_swordsman","magda","nereia","safiya","sea_crab_guard","sea_merfolk_spearman","sea_siren","sea_tide_mage","seraphina","velsa","viola"]);assert.equal((await f.load('sea_siren')).file,'sea_siren-mobile512-rgba.glb');assert.equal((await f.load('water_lurker')).file,'water_lurker-mobile512-rgba.glb');assert.equal((await f.load('avreshi_cheetah')).file,'avreshi_cheetah.glb');assert.equal((await f.load('demon_hellhound')).file,'demon_hellhound.glb');});
test('all new variants exist, use GLB2 and embedded core-format textures',()=>{for(const id of ids){const b=readFileSync(new URL('../../assets/actors/pilot/'+id+'-mobile512-rgba.glb',import.meta.url));assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);const j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));assert.ok(!j.extensionsRequired?.includes('KHR_texture_basisu'));for(const im of j.images??[]){assert.ok(Number.isInteger(im.bufferView));assert.ok(['image/jpeg','image/png'].includes(im.mimeType));}}});
