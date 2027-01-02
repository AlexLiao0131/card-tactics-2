import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeCanonicalWorld} from '../src/pvp-canonical-setup.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {projectCanonicalAimOptions} from '../src/pvp-headless-aim-projection.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {PvpTacticalUI} from '../../js/pvp-tactical-ui.js';
import {BabylonRenderer} from '../../js/babylon-renderer.js';
import '../../js/battle-presentation-controller.js';
import '../../js/tactical-action-controller.js';

const deck=Array(20).fill('imperial_swordsman_card');
function fixture(run,seat=0){
 const game=initializeCanonicalWorld({seed:1234,mapSize:'SMALL',decks:[deck,deck]});
 game.randomState=5;game.round=20;game.activeSeat=seat;
 game.phase=seat===0?'PLAYER_TACTICAL_PHASE':'ENEMY_TACTICAL_PHASE';
 game.stageId=game.battlefield.stageId;
 const map=game.battlefield.map;map.objects=[];game.battlefield.cores=[];game.battlefield.deploymentPoints=[];
 for(const tile of map.tiles)Object.assign(tile,{terrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});
 const env=EnvironmentEngine.create({weather:'CLEAR',timeOfDay:'DAY'});game.environmentState=env;
 game.stage={mode:'VERSUS',intelMode:'DYNAMIC_INTEL',deploymentPoints:[]};
 return withCanonicalEngines(game,engine=>{
  const team=seat===0?'P':'E',enemyTeam=seat===0?'E':'P';
  const spawn=(id,characterId,t,x,y)=>engine.unitRuntime.create({id,characterId,team:t,x,y,map});
  const actor=spawn('queen','nereia',team,5,5),enemy=spawn('enemy','imperial_swordsman',enemyTeam,6,6),scout=spawn('scout','imperial_swordsman',team,6,7);
  actor.moved=true;actor.acted=false;actor.waited=false;game.units=[actor,enemy,scout];
  const world={map,units:game.units,cores:[],stage:game.stage,environmentState:env,round:20,phase:game.phase,mode:'attack',selected:actor,selectedSkill:SkillDatabase.get('nereia_water_bullet'),renderRevision:1};
  const at=(x,y)=>TacticalEngine.occupantAt(world.units,x,y);
  const controller=globalThis.TacticalActionController.create({TEAM:{PLAYER:team,ENEMY:enemyTeam},actionState:()=>world,combatTargets:()=>world.units,targetType:s=>engine.unitRuntime.targetType(s),canUseSkill:(u,s)=>engine.unitRuntime.canUseSkill(u,s),unitAt:at,coreAt:()=>null});
  const presentation=globalThis.BattlePresentationController.create({TEAM:{PLAYER:'P',ENEMY:'E'},viewerTeam:team,PHASE:{PLAYER:game.phase,CARD:'CARD'},state:()=>world,unitAt:at,coreAt:()=>null,targetType:s=>engine.unitRuntime.targetType(s),targetableEntities:controller.targetableEntities,targetRangeTiles:controller.targetRangeTiles,environmentTargetTiles:controller.environmentTargetTiles,mapTargetTiles:controller.mapTargetTiles});
  const smoke=(x,y)=>{TacticalEngine.tile(map,x,y).terrain='FOREST';EnvironmentEngine.apply({map,state:env,x,y,forces:['HEAVY_FIRE']});assert.equal(EnvironmentEngine.visionModifier(env,x,y).blocked,true);};
  return run({game,map,env,actor,enemy,scout,world,engine,controller,presentation,smoke,team});
 });
}

test('source endpoint smoke: team sees enemy, selected actor cannot lock, same snapshot substitutes a non-targetable anonymous outline instead of deleting the contact',()=>fixture(({map,env,actor,enemy,world,controller,presentation,smoke,team})=>{
 smoke(actor.x,actor.y);
 assert.equal(TacticalEngine.teamCanIdentifyUnit(world,team,enemy),true);
 const reasons=[];assert.equal(TacticalEngine.canTarget(map,actor,enemy,world.selectedSkill,env,(reason,details)=>reasons.push({reason,details})),false);
 assert.equal(reasons[0].reason,'OPTICAL_ENDPOINT_BLOCKED');
 assert.equal(reasons[0].details.sourceOptical.reason,'SMOKE');
 assert.equal(reasons[0].details.targetOptical.blocked,false);
 assert.equal(controller.targetableEntities(actor,world.selectedSkill).includes(enemy),false);
 const snapshot=presentation.battleSnapshot();assert.equal(snapshot.units.some(u=>u.id===enemy.id),false);
 const outlines=snapshot.presentation.opticalSilhouettes;
 assert.deepEqual(outlines.map(({x,y})=>[x,y]),[[enemy.x,enemy.y]]);
 assert.deepEqual(Object.keys(outlines[0]).sort(),['height','width','x','y','z']);

 assert.equal(snapshot.map.tiles.find(t=>t.x===enemy.x&&t.y===enemy.y).attackable,false);
 assert.equal(presentation.unitPresentation(enemy),null);
 world.mode='inspect';assert.ok(presentation.battleSnapshot().units.some(u=>u.id===enemy.id),'outside single aim retain shared tactical intel');
 world.mode='attack';env.effects.clear();
 assert.ok(presentation.battleSnapshot().units.some(u=>u.id===enemy.id));
 assert.equal(presentation.battleSnapshot().map.tiles.find(t=>t.x===enemy.x&&t.y===enemy.y).attackable,true);
}));

test('legal indirect/approach plans and adjacency are not hidden; unrelated out-of-range and terrain restrictions stay independent',()=>fixture(({map,env,actor,enemy,world,controller,smoke})=>{
 smoke(actor.x,actor.y);
 assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],[],env),['enemy']);
 assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],[enemy],env),[]);
 // Existing approach planner may choose another, unblocked, reachable origin.
 actor.moved=false;const targets=controller.targetableEntities(actor,world.selectedSkill);
 assert.ok(targets.includes(enemy));assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],targets,env),[]);
 actor.moved=true;enemy.x=actor.x+1;enemy.y=actor.y;
 assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],[],env),[]);
 enemy.x=actor.x+5;env.effects.clear();
 assert.equal(TacticalEngine.canTarget(map,actor,enemy,world.selectedSkill,env),false);
 assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],[],env),[]);
}));

test('steam and an intervening smoke cell use the same existing optical rule; sensed contacts remain visible',()=>fixture(({map,env,actor,enemy,smoke})=>{
 enemy.x=actor.x+3;enemy.y=actor.y;
 smoke(actor.x+1,actor.y);
 assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],[],env),['enemy']);
 env.effects.clear();env.effects.set(`${actor.x},${actor.y}`,[{type:'STEAM',duration:2,visionBlock:true}]);
 assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],[],env),['enemy']);
 actor.effects.push({id:'test-sense',type:'BUFF',remaining:1,visionRules:{ignoreEnvironmentBlockers:true,maxRange:4}});
 assert.equal(TacticalEngine.canSee(map,actor,enemy,env),true);
 assert.deepEqual(TacticalEngine.aimOpticallyHiddenIds(map,actor,[enemy],[],env),[]);
}));

for(const seat of [0,1])test(`Worker exports only already observed optical aim IDs and retains legal environment contacts, seat ${seat}`,()=>fixture(({game,map,env,actor,enemy,scout,engine,smoke})=>{
 smoke(actor.x,actor.y);const aim=()=>projectCanonicalAimOptions(game,seat,actor,engine).find(x=>x.type==='DECLARE_ATTACK'&&x.skillId==='nereia_water_bullet');
 const a=aim();assert.ok(a);assert.deepEqual(a.opticallyHiddenUnitIds,['enemy']);
 assert.equal(a.actionableTiles.some(t=>t.x===enemy.x&&t.y===enemy.y),false);
 scout.alive=false;assert.ok(!aim().opticallyHiddenUnitIds?.includes(enemy.id),'never export a globally concealed ID');
 scout.alive=true;env.effects.clear();const b=aim();assert.ok(!b.opticallyHiddenUnitIds?.length);
 assert.ok(b.actionableTiles.some(t=>t.x===enemy.x&&t.y===enemy.y));
},seat));

test('native interaction roster change uses the same full snapshot publication; unchanged roster uses overlays',()=>{
 const a={revision:1,map:{tiles:[]},units:[{id:'queen'},{id:'enemy'}]},b={...a,units:[a.units[0]]};let calls=[];
 const renderer={lastState:a,presentationCommitHistory:[],sync(s,e){calls.push(['sync',e]);this.lastState=s;this.presentationCommitHistory.push({complete:true});},highlights:{sync:()=>calls.push(['highlights'])},unitHud:{sync:()=>calls.push(['hud'])},syncActionAnchor:()=>calls.push(['anchor']),syncSubsystem:(n,f)=>{f();return true;}};
 const update=s=>BabylonRenderer.prototype.syncInteractionPresentation.call(renderer,s);
 assert.equal(update(b),true);assert.deepEqual(calls,[['sync',[]]]);calls=[];
 assert.equal(update(b),true);assert.deepEqual(calls,[['highlights'],['hud'],['anchor']]);calls=[];
 assert.equal(update(a),true);assert.deepEqual(calls,[['sync',[]]]);
});

test('PvP native UI consumes certified mask for both snapshot and click, preserving environmental targeting',()=>{
 const ui=Object.create(PvpTacticalUI.prototype),sent=[];
 const actor={id:'queen',team:'P',alive:true,moved:true,aimOptions:[
 {type:'DECLARE_ATTACK',skillId:'nereia_water_bullet',tiles:[],actionableTiles:[],opticallyHiddenUnitIds:['enemy']},
 {type:'CAST_ENVIRONMENT_CONTACT',skillId:'nereia_water_bullet',tiles:[{x:6,y:6}],actionableTiles:[{x:6,y:6}]}],environmentContactSkillIds:['nereia_water_bullet']};
 const enemy={id:'enemy',team:'E',alive:true,x:6,y:6};
 const scene={revision:2,map:{id:'test',tiles:[{x:6,y:6}]},units:[actor,enemy],presentation:{environment:{lightSources:[{source:'UNIT_TILE_LIGHT',sourceId:'enemy'},{source:'BURNING',x:6,y:6}]}}};
 let published;Object.assign(ui,{seat:0,presented:true,selectedUnitId:actor.id,mode:'DECLARE_ATTACK',target:{unitId:actor.id,skillId:'nereia_water_bullet'},match:{revision:2,view:{phase:'PLAYER_TACTICAL_PHASE',activeSeat:0,units:[actor,enemy],battlefield:{cores:[]}}},serverSnapshot:scene,bridge:{renderer:{syncInteractionPresentation:s=>(published=s,true)}},enchantCandidates:[],samePublicBattlefield:()=>true,onRendered:()=>{},isConnected:()=>true,request:a=>{sent.push(a);return true;},cancelTarget(){this.mode='SELECT';this.target=null;},update:()=>{}});
 assert.equal(ui.refreshNativePresentation(),true);assert.deepEqual(published.units.map(u=>u.id),['queen']);
 assert.deepEqual(published.presentation.opticalSilhouettes.map(({x,y})=>[x,y]),[[6,6]]);
 assert.deepEqual(published.presentation.environment.lightSources.map(l=>l.source),['BURNING']);
 assert.equal(published.map.tiles[0].attackable,true,'extinguish target still exists');
 assert.equal(ui.tilePicked({seat:0,x:6,y:6}),true);assert.equal(sent[0].type,'CAST_ENVIRONMENT_CONTACT');
 assert.deepEqual(published.units.map(u=>u.id),['queen','enemy'],'canceling aim restores team view');
 assert.equal(published.presentation.opticalSilhouettes,undefined);
 assert.equal(scene.units.length,2,'server snapshot remains immutable');
});

for(const seat of [0,1])test(`close to a real 4×4 red dragon edge: vision does not use its faraway anchor (seat ${seat})`,()=>fixture(({game,map,env,actor,world,engine,presentation,smoke,team})=>{
 const dragon=engine.unitRuntime.create({id:'red-dragon',characterId:'ancient_red_dragon',team:'N',x:4,y:4,map});
 assert.equal(TacticalEngine.occupiedCells(dragon).length,16);
 actor.x=8;actor.y=6;
 game.units.splice(0,game.units.length,actor,dragon);
 for(const cell of TacticalEngine.occupiedCells(dragon))smoke(cell.x,cell.y);
 assert.equal(TacticalEngine.distanceBetween(actor,dragon),1);
 assert.equal(TacticalEngine.canSee(map,actor,dragon,env),true);
 assert.equal(TacticalEngine.teamCanIdentifyUnit(world,team,dragon),true);
 assert.ok(presentation.battleSnapshot().units.some(u=>u.id===dragon.id));
 actor.x=9;
 TacticalEngine.tile(map,8,6).terrain='WALL';
 assert.equal(TacticalEngine.teamCanIdentifyUnit(world,team,dragon),false);
 assert.ok(!presentation.battleSnapshot().units.some(u=>u.id===dragon.id));
},seat));

test('globally concealed gas contact is a sanitized outline, while a solid wall or stealth grants nothing',()=>fixture(({map,env,actor,enemy,scout,world,presentation,smoke,team})=>{
 scout.alive=false;actor.x=3;actor.y=5;enemy.x=6;enemy.y=5;world.mode='idle';
 smoke(enemy.x,enemy.y);
 let out=presentation.battleSnapshot();
 assert.equal(TacticalEngine.teamCanIdentifyUnit(world,team,enemy),false);
 assert.equal(out.units.some(u=>u.id==='enemy'),false);
 assert.ok(out.presentation.opticalSilhouettes.some(({x,y})=>x===6&&y===5));
 let wall=TacticalEngine.tile(map,5,5);wall.terrain='WALL';wall.elevation=4;
 assert.equal(presentation.battleSnapshot().presentation.opticalSilhouettes,undefined);
 wall.terrain='PLAIN';wall.elevation=0;
 env.effects.set('6,5',[{type:'STEAM',duration:2,visionBlock:true}]);
 assert.ok(presentation.battleSnapshot().presentation.opticalSilhouettes?.length);
 env.effects.set('6,5',[{type:'SKILL_SMOKE',source:'SKILL_SMOKE',intensity:.8,visionBlock:true}]);
 enemy.effects.push({id:'SMOKE_COVER',type:'STEALTH',remaining:2});
 assert.ok(presentation.battleSnapshot().presentation.opticalSilhouettes?.length);
 enemy.effects.push({id:'test-stealth',type:'STEALTH',remaining:2});
 assert.equal(EffectEngine.isStealthed(enemy),true);
 assert.equal(presentation.battleSnapshot().presentation.opticalSilhouettes,undefined);
}));

for(const seat of [0,1])test(`Worker scene emits only anonymous steam silhouette, seat ${seat}`,()=>fixture(({game,map,env,actor,enemy,scout,team})=>{
 game.cards=[CardPhaseEngine.create({deck}),CardPhaseEngine.create({deck})];scout.alive=false;actor.x=3;actor.y=5;enemy.x=6;enemy.y=5;
 env.effects.set('6,5',[{type:'STEAM',duration:2,visionBlock:true}]);
 const snapshot=projectCanonicalRendererSnapshot(game,seat);
 assert.equal(snapshot.units.some(u=>u.id===enemy.id),false);
 const descriptor=snapshot.presentation.opticalSilhouettes?.find(({x,y})=>x===6&&y===5);
 assert.ok(descriptor);
 assert.deepEqual(Object.keys(descriptor).sort(),['height','width','x','y','z']);
 assert.equal(TacticalEngine.canTarget(map,actor,enemy,SkillDatabase.get('nereia_water_bullet'),env),false);
 const wet=TacticalEngine.tile(map,5,5);wet.terrain='WALL';wet.elevation=5;
 assert.equal(projectCanonicalRendererSnapshot(game,seat).presentation.opticalSilhouettes,undefined);
 assert.equal(TacticalEngine.teamCanSee(map,game.units,team,enemy,env),false);
},seat));

// Each call must rebuild derived sight after changes, for either viewer.
// The scalar contact rule is independent of the team field's broad phase.
for(const seat of [0,1])test(`snapshot field matches scalar sight after mutations, seat ${seat}`,()=>fixture(({world,map,actor,enemy,scout,team,presentation})=>{
 const check=()=>{
  const expected=map.tiles.filter(t=>TacticalEngine.teamCanSee(map,world.units,team,t,world.environmentState,world)).map(t=>t.x+','+t.y);
  assert.deepEqual([...TacticalEngine.teamVisibleCells(world,team)],expected);
  const snap=presentation.battleSnapshot();
  assert.deepEqual(snap.map.tiles.filter(t=>t.atmosphericVisible).map(t=>t.x+','+t.y),expected);
  assert.equal(snap.revision,world.renderRevision++);
  return snap;
 };
 world.selected=null;world.mode='idle';scout.alive=false;
 actor.character={...actor.character,passives:[],visionRange:2};
 const cell=TacticalEngine.tile(map,8,5);
 assert.ok(cell);
 const seen=()=>TacticalEngine.teamVisibleCells(world,team).has('8,5');
 assert.equal(seen(),false);
 actor.character.passives=['FOREST_LANGUAGE'];
 map.objects=[{id:'grove',type:'TREE',x:8,y:5,hp:1}];
 assert.equal(seen(),true);check();
 map.objects[0].destroyed=true;map.plantObservationRevision=1;
 assert.equal(seen(),false);check();
 actor.character.passives=[];
 world.environmentState=EnvironmentEngine.create({weather:'FOG',timeOfDay:'NIGHT'});
 actor.character.verticalMobility={visionRangePerAltitude:2};
 actor.verticalState={mode:'FLYING',altitude:3};
 world.environmentState.effects.set('8,5',[{type:'BURNING',x:8,y:5,lightRadius:3}]);
 check();
 world.environmentState.effects.set('8,5',[{type:'SKILL_SMOKE',intensity:1,x:8,y:5}]);
 enemy.footprint={width:2,height:2};enemy.x=8;enemy.y=5;
 check();
 world.environmentState.effects.clear();
 actor.verticalState={mode:'GROUND'};actor.x=10;actor.y=5;
 assert.equal(TacticalEngine.teamVisibleCells(world,team,world.environmentState,[enemy]).has('8,5'),TacticalEngine.teamCanSee(map,world.units,team,enemy,world.environmentState,world));
 scout.alive=true;scout.x=7;scout.y=5;
 cell.hydrologyEdgeDischarge={N:{flux:3}};cell.waterDepth=NaN;
 const snap=check(),projected=snap.map.tiles.find(t=>t.x===8&&t.y===5);
 assert.equal(projected.waterDepth,0);cell.hydrologyEdgeDischarge.N.flux=9;
 assert.equal(projected.hydrologyEdgeDischarge.N.flux,3);
 const next=check().map.tiles.find(t=>t.x===8&&t.y===5);
 assert.equal(next.hydrologyEdgeDischarge.N.flux,9);
},seat));

for(const seat of [0,1])test(`indexed footprint fallback uses canonical occupancy and preserves anchor priority, seat ${seat}`,()=>fixture(({game,world,actor,enemy,scout,team,controller,engine})=>{
 enemy.footprint={width:2,height:2};enemy.x=6;enemy.y=6;
 scout.x=6;scout.y=7;
 const anchor=(x,y)=>world.units.find(u=>u.alive&&u.occupiesTile!==false&&u.x===x&&u.y===y);
 const p=globalThis.BattlePresentationController.create({
  TEAM:{PLAYER:'P',ENEMY:'E'},viewerTeam:team,PHASE:{PLAYER:game.phase,CARD:'CARD'},state:()=>world,unitAt:anchor,coreAt:()=>null,
  targetType:s=>engine.unitRuntime.targetType(s),targetableEntities:()=>[enemy],
  targetRangeTiles:controller.targetRangeTiles,environmentTargetTiles:controller.environmentTargetTiles,mapTargetTiles:controller.mapTargetTiles
 });
 const cell=(x,y)=>p.battleSnapshot().map.tiles.find(t=>t.x===x&&t.y===y);
 assert.equal(TacticalEngine.occupiesCell(enemy,7,7),true);
 assert.equal(cell(7,7).attackable,true);
 assert.equal(cell(6,7).attackable,false,'explicit anchor takes precedence');
 enemy.occupiesTile=false;
 assert.equal(TacticalEngine.occupiesCell(enemy,7,7),false);
 assert.equal(cell(7,7).attackable,false);
 enemy.occupiesTile=true;enemy.alive=false;
 assert.equal(TacticalEngine.occupiesCell(enemy,7,7),false);
 assert.equal(cell(7,7).attackable,false);
},seat));

test('light projection reuses only per-call fog and reach while preserving independent rays',()=>{
  const deck=Array(20).fill('imperial_swordsman_card');
  const game=initializeCanonicalWorld({seed:20261221,mapSize:'XLARGE',decks:[deck,deck]});
  game.randomState=5;
  withCanonicalEngines(game,()=>{
    const map=game.battlefield.map,state=EnvironmentEngine.create({weather:'FOG',timeOfDay:'NIGHT'});
    const eyes=[2,5,9].map(x=>({x,y:4,character:{visionRange:x,passives:[]}}));
    const lights=[2,4,6,10,21].map((x,i)=>({x,y:4,radius:i%2}));
    const check=()=>{
      const expected=lights.map(l=>Math.max(0,...eyes.map(o=>TacticalEngine.lightTransmission(map,o,l,state))));
      assert.deepEqual(TacticalEngine.maxLightTransmissions(map,eyes,lights,state),expected);
      return expected;
    };
    const initial=check();
    state.effects.set('4,4',[{type:'SMOKE',intensity:3},{type:'STEAM'}]);
    assert.notDeepEqual(check(),initial);
    state.effects.clear();
    state.climate.fog.intensity=0;
    state.timeOfDay='DAY';
    eyes[0].character.visionRange=30;
    check();
    map.tiles.find(t=>t.x===4&&t.y===4).terrain='WALL';
    assert.equal(check()[1],0);
    assert.deepEqual(TacticalEngine.maxLightTransmissions(map,[],lights,state),lights.map(()=>0));
    assert.deepEqual(TacticalEngine.maxLightTransmissions(map,eyes,[],state),[]);
  });
});
