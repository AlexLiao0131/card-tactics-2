import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {MODEL_ROUTES,selectMotion} from '../../js/roster-battle-routes.js';
import {VfxDatabase} from '../../js/vfx-database.js';
import {readFileSync} from 'node:fs';
const skill=SkillDatabase.get('beast_fox_javelin');
const flat=()=>({id:'fox-fixture',width:8,height:8,objects:[],tiles:Array.from({length:64},(_,i)=>({x:i%8,y:Math.floor(i/8),terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null}))});
test('fox card deploys via Worker authority with correct turn lock and only javelin',()=>{
 const deck=Array(20).fill('beast_foxkin_card');let g=createOpeningGame({decks:[deck,deck],serverSeed:924});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:'beast_foxkin_card',...p},0);
 const u=g.units.find(u=>u.character.id==='beast_foxkin');assert.ok(u&&u.moved&&u.acted&&u.waited);assert.deepEqual(u.character.skillIds||u.character.skills,[skill.id]);assert.equal(u.character.combat.move,5);
});
test('fox throws only at legal range 2–3, real HP damage applies one slow and repeats do not stack',()=>{
 const map=flat(),a=UnitRuntimeEngine.create({id:'fox',team:'P',characterId:'beast_foxkin',x:2,y:4,map}),b=UnitRuntimeEngine.create({id:'enemy',team:'E',characterId:'imperial_swordsman',x:4,y:4,map});
 assert.ok(TacticalEngine.canTarget(map,a,b,skill));b.x=3;assert.equal(TacticalEngine.canTarget(map,a,b,skill),false);b.x=6;assert.equal(TacticalEngine.canTarget(map,a,b,skill),false);b.x=4;
 const start=b.character.combat.move;const R=createBattleResolution({random:()=>.01});
 for(let i=0;i<2;i++){
  a.moved=a.acted=a.waited=false;
  const result=R.resolve({map,units:[a,b],initiator:a,target:b,skill},{canUseSkill:(u,s)=>UnitRuntimeEngine.canUseSkill(u,s),consumeSkill:(u,s)=>UnitRuntimeEngine.consumeSkill(u,s)});
  assert.ok(result.results[0].result.damage>0);assert.equal(b.effects.filter(e=>e.id==='FOX_JAVELIN_SLOW').length,1);assert.equal(b.character.combat.move,start-1);
 }
});
test('mobile fox has authored five movement/combat clips, bounded geometry, real javelin bone and shared projectile',()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/beast_foxkin-mobile512-rgba.glb',import.meta.url));assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
 const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12))),clips=new Set(j.animations.map(a=>a.name)),spec=MODEL_ROUTES.beast_foxkin;
 for(const state of ['IDLE','WALK','ATTACK','HURT','DEATH'])assert.ok(clips.has(selectMotion(spec,{},state,state==='ATTACK'?{skillId:skill.id}:{})),state);
 assert.ok(j.nodes.some(n=>n.name==='FoxJavelin'));assert.ok(j.animations.find(a=>a.name==='CT2_Fox_JavelinThrow').channels.some(c=>j.nodes[c.target.node]?.name==='FoxJavelin'&&c.target.path==='scale'));
 const tris=j.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+j.accessors[p.indices].count/3,0);assert.equal(tris,6098);assert.equal(j.skins[0].joints.length,73);assert.equal(j.images.length,2);assert.match(j.asset.copyright,/CC BY 4.0/);assert.equal(VfxDatabase.roleFor('wild-magic',skill.id),'SPEAR_THROW');
});
