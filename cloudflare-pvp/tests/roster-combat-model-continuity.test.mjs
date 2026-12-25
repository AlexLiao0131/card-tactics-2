import test from 'node:test';
import assert from 'node:assert/strict';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
import {GROUND_GAIT,MODEL_ROUTES,selectMotion} from '../../js/roster-battle-routes.js';
const vector=()=>({x:0,y:0,z:0,copyFrom(x){Object.assign(this,{x:x.x,y:x.y,z:x.z});},set(x,y,z){Object.assign(this,{x,y,z});},setAll(x){this.x=this.y=this.z=x;}});
const clip=()=>({from:0,to:100,frame:null,start(){},pause(){},stop(){},goToFrame(x){this.frame=x;}});
const legacy=()=>({isVisible:true,visibility:1});
function fixture(id,verticalMode){
 const unit={id:'u',characterId:id,verticalMode},source=[legacy()],spec=MODEL_ROUTES[id],slot={position:vector(),rotation:vector(),scaling:vector(),enabled:false,setEnabled(x){this.enabled=x;}};
 const names=new Set([spec.idle,spec.fly,spec.hurt,spec.block,spec.parry,spec.death,spec.swim,spec.walk,GROUND_GAIT[id]?.walk,GROUND_GAIT[id]?.ready,...Object.values(spec.skills??{})].filter(Boolean));
 const k={status:'loaded',gait:GROUND_GAIT[id],groups:new Map([...names].map(n=>[n,clip()])),spec,slot,show:false,geometry:[legacy()],source,ground:0,scale:1};
 const entry={rosterPilot:k,root:{position:vector(),rotation:vector(),scaling:{x:1,y:1,z:1}},facingMarker:{root:{position:vector()}},kind:id==='water_lurker'?'AQUATIC_MONSTER':'HUMANOID',height:1,baseScale:1};
 const pilot=Object.create(RosterRenderPilot.prototype);
 pilot.finishDeployRead=()=>{};
 pilot.bowReleaseRoute=()=>null;
 let sequence=0;
 const go=(state,progress,options={})=>{
  const ev={type:'UNIT_ANIMATION',state,unitId:unit.id,sequence:++sequence,...options};
  pilot.tick(entry,unit,state,progress,ev,state==='IDLE'?null:ev,150+sequence*75);
 };
 return {entry,unit,k,go,visible:()=>k.show&&slot.enabled&&!source[0].isVisible};
}
test('warm imported bodies remain the same through missing committed attack and hurt across three rigs',()=>{
 for(const [id,verticalMode] of [['ancient_treant',null],['water_lurker','SWIMMING'],['cat_thief_hero',null]]){
  const x=fixture(id,verticalMode);x.go('IDLE',.26);assert.equal(x.visible(),true,id);
  const old=x.k.active,phase=x.k.lastPhase;
  x.go('ATTACK',.4,{skillId:'unmapped-skill'});assert.equal(x.visible(),true,id);assert.equal(x.k.active,old,id);assert.equal(x.k.lastPhase,phase,id);
  x.go('HURT',.3);assert.equal(x.visible(),true,id);assert.equal(x.k.active,old,id);
  x.go('IDLE',.15);assert.equal(x.visible(),true,id);
 }
});
test('mapped attack uses authored animation normally; late mapped event does not replace warm body',()=>{
 const x=fixture('ancient_treant');x.go('IDLE',0);
 x.go('ATTACK',.1,{skillId:'treant_smash'});assert.equal(x.k.clipName,'attack');assert.equal(x.visible(),true);
 x.go('IDLE',.2);x.go('ATTACK',.4,{skillId:'treant_smash'});assert.equal(x.k.clipName,'idle');assert.equal(x.visible(),true);
});
test('unloaded/special rig, and preview are not treated as missing committed combat clip',()=>{
 const warm=fixture('ancient_treant');warm.go('IDLE',0);
 warm.go('ATTACK',.1,{skillId:'unmapped',preview:true});assert.equal(warm.visible(),false);
 const special=fixture('ancient_treant');special.go('IDLE',0);special.unit.heldObjectType='STONE';special.go('ATTACK',.4,{skillId:'unmapped'});assert.equal(special.visible(),false);
 const cold=fixture('ancient_treant');cold.go('HURT',.4);assert.equal(cold.visible(),false);
});
test('angel resolves the new authored airborne route; shoot then return to the same loaded body',()=>{
 const x=fixture('angel_archer_hero','FLYING');x.go('IDLE',0);assert.equal(x.k.clipName,'CT2_Aelesia_Airborne');
 x.go('ATTACK',.1,{skillId:'angel_bow_shot'});assert.equal(x.k.clipName,'Ranged_Bow_Release');assert.equal(x.visible(),true);
 x.go('IDLE',0);assert.equal(x.visible(),true);assert.equal(x.k.clipName,'CT2_Aelesia_Airborne');
 assert.equal(selectMotion(x.k.spec,x.unit,'WALK',{kind:'UNIT'}),'CT2_Aelesia_Airborne');
});

test('ordinary state delta uses existing terrestrial gait; forced paths keep vertical-mode pose and root travel, even late',()=>{
 const tree=fixture('ancient_treant');tree.go('WALK',.63,{kind:'STATE_DELTA'});
 assert.equal(tree.k.clipName,'move');assert.equal(tree.visible(),true);
 for(const [id,mode] of [['ancient_treant',null],['water_lurker','SWIMMING'],['angel_archer_hero','FLYING']]){
  const x=fixture(id,mode);x.go('IDLE',.14);
  const neutral=x.k.clipName;
  for(const kind of ['TELEPORT','FORCED_MOVE']){
   x.entry.root.position.x=4.5;x.entry.root.position.z=8;
   x.go('WALK',.60,{kind,path:[{x:1,y:1},{x:2,y:4}]});
   assert.equal(x.visible(),true,id);assert.equal(x.k.clipName,neutral,id);
   assert.equal(x.k.slot.position.x,4.5);assert.equal(x.k.slot.position.z,8);
  }
 }
});
test('authoritative death uses authored clip at any phase, or preserves body with renderer fall/sink',()=>{
 const imp=fixture('demon_imp');imp.go('DEATH',.55);
 assert.equal(imp.k.clipName,'Die');assert.ok(Math.abs(imp.k.active.frame-55)<1e-9);assert.equal(imp.visible(),true);
 for(const [id,mode] of [['ancient_treant',null],['water_lurker','SWIMMING'],['angel_archer_hero','FLYING']]){
  const x=fixture(id,mode);x.go('IDLE',0);const neutral=x.k.clipName;
  x.entry.root.position.y=-.73;x.entry.root.rotation.z=1.3;x.entry.root.scaling={x:.4,y:.27,z:.4};
  x.go('DEATH',.70);
  assert.equal(x.visible(),true,id);assert.equal(x.k.clipName,neutral,id);
  assert.equal(x.k.slot.position.y,-.73);assert.equal(x.k.slot.rotation.z,1.3);assert.equal(x.k.slot.scaling.y,.27);
 }
});
test('committed defenses preserve the visible pose and root feedback; preview and special poses remain guarded',()=>{
 const x=fixture('ancient_treant');x.go('IDLE',.27);const neutral=x.k.active;
 for(const state of ['DODGE','PARRY','BLOCK']){
  x.entry.root.rotation.z=.2;x.go(state,.48);assert.equal(x.visible(),true,state);
  assert.equal(x.k.active,neutral,state);assert.equal(x.k.lastPhase,.27);assert.equal(x.k.slot.rotation.z,.2);
 }
 for(const field of ['shieldRidingOn','shieldPassengerId','heldObjectType','aquaticStranded']){
  const y=fixture('water_lurker','SWIMMING');y.go('IDLE',.1);y.unit[field]=true;
  y.go('WALK',.55,{kind:'FORCED_MOVE'});assert.equal(y.visible(),false,field);
 }
 const boat=fixture('ancient_treant');boat.go('IDLE',.1);
 boat.go('WALK',.55,{kind:'SHIELD_BOAT'});assert.equal(boat.visible(),false);
 x.go('DEATH',.7,{preview:true});assert.equal(x.visible(),false);
});

test('Viola uses her own authored fall; a missing clip still uses the renderer fall',()=>{
 const x=fixture('viola');
 assert.equal(x.k.spec.death,'combat_defeat_01');
 const pilot=Object.create(RosterRenderPilot.prototype);
 assert.equal(pilot.usesAuthoredDeath(x.entry,x.unit,{}),true);
 x.k.groups.delete(x.k.spec.death);
 assert.equal(pilot.usesAuthoredDeath(x.entry,x.unit,{}),false);
});

test('mounted church guard never swaps back to foot model on attack, support, hurt, or procedural defeat',()=>{
 const x=fixture('church_heavy_knight','GROUND');x.go('IDLE',0);assert.equal(x.visible(),true);
 x.go('WALK',.15,{kind:'UNIT'});assert.equal(x.k.clipName,'Gallop');assert.equal(x.visible(),true);
 x.go('ATTACK',.10,{skillId:'church_heavy_slash'});assert.equal(x.k.clipName,'MountedGreatsword');assert.equal(x.visible(),true);
 x.go('BLOCK',.10);assert.equal(x.k.clipName,'MountedGuard');assert.equal(x.visible(),true);
 x.go('HURT',.15);assert.equal(x.visible(),true);
 x.go('DEATH',.30);assert.equal(x.visible(),true);
});
