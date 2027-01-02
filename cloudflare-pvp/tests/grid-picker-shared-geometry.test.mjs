import test from 'node:test';
import assert from 'node:assert/strict';
import {GridPicker} from '../../js/grid-picker.js';
const v=(x=0,y=0,z=0)=>({x,y,z,set(a,b,c){this.x=a;this.y=b;this.z=c;}});
class Geometry{constructor(scene){this.scene=scene;this.owners=new Set();scene.geometries.add(this);}applyToMesh(mesh){mesh.geometry=this;this.owners.add(mesh);}remove(mesh){this.owners.delete(mesh);if(!this.owners.size)this.scene.geometries.delete(this);}}
class Mesh{
 constructor(name,scene){this.name=name;this.scene=scene;this.position=v();this.scaling=v(1,1,1);this.disposed=false;}
 freezeWorldMatrix(){this.isWorldMatrixFrozen=true;}unfreezeWorldMatrix(){this.isWorldMatrixFrozen=false;}
 isDisposed(){return this.disposed;}
 dispose(){this.geometry?.remove(this);this.disposed=true;}
}
test('all 704 tile and independent actor picking proxies share exact base geometry; first owner may retire safely',()=>{
 globalThis.BABYLON={Mesh,MeshBuilder:{CreateBox(name,options,scene){const mesh=new Mesh(name,scene);new Geometry(scene).applyToMesh(mesh);return mesh;}}};
 const scene={geometries:new Set()},p=new GridPicker(scene,{});
 const tiles=Array.from({length:704},(_,i)=>({x:i%32,y:Math.floor(i/32),elevation:i%5}));
 const units=[{id:'a',x:2,y:2,z:1,footprint:{width:1,height:1}},{id:'b',x:5,y:4,z:2,footprint:{width:2,height:2}}];
 p.sync({map:{tiles},units});assert.equal(scene.geometries.size,2);assert.equal(p.hitMeshes.size,704);
 const first=p.hitMeshes.get('0,0'),next=p.hitMeshes.get('1,0'),g=next.geometry;
 assert.equal(first.geometry,g);assert.notEqual(first.metadata,next.metadata);
 assert.deepEqual([next.metadata.x,next.metadata.y],[1,0]);assert.equal(p.unitHits.get('b').scaling.x,2);
 const nextState=tiles.slice(1).concat({x:32,y:22,elevation:2});
 p.sync({map:{tiles:nextState},units:units.slice(1)});assert.ok(first.isDisposed());assert.equal(p.hitMeshes.get('32,22').geometry,g);assert.equal(scene.geometries.size,2);
 p.sync({map:{tiles:[]},units:[]});assert.equal(scene.geometries.size,0);
});
test('render candidates omit only owned nonvisible pick boxes, retaining independent picks and dynamic mesh lifecycle',()=>{
 const meshes=[],provider=function(){return {data:meshes,length:meshes.length};};
 let onDispose;const scene={geometries:new Set(),getActiveMeshCandidates:provider,onDisposeObservable:{addOnce(f){onDispose=f;}},pick(x,y,predicate){const mesh=meshes.find(m=>!m.disposed&&predicate(m));return {hit:!!mesh,pickedMesh:mesh};}};
 globalThis.BABYLON={Mesh:class extends Mesh{constructor(name,s){super(name,s);meshes.push(this);}},MeshBuilder:{CreateBox(name,options,s){const mesh=new Mesh(name,s);meshes.push(mesh);new Geometry(s).applyToMesh(mesh);return mesh;}}};
 const p=new GridPicker(scene,{});const unrelated={name:'unrelated',visibility:0,metadata:{kind:'other'}};meshes.push(unrelated);
 p.sync({map:{tiles:[{x:0,y:0},{x:1,y:0}]},units:[{id:'actor',x:3,y:4}]});
 const a=p.hitMeshes.get('0,0'),b=p.hitMeshes.get('1,0'),u=p.unitHits.get('actor');
 assert.deepEqual(scene.getActiveMeshCandidates().data,[unrelated]);
 assert.equal(meshes.length,4);
 // Preserve the normal independent scene.pick contract including keyword
 // metadata and visibility-zero meshes; do not touch the source candidates.
 unrelated.metadata={kind:'other'};
 assert.deepEqual(p.pickCurrent(10,20),{x:0,y:0});
 b.visibility=1;u.actionManager={};
 assert.deepEqual(scene.getActiveMeshCandidates().data,[unrelated,b,u]);
 b.visibility=0;u.actionManager=null;
 p.sync({map:{tiles:[{x:1,y:0},{x:2,y:0}]},units:[]});assert.ok(a.disposed);assert.ok(u.disposed);
 assert.deepEqual(scene.getActiveMeshCandidates().data,[unrelated]);
 assert.deepEqual(p.pickCurrent(10,20),{x:1,y:0});
 onDispose();assert.equal(scene.getActiveMeshCandidates,provider);assert.equal(provider().data,meshes);
});