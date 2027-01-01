import test from 'node:test';
import assert from 'node:assert/strict';
import {UnitRenderer} from '../../js/unit-renderer.js';
import {UnitHudOverlay} from '../../js/unit-hud-overlay.js';
import {EnvironmentRenderer} from '../../js/environment-renderer.js';
import {CardDatabase} from '../../js/card-database.js';

// Canonical visible drain from PLAY_TARGET_CARD, target HP 300 -> 200.
const events=[{"type":"CARD_EFFECT","sequence":8,"cardId":"starfall_card","team":"P","x":5,"y":5},
{"type":"UNIT_ANIMATION","sequence":9,"state":"WALK","duration":180,"unitId":"caster","visualId":"church_templar_hero_default","characterId":null,"team":"P","facing":"N","x":5,"y":7,"z":-1,"kind":"STATE_DELTA","shieldSupportId":null,"shieldSupportFacing":null,"path":[{"x":5,"y":7,"z":0},
{"x":5,"y":7,"z":-1}]},
{"type":"UNIT_FLOAT_TEXT","sequence":10,"unitId":"caster","x":5,"y":7,"renderZ":-1,"kind":"DAMAGE","value":100,"afterDeath":false,"element":null,"skillId":null},
{"type":"UNIT_ANIMATION","sequence":11,"state":"HURT","duration":240,"unitId":"caster","visualId":"church_templar_hero_default","characterId":null,"team":"P","facing":"N","x":5,"y":7,"z":-1,"damage":100,"source":"STATE_DELTA"},
{"type":"UNIT_ANIMATION","sequence":12,"state":"WALK","duration":180,"unitId":"target","visualId":null,"characterId":null,"team":"E","facing":"S","x":5,"y":5,"z":-1,"kind":"STATE_DELTA","shieldSupportId":null,"shieldSupportFacing":null,"path":[{"x":5,"y":5,"z":0},
{"x":5,"y":5,"z":-1}]},
{"type":"UNIT_FLOAT_TEXT","sequence":13,"unitId":"target","x":5,"y":5,"renderZ":-1,"kind":"DAMAGE","value":100,"afterDeath":false,"element":null,"skillId":null},
{"type":"UNIT_ANIMATION","sequence":14,"state":"HURT","duration":240,"unitId":"target","visualId":null,"characterId":null,"team":"E","facing":"S","x":5,"y":5,"z":-1,"damage":100,"source":"STATE_DELTA"}];

test('actorless meteor gates visible state deltas and HUD on the actual environment impact',t=>{
 const snapshot=structuredClone(events);
 for(const [key,value] of Object.entries({CardDatabase,document:{createElement:()=>({style:{}})},
  BABYLON:{Vector3:class{static Project(){return{x:50,y:50,z:.5}}},Matrix:{Identity:()=>({})}}})){
  const old=globalThis[key];globalThis[key]=value;
  t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old;});
 }
 const bursts=[];
 EnvironmentRenderer.prototype.createCardEffectPulse.call({createMeteorStrike:event=>bursts.push({event,impacted:false})},events[0],{map:{tiles:[{x:5,y:5}]}});
 assert.equal(bursts.length,1);
 const units=Object.assign(Object.create(UnitRenderer.prototype),{cardImpactBursts:()=>bursts,
  activeAnimations:new Map(),animationQueues:new Map(),stopMotionPreview(){},debugDuration:e=>e.duration});
 const ids=new Set(['caster','target']);
 units.enqueueEvents(events,ids,ids);
 units.enqueueEvents(events,ids,ids);
 const rect=()=>({left:0,top:0,width:100,height:100});
 const hud=Object.assign(Object.create(UnitHudOverlay.prototype),{visualManager:{units},units:[...ids].map(id=>({id})),
  floats:[],showCardNotice(){},root:{isConnected:true,appendChild(){},getBoundingClientRect:rect},
  craterMarkers:new Map(),engine:{getRenderWidth:()=>100,getRenderHeight:()=>100},
  scene:{getTransformMatrix(){}},camera:{viewport:{toGlobal(){}}},canvas:{getBoundingClientRect:rect}});
 hud.presentEvents(events);hud.updateFrame();
 assert.equal(hud.floats.length,2);
 assert.ok(hud.floats.every(f=>f.node.hidden));
 for(const id of ids){
  assert.equal(units.animationQueues.get(id).length,2);
  // The ordinary terrain Z correction can finish while the meteor falls.
  assert.equal(units.startNext(id,0).event.state,'WALK');
  units.activeAnimations.delete(id);
  assert.equal(units.startNext(id,9000),null);
 }
 bursts[0].impacted=true;hud.updateFrame();
 assert.ok(hud.floats.every(f=>!f.node.hidden));
 for(const id of ids){
  assert.equal(units.startNext(id,9001).event.state,'HURT');
 }
 assert.deepEqual(events,snapshot);
 bursts[0].impacted=false;
 assert.equal(units.cardImpactPending(8),true);
 assert.equal(units.cardImpactPending(42),false);
 bursts.length=0;assert.equal(units.cardImpactPending(8),false);
 assert.equal(units.cardImpactLinks(events.slice(1)).size,0);
 assert.equal(units.cardImpactLinks([events[0],{...events[2],x:99},{...events[2],kind:'DOT'},
  {...events[2],actionSequence:2},{...events[1],state:'CAST'},events[3]]).size,0);
});
