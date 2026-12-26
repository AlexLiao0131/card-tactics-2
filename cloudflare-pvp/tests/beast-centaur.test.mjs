import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {isCanonicalImmediateMapSkill} from '../src/pvp-headless-map-skills.mjs';
import {isCanonicalDirectAttackSkill} from '../src/pvp-headless-engagement.mjs';
import {MODEL_ROUTES,rosterAssetId,rosterVariantMeshHidden,selectMotion} from '../../js/roster-battle-routes.js';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
import {readFileSync} from 'node:fs';
const axe='beast_centaur_axe',bow='beast_centaur_archer',charge=SkillDatabase.get('beast_centaur_charge');
function opening(role){const deck=Array(20).fill(role+'_card');let g=createOpeningGame({decks:[deck,deck],serverSeed:924});for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;beginCanonicalPlayerCardPhase(g);return g;}
for(const [role,ids] of [[axe,['beast_centaur_cleave','beast_centaur_charge','cavalry_trample']],[bow,['beast_centaur_shot']]])test(role+' official card deploys with movement 8, light armor, correct weapon and no free action',()=>{
 const g=opening(role),p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:role+'_card',...p},0);const u=g.units.find(x=>x.character.id===role);
 assert.ok(u&&u.moved&&u.acted&&u.waited);assert.equal(u.character.combat.move,8);assert.deepEqual(u.character.skills,ids);assert.equal(u.character.armor.type,'LIGHT');assert.equal(u.character.displacement.weightClass,'MEDIUM');
});
function fixture(){let g=opening(axe);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const add=(id,role,x,y,team='P')=>{const u=UnitRuntimeEngine.create({id,team,characterId:role,x,y,map});Object.assign(u,{z:0,facing:team==='P'?'N':'S',moved:false,acted:false,waited:false});g.units.push(u);return u;};
 return {g,map,add,units:g.units};}
test('solo centaur charge uses official route, only actor acts even with adjacent centaur and cavalry',()=>{
 const w=fixture(),a=w.add('a',axe,4,6),b=w.add('b',axe,5,6),c=w.add('c','imperial_cavalry',3,6),d=w.add('d',bow,6,6);
 assert.ok(isCanonicalImmediateMapSkill(charge));assert.ok(isCanonicalDirectAttackSkill(SkillDatabase.get('cavalry_trample')));assert.ok(isCanonicalDirectAttackSkill(SkillDatabase.get('beast_centaur_shot')));
 const p=TacticalEngine.chargeFormationPlan(w.map,w.units,a,{x:4,y:2},charge);assert.deepEqual(p.members.map(x=>x.id),['a']);
 const r=resolveCanonicalPlayerCommand(w.g,{type:'CAST_MAP_SKILL',unitId:a.id,skillId:charge.id,x:4,y:2},0);assert.equal(r.accepted,true);assert.equal(a.y,2);assert.ok(a.moved&&a.acted&&a.waited);for(const u of [b,c,d]){assert.equal(u.y,6);assert.equal(u.acted,false);}
 assert.equal(TacticalEngine.chargeFormationPlan(w.map,w.units,a,{x:4,y:1},charge),null);
});
test('imperial lateral group remains distinct; hostile charge and archery use legal grid and movement',()=>{
 const w=fixture(),a=w.add('a','imperial_cavalry',4,6),b=w.add('b','imperial_cavalry',5,6),c=w.add('c',axe,6,6),d=w.add('d',bow,8,6),e=w.add('e','imperial_swordsman',8,3,'E');
 assert.deepEqual(TacticalEngine.chargeFormationPlan(w.map,w.units,a,{x:4,y:3},SkillDatabase.get('cavalry_charge')).members.map(x=>x.id),['a','b']);
 assert.equal(TacticalEngine.chargeFormationPlan(w.map,w.units,d,{x:8,y:2},charge),null);assert.ok(TacticalEngine.canTarget(w.map,d,e,SkillDatabase.get('beast_centaur_shot')));
 e.y=5;assert.equal(TacticalEngine.canTarget(w.map,d,e,SkillDatabase.get('beast_centaur_shot')),false);e.y=1;assert.equal(TacticalEngine.canTarget(w.map,d,e,SkillDatabase.get('beast_centaur_shot')),false);
});
test('one shared mobile centaur skin and GLB, both weapons and all routed real clips, reduced vs imperial',()=>{
 assert.equal(rosterAssetId(axe),'beast_centaur_shared');assert.equal(rosterAssetId(bow),rosterAssetId(axe));
 assert.equal(rosterVariantMeshHidden(MODEL_ROUTES[axe],'roster-1-Centaur_bow_weapon_primitive0','roster-1-'),true);assert.equal(rosterVariantMeshHidden(MODEL_ROUTES[axe],'roster-1-Centaur_axe_weapon','roster-1-'),false);
 assert.equal(rosterVariantMeshHidden(MODEL_ROUTES[bow],'roster-2-Centaur_axe_weapon','roster-2-'),true);assert.equal(rosterVariantMeshHidden(MODEL_ROUTES[bow],'roster-2-Centaur_bow_weapon','roster-2-'),false);
 const b=readFileSync(new URL('../../assets/actors/pilot/beast_centaur_shared-mobile512-rgba.glb',import.meta.url));assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12))),clips=new Set(j.animations.map(a=>a.name));
 assert.equal(j.skins.length,1);assert.ok(j.skins[0].joints.length<=86);assert.equal(j.nodes.filter(n=>n.name==='CentaurRoot').length,1);assert.ok(j.nodes.some(n=>n.name==='Centaur_bow_weapon')&&j.nodes.some(n=>n.name==='Centaur_axe_weapon'));
 for(const id of [axe,bow]){const spec=MODEL_ROUTES[id];for(const state of ['IDLE','WALK','HURT','DEATH'])assert.ok(clips.has(selectMotion(spec,{},state)));for(const skillId of Object.keys(spec.skills))assert.ok(clips.has(selectMotion(spec,{},'ATTACK',{skillId})));}
 const tris=j.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+j.accessors[p.indices].count/3,0);assert.ok(tris<15000);assert.ok(j.meshes.flatMap(m=>m.primitives).length<=16);assert.ok(b.length<3233992);
});
test('real roster template cache alias shares the very same record across variant roles',()=>{
 const existing={users:2,promise:Promise.resolve({})},p=Object.create(RosterRenderPilot.prototype);p.cache=new Map([['beast_centaur_shared',existing]]);
 assert.equal(p.assetRecord(axe),existing);assert.equal(p.assetRecord(bow),existing);assert.equal(p.cache.size,1);assert.equal(p.cache.get('beast_centaur_shared'),existing);
 assert.equal(p.retireTemplate(axe,existing),false);assert.equal(p.retireTemplate(bow,existing),false);
});
