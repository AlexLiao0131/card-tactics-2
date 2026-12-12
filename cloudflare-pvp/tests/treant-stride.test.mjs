import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import { TacticalEngine as T } from '../../js/tactical-engine.js';
import { CHARACTERS } from '../../js/character-database.js';
import { createOpeningGame,openingGameCore } from '../src/pvp-match-core.mjs';
import { beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection } from '../src/pvp-headless-tactical.mjs';
import { withCanonicalEngines } from '../src/pvp-engine-context.mjs';
const fixture=(gap='drop')=>{
  const map={width:8,height:6,objects:[],tiles:Array.from({length:48},(_,i)=>{
    const x=i%8,y=Math.floor(i/8);
    return {x,y,terrain:gap==='water'&&x===3?'WATER':'HIGH_GROUND',
      waterDepth:gap==='water'&&x===3?2:0,elevation:gap==='drop'&&x===3?0:3};
  })};
  const tree={id:'tree',alive:true,team:'P',x:1,y:2,character:CHARACTERS.ancient_treant};
  return {map,tree,at:(x,y)=>T.tile(map,x,y)};
};
function candidates(map,tree,units=[tree]){return T.strideLandings(map,units,tree);}
test('normal 2×2 Treant crosses exactly one low strip in either direction as one landing',()=>{
  const {map,tree}=fixture();
  for(const [from,to] of [[1,4],[4,1]]){
    tree.x=from;
    const key=to+',2';
    assert.equal(T.reachable(map,[tree],tree).get(key),2);
    assert(!T.reachable(map,[tree],tree,{allowStride:false}).has(key));
    assert(candidates(map,tree).has(key));
    const path=T.pathTo(map,[tree],tree,to,2);
    assert.deepEqual(path.map(t=>[t.x,t.y,t.stride]),[[to,2,true]]);
    assert.deepEqual(T.pathTo(map,[tree],tree,to,2,{budget:1}),[]);
  }
});
test('landings allow a bank rise or drop only within existing Treant limits',()=>{
  const {map,tree}=fixture();
  for(const h of [1,5,6,0]){
    for(const tile of map.tiles.filter(t=>t.x>=4))tile.elevation=h;
    assert.equal(candidates(map,tree).has('4,2'),Math.abs(h-3)<=2);
    const reverse={...tree,x:4};
    assert.equal(candidates(map,reverse).has('1,2'),Math.abs(h-3)<=2);
  }
});
test('reject flat shortcuts, extra-wide gaps, walls, objects, occupied cells, and incomplete landings',()=>{
  const {map,tree}=fixture('flat');
  assert(!candidates(map,tree).has('4,2'));
  for(const x of [3,4])for(let y=0;y<map.height;y++)T.tile(map,x,y).elevation=0;
  assert(!candidates(map,tree).has('5,2'));
  for(const reason of ['wall','object','unit','landing','lava','covered']){
    const {map,tree,at}=fixture();
    const units=[tree];
    switch(reason){
      case 'wall':at(3,3).terrain='WALL';break;
      case 'object':map.objects.push({x:3,y:3,type:'BOULDER',blocksMovement:true});break;
      case 'unit':units.push({id:'unit',x:3,y:3,alive:true});break;
      case 'landing':at(5,3).terrain='WALL';break;
      case 'lava':at(3,3).lavaDepth=1;break;
      case 'covered':at(3,3).coveredPassage={id:'old',axis:'X'};break;
    }
    assert(!T.reachable(map,units,tree).has('4,2'),reason);
    assert.deepEqual(T.pathTo(map,units,tree,4,2),[],reason);
  }
});
test('narrow water gap allowed on two dry banks; other actors and 4×4 boss never get the special crossing',()=>{
  const {map,tree}=fixture('water');
  assert(candidates(map,tree).has('4,2'));
  const soldier={...tree,character:CHARACTERS.imperial_swordsman};
  const octopus={...tree,character:CHARACTERS.water_lurker};
  const boss={...tree,footprint:{width:4,height:4}};
  assert(!candidates(map,soldier).size);
  assert(!candidates(map,octopus).size);
  assert(!candidates(map,boss).size);
});
test('Worker placement, private move preview and actual movement command agree',()=>{
  const deck=Array(20).fill('imperial_swordsman_card');
  let game=createOpeningGame({serverSeed:4451,decks:[deck,deck]});
  for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
  const map=game.battlefield.map, {map:authored}=fixture();
  for(const t of authored.tiles){
    const dst=T.tile(map,t.x,t.y);
    Object.assign(dst,t,{lavaDepth:0,snowDepth:0,materialLayers:[],coveredPassage:null,passageMouth:null});
  }
  map.objects=map.objects.filter(o=>o.x>7||o.y>5);
  const tree=withCanonicalEngines(game,({unitRuntime})=>unitRuntime.create({
    id:'tree',team:'P',characterId:'ancient_treant',x:1,y:2,map
  }));
  game.units.push(tree);
  beginCanonicalPlayerCardPhase(game);
  assert.equal(resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0).accepted,true);
  const preview=tacticalDebugProjection(game,0).units.find(u=>u.id===tree.id).reachableTiles;
  assert.deepEqual(preview.find(t=>t.x===4&&t.y===2),{x:4,y:2,cost:2,stride:true});
  assert(!preview.some(t=>t.x===3&&t.y===2));
  const move=resolveCanonicalPlayerCommand(game,{type:'MOVE_UNIT',unitId:tree.id,x:4,y:2},0);
  assert.equal(move.accepted,true);
  assert.deepEqual([tree.x,tree.y,tree.moved],[4,2,true]);
});

// Exercised by the isolated PvP preview before the production release.
