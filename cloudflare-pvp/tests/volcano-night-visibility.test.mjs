import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {EnvironmentEngine} from '../../js/environment-engine.js';
import {EnvironmentRenderer} from '../../js/environment-renderer.js';
import {VOLCANO} from '../../js/map-database.js';

const deck=Array(20).fill('imperial_swordsman_card');
const at=(map,x,y=0)=>TacticalEngine.tile(map,x,y);
function local(volcanic){
 const map={width:10,height:3,tiles:Array.from({length:30},(_,i)=>({x:i%10,y:Math.floor(i/10),terrain:'PLAIN',elevation:0})),...(volcanic?{volcano:{}}:{})};
 const env=EnvironmentEngine.create({weather:volcanic?'VOLCANIC':'CLEAR',timeOfDay:'NIGHT',moonlight:'NONE'});
 const origin={x:0,y:0,alive:true,id:'origin',team:'P'};
 return {map,env,origin};
}
test('volcano ash lifts moonless ambient vision without revealing the whole map or altering ordinary nights',()=>{
 const ordinary=local(false),volcanic=local(true);
 for(const [g,vision] of [[ordinary,3],[volcanic,VOLCANO.nightLight.ambientSight]]){
  assert.equal(EnvironmentEngine.visionRange(g.env),vision);
  assert.ok(TacticalEngine.canSee(g.map,g.origin,at(g.map,vision),g.env));
  assert.equal(TacticalEngine.canSee(g.map,g.origin,at(g.map,vision+1),g.env),false);
  assert.equal(TacticalEngine.canSee(g.map,g.origin,at(g.map,9),g.env),false);
 }
});

test('real molten spill extends sight onto a nearby dry bank, loses it on cooling and never overrides smoke, ridges or maximum personal range',()=>{
 const {map,env,origin}=local(true),target=at(map,5),pool=at(map,5,1);
 pool.lavaDepth=VOLCANO.geology.openingBasinDepth;
 assert.ok(TacticalEngine.volcanicRadianceAt(map,target)>.5);
 assert.ok(TacticalEngine.canSee(map,origin,target,env));
 assert.equal(TacticalEngine.canSee(map,{...origin,character:{visionRange:4}},target,env),false);
 const middle=at(map,3);middle.terrain='WALL';
 assert.equal(TacticalEngine.canSee(map,origin,target,env),false);
 middle.terrain='PLAIN';
 env.effects.set('3,0',[{type:'SMOKE',intensity:.9}]);
 assert.equal(TacticalEngine.canSee(map,origin,target,env),false);
 env.effects.clear();env.effects.set('5,0',[{type:'SMOKE',intensity:.9}]);
 assert.equal(TacticalEngine.canSee(map,origin,target,env),false);
 env.effects.clear();
 delete pool.lavaDepth;
 assert.equal(TacticalEngine.volcanicRadianceAt(map,target),0);
 assert.equal(TacticalEngine.canSee(map,origin,target,env),false);
 const aroundWall=at(map,7);
 aroundWall.lavaDepth=VOLCANO.geology.openingBasinDepth;
 at(map,6).terrain='WALL';
 assert.equal(TacticalEngine.volcanicRadianceAt(map,target),0);
 at(map,6).terrain='PLAIN';at(map,6).elevation=3;
 assert.equal(TacticalEngine.volcanicRadianceAt(map,target),0);
});

test('actual Worker renderer projection sends terrain radiance equally to both seats, but withholds hidden enemy and its light',()=>{
 let game=createOpeningGame({serverSeed:4451,mapSize:'LARGE',scenario:{mode:'PVPVE',mapSize:'LARGE'},decks:[deck,deck]});
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:0}).state;
 game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:1}).state;
 const map=game.battlefield.map;
 EnvironmentEngine.setTimeOfDay(game.environmentState,'NIGHT');
 EnvironmentEngine.setMoonlight(game.environmentState,'NONE');
 const spawnPoint=game.battlefield.deploymentPoints.find(point=>point.owner==='ENEMY'&&point.capturable===false)?.observationAnchor;
 assert.ok(spawnPoint);
 game.units=withCanonicalEngines(game,e=>[e.unitRuntime.create({id:'hidden-ember-target',characterId:'imperial_swordsman',team:'E',x:spawnPoint.x,y:spawnPoint.y,map})]);
 const a=projectCanonicalRendererSnapshot(game,0,5),b=projectCanonicalRendererSnapshot(game,1,5);
 const glow=s=>s.map.tiles.map(t=>[t.x,t.y,t.volcanicRadiance]);
 assert.ok(a.map.tiles.some(t=>!t.lavaDepth&&t.volcanicRadiance>0));
 assert.deepEqual(glow(a),glow(b));
 assert.ok(b.units.some(u=>u.id==='hidden-ember-target'));
 assert.ok(!a.units.some(u=>u.id==='hidden-ember-target'));
 assert.ok(!a.presentation.environment.lightSources.some(u=>u.sourceId==='hidden-ember-target'));
});

test('volcano uses warm readable night haze and the existing terrain light batch; dense smoke stays obscured',()=>{
 const renderer=Object.create(EnvironmentRenderer.prototype);
 renderer.surfaceResolver={keyOf:(x,y)=>x+','+y};
 const tile={x:0,y:0,volcanicRadiance:1,atmosphericVisible:false};
 const state={map:{tiles:[tile]},presentation:{environment:{weather:'VOLCANIC',timeOfDay:'NIGHT',moonlight:'NONE',volcanicAtmosphere:{ash:.72}}}};
 const volcano=renderer.visibilityHazeProfile(state);
 const ordinary=renderer.visibilityHazeProfile({presentation:{environment:{weather:'CLEAR',timeOfDay:'NIGHT',moonlight:'NONE'}}});
 assert.ok(volcano.alpha<ordinary.alpha);
 assert.ok(volcano.color[0]>volcano.color[2]);
 const tileMap=new Map([['0,0',tile]]);
 assert.ok(renderer.visibilityHazeAlpha(tile,tileMap,0,0,volcano)<volcano.alpha);
 tile.visionBlocked=true;
 assert.equal(renderer.visibilityHazeAlpha(tile,tileMap,0,0,volcano),volcano.alpha);
 assert.ok(renderer.litCellColors(state).has('0,0'));
 tile.volcanicRadiance=0;
 assert.equal(renderer.litCellColors(state).has('0,0'),false);
});
