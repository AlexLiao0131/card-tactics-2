import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from '../src/pvp-headless-tactical.mjs';
import {projectLegalDeploymentTiles} from '../src/pvp-headless-deployment.mjs';
import {SkillDatabase as S} from '../../js/skill-database.js';
import {UnitRuntimeEngine as U} from '../../js/unit-runtime-engine.js';
import {DeathLifecycleEngine as Death} from '../../js/death-lifecycle-engine.js';
import {WeaponMaterialEngine as W} from '../../js/weapon-material-engine.js';
import {EquipmentDatabase as Eq} from '../../js/equipment-database.js';
import {createBattleResolution} from '../../js/battle-resolution.js';
import {officialEngagementForecast} from '../../js/battle-engagement-forecast.js';

const status='LEON_INSPIRED',passive='LEON_EXEMPLAR';
const aura=u=>u.effects.filter(e=>e.id===status);
const E=()=>globalThis.EffectEngine;
function flat(){const tiles=[];for(let y=0;y<10;y++)for(let x=0;x<10;x++)tiles.push({x,y,terrain:'PLAIN',elevation:0,waterDepth:0});return {id:'leon-test',width:10,height:10,tiles,objects:[]};}
const add=(m,id,c,team,x,y)=>U.create({id,team,characterId:c,x,y,map:m});
const base=u=>({atk:u.character.combat.atk,matk:u.character.combat.matk,def:u.character.combat.def,mdef:u.character.combat.mdef,hp:u.hp,maxHp:u.character.combat.hp,move:u.character.combat.move});
function check(u,b,enabled){
 assert.equal(aura(u).length,enabled?1:0);
 assert.equal(u.character.combat.atk,enabled?Math.round(b.atk*1.10):b.atk);
 assert.equal(u.character.modifiers?.parryChanceBonus||0,enabled?10:0);
 assert.deepEqual({...base(u),atk:b.atk},b);
}
test('Exemplar is Leon source-only and exact ordinary Imperial Swordsman receives the non-dispellable status',()=>{
 const m=flat(),soldier=add(m,'s','imperial_swordsman','P',1,1),early=base(soldier),
 hero=add(m,'l','leon','P',9,9),other=add(m,'e','leon','E',9,8),
 spear=add(m,'p','imperial_spearman','P',1,2),vamp=add(m,'v','vampire_swordsman','P',1,3),
 opposing=add(m,'enemy','imperial_swordsman','E',2,2),eb=base(opposing);
 const lbase=base(hero),sp=base(spear),vb=base(vamp);
 assert.ok(hero.character.passives.includes(passive));assert.ok(!soldier.character.passives.includes(passive));
 U.syncLiveRoster([soldier,other,spear,vamp,opposing],m);check(soldier,early,false);check(opposing,eb,true);
 U.syncLiveRoster([soldier,hero,other,spear,vamp,opposing],m);
 check(soldier,early,true);check(hero,lbase,false);check(spear,sp,false);check(vamp,vb,false);
 assert.ok(!E().positiveBuffChoices(soldier).some(e=>e.id===status));
 assert.equal(E().dispelPositive(null,soldier,status,'E').applied,false);
 assert.ok(globalThis.UnitAnimationEngine.statusIndicators(soldier).some(e=>e.id===status&&e.classification==='POSITIVE'));
});
test('deployment order, duplicate sources, true death, retreat and redeploy reconcile one global effect immediately',()=>{
 const m=flat(),hero=add(m,'l','leon','P',0,0),other=add(m,'l2','leon','P',1,0);
 const s=add(m,'s','imperial_swordsman','P',9,9),b=base(s);let roster=[hero];
 U.syncLiveRoster(roster,m);
 roster.push(s);U.syncLiveRoster(roster,m);check(s,b,true);
 roster.push(other);U.syncLiveRoster(roster,m);check(s,b,true);
 const death=Death.create({units:()=>roster,stageEvent:()=>{},pushLog:()=>{},round:()=>1,cardStateFor:()=>null});
 hero.hp=0;death.finalize(hero);check(s,b,true);
 other.hp=0;death.finalize(other);check(s,b,false);
 other.alive=true;other.hp=200;U.syncLiveRoster(roster,m);check(s,b,true);
 roster=roster.filter(u=>u!==other);U.syncLiveRoster(roster,m);check(s,b,false); // actual removed roster entry
 const redeployed=add(m,'l3','leon','P',0,1);roster.push(redeployed);U.syncLiveRoster(roster,m);check(s,b,true);
 for(let i=0;i<20;i++)U.syncLiveRoster(roster,m);check(s,b,true);
 redeployed.controlOverride={originalTeam:'P'};redeployed.team='E';U.syncLiveRoster(roster,m);check(s,b,false);
 redeployed.team='P';delete redeployed.controlOverride;redeployed.hallucination=true;U.syncLiveRoster(roster,m);check(s,b,false);
});
test('parry uses existing actual weapon profile and forecast; never boosts zero chance, magic, guard or above 100%',()=>{
 const m=flat(),s=add(m,'s','imperial_swordsman','P',2,2),enemy=add(m,'e','imperial_swordsman','E',2,3),
 hero=add(m,'l','leon','P',9,9),baseUnit=base(s);
 const skill=S.get(enemy.character.skills[0]),method=Eq.defenseProfiles(s.character).find(p=>p.method==='PARRY');
 const query={attacker:enemy,defender:s,skill,method,attackType:'SLASH'};
 const ch=W.defenseMatchup(query).chance;
 const before=officialEngagementForecast({map:m,units:[s,enemy],attacker:enemy,defender:s,skill}).defenseMethods.find(p=>p.id===method.id);
 U.syncLiveRoster([s,enemy,hero],m);
 const after=officialEngagementForecast({map:m,units:[s,enemy,hero],attacker:enemy,defender:s,skill}).defenseMethods.find(p=>p.id===method.id);
 assert.equal(W.defenseMatchup(query).chance,ch+10);
 assert.equal(after.successRate-before.successRate,10);
 assert.equal(W.defenseMatchup({...query,attackType:'MAGIC'}).chance,method.vs.MAGIC?.chance??null);
 assert.equal(W.defenseMatchup({...query,method:{method:'PARRY',vs:{STRIKE:{chance:0}}},attackType:'STRIKE'}).chance,0);
 assert.equal(W.defenseMatchup({...query,method:{method:'PARRY',vs:{SLASH:{chance:97}}}}).chance,100);
 assert.equal(W.defenseMatchup({...query,method:{method:'GUARD',vs:{SLASH:{chance:50}}}}).chance,50);
 assert.equal(s.character.combat.matk,baseUnit.matk);
 const result=createBattleResolution({random:()=>.01}).resolve({map:m,units:[s,enemy,hero],initiator:enemy,target:s,skill,reaction:{type:'DEFENSE',methodId:method.id}},{canUseSkill:()=>true,consumeSkill:()=>({cost:0,resources:{}}),onDefeated:()=>{},onAction:()=>{}});
 const primary=result.results.find(x=>x.role==='INITIATOR');assert.ok(primary.resolved?.defense?.triggered);assert.equal(primary.resolved.defense.chance,ch+10);
 assert.ok(!hero.character.modifiers?.parryChanceBonus);
});
test('Worker real deployment updates soldiers before and after Leon; enemy is separate',()=>{
 const deck=Array(20).fill('imperial_swordsman_card'),g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:0});openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:1});beginCanonicalPlayerCardPhase(g);
 const deploy=(id,seat)=>{g.cards[seat].zones.hand.push(id);g.cards[seat].crystals=10;
  const tile=projectLegalDeploymentTiles(g,seat,id)[0];assert.ok(tile);
  assert.equal(resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:id,x:tile.x,y:tile.y},seat).accepted,true);
  return g.units.find(u=>u.cardId===id&&u.x===tile.x&&u.y===tile.y);
 };
 const first=deploy('imperial_swordsman_card',0),b=base(first);check(first,b,false);
 const hero=deploy('leon_card',0);check(first,b,true);assert.equal(aura(hero).length,0);
 const late=deploy('imperial_swordsman_card',0);check(late,b,true);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);
 const enemyS=deploy('imperial_swordsman_card',1);check(enemyS,b,false);
 deploy('leon_card',1);check(enemyS,b,true);check(first,b,true);
 assert.doesNotThrow(()=>structuredClone(g));
});
test('official skill presentation localizes complete tooltip and name/status in Chinese, English, Japanese',()=>{
 const actual=S.inspect(passive);assert.equal(actual.title,'\u6977\u6a21');assert.ok(actual.description.includes('+10%'));
 const js=fs.readFileSync(new URL('../../js/ct2-skill-presentation.js',import.meta.url),'utf8');
 for(const [lang,title,name] of [['en','Exemplar','Inspiration'],['ja','\u6a21\u7bc4','\u6fc0\u52b1']]){
  const ctx={document:{documentElement:{lang}}};vm.runInNewContext(js,ctx);
  const p=ctx.CT2SkillPresentation;assert.equal(p.name(actual.title),title);assert.equal(p.name('\u6fc0\u52f5'),name);
  assert.notEqual(p.inspectView(actual).description,actual.description);
 }
});


test('AI card phase deploys Leon and ordinary swordsman through original controller and immediately grants Inspiration',async()=>{
 const map=flat(),w={map,units:[],cores:[],stage:{ruleset:'VERSUS',deploymentPoints:[{id:'e',owner:'ENEMY',area:[{x:7,y:7},{x:8,y:7},{x:9,y:7}]}]},
   phase:'PLAYER',round:2,matchResult:null,environmentState:globalThis.EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'}),cardState:globalThis.CardPhaseEngine.create({deck:[]})};
 const cp=globalThis.CardPhaseEngine.create({deck:[],startingCrystals:10});cp.zones.hand=['leon_card','imperial_swordsman_card'];cp.mulliganDone=true;cp.mulliganAvailable=false;w.enemyCardState=cp;
 const timers=new Map();let serial=0,unitSerial=0;const views=[];
 const browser={EncounterEngine:{TEAM_NEUTRAL:'N'}},T=globalThis.TacticalEngine;
 const env={window:browser,globalThis:{...globalThis,CardTacticsDiagnostics:{isEnabled:()=>false}},TacticalEngine:T,CardPhaseEngine:globalThis.CardPhaseEngine,CardDatabase:globalThis.CardDatabase,DeploymentEngine:globalThis.DeploymentEngine,EnvironmentEngine:globalThis.EnvironmentEngine,performance:{now:()=>0},
    setTimeout:f=>{timers.set(++serial,f);return serial},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(fs.readFileSync(new URL('../../js/tactical-enemy-controller.js',import.meta.url),'utf8'),env);
 const ai=browser.TacticalEnemyController.create({TEAM:{PLAYER:'P',ENEMY:'E'},PHASE:{ENEMY:'ENEMY'},state:()=>w,setPhase:p=>w.phase=p,
   clearSelection:()=>{},clearEnemyReaction:()=>{},pushLog:()=>{},setEnemyView:v=>views.push(v),render:()=>{},emitState:()=>{},geminiEnabled:()=>false,coreForOwner:()=>null,
   skillList:()=>[],pendingEnemyAttack:()=>null,checkMatchEnd:()=>false,random:()=>0,unitAt:(x,y)=>T.occupantAt(w.units,x,y),aoeTiles:(p,r)=>T.aoeTiles(map,p,r),
   damageUnitFlat:()=>{},applyForcedMovement:()=>({moved:0,damage:0}),applyEnvironmentHazardToUnit:()=>{},resolveEnvironmentEvents:()=>{},logEnvironmentEvent:()=>{},handleDefeated:()=>{},
   createEnemyCardUnit:(card,tile)=>{const u=U.createFromCard({id:'ai'+(++unitSerial),team:'E',card,x:tile.x,y:tile.y,map});u.cardId=card.id;u.deployedRound=w.round;u.moved=u.acted=u.waited=true;return u}});
 ai.runPhase();
 for(let i=0;i<50&&timers.size&&w.units.length<2;i++){const [id,f]=timers.entries().next().value;timers.delete(id);f();for(let j=0;j<8;j++)await Promise.resolve();}
 ai.reset();
 const soldier=w.units.find(u=>u.character.id==='imperial_swordsman'),hero=w.units.find(u=>u.character.id==='leon');
 assert.ok(soldier&&hero);assert.equal(aura(soldier).length,1);assert.equal(aura(hero).length,0);
 assert.equal(soldier.character.combat.atk,Math.round(soldier._effectBaseCombat.atk*1.10));
});
test('40 ordinary swordsmen on a roster receive exactly one bounded status, no repeated stat drift',()=>{
 const map=flat(),hero=add(map,'leader','leon','P',9,9);
 const soldiers=Array.from({length:40},(_,i)=>add(map,'s'+i,'imperial_swordsman','P',i%8,Math.floor(i/8)));
 const values=soldiers.map(base);
 for(let i=0;i<20;i++){hero.alive=i%2===0;hero.hp=hero.alive?100:0;U.syncLiveRoster([...soldiers,hero],map);
  for(let j=0;j<soldiers.length;j++)check(soldiers[j],values[j],hero.alive);}
});
