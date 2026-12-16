import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,Vec} from './water-lurker-render-fixture.mjs';
import {SCENE_OVERLAY_ROLE} from '../../js/roster-render-pilot.js';
test('a warmed roster body does not hide the receipt-owned grip overlay',()=>{
 const x=fixture();x.monster.facing='E';x.sync();const fx=x.entry(),pilot=x.renderer.rosterPilot;
 for(const m of fx.meshes){m.isVisible=true;m.getTotalVertices=()=>3;}
 pilot.enabled=true;let requests=0;
 pilot.assetRecord=id=>{assert.equal(id,'water_lurker');requests++;return {users:0,promise:new Promise(()=>{})};};
 pilot.create(fx,{...x.monster,characterId:'water_lurker'});
 const k=fx.rosterPilot,group={from:0,to:1,start(){},stop(){},pause(){},goToFrame(){}};
 Object.assign(k,{status:'loaded',slot:{position:new Vec(),rotation:new Vec(),scaling:new Vec(),setEnabled(v){this.enabled=v;}},
  show:false,groups:new Map([['Idle',group],['Swim',group]]),geometry:[],scale:1,waterline:.42});
 assert.equal(requests,1);assert.ok(k.source.includes(fx.head));
 for(const m of [...fx.gripLinks,...fx.gripPads]){
  assert.equal(m.metadata.presentationRole,SCENE_OVERLAY_ROLE);assert.ok(!k.source.includes(m));
 }
 x.tick(1000);assert.equal(k.clipName,'Swim');assert.equal(fx.head.isVisible,false);assert.equal(fx.gripRig.enabled,false);
 x.hero.x=4;x.sync([x.action,x.pull]);x.tick(1100);x.tick(1280);
 assert.equal(k.clipName,'Swim');assert.equal(fx.grab.move.sequence,x.pull.sequence);assert.equal(fx.gripRig.enabled,true);
 assert.equal(fx.arms[Math.floor(fx.arms.length/2)].joint.enabled,false);
 assert.equal(fx.gripLinks.filter(m=>m.enabled&&m.isVisible).length,22);
 assert.equal(fx.gripPads.filter(m=>m.enabled&&m.isVisible).length,8);
 const victim=x.victim(),yaw=fx.root.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw);
 assert.ok(victim.root.position.y>victim.basePosition.y+.1);assert.equal(victim.root.parent,undefined);
 for(const m of fx.gripLinks.slice(-6)){
  const xw=fx.root.position.x+c*m.position.x+s*m.position.z,zw=fx.root.position.z-s*m.position.x+c*m.position.z;
  assert.ok(Math.hypot(xw-victim.root.position.x,zw-victim.root.position.z)<.55);
 }
 x.tick(1461);assert.equal(fx.grab,null);assert.equal(fx.gripRig.enabled,false);
 assert.equal(fx.arms[Math.floor(fx.arms.length/2)].joint.enabled,true);
 assert.ok(Math.abs(victim.root.position.y-victim.basePosition.y)<.056);
 assert.equal(victim.root.position.x,8);assert.equal(requests,1);assert.equal(x.monster.x,2);
});
