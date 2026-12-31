import test from 'node:test';
import assert from 'node:assert/strict';
import {EnvironmentObjectEngine as O} from '../../js/environment-object-engine.js';
const fixture=()=>({objects:[
 {id:'B',type:'BOULDER',x:1,y:2},{id:'A',type:'TREE',x:1,y:2},
 {id:'Dead',type:'BUSH',x:1,y:2,destroyed:true},{id:'Carried',type:'LOG',x:1,y:2,carriedBy:'carrier'},
 {id:'Other',type:'BUSH',x:2,y:2},{id:'String',type:'BUSH',x:'1',y:2}
]});
test('scoped lookup preserves original order, exact coordinates, live references and lazy hydrate',()=>{
 const map=fixture();const [b,a,dead,carried,other]=map.objects;
 assert.equal(b.environmentObject,undefined);assert.equal(other.environmentObject,undefined);
 O.withReadOnlyObjectLookup(map,()=>{
  const out=O.activeObjectsAt(map,1,2);assert.deepEqual(out,[b,a]);assert.equal(out[0],b);assert.equal(out[1],a);
  assert.equal(other.environmentObject,undefined);assert.equal(dead.environmentObject,undefined);assert.equal(carried.environmentObject,undefined);
  const again=O.activeObjectsAt(map,1,2);assert.notEqual(out,again);assert.equal(again[0],b);
  assert.deepEqual(O.activeObjectsAt(map,'1',2).map(o=>o.id),['String']);
  assert.notEqual(O.activeObjectsAt(map,99,99),O.activeObjectsAt(map,99,99));
 });
 assert.equal(other.environmentObject,undefined);
 assert.deepEqual(O.activeObjectsAt(map,2,2),[other]);
});
test('direct changes outside scope, map replacement, clones and thrown scope cannot leave stale index',()=>{
 const map=fixture();
 O.withReadOnlyObjectLookup(map,()=>assert.equal(O.activeObjectsAt(map,1,2).length,2));
 map.objects[0].x=3;map.objects[1].destroyed=true;
 assert.deepEqual(O.activeObjectsAt(map,3,2).map(o=>o.id),['B']);assert.deepEqual(O.activeObjectsAt(map,1,2),[]);
 assert.throws(()=>O.withReadOnlyObjectLookup(map,()=>{throw Error('probe');}),/probe/);
 map.objects[0].x=4;
 assert.deepEqual(O.activeObjectsAt(map,4,2).map(o=>o.id),['B']);
 const cloned=structuredClone(map);assert.deepEqual(O.activeObjectsAt(cloned,4,2).map(o=>o.id),['B']);
 O.withReadOnlyObjectLookup(map,()=>{map.objects=[{id:'replaced',type:'BUSH',x:4,y:2}];assert.deepEqual(O.activeObjectsAt(map,4,2).map(o=>o.id),['replaced']);});
});
test('if canonical mutation is ever invoked in scope it falls back to authoritative full array',()=>{
 const map=fixture();const b=map.objects[0];const a=map.objects[1],events=[];
 O.withReadOnlyObjectLookup(map,()=>{
  O.moveObject(map,b,5,2,{events});assert.deepEqual(O.activeObjectsAt(map,5,2),[b]);
  O.destroy(map,a,{events});assert.deepEqual(O.activeObjectsAt(map,1,2),[]);
  const spawned=O.spawn(map,{type:'BUSH',x:1,y:2,id:'new'});assert.deepEqual(O.activeObjectsAt(map,1,2),[spawned]);
 });
 assert.ok(events.some(e=>e.type==='ENV_OBJECT_MOVED'));
});