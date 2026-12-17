import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCapeVertices, projectedFaces, projectedFaceBounds, overlapDepth, capeLayerOffset, solveCapeBodyContact, bindFrozenBraid } from '../../assets/actors/native/native-cape-projection.mjs';

// Independent, allocation-heavy triangle clipping oracle. Enumerate every
// pair rather than using the fast path's XY grid or visited stamps.
function referenceDepth(q,c){
 if(q.lo[0]>c.hi[0]||q.hi[0]<c.lo[0]||q.lo[1]>c.hi[1]||q.hi[1]<c.lo[1])return null;
 let poly=q.p.map(p=>[p[0],p[1]]);
 for(let k=0;k<3&&poly.length;k++){
  const a=c.p[k],b=c.p[(k+1)%3],d=p=>c.sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]));
  const out=[];let u=poly.at(-1),du=d(u);
  for(const v of poly){const dv=d(v);if((du>=0)!==(dv>=0)){const t=du/(du-dv);out.push([u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t]);}
   if(dv>=0)out.push(v);u=v;du=dv;}
  poly=out;
 }
 return poly.length?Math.max(...poly.map(([x,y])=>(q.zx-c.zx)*x+(q.zy-c.zy)*y+q.z0-c.z0)):null;
}
const f=points=>projectedFaces(points,Uint16Array.from(points.map((_,i)=>i)));
test('exact projected contact is preserved for winding changes, edge touches and thin triangles',()=>{
 const a=f([[0,0,3],[1,0,3],[0,1,3]])[0];
 const rev=f([[0,1,2],[1,0,2],[0,0,2]])[0];
 const edge=f([[0,1,2],[1,0,2],[1,1,2]])[0];
 const thin=f([[0,0,2],[1,0,2],[1,1e-11,2]])[0];
 const separate=f([[2,2,2],[3,2,2],[2,3,2]])[0];
 assert.deepEqual([rev,edge,thin,separate].map(b=>overlapDepth(a,b)),[1,1,1,null]);
 assert.equal(f([[0,0,1],[1,1,2],[2,2,3]]).length,0);
});
test('sorted intervals agree exactly with all pairs',()=>{
 let n=20261217;const random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
 const points=count=>Array.from({length:count*3},()=>[random()*9-4.5,random()*5-2.5,random()*2-1]);
 for(let i=0;i<7;i++){
  const a=f(points(20+i*3)),b=f(points(70+i*8)),margin=random();
  let max=-Infinity,overlapPairs=0;
  for(const p of a)for(const q of b){const ref=referenceDepth(p,q);assert.equal(overlapDepth(p,q),ref);if(ref!==null){max=Math.max(max,ref);overlapPairs++;}}
  assert.deepEqual(capeLayerOffset(a,b,margin),{shift:Math.max(0,max+margin),overlapPairs,maxDepth:Number.isFinite(max)?max:null});
 }
});


test('cloth box pass preserves ordered displacement, pairing, static-frame uploads and bounds',()=>{
 let uploads=0;
 const mesh=name=>({name,updateVerticesData(){uploads++;}});
 const B={VertexBuffer:{PositionKind:'position',NormalKind:'normal'},VertexData:{ComputeNormals(){}}};
 const original=Float32Array.from([0,0,0,.5,.5,0,2,2,0,3,3,0]);
 const lining=Float32Array.from(original,(v,i)=>i%3===2?v-.25:v);
 const meshOuter=mesh('test-cape'), cape={outer:meshOuter,inner:mesh('lining'),joint:0,original,lining,pos:original.slice(),ip:lining.slice(),on:new Float32Array(original.length),inn:new Float32Array(original.length),cells:['a','a','a','a']};
 const world=[{p:[0,0,0],q:[0,0,0,1]}];
 const ops={mul:(a,b)=>b,inv:a=>a,rot:(q,v)=>v,visible:()=>true,toLocal:(w,p)=>p.map((v,i)=>v-w.p[i])};
 const body=[{name:'spine',w:world[0],lo:[-1,-1,-1],hi:[1,1,1]}];
 const boxes=solveCapeBodyContact(B,[cape],world,body,[0,0,-1],[1,0,0],.125,ops);
 assert.equal(cape.pos[2],Math.fround(-1.125001));
 assert.equal(cape.pos[5],Math.fround(-1.125001));
 assert.equal(cape.ip[5],Math.fround(-1.375001));
 assert.equal(cape.changed,2);assert.equal(cape.unresolved,0);
 assert.equal(boxes.length,1);assert.deepEqual(boxes[0].lo,[0,0,-1.125001]);assert.deepEqual(boxes[0].hi,[3,3,0]);
 assert.equal(uploads,4);
 const previous=uploads;
 solveCapeBodyContact(B,[cape],world,body,[0,0,-1],[1,0,0],.125,ops);
 assert.equal(uploads,previous);
 const hidden=solveCapeBodyContact(B,[cape],world,body,[0,0,-1],[1,0,0],.125,{...ops,visible:()=>false});
 assert.deepEqual(hidden,[]);assert.equal(cape.changed,0);
});

test('quiver bounds discard only disjoint faces, preserving edge and point contact',()=>{
 const a=f([[0,0,3],[1,0,3],[0,1,3]]);
 const coords=[[0,1,2],[1,0,2],[1,1,2],[1,0,2],[2,0,2],[1,1,2],[1+1e-10,0,6],[2,0,6],[2,1,6],[-3,-3,6],[-2,-3,6],[-2,-2,6]];
 const b=f(coords);
 const filtered=projectedFaces(coords,coords.map((_,i)=>i),projectedFaceBounds(a));
 assert.deepEqual(filtered,b.slice(0,2));
 assert.deepEqual(capeLayerOffset(a,filtered,.02),capeLayerOffset(a,b,.02));
 assert.equal(capeLayerOffset(a,filtered,.02).overlapPairs,2);
});
test('quiver bounds preserve broad-phase overlap counts and exact depths under varied poses',()=>{
 let seed=11207;
 const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<40;i++){
  const points=(count,s)=>Array.from({length:count*3},()=>[(rng()*2-1)*s,(rng()*2-1)*s,rng()*2-1]);
  const a=f(points(24,.1+rng())),b=points(95,1+rng()*8),margin=.01+rng()*.07;
  const filtered=projectedFaces(b,b.map((_,j)=>j),projectedFaceBounds(a));
  assert.deepEqual(capeLayerOffset(a,filtered,margin),capeLayerOffset(a,f(b),margin));
 }
});

test('batched projection preserves the authored rotation order and exact projected points',()=>{
 const mul=(a,b)=>[
  a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
  a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
  a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
  a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
 const inv=q=>[-q[0],-q[1],-q[2],q[3]],rot=(q,p)=>mul(mul(q,[...p,0]),inv(q)).slice(0,3);
 const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]);
 const ref=(p,w,f)=>rot(inv(f.q),sub(add(w.p,rot(w.q,p)),f.p));
 let seed=3116;
 const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const quat=()=>{const q=Array.from({length:4},()=>rng()*2-1),n=Math.hypot(...q);return q.map(v=>v/n);};
 const point=()=>Array.from({length:3},()=>rng()*3-1.5);
 const weapon=f([[0,0,2],[1,0,2],[0,1,2]]),bounds=projectedFaceBounds(weapon);
 const poses=[{p:[-0,0,-0],q:[0,-0,0,1]}];
 for(let k=0;k<100;k++)poses.push({p:point(),q:quat()});
 for(let k=0;k<poses.length;k++){
  const w=poses[k],frame=poses[poses.length-k-1],positions=Float32Array.from([-0,0,-0,0,0,0,...Array.from({length:903},()=>rng()*2-1)]);
  const old=Array.from({length:positions.length/3},(_,i)=>ref([positions[i*3],positions[i*3+1],positions[i*3+2]],w,frame));
  const candidate=projectCapeVertices(positions,w,frame);
  assert.deepEqual(candidate,old);
  const indices=Uint16Array.from({length:positions.length/3},(_,i)=>i);
  assert.deepEqual(projectedFaces(candidate,indices,bounds),projectedFaces(old,indices,bounds));
 }
});

test('long intervals and boundary equality survive prefix pruning without duplicate contacts',()=>{
 const q=f([[4,0,7],[5,0,7],[4,1,7], [5,0,7],[6,0,7],[5,1,7]]);
 const cloth=f([[0,0,2],[5,0,2],[5,2,2], [0,10,20],[1,10,20],[0,11,20],
  [2,10,20],[3,10,20],[2,11,20], [5,0,3],[6,0,3],[5,1,3],
  [4,0,4],[5,0,4],[4,1,4], [7,0,8],[8,0,8],[7,1,8]]);
 const depths=q.flatMap(x=>cloth.map(y=>referenceDepth(x,y))).filter(x=>x!==null);
 const expected={shift:Math.max(...depths)+.02,overlapPairs:depths.length,maxDepth:Math.max(...depths)};
 assert.ok(depths.length>=4);
 assert.deepEqual(capeLayerOffset(q,cloth,.02),expected);
 assert.deepEqual(capeLayerOffset(q,cloth.slice().reverse(),.02),expected);
});

test('disjoint vertices are not unresolved, but a zero exit direction still reports overlap',()=>{
 const mesh=name=>({name,updateVerticesData(){}});
 const B={VertexBuffer:{PositionKind:'position',NormalKind:'normal'},VertexData:{ComputeNormals(){}}};
 const original=Float32Array.from([0,0,0,1.03125,0,0,3,3,3,-3,-3,-3]);
 const cape={outer:mesh('cape'),inner:mesh('lining'),joint:0,original,lining:original.slice(),
  pos:original.slice(),ip:original.slice(),on:new Float32Array(original.length),inn:new Float32Array(original.length),
  cells:['a','a','a','a']};
 const world=[{p:[0,0,0],q:[0,0,0,1]}];
 const ops={mul:(a,b)=>b,inv:a=>a,rot:(q,v)=>v,visible:()=>true,toLocal:(w,p)=>p.map((v,i)=>v-w.p[i])};
 const body=[{name:'spine',w:world[0],lo:[-1,-1,-1],hi:[1,1,1]}];
 const box=solveCapeBodyContact(B,[cape],world,body,[0,0,0],[1,0,0],.125,ops);
 assert.equal(cape.unresolved,1,'inside strict box cannot escape a zero push direction');
 assert.equal(cape.changed,0);assert.deepEqual(cape.pos,original);
 assert.equal(box.length,1);assert.deepEqual(box[0].lo,[-3,-3,-3]);assert.deepEqual(box[0].hi,[3,3,3]);
});

test('a frozen braid binds immutable geometry once and only moves its local frame',()=>{
 const writes=[],oldParent={name:'import-root'},scene={};
 const vector=(...v)=>({v,set(...x){this.v=x},copyFrom(p){this.v=p.v.slice()}});
 const quaternion=(...v)=>({...vector(...v),clone(){return quaternion(...this.v)}});
 class TransformNode{
  constructor(name,ownedScene){this.name=name;this.scene=ownedScene;this.position=vector();this.scaling=vector();this.rotation=vector()}
 }
 const B={TransformNode,Quaternion:class{constructor(){return quaternion(0,0,0,1)}},VertexBuffer:{PositionKind:'position',NormalKind:'normal'}};
 const mesh={name:'braid',parent:oldParent,position:vector(2,3,4),scaling:vector(-1,1,1),rotation:vector(0,0,0),rotationQuaternion:quaternion(0,.5,0,.866),getScene:()=>scene,
   setVerticesData:(...x)=>writes.push(x)};
 const shape={pos:new Float32Array([1,2,3]),norm:new Float32Array([0,1,0])};
 const move=bindFrozenBraid(B,mesh,shape);
 assert.equal(mesh.parent.parent,oldParent);
 assert.equal(mesh.parent.scene,scene);
 assert.deepEqual(mesh.parent.position.v,[2,3,4]);
 assert.deepEqual(mesh.parent.scaling.v,[-1,1,1]);
 assert.deepEqual(mesh.parent.rotationQuaternion.v,[0,.5,0,.866]);
 move([1,0,0],[0,0,0,1]);move([0,1,0],[0,.6,0,.8]);
 assert.deepEqual(mesh.position.v,[0,1,0]);
 assert.deepEqual(mesh.scaling.v,[1,1,1]);
 assert.deepEqual(mesh.rotationQuaternion.v,[0,.6,0,.8]);
 assert.deepEqual(writes,[['position',shape.pos,false],['normal',shape.norm,false]]);
});

test('the animation fast path preserves exact depth, shift and on-demand pair receipts',()=>{
 let state=213431313;const random=()=>{state=(state*1664525+1013904223)>>>0;return state/2**32};
 for(let k=0;k<360;k++){
  const scale=k%9===0?1e-3:1;
  const faces=()=>f(Array.from({length:45},()=>[(random()-.5)*scale,(random()-.5)*scale,random()-.5]));
  const a=faces(),b=faces(),margin=0.08*random();
  const exact=capeLayerOffset(a,b,margin),quick=capeLayerOffset(a,b,margin,{measurePairs:false});
  assert.equal(quick.shift,exact.shift);
  assert.equal(quick.maxDepth,exact.maxDepth);
  assert.equal(quick.overlapPairs,exact.overlapPairs);
 }
});
