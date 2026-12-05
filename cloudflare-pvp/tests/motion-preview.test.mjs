import test from 'node:test';
import assert from 'node:assert/strict';
import {UnitAnimationEngine as Anim} from '../../js/unit-animation-engine.js';
import {UnitRenderer,motionBeat,solveGripElbow,fitGripTranslation} from '../../js/unit-renderer.js';
import {readFileSync} from 'node:fs';
const a={id:'a',x:1,y:1,z:0,hp:100,alive:true,facing:'E',character:{weapons:{sword:{attackType:'SLASH',weaponKind:'SWORD',element:'NONE'}}}};
const b={id:'b',x:2,y:1,z:0,hp:100,alive:true,facing:'W'};
const make=()=>Object.assign(Object.create(UnitRenderer.prototype),{entries:new Map([['a',{lastUnit:a}],['b',{lastUnit:b}]]),activeAnimations:new Map(),animationQueues:new Map(),animationDebug:false});
test('skill preview describes real equipped weapon without emitting game events',()=>{
 Anim.clear();const before=JSON.stringify(a);
 const event=Anim.describeAction(a,b,{id:'swing',attackType:'INHERIT',element:'INHERIT',weapon:'sword',category:'ATTACK',hitCount:3});
 assert.equal(event.audio.attackType,'SLASH');assert.equal(event.audio.weaponKind,'SWORD');assert.equal(event.hitCount,3);assert.equal(event.duration,Anim.DEFAULTS.ATTACK.duration*3);
 assert.deepEqual(Anim.drain(),[]);assert.equal(JSON.stringify(a),before);
});
test('preview rate, repeat, stop and missing units',()=>{
 const r=make(),ev={unitId:'a',state:'ATTACK',duration:320};
 assert.equal(r.previewMotion([ev],{speed:.25}),true);assert.equal(r.startNext('a',0).duration,1280);
 assert.equal(r.previewMotion([ev],{speed:2}),true);assert.equal(r.startNext('a',5).duration,160);
 r.stopMotionPreview();assert.equal(r.activeAnimations.size,0);assert.equal(r.animationQueues.size,0);
 assert.equal(r.previewMotion([{...ev,unitId:'missing'}]),false);assert.equal(ev.preview,undefined);
});
test('preview is cancelled by a real action, cannot replace combat, and cannot become a real death',()=>{
 const r=make();assert.equal(r.previewMotion([{unitId:'a',state:'DEATH',duration:700}]),true);
 r.startNext('a',0);assert.equal(r.hasDeathPending('a'),false);
 r.enqueueEvents([{type:'UNIT_ANIMATION',unitId:'a',sequence:123,state:'HURT',duration:240}],new Set(['a']),new Set(['a']));
 assert.equal(r.activeAnimations.size,0);assert.equal(r.previewMotion([{unitId:'a',state:'ATTACK'}]),false);
 assert.equal(r.startNext('a',1).event.sequence,123);r.stopMotionPreview();assert.equal(r.activeAnimations.size,1);
});
test('preview death finishes and restores the existing visible actor without disposal',()=>{
 const r=make(),entry=r.entries.get('a');r.entries.delete('b');
 const pos={copyFrom(){}};entry.root={position:pos};entry.facingMarker={root:{position:pos}};
 let disposed=0,applied=[];
 for(const key of ['resetPose','applyFacing','setBillboardAsset','applyDrawnSword','applyColinShieldPose','updateAnimationBadge','syncShieldPassengers','refreshGroundMarker','updateFormMorphs'])r[key]=()=>{};
 r.positionFor=()=>pos;r.markerPositionFor=()=>pos;r.animationDefinition=()=>({});r.applyProcedural=(_e,_u,state)=>applied.push(state);r.disposeEntry=()=>disposed++;
 assert.equal(r.previewMotion([{unitId:'a',state:'DEATH',duration:100,x:1,y:1,z:0}]),true);
 r.updateFrame(0);r.updateFrame(101);assert.deepEqual(applied,['DEATH','IDLE']);assert.equal(disposed,0);assert.equal(entry.lastUnit.alive,true);assert.equal(entry.lastUnit.hp,100);
});
test('preview Ganfan uses the same dependency scheduler for both actors',()=>{
 const r=make();const events=[{unitId:'a',state:'ATTACK',duration:400},{unitId:'b',state:'ATTACK',duration:400,after:0,afterProgress:1},{unitId:'a',state:'PARRY',duration:300,after:1,afterProgress:.5},{unitId:'a',state:'ATTACK',duration:400,after:2,afterProgress:1}];
 assert.equal(r.previewMotion(events),true);assert.equal(r.startNext('b',0),null);assert.equal(r.startNext('a',0).event.state,'ATTACK');r.activeAnimations.delete('a');assert.equal(r.startNext('b',400).event.state,'ATTACK');assert.equal(r.startNext('a',599),null);assert.equal(r.startNext('a',600).event.state,'PARRY');r.activeAnimations.delete('a');assert.equal(r.startNext('a',900).event.state,'ATTACK');
});
test('multi-contact phases preserve actual strike count and stop early',()=>{
 const e={hitCount:4,performedContacts:2};assert.deepEqual(motionBeat(e,.125),{index:0,phase:.5,finished:false});assert.deepEqual(motionBeat(e,.375),{index:1,phase:.5,finished:false});assert.equal(motionBeat(e,.625).finished,true);
});
test('two link IK preserves both arm lengths and reaches reachable socket',()=>{
 const p=solveGripElbow([0,0,0],[.4,-.3,0],.32,.29,[0,0,1]);
 const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));assert.ok(Math.abs(dist([0,0,0],p.elbow)-.32)<1e-6);assert.ok(Math.abs(dist(p.elbow,p.hand)-.29)<1e-6);assert.ok(dist(p.hand,[.4,-.3,0])<1e-6);
});
test('both sword sockets translate together into reachable arm spheres',()=>{
 const first=[.8,.15,0],second=[.65,.15,0],r=[.23,0,0],l=[-.23,0,0];const shift=fitGripTranslation(first,second,r,l,.65,.65);
 const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));const p=first.map((v,i)=>v+shift[i]),q=second.map((v,i)=>v+shift[i]);assert.ok(dist(p,r)<.650001);assert.ok(dist(q,l)<.650001);assert.ok(Math.abs(dist(p,q)-dist(first,second))<1e-8);
});
test('existing BattleTest panel exposes preview selection, slow motion and quick replay without a new renderer',()=>{
 const src=readFileSync(new URL('../../js/battletest-lab.js',import.meta.url),'utf8');for(const id of ['labMotion','labMotionTarget','labMotionSpeed','labMotionFacing','labMotionPlay','labMotionStop','labMotionReplay'])assert.match(src,new RegExp('id=[\\"\\\']'+id+'[\\"\\\']|id=\\\''+id+'\\\''));assert.doesNotMatch(src,/new BABYLON\.Engine|new BabylonRenderer/);
});
