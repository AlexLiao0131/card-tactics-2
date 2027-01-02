import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {UnitAnimationEngine as Anim} from '../../js/unit-animation-engine.js';
import {UnitRenderer} from '../../js/unit-renderer.js';
import {WaterRenderer} from '../../js/water-renderer.js';
const deck=Array(20).fill('imperial_swordsman_card');
const force=e=>e?.state==='WALK'&&['FORCED_MOVE','AIRBORNE_FORCE','FALL'].includes(e.kind)&&e.path?.length>1;
function setup(cardId){
 let g=createOpeningGame({serverSeed:4451,mapSize:'MEDIUM',decks:[deck,deck]});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);g.units=[];const map=g.battlefield.map;map.objects=[];
 const point={x:10,y:7},offset=cardId==='starfall_card'?3:1;
 for(const t of map.tiles)if(Math.abs(t.x-point.x)<=6&&Math.abs(t.y-point.y)<=5)
   Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:2,waterDepth:0,waterSurfaceZ:null,fogged:false});
 if(cardId==='whirlpool_card')for(const t of map.tiles)
   if(Math.abs(t.x-point.x)<=2&&Math.abs(t.y-point.y)<=2)
    Object.assign(t,{terrain:'WATER',dryTerrain:'PLAIN',waterDepth:2,waterSurfaceZ:4});
 withCanonicalEngines(g,e=>{
  const owner=e.unitRuntime.create({id:'observer',team:'P',characterId:'imperial_archer',x:point.x-3,y:point.y,map,cores:g.battlefield.cores});
  const victim=e.unitRuntime.create({id:'victim',team:'E',characterId:'imperial_swordsman',x:point.x+offset,y:point.y,map,cores:g.battlefield.cores});
  for(const x of [owner,victim])delete x._runtimeMap;
  victim.hp=1000;g.units.push(owner,victim);
 });
 g.cards[0].zones.hand.push(cardId);g.cards[0].crystals=10;return{g,point};
}
for(const cardId of ['tornado_card','starfall_card','whirlpool_card'])test('official card attaches actual force path to its own receipt: '+cardId,()=>{
 const {g,point}=setup(cardId);
 const before=projectCanonicalRendererSnapshot(g,1,1);
 const r=experimentalTacticalCore.reduce(g,{type:'PLAY_TARGET_CARD',cardId,x:point.x,y:point.y},{seat:0,revision:1});
 assert.equal(r.accepted,true);
 const events=g.lastPresentation.events,card=events.find(e=>e.type==='CARD_EFFECT'&&e.cardId===cardId);
 const motion=events.filter(e=>e.unitId==='victim'&&force(e));
 assert.equal(motion.length,1);assert.equal(motion[0].forceImpactSequence,card.sequence);
 const victim=g.units.find(u=>u.id==='victim');
 assert.deepEqual(motion[0].path.at(-1),{x:victim.x,y:victim.y,z:victim.z});
 assert.ok(!events.some(e=>e.unitId==='victim'&&e.kind==='STATE_DELTA'),'no inferred duplicate path');
 assert.equal(events.find(e=>e.unitId==='victim'&&e.type==='UNIT_FLOAT_TEXT'&&e.kind==='DAMAGE').forceImpactSequence,card.sequence);
 if(cardId==='whirlpool_card'){
   assert.equal(motion[0].path[0].x,motion[0].path.at(-1).x);
   assert.ok(motion[0].path[0].z>motion[0].path.at(-1).z,'real downward submersion');
 }
 for(const seat of [0,1]){
   const snap=projectCanonicalRendererSnapshot(g,seat,2),safe=snap.presentation.battleEvents;
   const seenCard=safe.find(e=>e.type==='CARD_EFFECT'&&e.cardId===cardId);
   for(const e of safe.filter(force)){
      assert.equal(e.forceImpactSequence,seenCard?.sequence,'no hidden card reference');
      if(seenCard)assert.equal(UnitRenderer.prototype.cardImpactLinks(safe).get(e),seenCard.sequence);
   }
 }
});
test('force linking scopes to the committed cast, not adjacent environmental warnings or previous attacks',()=>{
 Anim.clear();const a={id:'a',x:0,y:0,z:0,facing:'N'},b={id:'b',x:1,y:0,z:0,facing:'N'};
 const old=Anim.emitMove({...a,x:1},{from:a,kind:'FORCED_MOVE'}),checkpoint=Anim.forceImpactCheckpoint();
 const move=Anim.emitMove({...b,x:2},{from:b,kind:'FORCED_MOVE'});
 Anim.emitPresentation('MASS_FLOW_WARNING',{x:0,y:0});
 const impact=Anim.emitPresentation('CARD_EFFECT',{cardId:'starfall_card',x:3,y:3});
 assert.equal(Anim.bindForcedImpact(checkpoint,impact),1);
 assert.equal(old.forceImpactSequence,undefined);assert.equal(move.forceImpactSequence,impact.sequence);
 const events=Anim.drain();assert.equal(UnitRenderer.prototype.cardImpactLinks(events).get(move),impact.sequence);
 assert.equal(UnitRenderer.prototype.cardImpactLinks(events.filter(e=>e!==impact)).get(move),undefined);
});
test('same wave contact clock waits for an actual tsunami crest, including dry/full-map cells',()=>{
 const wave={token:'17',tsunami:true,fullMap:true,startedAt:0,duration:2,dx:1,dz:0,startAlong:0,endAlong:20,cellKeys:new Set(['5,0'])};
 const water={rogueWaves:[wave],waveTime:.2};
 const ready=(seq,origin)=>WaterRenderer.prototype.waveContactReady.call(water,seq,origin);
 const event={type:'UNIT_ANIMATION',state:'WALK',kind:'FORCED_MOVE',sequence:18,waveContactSequence:17,path:[{x:5,y:0,z:0},{x:6,y:0,z:0}],duration:400};
 const renderer={activeAnimations:new Map(),animationQueues:new Map([['victim',[event]]]),waveContactReady:ready,debugDuration:e=>e.duration};
 assert.equal(UnitRenderer.prototype.startNext.call(renderer,'victim',0),null);
 assert.equal(ready(17,{x:6,y:0}),true,'unknown cell not held');
 water.waveTime=1.1;
 assert.equal(UnitRenderer.prototype.startNext.call(renderer,'victim',1000).event.sequence,18);
});
test('new card IDs inherit explicit contact contract without a renderer card-specific branch',()=>{
 Anim.clear();const a={id:'new',x:1,y:0,z:0,facing:'N'},checkpoint=Anim.forceImpactCheckpoint();
 const motion=Anim.emitMove({...a,x:3},{from:a,kind:'FORCED_MOVE'}),card=Anim.emitPresentation('CARD_EFFECT',{cardId:'some_future_card'});
 Anim.bindForcedImpact(checkpoint,card);
 assert.equal(UnitRenderer.prototype.cardImpactLinks(Anim.drain()).get(motion),card.sequence);
});