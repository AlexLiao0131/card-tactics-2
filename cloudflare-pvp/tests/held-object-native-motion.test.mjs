import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {MODEL_ROUTES,heldObjectMotion,selectMotion} from '../../js/roster-battle-routes.js';
import {ArrowProjectileVfx} from '../../js/arrow-projectile-vfx.js';
const actors=['lava_stone_giant','ancient_treant'];
const dir=new URL('../../assets/actors/pilot/',import.meta.url);
for(const id of actors)test(id+' carry and consumptive attack select exact native hand socket',()=>{
 const spec=MODEL_ROUTES[id],h=spec.heldObject,unit={id:'u',characterId:id,heldObjectType:'BOULDER'};
 assert.equal(selectMotion(spec,unit,'IDLE'),h.idle);
 assert.equal(selectMotion(spec,unit,'WALK',{kind:'UNIT'}),h.walk);
 for(const [skillId,name] of Object.entries(h.skills)){
  const event={type:'UNIT_ANIMATION',state:'ATTACK',sequence:1,unitId:'u',skillId,presentationObject:{id:'actual-rock',type:'BOULDER',impact:skillId.endsWith('smash')?'SMASH':'THROW'}};
  const consumed={...unit,heldObjectType:null};
  assert.equal(selectMotion(spec,consumed,'ATTACK',event),name);
  assert.equal(selectMotion(spec,consumed,'ATTACK',{...event,presentationObject:null}),null);
  assert.equal(selectMotion(spec,consumed,'ATTACK',{...event,preview:true}),null);
  assert.equal(selectMotion(spec,{...unit,shieldRidingOn:'s'},'ATTACK',event),null);
 }
 for(const file of readdirSync(dir).filter(f=>f===id+'.glb'||f.startsWith(id+'-')&&f.endsWith('.glb'))){
  const b=readFileSync(new URL(file,dir)),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  for(const clip of [h.idle,h.walk,...Object.values(h.skills)]){
   const a=j.animations.find(x=>x.name===clip);assert.ok(a,file+' '+clip);
   assert.ok(a.channels.some(c=>j.nodes[c.target.node].name===h.socket&&c.target.path==='rotation'));
  }
 }
});
class Vec{
 constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
 add(v){return new Vec(this.x+v.x,this.y+v.y,this.z+v.z);}
 scale(s){return new Vec(this.x*s,this.y*s,this.z*s);}
 copyFrom(v){this.x=v.x;this.y=v.y;this.z=v.z;}
 static Distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);}
 static Lerp(a,b,p){return a.scale(1-p).add(b.scale(p));}
}
class Node{constructor(){this.position=new Vec();this.scaling={set(){}};this.rotation={set(){}};this.enabled=false;}setEnabled(v){this.enabled=v;}dispose(){this.disposed=true;}}
globalThis.BABYLON={Vector3:Vec,TransformNode:Node,MeshBuilder:{CreateSphere(){return new Node()}}};
function flightFixture(){
 const model={status:'loaded',spec:MODEL_ROUTES.lava_stone_giant,groups:new Set(['CT2_Giant_RockThrow'])},entry={rosterPilot:model},units={entries:new Map([['g',entry]]),activeAnimations:new Map(),animationQueues:new Map()};
 const v=Object.create(ArrowProjectileVfx.prototype);Object.assign(v,{units,scene:{},active:[],seen:new Set(),mapId:null,lastRound:null,materials:{}});v.material=()=>({});v.mesh=(r,m)=>m;
 const snapshot={map:{id:'m',tiles:[]},round:1,units:[{id:'g',x:1,y:1,footprint:{width:2,height:2}},{id:'t',x:3,y:1}]};
 const e={type:'UNIT_ANIMATION',state:'ATTACK',sequence:2,unitId:'g',skillId:'lava_giant_rock',presentationObject:{id:'r',type:'BOULDER',impact:'THROW'},presentationContactProgress:.9};
 const object={type:'OBJECT_THROW',sequence:1,unitId:'g',objectId:'r',objectType:'BOULDER',x:1,y:1,targetX:3,targetY:1,actionSequence:e.sequence,skillId:e.skillId,presentationContactProgress:e.presentationContactProgress};
 units.animationQueues.set('g',[e]);v.sync(snapshot,[object]);return {v,units,model,e};
}
test('linked boulder waits for exact consumed object receipt, single projectile at hand and contact',()=>{
 const {v,units,model,e}=flightFixture(),flight=v.active[0],start=performance.now();
 assert.equal(v.active.length,1);assert.equal(flight.root.enabled,false);assert.equal(flight.release.kind,'heldObject');
 units.activeAnimations.set('g',{event:e,startedAt:start,duration:1000});units.animationQueues.clear();
 v.updateFrame(start+490);assert.equal(flight.root.enabled,false);
 model.heldObjectReleaseSample={sequence:e.sequence,objectId:'different',point:new Vec(9,9,9)};
 v.updateFrame(start+495);assert.equal(flight.root.enabled,false);
 const point=new Vec(3,2,1);model.heldObjectReleaseSample={sequence:e.sequence,objectId:'r',point};
 v.updateFrame(start+500);assert.equal(flight.root.enabled,true);assert.deepEqual(flight.from,point);
 assert.ok(Math.abs(flight.duration-400)<1e-6);assert.equal(v.active.length,1);
 v.updateFrame(start+901);assert.equal(v.active.length,0);
});
test('hidden linked boulder is discarded instead of appearing late',()=>{
 const {v,units}=flightFixture(),flight=v.active[0];units.entries.clear();units.animationQueues.clear();
 v.updateFrame(performance.now());assert.equal(v.active.length,0);assert.equal(flight.root.disposed,true);
});
