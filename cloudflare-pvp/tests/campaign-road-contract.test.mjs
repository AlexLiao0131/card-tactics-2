import test from 'node:test';import assert from 'node:assert/strict';import {CARDS} from '../../js/card-database.js';import {createHash} from 'node:crypto';
import '../src/pvp-canonical-setup.mjs';
import {StageEngine,STAGE_SCRIPTS} from '../../js/stage-engine.js';
import '../../js/objective-engine.js';
import {BattleSetupEngine} from '../../js/battle-setup-engine.js';
import {boardEscortUnit} from '../../js/campaign-escort.js';
import {bindCampaignOverworld} from '../../js/campaign-overworld.js';
const hashes={"approach:zh":"5baf6f018dd8be1ba4ff0392d30d6d1aa7c74187c34160d7bbe47e2bd0cfcc07","approach:en":"df8c68156d159b93bb87ed261c38d027edd37ea0c33e37d25d060c3d85c8d408","approach:ja":"2f0e557ee27e9b85a6939ae79633dda8674e0c88f2d4dbea98b51d878f40e3a9","departure:zh":"16e1c1c313f2254e02027d95e88164ca09673a1ff1b0fbb22f128c1870e7e0c1","departure:en":"95c4f0889eb9a943e7440c0c2ab1e4cbc0a88b295d76d98b1d86c31debfd39a4","departure:ja":"d76cbe40f8a2db10c7c19351a360db2b50e5bdff15cf9c9ecd7cfc3dffcb9089","battle":"892fbc98a50631d1dddb60ca71f6c8d88b54c60900ff405db5804414b322e42a"};const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
test('chapter 4 preserves all 63 localized story lines and four combat cues exactly, chapter 3 unchanged',()=>{
 for(const [id,kind,count] of [['campaign_road_approach','approach',40],['campaign_road_departure','departure',23]])for(const lang of ['zh','en','ja']){const scene=StageEngine.storyScene(id,lang);assert.equal(scene.chapter,4);assert.equal(scene.lines.length,count);assert.equal(digest(scene.lines.map(l=>l.text)),hashes[kind+':'+lang]);}
 const events=STAGE_SCRIPTS.campaign_road_trial.events;assert.equal(events.length,4);assert.deepEqual(events[0].trigger,{type:'ESCORT_RETRY'});assert.equal(events[0].actions.length,1);assert.equal(events[0].actions[0].text,'林道撤離失敗。重新挑戰。');assert.ok(events[0].actions[0].translations.en&&events[0].actions[0].translations.ja);assert.equal(digest(events.slice(1).flatMap(x=>x.actions)),hashes.battle);
 assert.equal(StageEngine.storyScene('campaign_strangers','zh').lines.length,65);assert.equal(StageEngine.storyScene('campaign_road_trial','zh'),null);
});
const node=()=>({textContent:'',hidden:false,disabled:false,dataset:{},classList:{toggle(){}},setAttribute(){},removeAttribute(){},focus(){}});
const KEY='ct2.campaign.palace.route.v1',C3='ct2.campaign.strangers.progress.v1',C4='ct2.campaign.road.trial.progress.v1';
function setup(cache,{enabled=true,lang='en'}={}){
 const nodes=new Map(),keys=['#campaignWorldTitle','#campaignMapToken','#campaignMapTraveler','#campaignMapMove','[data-world-status]','[data-world-chapter]','[data-world-story]','[data-world-travel]','[data-world-back]'];keys.forEach(k=>nodes.set(k,node()));
 const inserted=[];const travel=nodes.get('[data-world-travel]');travel.parentElement={insertBefore(n){inserted.push(n);}};
 const screen={id:'world',querySelector:k=>nodes.get(k),ownerDocument:{documentElement:{lang},createElement:()=>node()}},events=new EventTarget(),calls=[];
 let current=null;const ui=bindCampaignOverworld({shell:{show:x=>calls.push(['show',x]),startCampaignStage:id=>calls.push(['battle',id])},screen,campaignUI:{showStoryLine:(line,meta)=>{current={line,meta}},closeStory(){current=null}},storage:{getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v)},roadTrialEnabled:enabled,events,reducedMotion:()=>true});
 return {ui,events,calls,story:inserted[0],road:inserted[1],get current(){return current}};
}
function complete3(){return JSON.stringify({id:'campaign_strangers',line:0,completed:true});}
test('road start is gated by actual chapter 3 completion, ordinary world unchanged',()=>{
 let cache=new Map([[KEY,'safe']]),f=setup(cache);
 assert.equal(f.ui.restore(),true);assert.ok(f.road.hidden);assert.equal(f.road.onclick(),false);
 const ordinary=setup(new Map([[KEY,'strangers'],[C3,complete3()]]),{enabled:false});
 assert.equal(ordinary.ui.restore(),true);assert.equal(ordinary.road,undefined);assert.equal(ordinary.story.textContent,'Replay Chapter 3');
});
test('story resumes next unshown line, actual cleared event gates departure, no Chapter 5 unlock',()=>{
 const cache=new Map([[KEY,'strangers'],[C3,complete3()]]);let f=setup(cache);
 assert.ok(f.ui.restore());assert.equal(f.road.textContent,'Start Chapter 4');
 assert.ok(f.road.onclick());const approach=StageEngine.storyScene('campaign_road_approach','en').lines;
 assert.equal(f.current.line.text,approach[0].text);for(let i=0;i<6;i++)f.current.meta.onNext();assert.equal(f.current.line.text,approach[6].text);
 f.current.meta.onExit();assert.equal(JSON.parse(cache.get(C4)).approachLine,6);
 f=setup(cache,{lang:'ja'});assert.ok(f.ui.restore());f.road.onclick();
 assert.equal(f.current.line.text,StageEngine.storyScene('campaign_road_approach','ja').lines[6].text);
 for(let i=6;i<40;i++)f.current.meta.onNext();assert.equal(f.current,null);
 assert.equal(JSON.parse(cache.get(C4)).approachCompleted,true);
 assert.deepEqual(f.calls.at(-1),['battle','campaign_road_trial']);
 f=setup(cache);assert.ok(f.ui.restore());assert.equal(f.road.textContent,'Enter the forest-road battle');f.road.onclick();assert.deepEqual(f.calls.at(-1),['battle','campaign_road_trial']);
 const old=globalThis.document;globalThis.document={getElementById:id=>id==='battleScreen'?{classList:{contains:()=>true}}:null};
 try{const ev=new Event('cardtactics:campaign-cleared');Object.defineProperty(ev,'detail',{value:{stageId:'campaign_road_trial'}});f.events.dispatchEvent(ev);}finally{globalThis.document=old;}
 assert.equal(JSON.parse(cache.get(C4)).battleCleared,true);assert.equal(f.road.textContent,'Read Chapter 4 conclusion');
 f.road.onclick();const departure=StageEngine.storyScene('campaign_road_departure','en').lines;assert.equal(f.current.line.text,departure[0].text);
 for(let i=0;i<5;i++)f.current.meta.onNext();f.current.meta.onExit();
 f=setup(cache,{lang:'ja'});assert.ok(f.ui.restore());f.road.onclick();assert.equal(f.current.line.text,StageEngine.storyScene('campaign_road_departure','ja').lines[5].text);
 for(let i=5;i<23;i++)f.current.meta.onNext();
 assert.equal(JSON.parse(cache.get(C4)).departureCompleted,true);assert.equal(f.road.disabled,true);assert.equal(f.road.onclick(),false);
 assert.equal(cache.get(KEY),'strangers');assert.equal(JSON.parse(cache.get(C3)).completed,true);assert.ok(!f.calls.some(x=>x[0]==='battle'));
});

const id='campaign_road_trial',TEAM={PLAYER:'P',ENEMY:'E',NEUTRAL:'N'};
const battleSetup=()=>BattleSetupEngine.create({stageId:id,TEAM,battleSetup:{seed:20270102}});
test('chapter four loads real civilian roles and escort ledger from canonical setup',()=>{
 const w=battleSetup(),{stage,units,map,stageState}=w;
 assert.equal(stage.name,'第四章　不屬於誰的道路');
 assert.equal(map.width,16);assert.equal(map.height,10);assert.equal(w.environmentState.weather,'RAIN');
 assert.deepEqual(units.filter(u=>u.team==='P').map(u=>u.character.id),['campaign_seda','livia','ophi','campaign_road_civilian','campaign_road_civilian','campaign_road_civilian']);
 assert.equal(stageState.escort.ids.size,3);assert.equal(stageState.escort.deadline,11);
 for(const u of units.filter(u=>stageState.escort.ids.has(u.id))){assert.equal(u.character.name,'平民');assert.ok(!u.canAttack&&!u.canCapture&&!u.character.skills.length);}
 assert.deepEqual(units.filter(u=>u.team==='E').map(u=>[u.character.id,u.character.faction,u.character.visualId]),[['campaign_road_sword_blocker','NEUTRAL','imperial_swordsman_default'],['campaign_road_bow_blocker','NEUTRAL','imperial_archer_default']]);
 assert.ok(!Object.values(CARDS).some(c=>String(c.characterId).startsWith('campaign_road_')));
 assert.equal(w.cardState.zones.deck.length,0);assert.equal(w.enemyCardState.zones.deck.length,0);
 assert.ok(units.every(u=>TacticalEngine.canOccupyFootprint(map,units,u,u.x,u.y)));
 assert.deepEqual(ObjectiveEngine.evaluateMatch(stage,{units,round:1,escort:stageState.escort}),{ended:false,result:null});
});
test('actual new stage objective reaches victory with enemies still alive and all three heroes, no resurrection',()=>{
 const w=battleSetup(),e=w.stageState.escort,area=w.stage.objectiveAreas.road_safety;
 const civilians=w.units.filter(u=>e.ids.has(u.id));for(const [i,u] of civilians.entries()){u.x=area[i].x;u.y=area[i].y;assert.ok(boardEscortUnit(e,u,area,8));w.units.splice(w.units.indexOf(u),1);assert.equal(ObjectiveEngine.evaluateMatch(w.stage,{units:w.units,round:8,escort:e}).ended,i===2);}
 assert.equal(ObjectiveEngine.evaluateMatch(w.stage,{units:w.units,round:8,escort:e}).result,'VICTORY');
 assert.ok(w.units.some(u=>u.team==='E'&&u.alive));
 const bad=battleSetup();bad.units.find(u=>u.character.id==='livia').alive=false;assert.equal(ObjectiveEngine.evaluateMatch(bad.stage,{units:bad.units,round:2,escort:bad.stageState.escort}).result,'DEFEAT');
 assert.equal(battleSetup().stageState.escort.rescued.size,0);
});


