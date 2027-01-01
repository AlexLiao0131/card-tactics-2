import test from 'node:test';
import assert from 'node:assert/strict';
import {StageDatabase} from '../../js/stage-database.js';
import {StageEngine,STAGE_SCRIPTS} from '../../js/stage-engine.js';
import {createEscortState,boardEscortUnit} from '../../js/campaign-escort.js';
import '../../js/objective-engine.js';

const palace=()=>StageDatabase.get('campaign_palace_escape');
const canal=()=>StageDatabase.get('campaign_west_canal');
const player=(id,characterId,x,y)=>({id,character:{id:characterId},team:'P',alive:true,x,y});
const enemy=()=>({id:'e',character:{id:'imperial_swordsman'},team:'E',alive:true,x:10,y:5});
const world=(stage,units,escort=null,round=1)=>({units,escort,round,areas:stage.objectiveAreas,deploymentPoints:stage.deploymentPoints,cardState:{zones:{hand:[],deck:[]}},enemyCardState:{zones:{hand:[],deck:[]}}});

test('confirmed chapter one is an authored escape, not a normal enemy wipe',()=>{
 const stage=palace();assert.equal(stage.mode,'CAMPAIGN');assert.equal(stage.victory,null);
 const f=stage.finale;assert.equal(f.heroId,'campaign_seda');assert.equal(f.bossId,'campaign_gate_commander');assert.equal(f.arrivalArea,'palace_escape');assert.equal(f.threshold,.60);
 const heroes=[player('s','campaign_seda',3,4),player('d','campaign_deran',1,4)];
 assert.deepEqual(ObjectiveEngine.evaluateMatch(stage,world(stage,heroes)),{ended:false,result:null});
 assert.equal(stage.deploymentPoints.filter(x=>x.marker==='ESCAPE').length,2);
 assert.ok(stage.deploymentPoints.filter(x=>x.marker==='ESCAPE').every(x=>x.capturable===false));
});

test('confirmed first two tutorial dialogue IDs retain once-only ordered event actions',()=>{
 for(const stage of [palace(),canal()]){
  const state=StageEngine.create(stage.scriptId,stage),beats=stage.tutorial.flatMap(n=>n.beats.map(b=>b.story));
  const ids=stage.finale?[...beats,stage.finale.intro,stage.finale.retreat]:beats;
  for(const beat of ids){
   const expected=STAGE_SCRIPTS[stage.scriptId].events.find(x=>x.id===beat);assert.ok(expected,beat);assert.ok(expected.actions.every(a=>a.type==='DIALOGUE'&&a.speaker&&a.text));
   const actual=[],ctx={onDialogue:a=>actual.push(a),log(){},units:[]};
   StageEngine.run(state,{type:'TUTORIAL_DIALOGUE',beat},ctx);assert.deepEqual(actual,expected.actions);
   StageEngine.run(state,{type:'TUTORIAL_DIALOGUE',beat},ctx);assert.equal(actual.length,expected.actions.length,beat);
  }
 }
});

test('chapter two all six legal boarding orders succeed, without requiring an enemy wipe',()=>{
 const stage=canal();assert.equal(stage.escort.count,3);assert.equal(stage.escort.window,6);assert.equal(stage.victory.type,'ESCORT_COMPLETE');
 const gate=stage.objectiveAreas[stage.escort.areaId];assert.equal(gate.length,2);
 for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
  const people=[player('s','campaign_seda',gate[0].x,gate[0].y),player('a','campaign_captive',gate[1].x,gate[1].y),player('b','campaign_captive',gate[0].x,gate[0].y)],units=[...people,enemy()];
  const escort=createEscortState(stage.escort,people,7);assert.equal(escort.deadline,12);
  assert.equal(ObjectiveEngine.evaluateMatch(stage,world(stage,units,escort,7)).ended,false);
  for(let i=0;i<3;i++){assert.equal(boardEscortUnit(escort,people[order[i]],gate,12),true);assert.equal(boardEscortUnit(escort,people[order[i]],gate,12),false);const result=ObjectiveEngine.evaluateMatch(stage,world(stage,units,escort,12));assert.equal(result.ended,i===2);if(i===2)assert.equal(result.result,'VICTORY');}
  assert.equal(units.at(-1).alive,true);
 }
});

test('chapter two timer starts when the escort is formed; incomplete, defeated and duplicate boarders cannot advance',()=>{
 const stage=canal(),gate=stage.objectiveAreas[stage.escort.areaId];const persons=[player('s','campaign_seda',gate[0].x,gate[0].y),player('a','campaign_captive',0,0),player('b','campaign_captive',gate[1].x,gate[1].y)];
 const escort=createEscortState(stage.escort,persons,10);assert.equal(escort.deadline,15);assert.equal(createEscortState(stage.escort,persons.slice(0,2),10),null);
 assert.equal(boardEscortUnit(escort,persons[1],gate,10),false);assert.equal(boardEscortUnit(escort,persons[0],gate,10),true);assert.equal(boardEscortUnit(escort,persons[0],gate,10),false);
 assert.equal(ObjectiveEngine.evaluateMatch(stage,world(stage,persons,escort,15)).ended,false);
 assert.equal(boardEscortUnit(escort,persons[2],gate,16),false);assert.deepEqual(ObjectiveEngine.evaluateMatch(stage,world(stage,persons,escort,16)),{ended:true,result:'DEFEAT'});
 persons[1].alive=false;assert.deepEqual(ObjectiveEngine.evaluateMatch(stage,world(stage,persons,escort,11)),{ended:true,result:'DEFEAT'});
});