import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const card={type:'CHARACTER',characterId:'cat_thief_hero'};
async function setup(id,enabled,{bindProbe=false}={}){
 globalThis.location={pathname:'/card-tactics-2/index.html',search:enabled?'?deployWarm=1':'?deployWarm=0'};
 globalThis.document={createElement:()=>({}),head:{append(el){queueMicrotask(el.onload);}}};
 const req=[];let disposed=0,refreshed=0,measured=0;
 const box={getTotalVertices:()=>12,isEnabled:()=>true,computeWorldMatrix(){},isVisible:true,name:'body'};
 if(bindProbe)box.refreshBoundingInfo=(s,m)=>{assert.equal(s,false);assert.equal(m,false);refreshed++;};
 const asset={instantiateModelsToScene(rename){return {rootNodes:[{}],animationGroups:['Idle_Loop','Walk_Loop','CT2_Mila_DualDagger_CrossCut','KnifeThrustAndDrop','SmokeRelease','KnifeRelease'].map(name=>({name:rename(name),stop(){}})),dispose(){}};},dispose(){disposed++;}};
 globalThis.BABYLON={TransformNode:class{
  constructor(){this.scaling={setAll(){}}}
  getChildMeshes(){return [box]}
  setEnabled(){}
  dispose(){}
 },Mesh:{MinMax:()=>({min:{y:0},max:{y:++measured===1||!bindProbe?1.7:2.1}})},SceneLoader:{LoadAssetContainerAsync(_base,name){
  return new Promise((resolve,reject)=>req.push({name,resolve:()=>resolve(asset),reject}));
 }}};
 const {RosterRenderPilot}=await import('../../js/roster-render-pilot.js?warm-test='+id);
 const entries=new Map(),pilot=new RosterRenderPilot({entries,scene:{onDisposeObservable:{add(){}}}});
 function commit(uid='mila'){
  const unit={id:uid,characterId:card.characterId},entry={height:1.7,meshes:[box],lastUnit:unit};
  entries.set(unit.id,entry);pilot.create(entry,unit);return entry;
 }
 return {pilot,req,commit,disposed:()=>disposed,refreshed:()=>refreshed,measured:()=>measured};
}
test('preview or disabled URL does not speculate; deployment still loads',async()=>{
 const x=await setup('disabled',false);
 assert.equal(x.pilot.warmConfirmedCard(card),false);
 assert.equal(x.req.length,0);x.commit();await wait(0);
 assert.equal(x.req.length,1);
 x.req[0].resolve();await wait(0);
});
test('a confirmed card and its field deployment share one model request',async()=>{
 const x=await setup('join',true);
 assert.equal(x.pilot.warmConfirmedCard({type:'SPELL',characterId:'cat_thief_hero'}),false);
 assert.equal(x.pilot.warmConfirmedCard(card),true);
 assert.equal(x.pilot.warmConfirmedCard(card),false);
 await wait(0);
 assert.equal(x.req.length,1);
 const e=x.commit();
 assert.equal(x.pilot.warming,null);
 x.req[0].resolve();await wait(0);
 assert.equal(e.rosterPilot.status,'loaded');
 assert.equal(x.req.length,1);
});
test('cancel frees the unused model without starting another request',async()=>{
 const x=await setup('cancel',true);
 assert.equal(x.pilot.warmConfirmedCard(card),true);
 await wait(0);x.pilot.cancelConfirmedCard();x.req[0].resolve();await wait(0);
 assert.equal(x.pilot.warming,null);
 assert.equal(x.pilot.cache.has(card.characterId),false);
 assert.equal(x.disposed(),1);
 assert.equal(x.req.length,1);
});
test('a failed speculative request does not poison actual deployment',async()=>{
 const x=await setup('failed',true);
 assert.equal(x.pilot.warmConfirmedCard(card),true);
 await wait(0);
 const error=Error('speculative 404');error.innerError={request:{status:404}};x.req[0].reject(error);
 await wait(0);
 const e=x.commit();await wait(0);
 assert.equal(x.req.length,2);
 x.req[1].resolve();await wait(0);
 assert.equal(e.rosterPilot.status,'loaded');
});

test('an eligible loading unit hides the old body through retry and restores it only on terminal failure',async()=>{
 const x=await setup('loading-cue-status',true),e=x.commit();
 assert.equal(e.deployModelPending,true);
 assert.equal(e.meshes[0].isVisible,false);
 await wait(0);
 const temporary=Error('network failure');temporary.innerError={request:{status:503}};
 x.req[0].reject(temporary);await wait(0);
 assert.equal(e.rosterPilot.status,'retry_wait');
 assert.equal(e.deployModelPending,true);
 assert.equal(e.meshes[0].isVisible,false);
 await wait(550);
 assert.equal(x.req.length,2);
 const terminal=Error('missing GLB');terminal.innerError={request:{status:404}};
 x.req[1].reject(terminal);await wait(0);
 assert.equal(e.rosterPilot.status,'fallback');
 assert.equal(e.deployModelPending,false);
 assert.equal(e.meshes[0].isVisible,true);
});

test('ordinary model clones reuse the first unskinned bind-space extent, not an animated bounding box',async()=>{
 const x=await setup('bind-space-extent',true,{bindProbe:true});
 const first=x.commit('mila-1');await wait(0);x.req[0].resolve();await wait(0);
 const second=x.commit('mila-2');await wait(0);
 assert.equal(first.rosterPilot.status,'loaded');assert.equal(second.rosterPilot.status,'loaded');
 assert.equal(x.req.length,1);assert.equal(x.refreshed(),1);assert.equal(x.measured(),1);
 assert.equal(first.rosterPilot.scale,1);assert.equal(second.rosterPilot.scale,1);
 assert.equal(first.rosterPilot.ground,second.rosterPilot.ground);
});
