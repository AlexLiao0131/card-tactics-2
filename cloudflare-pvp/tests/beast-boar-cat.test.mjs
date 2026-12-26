import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {resolveCanonicalPlayerCommand,beginCanonicalPlayerCardPhase} from '../src/pvp-headless-tactical.mjs';
import {CHARACTERS} from '../../js/character-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {DisplacementEngine} from '../../js/displacement-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {MODEL_ROUTES,selectMotion} from '../../js/roster-battle-routes.js';
import {readFileSync} from 'node:fs';
for(const [role,skill,maxTris] of [['beast_boarkin','beast_boar_tusk',18000],['beast_catkin','beast_cat_stab',16000]]){
 test(role+' official authority deployment, turn lock and correct skill',()=>{
  const card=role+'_card',deck=Array(20).fill(card);let g=createOpeningGame({decks:[deck,deck],serverSeed:924});
  for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
  beginCanonicalPlayerCardPhase(g);const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
  resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:card,...p},0);
  const u=g.units.find(u=>u.character.id===role);assert.ok(u&&u.moved&&u.acted&&u.waited);assert.deepEqual(u.character.skillIds||u.character.skills,[skill]);
  assert.equal(u.character.combat.move,role==='beast_boarkin'?4:6);
 });
 test(role+' mobile geometry and actual matching animations',()=>{
  const b=readFileSync(new URL('../../assets/actors/pilot/'+role+'-mobile512-rgba.glb',import.meta.url));assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12))),clips=new Set(j.animations.map(a=>a.name)),spec=MODEL_ROUTES[role];
  for(const state of ['IDLE','WALK','ATTACK','HURT','DEATH'])assert.ok(clips.has(selectMotion(spec,{},state,state==='ATTACK'?{skillId:skill}:{})),state);
  const tris=j.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+j.accessors[p.indices].count/3,0);assert.ok(tris<maxTris);assert.ok(j.skins[0].joints.length<=70);assert.match(j.asset.copyright,/CC BY 4.0/);
 });
}
test('boar uses shared mud cost without making snow free',()=>{
 const unit={id:'boar',x:0,y:0,alive:true,team:'P',occupiesTile:true,character:CHARACTERS.beast_boarkin},normal={...unit,id:'cat',character:{...CHARACTERS.beast_catkin,combat:{...CHARACTERS.beast_catkin.combat,move:4}}};
 const world=(terrain,snowDepth=0)=>({width:5,height:1,objects:[],tiles:Array.from({length:5},(_,x)=>({x,y:0,terrain,waterDepth:0,elevation:0,snowDepth}))});
 const reach=(u,terrain,snowDepth=0)=>TacticalEngine.reachable(world(terrain,snowDepth),[u],u);
 assert.ok(reach(unit,'MUD').has('4,0'));assert.ok(!reach(normal,'MUD').has('4,0'));
 assert.ok(reach(unit,'MUD',1.5).has('1,0'));assert.ok(!reach(unit,'MUD',1.5).has('2,0'));
 assert.deepEqual([...reach(unit,'PLAIN').keys()],[...reach(normal,'PLAIN').keys()]);
});
test('boar knockback uses existing weight rules, not immunity or extra attacks',()=>{
 const effect=SkillDatabase.get('beast_boar_tusk').postEffects[0];
 for(const [weightClass,distance] of [['LIGHT',2],['MEDIUM',1],['HEAVY',0]])assert.equal(DisplacementEngine.resolve(effect,{character:{displacement:{weightClass}}}).distance,distance);
 assert.equal(DisplacementEngine.weightClass({character:CHARACTERS.beast_boarkin}),'HEAVY');
 assert.deepEqual(CHARACTERS.beast_catkin.passives,['FELINE_BODY','FELINE_NIGHT_VISION']);
});
