import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';
import {fixture} from './water-lurker-render-fixture.mjs';
import {NeutralActorEngine} from '../../js/neutral-actor-engine.js';

const cell=(x,y,depth=0)=>({x,y,elevation:0,terrain:depth>0?'WATER':'HIGH_GROUND',waterDepth:depth});
function pool(){
 const map={id:'thaw-shore',width:4,height:2,objects:[],tiles:Array.from({length:8},(_,i)=>cell(i%4,i>>2,(i%4<2)?2:0))};
 const oct=UnitRuntimeEngine.create({id:'oct',team:'N',characterId:'water_lurker',x:0,y:0,map});
 return {map,oct};
}
test('melted shore snow is real water but too shallow to carry the entire aquatic footprint',()=>{
 const {map,oct}=pool();
 const shore=map.tiles.filter(t=>t.x===2);
 for(const t of shore){t.snowDepth=.5;t.snowWaterEquivalent=.10;}
 // Use the same snow-water release and water storage as the weather tick,
 // but immediately inspect shore contact before the next drainage cycle.
 for(const t of shore){
  const melt=ClimateEngine.meltSnow(t,t.snowDepth);
  assert.equal(t.snowDepth,0);
  HydrologyEngine.addWater(t,melt.water,[]);
 }
 const min=VerticalMobilityEngine.bodyHeight(oct);
 assert.ok(shore.every(t=>HydrologyEngine.liquidDepth(t)>0&&HydrologyEngine.liquidDepth(t)<min));
 assert.equal(TacticalEngine.canOccupyFootprint(map,[oct],oct,1,0,{ignoreElevation:true}),false);
 assert.deepEqual(TacticalEngine.pathTo(map,[oct],oct,1,0),[]);
 for(const t of shore){t.waterDepth=min;t.iceThickness=0;}
 assert.equal(TacticalEngine.canOccupyFootprint(map,[oct],oct,1,0,{ignoreElevation:true}),true);
 shore[0].iceThickness=min;
 assert.equal(TacticalEngine.canOccupyFootprint(map,[oct],oct,1,0,{ignoreElevation:true}),false);
});
test('a stranded aquatic model rests on its existing tile without water rings or foam',()=>{
 const {monster,map,sync,tick,entry}=fixture();
 sync();tick(1000);
 assert.ok(entry().arms.every(a=>a.ring.enabled&&a.spray.enabled));
 monster.aquaticStranded=true;monster.verticalMode='GROUND';monster.renderZ=1;
 for(const t of map.tiles)t.waterSurfaceZ=null;
 const root=entry().root;
 sync();tick(1300);
 assert.equal(entry().root,root);
 assert.ok(entry().arms.every(a=>!a.ring.enabled&&!a.spray.enabled));
 assert.equal(root.position.y,.8);
 monster.aquaticStranded=false;monster.verticalMode='SWIMMING';
 for(const t of map.tiles)t.waterSurfaceZ=3;
 sync();tick(1400);
 assert.equal(entry().root,root);assert.ok(Math.abs(root.position.y-2.4)<1e-9);
 assert.ok(entry().arms.every(a=>a.ring.enabled&&a.spray.enabled));
});


test('one receding corner publishes stranded in both seats without shifting coordinates, even when the anchor still has water',()=>{
 const deck=Array(20).fill('imperial_swordsman_card');
 let game=createOpeningGame({decks:[deck,deck],serverSeed:42});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 const {map,oct}=pool();
 game.battlefield.map=map;
 game.units=[oct];
 // Use the shared worker snapshot, not an alternate renderer state.
 const views=()=>[0,1].map(seat=>projectCanonicalRendererSnapshot(game,seat).units.find(u=>u.id===oct.id));
 assert.ok(views().every(u=>u.verticalMode==='SWIMMING'&&!u.aquaticStranded));
 const corner=TacticalEngine.tile(map,1,1);corner.waterDepth=0;
 assert.ok(views().every(u=>u.x===0&&u.y===0&&u.verticalMode==='GROUND'&&u.aquaticStranded));
 assert.equal(NeutralActorEngine.chooseAquaticStance({map,units:[oct],unit:oct}),null);
 corner.waterDepth=VerticalMobilityEngine.bodyHeight(oct);
 assert.ok(views().every(u=>u.x===0&&u.y===0&&u.verticalMode==='SWIMMING'&&!u.aquaticStranded));
});

test('the same liquid-depth predicate rejects spawn over a frozen solid corner',()=>{
 const {map,oct}=pool();
 const target=TacticalEngine.tile(map,1,1);
 const monster=MonsterDatabase.get('water_lurker');
 const spots=()=>EncounterEngine.spawnInitial(EncounterEngine.create([{id:'thaw',monsterId:monster.id,spawn:monster.spawnRule}],{naturalEcology:false}),{map,units:[]});
 assert.ok(spots().some(t=>t.x===oct.x&&t.y===oct.y));
 target.iceThickness=target.waterDepth;
 assert.deepEqual(spots(),[]);
});
