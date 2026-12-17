import test from 'node:test';
import assert from 'node:assert/strict';
import {EnvironmentRenderer} from '../../js/environment-renderer.js';

function setup(){
  let fail=false;
  const scene={meshes:new Set(),getMeshByName:()=>terrain};
  const terrain={positions:[0,1,0,.2,1,0,0,1,.2],getVerticesData(){return this.positions;},getIndices:()=>[0,1,2]};
  globalThis.BABYLON={VertexBuffer:{PositionKind:'position'},
    Mesh:class{constructor(name,owner){this.name=name;this.owner=owner;owner.meshes.add(this);} dispose(){this.owner.meshes.delete(this);}},
    VertexData:class{applyToMesh(mesh){if(fail)throw Error('upload failed');mesh.data=this;}}};
  const r=Object.assign(Object.create(EnvironmentRenderer.prototype),{scene,surfaceResolver:{renderedSurfaceGeometryRevision:1,waterSurfaceOf:()=>null},lightFieldMaterial:{},lightFieldVertexY:(_tile,_keys,_x,y)=>y+.055});
  const state={map:{tiles:[{x:0,y:0,plantObserved:true,atmosphericVisible:true}]},
    presentation:{environment:{timeOfDay:'NIGHT',lightSources:[{source:'UNIT_TILE_LIGHT',cells:[{x:2,y:1}],intensity:1,color:[.5,.75,1]}]}}};
  return {scene,terrain,r,state,setFail:v=>fail=v};
}

test('forest language illumination follows real ground geometry when the terrain mesh is reused',()=>{
  const {scene,terrain,r,state}=setup();
  r.syncLightField(state);
  const original=r.lightFieldMesh;
  assert.equal(original.data.positions[1],1.055);
  assert.equal(r.lightFieldCells,2);
  r.syncLightField(state);
  assert.equal(r.lightFieldMesh,original);
  terrain.positions=terrain.positions.map((value,i)=>i%3===1?2:value);
  r.surfaceResolver.renderedSurfaceGeometryRevision++;
  r.syncLightField(state);
  assert.notEqual(r.lightFieldMesh,original);
  assert.equal(r.lightFieldMesh.data.positions[1],2.055);
  assert.deepEqual(r.lightFieldMesh.data.colors,original.data.colors);
  assert.equal(scene.meshes.size,1);
});

test('failed light-field buffer keeps the last valid layer and retries the same terrain revision',()=>{
  const {scene,r,state,setFail}=setup();
  r.syncLightField(state);
  const original=r.lightFieldMesh;
  r.surfaceResolver.renderedSurfaceGeometryRevision++;
  setFail(true);
  assert.throws(()=>r.syncLightField(state),/upload failed/);
  assert.equal(r.lightFieldMesh,original);
  assert.equal(scene.meshes.size,1);
  setFail(false);
  r.syncLightField(state);
  assert.notEqual(r.lightFieldMesh,original);
  assert.equal(scene.meshes.size,1);
});

