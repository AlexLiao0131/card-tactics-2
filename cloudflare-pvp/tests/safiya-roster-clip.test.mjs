import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_ROUTES,sampleMotionPhase,selectMotion } from '../../js/roster-battle-routes.js';
import '../../js/unit-animation-engine.js';

const unit={id:'safiya',character:{id:'safiya',visualId:'safiya_default'},facing:'E'};
const target={id:'enemy',x:1,y:0};
const skill={id:'safiya_sword_dance',animationState:'ATTACK',danceSequence:true};
const spec=MODEL_ROUTES.safiya;
const expectedName='CT2_Safiya_SwordDance_ThreeBeat';

test('the three actual Sword Dance attack receipts sample separate beats',()=>{
 const windows=[[0,.193,.35],[.35,.512,.725],[.725,.928,1]];
 for(let beat=1;beat<=3;beat++){
  const event=globalThis.UnitAnimationEngine.emitAction(unit,target,skill,{hitCount:1,danceStep:beat});
  assert.equal(event.motion,'DANCE_CUT');
  assert.equal(selectMotion(spec,unit,event.state,event),expectedName);
  assert.deepEqual([0,.5,1].map(p=>sampleMotionPhase(spec,event.state,event,p)),windows[beat-1]);
 }
});
test('normal sword slash does not play three attacks and a real flourish is bound separately',()=>{
 const swing=globalThis.UnitAnimationEngine.emitAction(unit,target,{id:'safiya_sword_attack'});
 assert.equal(selectMotion(spec,unit,swing.state,swing),expectedName);
 assert.equal(sampleMotionPhase(spec,swing.state,swing,1),.35);
 for(const danceStep of [undefined,0,4,'2']){
  const invalid=globalThis.UnitAnimationEngine.emitAction(unit,target,skill,{danceStep});
  assert.equal(selectMotion(spec,unit,invalid.state,invalid),null);
 }
 const spell=globalThis.UnitAnimationEngine.emitAction(unit,target,{id:'safiya_enchantment_dance',category:'MAGIC'});
 assert.equal(selectMotion(spec,unit,spell.state,spell),'VeilFlourish');
});

test('Sword Dance reposition uses authored walking; unrelated forced moves still fall back',()=>{
 const walk=globalThis.UnitAnimationEngine.emitMove(unit,{kind:'DANCE_STEP',
  from:{x:0,y:0,z:0},path:[{x:0,y:1,z:0}]});
 assert.equal(walk.state,'WALK');
 assert.equal(selectMotion(spec,unit,walk.state,walk),'Walk_Loop');
 assert.equal(selectMotion(spec,unit,walk.state,{...walk,kind:'FORCED_MOVE'}),null);
 assert.equal(selectMotion(MODEL_ROUTES.avreshi,unit,walk.state,walk),null);
});
