import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-match-core.mjs';
import {MapDatabase} from '../../js/map-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {StageDatabase} from '../../js/stage-database.js';
import {StageEngine,STAGE_SCRIPTS} from '../../js/stage-engine.js';
import {bindCampaignOverworld} from '../../js/campaign-overworld.js';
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
test('owner-selected chapter three is six authored story beats, never a tactical battle, with all three languages',()=>{
 assert.equal(StageDatabase.get('campaign_strangers'),null,'no empty combat map masquerading as a story');
 const beats=['03-A','03-B','03-C','03-I','03-F','03-G'];
 assert.deepEqual(STAGE_SCRIPTS.campaign_strangers.events.map(e=>e.id),beats);
 assert.ok(STAGE_SCRIPTS.campaign_strangers.events.every(e=>e.trigger.type==='STORY_BEAT'&&e.once&&e.actions.every(a=>a.type==='DIALOGUE')));
 const zh=StageEngine.storyScene('campaign_strangers','zh-Hant');assert.equal(zh.chapter,3);assert.equal(zh.lines.length,65);
 assert.deepEqual([...new Set(zh.lines.map(x=>x.beat))],beats);assert.ok(zh.lines.some(x=>x.text.includes('\u4e2d\u592e\u5716\u66f8\u9928')));assert.ok(zh.lines.some(x=>x.text.includes('\u4e7e\u9eb5\u5305')));
 for(const locale of ['en','ja']){const scene=StageEngine.storyScene('campaign_strangers',locale);assert.equal(scene.lines.length,zh.lines.length);assert.notEqual(scene.title,zh.title);assert.deepEqual(scene.lines.map(x=>x.beat),zh.lines.map(x=>x.beat));assert.ok(scene.lines.every((x,i)=>x.text&&x.displaySpeaker&&x.text!==zh.lines[i].text));}
 assert.equal(StageEngine.storyScene('campaign_palace_escape','en'),null);assert.equal(StageEngine.storyScene('campaign_west_canal','ja'),null);assert.equal(StageEngine.storyScene('missing','zh'),null);
});

function storyScreen(storage,lang='en'){
 const nodes=new Map();const node=()=>({textContent:'',hidden:false,disabled:false,dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},focus(){}});
 for(const k of ['#campaignWorldTitle','#campaignMapToken','#campaignMapTraveler','#campaignMapMove','[data-world-status]','[data-world-chapter]','[data-world-story]','[data-world-travel]','[data-world-back]'])nodes.set(k,node());
 const travel=nodes.get('[data-world-travel]');let storyButton;
 travel.parentElement={insertBefore(n){storyButton=n;}};
 const screen={id:'campaignWorldScreen',querySelector:k=>nodes.get(k),ownerDocument:{documentElement:{lang},createElement:()=>node()}};
 const calls=[],shell={show:id=>calls.push(['screen',id]),startCampaignStage:id=>calls.push(['battle',id])};let current=null;const campaignUI={showStoryLine:(line,meta)=>{current={line,meta}},closeStory(){current=null;}};
 const ui=bindCampaignOverworld({shell,screen,campaignUI,storage,events:new EventTarget(),reducedMotion:()=>true});
 return {ui,calls,travel,button:storyButton,get current(){return current}};
}

test('Chapter 3 starts only after Chapter 2, saves next line, resumes and completes without creating a battle',()=>{
 const data=new Map([['ct2.campaign.palace.route.v1','safe']]);const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 let f=storyScreen(storage);assert.equal(f.ui.restore(),true);assert.equal(f.button.hidden,false);assert.equal(f.button.textContent,'Start Chapter 3');f.button.onclick();
 const all=StageEngine.storyScene('campaign_strangers','en').lines;assert.equal(f.current.line.text,all[0].text);
 for(let i=0;i<5;i++)f.current.meta.onNext();assert.equal(f.current.line.text,all[5].text);f.current.meta.onExit();
 assert.equal(f.current,null);assert.equal(f.button.textContent,'Continue Chapter 3');assert.equal(JSON.parse(data.get('ct2.campaign.strangers.progress.v1')).line,5);
 f=storyScreen(storage,'ja');assert.equal(f.ui.restore(),true);f.button.onclick();assert.equal(f.current.line.text,StageEngine.storyScene('campaign_strangers','ja').lines[5].text);
 for(let i=5;i<65;i++)f.current.meta.onNext();assert.equal(f.current,null);assert.equal(data.get('ct2.campaign.palace.route.v1'),'strangers');assert.equal(JSON.parse(data.get('ct2.campaign.strangers.progress.v1')).completed,true);assert.equal(f.calls.some(x=>x[0]==='battle'),false);
 assert.equal(f.button.hidden,false);assert.equal(f.button.textContent,'第3章をもう一度');f.button.onclick();assert.equal(f.current.line.text,StageEngine.storyScene('campaign_strangers','ja').lines[0].text);f.current.meta.onExit();assert.equal(JSON.parse(data.get('ct2.campaign.strangers.progress.v1')).completed,true);
 f.travel.onclick();assert.deepEqual(f.calls.at(-1),['battle','campaign_west_canal']);
});

test('a first-chapter or kiln save does not expose the approved Chapter 3 before Chapter 2 is cleared',()=>{
 for(const place of ['palace','kiln']){const data=new Map([['ct2.campaign.palace.route.v1',place]]),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};const f=storyScreen(storage);assert.equal(f.ui.restore(),true);assert.equal(f.button.hidden,true);assert.equal(f.button.onclick(),false);assert.equal(f.current,null);}
});
test('palace opening enemy approaches the middle spearman without breaking the straight phalanx',()=>{
 const stage=palace(),map=MapDatabase.createMap(stage.mapId);
 const cells=stage.deploymentPoints.find(p=>p.id==='palace_formation').area;
 assert.deepEqual(cells,[{x:2,y:3},{x:2,y:4},{x:2,y:5}]);
 const spawn=stage.enemySpawns[0];assert.equal(spawn.y,cells[1].y);assert.ok(spawn.x>cells[1].x);
 const distance=c=>Math.abs(spawn.x-c.x)+Math.abs(spawn.y-c.y);
 assert.ok(distance(cells[1])<distance(cells[0])&&distance(cells[1])<distance(cells[2]));
 for(let x=cells[1].x;x<=spawn.x;x++)for(const c of cells)
   assert.equal(map.tiles.find(t=>t.x===x&&t.y===c.y).terrain,'PLAIN');
 const line=cells.map((c,i)=>UnitRuntimeEngine.create({id:'palace-spear-'+i,team:'P',characterId:'imperial_spearman',map,...c}));
 line.forEach(u=>Object.assign(u,{facing:'E',acted:false,moved:false,waited:false}));
 const contact=UnitRuntimeEngine.create({id:'palace-enemy',team:'E',characterId:spawn.characterId,map,x:cells[1].x+1,y:spawn.y});
 contact.facing='W';
 const strike=TacticalEngine.formationStrike(map,[...line,contact],line[1],contact,SkillDatabase.get('thrust'));
 assert.equal(strike.members.length,3);assert.equal(strike.bonus,.5);
});
