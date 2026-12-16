import test from 'node:test';
import assert from 'node:assert/strict';
import {RosterRenderPilot} from '../../js/roster-render-pilot.js';
import {MODEL_ROUTES,selectMotion} from '../../js/roster-battle-routes.js';
const vector=()=>({x:0,y:0,z:0,copyFrom(x){Object.assign(this,{x:x.x,y:x.y,z:x.z});},setAll(x){this.x=this.y=this.z=x;}});
const clip=()=>({from:0,to:100,frame:null,start(){},pause(){},stop(){},goToFrame(x){this.frame=x;}});
const legacy=()=>({isVisible:true,visibility:1});
function fixture(id,verticalMode){
 const unit={id:'u',characterId:id,verticalMode},source=[legacy()],spec=MODEL_ROUTES[id],slot={position:vector(),rotation:vector(),scaling:vector(),enabled:false,setEnabled(x){this.enabled=x;}};
 const names=new Set([spec.idle,spec.fly,spec.hurt,spec.death,spec.swim,...Object.values(spec.skills??{})].filter(Boolean));
 const k={status:'loaded',groups:new Map([...names].map(n=>[n,clip()])),spec,slot,show:false,geometry:[legacy()],source,ground:0,scale:1};
 const entry={rosterPilot:k,root:{position:vector(),rotation:vector()},kind:id==='water_lurker'?'AQUATIC_MONSTER':'HUMANOID',height:1,baseScale:1};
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
test('unloaded/special rig, preview and death are not treated as missing committed combat clip',()=>{
 const warm=fixture('ancient_treant');warm.go('IDLE',0);
 warm.go('ATTACK',.1,{skillId:'unmapped',preview:true});assert.equal(warm.visible(),false);
 const dead=fixture('ancient_treant');dead.go('IDLE',0);dead.go('DEATH',.1);assert.equal(dead.visible(),false);
 const special=fixture('ancient_treant');special.go('IDLE',0);special.unit.heldObjectType='STONE';special.go('ATTACK',.4,{skillId:'unmapped'});assert.equal(special.visible(),false);
 const cold=fixture('ancient_treant');cold.go('HURT',.4);assert.equal(cold.visible(),false);
});
test('angel resolves the new authored airborne route; shoot then return to the same loaded body',()=>{
 const x=fixture('angel_archer_hero','FLYING');x.go('IDLE',0);assert.equal(x.k.clipName,'CT2_Aelesia_Airborne');
 x.go('ATTACK',.1,{skillId:'angel_bow_shot'});assert.equal(x.k.clipName,'Ranged_Bow_Release');assert.equal(x.visible(),true);
 x.go('IDLE',0);assert.equal(x.visible(),true);assert.equal(x.k.clipName,'CT2_Aelesia_Airborne');
 assert.equal(selectMotion(x.k.spec,x.unit,'WALK',{kind:'UNIT'}),'CT2_Aelesia_Airborne');
});
