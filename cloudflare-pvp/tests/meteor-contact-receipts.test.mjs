import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {projectCanonicalRendererSnapshot} from '../src/pvp-headless-presentation.mjs';

function game(seed){const deck=Array(20).fill('imperial_swordsman_card');let g=createOpeningGame({decks:[deck,deck],serverSeed:seed});for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;beginCanonicalPlayerCardPhase(g);for(const t of g.battlefield.map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null});g.battlefield.map.objects=[];g.units.length=0;return g;}
function spawn(g,id,characterId,team,x,y){return withCanonicalEngines(g,e=>{const u=e.unitRuntime.create({id,characterId,team,x,y,map:g.battlefield.map});u.facing=team==='P'?'N':'S';delete u._runtimeMap;g.units.push(u);return u;});}import test from 'node:test';
import {UnitRenderer} from '../../js/unit-renderer.js';
import {CardDatabase} from '../../js/card-database.js';
const links=events=>UnitRenderer.prototype.cardImpactLinks(events);
const play=(g,i)=>{
 g.cards[0].zones.hand.push('starfall_card');
 assert.ok(experimentalTacticalCore.reduce(g,{type:'PLAY_TARGET_CARD',cardId:'starfall_card',x:5,y:5},{seat:0,revision:i}).accepted);
 return [0,1].map(seat=>projectCanonicalRendererSnapshot(g,seat,i+1).presentation.battleEvents);
};
test('meteor pre-card death, outer airborne path and landing, visible seats and consecutive receipts',()=>{
 const g=game(20261103);
 spawn(g,'caster','church_templar_hero','P',5,7);
 spawn(g,'target','imperial_heavy_guard','E',5,5).hp=20;
 const outer=spawn(g,'outer','imperial_swordsman','E',8,5),hp=outer.hp;
 // Fixture budget only: keep the same phase open for a second canonical command.
 g.cards[0].crystals=20;
 const first=play(g,1);
 assert.equal(outer.hp,hp-35);assert.equal(outer.x,10);
 const second=play(g,2);
 for(const seat of [0,1]){
  const batch=[...first[seat],...second[seat]],original=structuredClone(batch);
  const [a,b]=batch.filter(e=>e.type==='CARD_EFFECT');
  assert.ok(a&&b);
  const map=links(batch);
  const death=batch.find(e=>e.state==='DEATH'),fatal=batch.find(e=>e.afterDeath);
  assert.ok(fatal.sequence<death.sequence&&death.sequence<a.sequence);
  assert.equal(map.get(fatal),a.sequence);assert.equal(map.get(death),a.sequence);
  const wave=batch.filter(e=>e.unitId==='outer');
  assert.equal(wave.length,2);assert.equal(wave[0].path[0].x,8);assert.equal(wave[0].kind,"AIRBORNE_FORCE");assert.equal(wave[1].kind,"DAMAGE");assert.ok(!wave.some(e=>e.state==="HURT"),"one passive force envelope, no duplicate reaction");
  for(const e of wave)assert.equal(map.get(e),a.sequence);
  for(const e of batch.filter(e=>e.unitId==='caster'&&(e.kind==='DAMAGE'||e.state==='HURT')))
   assert.equal(map.get(e),e.sequence<b.sequence?a.sequence:b.sequence);
  assert.deepEqual(batch,original);
  const hit=second[seat].find(e=>e.state==='HURT'),text=second[seat].find(e=>e.kind==='DAMAGE');
  const extra=[{...text,sequence:hit.sequence+1},{...hit,sequence:hit.sequence+2}];
  assert.equal(links([b,text,hit,...extra]).size,2);
  assert.equal(links([b,{type:'OTHER_EFFECT'},text,hit]).size,0);
  for(const pair of [[{...text,actionSequence:a.sequence},hit],[text,{...hit,afterSequence:a.sequence}],
   [hit,text],[{...text,value:12},{...hit,damage:12}],[text,{...hit,source:'OTHER'}],[text]])
   assert.equal(links([b,...pair]).size,0);
 }
});
test('hidden enemy receives no meteor contact, impact gate fails open',()=>{
 const g=game(20261103);
 spawn(g,'caster','church_templar_hero','P',5,7);
 spawn(g,'far','imperial_swordsman','E',g.battlefield.map.width-2,g.battlefield.map.height-2);
 g.cards[0].crystals=10;
 const [own,other]=play(g,1);
 assert.ok(own.some(e=>e.type==='CARD_EFFECT'));
 assert.ok(!other.some(e=>e.type==='CARD_EFFECT'));assert.equal(links(other).size,0);
 assert.equal(UnitRenderer.prototype.cardImpactPending(own.find(e=>e.type==='CARD_EFFECT').sequence),false);
});
