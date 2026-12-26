import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {resolveCanonicalPlayerCommand,beginCanonicalPlayerCardPhase,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';
import {isCanonicalDirectEffectSkill} from '../src/pvp-headless-effect-skills.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {SkillDatabase} from '../../js/skill-database.js';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {MODEL_ROUTES,selectMotion} from '../../js/roster-battle-routes.js';
import {readFileSync} from 'node:fs';
const deck=Array(20).fill('beast_moon_priest_card');
function fixture(){
 let g=createOpeningGame({decks:[deck,deck],serverSeed:823});
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 beginCanonicalPlayerCardPhase(g);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const spawn=(id,characterId,team,x,y)=>withCanonicalEngines(g,e=>{
  const u=e.unitRuntime.create({id,characterId,team,x,y,map:g.battlefield.map,cores:g.battlefield.cores});
  assert.ok(u);const {_runtimeMap,...stored}=u;stored.moved=stored.acted=stored.waited=false;
  g.units.push(stored);return stored;
 });
 const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area;
 const e=g.battlefield.deploymentPoints.find(p=>p.owner==='ENEMY').area;
 const priest=spawn('moon-priest','beast_moon_priest','P',p[0].x,p[0].y);
 const other=spawn('other-priest','beast_moon_priest','P',p[1].x,p[1].y);
 const enemy=spawn('enemy-priest','beast_moon_priest','E',e[0].x,e[0].y);
 const wolf=spawn('werewolf','beast_wolfkin','E',e[1].x,e[1].y);
 g.environmentState=EnvironmentEngine.create({timeOfDay:'NIGHT',moonPhase:'WAXING_GIBBOUS',weather:'CLEAR'});
 return {g,priest,other,enemy,wolf};
}
const cast=(g,u,target=u,seat=0)=>resolveCanonicalPlayerCommand(g,{type:'CAST_EFFECT_SKILL',unitId:u.id,targetId:target.id,skillId:'beast_moon_prayer'},seat);
test('real priest card, skill metadata and Worker ritual apply across sides',()=>{
 const {g,priest,other,enemy,wolf}=fixture();
 assert.equal(priest.character.race,'DEERKIN');
 const skill=SkillDatabase.get('beast_moon_prayer');
 assert.ok(isCanonicalDirectEffectSkill(skill));
 assert.equal(isCanonicalDirectEffectSkill({...skill,target:'ALLY'}),false);
 assert.equal(isCanonicalDirectEffectSkill({...skill,range:{min:0,max:3}}),false);
 assert.ok(tacticalDebugProjection(g,0).units.find(u=>u.id===priest.id).effectSkills.some(s=>s.id===skill.id));
 const mp=priest.mana,enemyMP=enemy.mana,previousTurn=g.environmentState.climate.turn,move=wolf.character.combat.move;
 const result=cast(g,priest);
 assert.equal(result.accepted,true);assert.equal(priest.mana,mp-24);assert.ok(priest.acted&&priest.moved&&priest.waited);
 assert.equal(g.environmentState.moonPhase,'FULL');assert.equal(g.environmentState.climate.turn,previousTurn);
 assert.equal(wolf.character.combat.move,move+1);
 assert.equal(projectCanonicalRendererSnapshot(g,0).presentation.environment.moonPhase,'FULL');
 assert.equal(projectCanonicalRendererSnapshot(g,1).presentation.environment.moonPhase,'FULL');
 assert.throws(()=>cast(g,other),{code:'SKILL_RESOURCES_UNAVAILABLE'});
 assert.equal(enemy.mana,enemyMP);
});
test('forged ritual target, daylight, and insufficient mana cannot deduct MP',()=>{
 const {g,priest,other}=fixture(),mp=priest.mana;
 assert.throws(()=>cast(g,priest,other),{code:'ILLEGAL_EFFECT_TARGET'});assert.equal(priest.mana,mp);
 EnvironmentEngine.setTimeOfDay(g.environmentState,'DAY');assert.throws(()=>cast(g,priest),{code:'SKILL_RESOURCES_UNAVAILABLE'});assert.equal(priest.mana,mp);
 EnvironmentEngine.setTimeOfDay(g.environmentState,'NIGHT');priest.mana=0;
 assert.throws(()=>cast(g,priest),{code:'SKILL_RESOURCES_UNAVAILABLE'});assert.equal(priest.mana,0);assert.equal(priest.acted,false);
});
test('deer model contains six real routed animation clips and bounded geometry',()=>{
 const b=readFileSync(new URL('../../assets/actors/pilot/beast_moon_priest-mobile512-rgba.glb',import.meta.url));
 assert.equal(b.toString('ascii',0,4),'glTF');const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 const spec=MODEL_ROUTES.beast_moon_priest,clips=new Set(j.animations.map(a=>a.name));
 for(const [state,event] of [['IDLE',{}],['WALK',{}],['ATTACK',{skillId:'magic_bolt'}],['CAST',{skillId:'beast_moon_prayer'}],['HURT',{}],['DEATH',{}]]){
  const clip=selectMotion(spec,{},state,event);assert.ok(clips.has(clip),state+' '+clip);
 }
 const tris=j.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+j.accessors[p.indices].count/3,0);
 assert.ok(tris<11000);assert.equal(j.skins[0].joints.length,65);assert.match(j.asset.copyright,/CC BY 4.0/);
});

test('opposite side shares the one-ritual lock even when moon is not full',()=>{
 const {g,priest,enemy}=fixture();
 EnvironmentEngine.setMoonPhase(g.environmentState,'NEW');
 const mp=enemy.mana;
 assert.equal(cast(g,priest).accepted,true);
 assert.equal(g.environmentState.moonPhase,'WAXING_CRESCENT');
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},1);
 assert.throws(()=>cast(g,enemy,enemy,1),{code:'SKILL_RESOURCES_UNAVAILABLE'});
 assert.equal(enemy.mana,mp);
});
test('on-card priest deploys with original turn lock and only two skills',()=>{
 let g=createOpeningGame({decks:[deck,deck],serverSeed:924});
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 beginCanonicalPlayerCardPhase(g);const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:'beast_moon_priest_card',...p},0);
 const unit=g.units.find(u=>u.character.id==='beast_moon_priest');
 assert.ok(unit&&unit.moved&&unit.acted&&unit.waited);
 assert.deepEqual(unit.character.skillIds||unit.character.skills,['magic_bolt','beast_moon_prayer']);
});
