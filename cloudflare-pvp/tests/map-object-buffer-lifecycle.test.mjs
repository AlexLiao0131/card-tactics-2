import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../../js/map-object-renderer.js',import.meta.url),'utf8');
function fixture(code=source){
  let normalsCalls=0;
  class Vec{
    constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}
    normalize(){const n=Math.hypot(this.x,this.y,this.z)||1;this.x/=n;this.y/=n;this.z/=n;return this}
    static TransformCoordinates(v,w){return new Vec(v.x+w.tx,v.y+w.ty,v.z+w.tz)}
    static TransformNormal(v,w){return new Vec(v.x,v.y,v.z)}
  }
  class Mesh{
    constructor(name){this.name=name;this.data=new Map();this.buffers=new Map();this.calls=[];this.indices=[];this.metadata={baseColor:[.4,.5,.6]};this.world={tx:0,ty:0,tz:0};this.visibility=1;}
    getVerticesData(k){return this.data.get(k)}
    getVertexBuffer(k){return this.buffers.get(k)}
    setVerticesData(k,v,u){this.data.set(k,Array.from(v));this.buffers.set(k,{isUpdatable:()=>u});this.calls.push(['set',k])}
    updateVerticesData(k,v,extents=false){assert.ok(this.buffers.has(k));this.data.set(k,Array.from(v));this.calls.push(['update',k,extents])}
    getTotalVertices(){return (this.data.get('position')?.length||0)/3}
    getIndices(){return this.indices}
    isDisposed(){return !!this.disposed}
    dispose(){this.disposed=true}
    computeWorldMatrix(){return {m:[1,0,0,0,0,1,0,0,0,0,1,0,this.world.tx,this.world.ty,this.world.tz,1]}}
    getWorldMatrix(){return this.world}
    refreshBoundingInfo(){this.calls.push(['bounds'])}
  }
  class VertexData{
    static ComputeNormals(p,i,n){normalsCalls++;for(let k=0;k<p.length;k+=3)n.push(0,1,0)}
    applyToMesh(mesh,u){for(const [k,v] of [['position',this.positions],['normal',this.normals],['color',this.colors]])mesh.setVerticesData(k,v,u);mesh.indices=Array.from(this.indices)}
  }
  const sandbox={BABYLON:{Vector3:Vec,Mesh,VertexData,VertexBuffer:{PositionKind:'position',NormalKind:'normal',ColorKind:'color'}},
    TILE_SIZE:1,ELEVATION_HEIGHT:1,UNIT_VISUAL_HEIGHT:1,SURFACE_RENDER_ORDER:{},getSceneGraphicsProfile:()=>({id:'performance'}),isMobileGraphicsDevice:()=>true,console};
  sandbox.globalThis=sandbox;
  const compiled=code.replace(/^import .*;\s*$/gm,'').replace('export class MapObjectRenderer','class MapObjectRenderer')+'\n;globalThis.Renderer=MapObjectRenderer;';
  vm.runInNewContext(compiled,sandbox,{filename:'map-object-renderer.js'});
  const r=Object.create(sandbox.Renderer.prototype);
  r.scene={};r.surfaceMaterial={};r.nodes=new Map();r.staticBatches=new Map();r.batchedSwayMembers=new Map();r.windBatchMetrics={};
  let tint=.2;
  r.surfaceResolver={surfaceColorAt:()=>[tint,.3,.4]};
  const mesh=new Mesh('tree-body');
  mesh.metadata.visualMaterialRole='live-bark';
  mesh.setVerticesData('position',[0,.1,0,.2,.4,0,0,.2,.3],true);
  mesh.setVerticesData('normal',[0,1,0,0,1,0,0,1,0],true);
  mesh.calls=[];
  const entry={node:{metadata:{objectId:'tree'},position:{y:0}},model:{getChildMeshes:()=>[mesh]},detail:null};
  const object={id:'tree',type:'TREE',x:0,y:0};
  const tile={terrain:'FOREST',elevation:0};
  let slope=0;
  const profile={height:0,wet:0,forest:true,mud:false,snow:0,sample:(x,z)=>slope*x};
  return{r,Mesh,mesh,entry,object,tile,profile,setTint:v=>tint=v,setSlope:v=>slope=v,normalsCalls:()=>normalsCalls};
}
const oldPath=process.env.CT2_BASE_MAP_OBJECT;
const baseline=oldPath?readFileSync(oldPath,'utf8'):null;
const own=(x)=>Array.from(x);
test('repeated environmental tint retains existing buffer and skips exact unchanged values',()=>{
  const f=fixture();let changed=0;
  f.r.tintModel(f.entry,f.profile,()=>changed++);
  assert.equal(changed,1);assert.deepEqual(f.mesh.calls,[['set','color']]);
  const original=f.mesh.getVertexBuffer('color');
  f.mesh.calls=[];f.r.tintModel(f.entry,f.profile,()=>changed++);
  assert.equal(changed,1);assert.deepEqual(f.mesh.calls,[]);
  f.profile.wet=.7;f.r.tintModel(f.entry,f.profile,()=>changed++);
  assert.equal(changed,2);assert.deepEqual(f.mesh.calls,[['update','color',false]]);
  assert.equal(f.mesh.getVertexBuffer('color'),original);
});
test('missing or non-updatable color data takes safe full allocation path',()=>{
  const f=fixture();
  f.mesh.setVerticesData('color',Array(12).fill(0),false);f.mesh.calls=[];
  f.r.tintModel(f.entry,f.profile);
  assert.deepEqual(f.mesh.calls,[['set','color']]);assert.equal(f.mesh.getVertexBuffer('color').isUpdatable(),true);
});
test('pure ground-contact tint uploads only color and does not recompute normals',()=>{
  const f=fixture();
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false),7);
  const mesh=f.entry.detail;const priorNormals=f.normalsCalls();
  const priorPositions=own(mesh.getVerticesData('position'));
  const priorIndices=own(mesh.getIndices());mesh.calls=[];
  f.setTint(.8);
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false),4);
  assert.equal(f.entry.detail,mesh);
  assert.equal(f.normalsCalls(),priorNormals);
  assert.deepEqual(mesh.calls,[['update','color',false]]);
  assert.deepEqual(mesh.getVerticesData('position'),priorPositions);assert.deepEqual(mesh.getIndices(),priorIndices);
  mesh.calls=[];
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false),0);
  assert.deepEqual(mesh.calls,[]);assert.equal(f.normalsCalls(),priorNormals);
});
test('changed ground height updates full positions and recomputes normals, unchanged colors stay resident',()=>{
  const f=fixture();f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false);
  const mesh=f.entry.detail;const count=f.normalsCalls();const original=own(mesh.getVerticesData('position'));mesh.calls=[];
  f.setSlope(.3);
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false)&1,1);
  assert.equal(f.normalsCalls(),count+1);assert.equal(f.entry.detail,mesh);
  assert.notDeepEqual(mesh.getVerticesData('position'),original);
  assert.deepEqual(mesh.calls,[['update','position',true]]);
});
test('topology replacement and floating / grounded transitions retain existing owner lifecycle',()=>{
  const f=fixture();f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false);
  const old=f.entry.detail;old.indices[0]=99;
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false),7);
  assert.ok(old.disposed);assert.notEqual(f.entry.detail,old);
  const next=f.entry.detail;
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,true),7);
  assert.equal(f.entry.detail,null);assert.ok(next.disposed);
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,true),0);
  assert.equal(f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false),7);
});
test('row batch consumes per-source flags without rewriting other members',()=>{
  const f=fixture();f.r.tintModel(f.entry,f.profile);
  f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false);
  const mesh=f.mesh,detail=f.entry.detail;mesh.material=detail.material=f.r.surfaceMaterial;
  mesh.uniqueId=1;detail.uniqueId=2;f.entry.visibility=1;f.entry.gridRow=0;f.r.nodes.set('OBJECT:tree',f.entry);
  // Real syncStaticBatches and createStaticBatch, with fake Babylon mesh.
  mesh.indices=[0,1,2];f.r.syncStaticBatches(new Map());
  const batches=[...f.r.staticBatches.values()];assert.equal(batches.length,2);
  for(const b of batches)b.mesh.calls=[];
  const detailBatch=batches.find(b=>b.members[0].mesh===detail);
  const bodyBatch=batches.find(b=>b.members[0].mesh===mesh);
  f.setTint(.9);
  const flags=f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false);
  f.r.syncStaticBatches(new Map([[detail,flags]]));
  assert.equal(f.r.staticBatchStats.rebuilds,0);
  assert.equal(f.r.staticBatchStats.refreshed,1);
  assert.deepEqual(bodyBatch.mesh.calls,[]);
  assert.deepEqual(detailBatch.mesh.calls,[['update','color',false]]);
  for(const b of batches)b.mesh.calls=[];
  f.r.syncStaticBatches(new Map([['OBJECT:tree',3]]));
  assert.equal(f.r.staticBatchStats.refreshed,2);
  for(const b of batches)assert.deepEqual(b.mesh.calls,[['update','position',false],['bounds'],['update','normal',false]]);
});
test('real sync tracks actual contact buffer changes and preserves owner placement flags',()=>{
  const f=fixture();
  f.r.syncOpticalSilhouettes=()=>{};f.r.syncPassages=()=>{};
  f.r.placementSignature=()=>String(f.profile.height);
  f.r.tintProfileSignature=()=>String(f.profile.wet);
  let detailKey=0;
  f.r.detailSurfaceSignature=()=>String(detailKey);
  f.r.groundProfile=()=>f.profile;f.r.place=()=>{};f.r.setNodeVisibility=()=>{};
  f.r.createEntry=()=>Object.assign(f.entry,{signature:'TREE',visibility:null});
  f.r.disposeEntry=()=>{};
  const state={map:{tiles:[{...f.tile,x:0,y:0}],objects:[f.object]}};
  f.r.sync(state);assert.equal(f.r.pendingBatchDirty.get('OBJECT:tree'),7);
  const detail=f.entry.detail;f.setTint(.9);detailKey++;
  f.r.sync(state);
  assert.equal(f.r.pendingBatchDirty.get(detail),4);
  assert.equal(f.r.pendingBatchDirty.has('OBJECT:tree'),false);
  f.r.sync(state);assert.equal(f.r.pendingBatchDirty.size,0);
  f.profile.height=.1;f.r.sync(state);
  assert.equal(f.r.pendingBatchDirty.get('OBJECT:tree')&3,3);
});
if(baseline){
  test('all procedural material roles match original color output, including snow and wetness',()=>{
    const roles=['charred-wood','live-bark','dead-wood','cut-wood','foliage','bush-leaf','volcanic-scrub-leaf','boulder','spring-water','rubble','generic'];
    const a=fixture(baseline),b=fixture();
    for(const role of roles){
      for(const f of [a,b])f.mesh.metadata.visualMaterialRole=role;
      for(const p of [{wet:0,snow:0,forest:false,mud:false},{wet:.7,snow:.3,forest:true,mud:false},{wet:1,snow:1,forest:false,mud:true}]){
        a.r.tintModel(a.entry,p);b.r.tintModel(b.entry,p);
        assert.deepEqual(a.mesh.getVerticesData('color'),b.mesh.getVerticesData('color'),role);
      }
    }
  });
  test('contact geometry, colors, topology match original across rain, terrain height, rock and bush changes',()=>{
    for(const type of ['TREE','BOULDER','BUSH']){
      const a=fixture(baseline),b=fixture();
      for(const f of [a,b])f.object.type=type;
      for(const [tint,slope] of [[.2,0],[.8,0],[.8,.3],[.4,-.2]]){
        for(const f of [a,b]){f.setTint(tint);f.setSlope(slope);f.r.updateGroundDetail(f.entry,f.object,f.tile,new Map(),f.profile,false);}
        for(const kind of ['position','normal','color'])assert.deepEqual(a.entry.detail.getVerticesData(kind),b.entry.detail.getVerticesData(kind),`${type} ${kind}`);
        assert.deepEqual(a.entry.detail.getIndices(),b.entry.detail.getIndices());
      }
    }
  });
}

test('authored rock uses a closed, consistently wound solid within the original mobile budget',()=>{
 const rock=JSON.parse(source.match(/const ART_ROCK=(\{.*?\});/)[1]);
 const v=Array.from({length:rock.positions.length/3},(_,i)=>rock.positions.slice(i*3,i*3+3));
 assert.ok(v.length<=60&&rock.indices.length/3<=20);
 const edges=new Map(),vertices=new Set(v.map(p=>p.join(',')));
 let signedVolume=0;
 for(let i=0;i<rock.indices.length;i+=3){
  const [a,b,c]=rock.indices.slice(i,i+3).map(j=>v[j]);
  const cross=(x,y)=>[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
  const sub=(x,y)=>x.map((q,k)=>q-y[k]); const dot=(x,y)=>x.reduce((n,q,k)=>n+q*y[k],0);
  assert.ok(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-6,'degenerate triangle');
  signedVolume+=dot(a,cross(b,c))/6;
  for(const [x,y] of [[a,b],[b,c],[c,a]]){
   const u=x.join(','),w=y.join(','),key=[u,w].sort().join('|'),dir=u<w?1:-1;
   const entry=edges.get(key)??{n:0,d:0};entry.n++;entry.d+=dir;edges.set(key,entry);
  }
 }
 for(const [key,e] of edges){assert.equal(e.n,2,key+' open or nonmanifold edge');assert.equal(e.d,0,key+' inconsistent winding')}
 assert.equal(vertices.size-edges.size+rock.indices.length/3,2,'solid Euler characteristic');
 // Blender Y-up reflection is clockwise in Babylon's left-handed system.
 assert.ok(signedVolume<-.01,'reflected solid must be consistently outward');
 const bounds=v[0].map((_,k)=>[Math.min(...v.map(x=>x[k])),Math.max(...v.map(x=>x[k]))]);
 assert.deepEqual(bounds,[[-.61,.61],[-.57,.57],[-.71,.71]]);
});

for(const retireFirst of [false,true])test('clean static rows verify light, opacity, order and disposal, retire first '+retireFirst,()=>{
  const {r,entry,mesh,profile}=fixture();
  r.retireObsoleteBatchesFirst=retireFirst;
  r.tintModel(entry,profile);
  mesh.uniqueId=1;mesh.indices=[0,1,2];mesh.material=r.surfaceMaterial;
  entry.visibility=1;entry.gridRow=2;r.nodes.set('tree',entry);
  const lights=new Map([[1,['a']]]),sync=()=>r.syncStaticBatches(new Map(),lights);
  sync();
  const first=[...r.staticBatches.values()][0];
  let resets=0;
  const clear=r.batchedSwayMembers.clear.bind(r.batchedSwayMembers);
  r.batchedSwayMembers.clear=()=>{resets++;clear()};
  sync();
  assert.equal(resets,0);assert.equal(r.staticBatchStats.rebuilds,0);
  assert.equal([...r.staticBatches.values()][0],first);
  mesh.isVisible=true;sync();assert.equal(mesh.isVisible,false);
  lights.set(1,['b']);sync();
  assert.equal(first.mesh.disposed,true);
  assert.deepEqual([...r.staticBatches.values()][0].mesh.metadata.localLightNames,['b']);
  entry.visibility=.24;sync();
  assert.equal([...r.staticBatches.values()][0].mesh.visibility,.24);
  mesh.metadata.castShadow=false;sync();
  assert.equal([...r.staticBatches.values()][0].mesh.metadata.castShadow,false);
  const prior=[...r.staticBatches.values()][0];
  mesh.dispose();sync();assert.equal(prior.mesh.disposed,true);
  assert.equal(r.staticBatches.size,0);assert.equal(r.batchedSwayMembers.size,0);
});

test('a clean row with the same count still checks exact source order and owner',()=>{
  const a=fixture(),b=fixture(),r=a.r;
  for(const [index,f] of [a,b].entries()){
    f.r.tintModel(f.entry,f.profile);
    f.mesh.material=r.surfaceMaterial;f.mesh.indices=[0,1,2];f.mesh.uniqueId=index+1;
    f.entry.gridRow=0;r.nodes.set(index,f.entry);
  }
  const sync=()=>r.syncStaticBatches(new Map());
  sync();
  const initial=[...r.staticBatches.values()][0];
  r.nodes.delete(0);r.nodes.set(0,a.entry);sync();
  assert.ok(initial.mesh.disposed);
  const next=[...r.staticBatches.values()][0];
  assert.equal(next.members[0].mesh,b.mesh);
  assert.equal(next.members[1].mesh,a.mesh);
  assert.equal(next.members[1].owner,0);
  r.nodes.delete(0);sync();
  assert.equal([...r.staticBatches.values()][0].members.length,1);
});
