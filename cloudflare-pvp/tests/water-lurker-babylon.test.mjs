import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './water-lurker-render-fixture.mjs';
import {MODEL_ROUTES} from '../../js/roster-battle-routes.js';
test('UnitRenderer owns the actual octopus mesh, one unit / one root, five articulated existing tentacles',()=>{
 const x=fixture();x.sync();const fx=x.entry();assert.equal(fx.kind,'AQUATIC_MONSTER');
 assert.equal(x.renderer.meshes.get('oct'),fx.root);assert.equal(x.renderer.entries.size,2);
 assert.equal(fx.arms.length,5);assert.ok(fx.arms.every(a=>a.pivots.length===5));
 assert.equal(fx.root.position.x,5);assert.equal(fx.root.position.z,5);assert.ok(Math.abs(fx.root.position.y-2.4)<1e-9);
 const names=fx.root.getChildMeshes().map(m=>m.name);assert.equal(names.filter(n=>n.includes('lurker-tentacle')).length,25);
 assert.ok(names.filter(n=>n.includes('lurker-sucker')).length>=15);
 const built=x.builds();x.tick(1000);x.tick(1100);assert.notEqual(fx.arms[0].joint.rotation.z,0);assert.equal(x.builds(),built);
 x.sync([], [x.hero]);assert.equal(x.renderer.entries.has('oct'),false);assert.ok(fx.root.disposed);
});
test('four directions smoothly rotate the very same visible rig around the center',()=>{
 const x=fixture();x.sync();x.tick(1000);const fx=x.entry(),root=fx.root;
 for(const [facing,angle] of [['E',Math.PI/2],['N',Math.PI],['W',-Math.PI/2],['S',0]]){
  x.monster.facing=facing;x.sync();for(let i=0;i<15;i++)x.tick(fx.lastPoseTime+100);
  assert.ok(Math.abs(Math.atan2(Math.sin(root.rotation.y-angle),Math.cos(root.rotation.y-angle)))<.001);
  assert.equal(root.position.x,5);assert.equal(root.position.z,5);assert.equal(x.entry().root,root);
 }
});
test('real WALK uses original path and arrives at official footprint center',()=>{
 const x=fixture();x.sync();x.tick(1000);x.monster.x=3;x.monster.facing='E';
 x.sync([{type:'UNIT_ANIMATION',unitId:'oct',sequence:20,state:'WALK',kind:'UNIT',path:[{x:2,y:2,z:0},{x:3,y:2,z:0}],duration:400}]);
 x.tick(1100);assert.equal(x.entry().root.position.x,5);x.tick(1300);assert.equal(x.entry().root.position.x,6);x.tick(1501);assert.equal(x.entry().root.position.x,7);
});

test('skinned octopus stands at its mantle waterline and keeps its slot during HURT',()=>{
 const x=fixture();x.sync();const fx=x.entry();
 const slot=new BABYLON.TransformNode('skinned-octopus');
 const clip={from:0,to:100,start(){},pause(){},stop(){},goToFrame(t){this.frame=t}};
 fx.rosterPilot={status:'loaded',spec:MODEL_ROUTES.water_lurker,waterline:1.45,ground:0,
   slot,scale:4.36,source:fx.meshes,geometry:[],groups:new Map([['Swim',clip]])};
 x.tick(1000);
 const waterY=fx.root.position.y,swimFrame=clip.frame;
 assert.equal(slot.enabled,true);assert.ok(Math.abs(slot.position.y-(waterY-1.45))<1e-9);
 assert.ok(fx.meshes.every(mesh=>!mesh.isVisible));
 x.sync([{type:'UNIT_ANIMATION',unitId:'oct',sequence:80,state:'HURT',x:2,y:2,z:0,duration:300}]);
 x.tick(1100);const active=x.renderer.activeAnimations.get('oct');assert.ok(active);
 assert.equal(slot.enabled,true);assert.ok(slot.position.y<waterY-1.45);assert.equal(clip.frame,swimFrame);
 x.tick(1100+active.duration/2);assert.equal(slot.enabled,true);
 assert.ok(fx.meshes.every(mesh=>!mesh.isVisible));
 x.tick(1101+active.duration);assert.ok(Math.abs(slot.position.y-(waterY-1.45))<1e-9);
 x.monster.verticalMode='DIVING';x.sync();
 for(let i=1;i<=14;i++)x.tick(1101+active.duration+i*100);
 assert.ok(slot.position.y<waterY-1.45-fx.height*.98);
 x.monster.aquaticStranded=true;x.sync();x.tick(2701+active.duration);
 assert.equal(slot.enabled,false);assert.ok(fx.meshes.every(mesh=>mesh.isVisible));
});
