import test from 'node:test';
import assert from 'node:assert/strict';
import {TILE_SIZE} from '../../js/coordinate-system.js';
import {MapObjectRenderer} from '../../js/map-object-renderer.js';

class Node{
  static BILLBOARDMODE_Y=2;
  constructor(name){
    this.name=name;this.children=[];
    const vector=()=>({set(x,y,z){Object.assign(this,{x,y,z});},setAll(n){this.set(n,n,n);}});
    this.position=vector();this.position.setAll(0);
    this.rotation=vector();this.rotation.setAll(0);this.scaling=vector();this.scaling.setAll(1);
  }
  set parent(node){node.children.push(this);}
  getChildMeshes(){return this.children.flatMap(n=>n.shape?[n]:n.getChildMeshes());}
  dispose(){this.disposed=true;for(const n of this.children)n.dispose();}
}
class Color3{
  static Black(){return new Color3(0,0,0);}
  constructor(r,g,b){Object.assign(this,{r,g,b});}
}

test('mobile gate is grounded and camera-facing, distinguishes the seal, retains glow and cannot reveal fogged portal',()=>{
  const prior=globalThis.BABYLON;
  globalThis.BABYLON={TransformNode:Node,Color3,StandardMaterial:class{constructor(name){this.name=name;}},
    MeshBuilder:Object.fromEntries(['CreateTorus','CreateBox','CreateDisc','CreateCylinder'].map(shape=>
      [shape,(name,options)=>Object.assign(new Node(name),{shape,options})]))};
  try{
    const renderer=Object.assign(Object.create(MapObjectRenderer.prototype),{scene:{},nodes:new Map(),
      surfaceResolver:{getRenderedSurfaceGeometry:()=>null},groundProfile:()=>({height:2.4,tiltX:.2,tiltZ:.3})});
    const tile={x:3,y:5},portal={id:'gate',x:3,y:5,type:'EXPEDITION_PORTAL',portalReady:false};
    const sync=(object=portal,ground=tile)=>renderer.sync({map:{objects:object?[object]:[],tiles:[ground]}});
    const entry=()=>renderer.nodes.get('OBJECT:gate');
    sync();
    const shut=entry(),meshes=shut.node.getChildMeshes();
    assert.deepEqual(['x','y','z'].map(k=>shut.node.position[k]),[6,2.4,10]);
    assert.equal(shut.model.rotation.y,0,'stable orientation before inherited billboard');
    const rim=meshes.find(n=>n.name.startsWith('expedition-rim-'));
    assert.ok(rim.options.diameter+rim.options.thickness<=TILE_SIZE);
    assert.ok(rim.options.diameter>=TILE_SIZE*.8);
    assert.equal(shut.model.children.find(n=>n.name.startsWith('expedition-facing-')).billboardMode,Node.BILLBOARDMODE_Y);
    assert.equal(rim.material.name,'expedition-portal-amber');
    const beacon=meshes.find(n=>n.name==='expedition-beacon-gate');
    assert.ok(beacon.position.y>=TILE_SIZE,'ridge-visible route beacon remains above the rim');
    assert.equal(beacon.material,rim.material);
    assert.equal(meshes.filter(n=>n.name.startsWith('expedition-seal-')).length,2);
    assert.equal(meshes.some(n=>n.shape==='CreateDisc'),false);
    assert.ok(meshes.every(n=>n.isPickable===false&&n.receiveShadows===false&&!n.metadata.staticBatchSource));
    assert.ok(meshes.every(n=>n.visibility===1));
    sync(portal,{...tile,fogged:true});
    assert.equal(entry(),shut);
    assert.ok(meshes.every(n=>n.visibility===0));
    sync({...portal,portalReady:true});
    const open=entry(),gate=open.node.getChildMeshes();
    assert.equal(shut.node.disposed,true);
    assert.equal(gate.find(n=>n.name.startsWith('expedition-rim-')).material.name,'expedition-portal-cyan');
    assert.ok(gate.some(n=>n.shape==='CreateDisc'));
    assert.ok(gate.every(n=>!n.name.startsWith('expedition-seal-')));
    assert.ok(gate.every(n=>n.visibility===1));
    sync(null);
    assert.equal(open.node.disposed,true);
    assert.equal(renderer.nodes.size,0,'snapshot without portal leaves no marker');
  }finally{globalThis.BABYLON=prior;}
});
