import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import vm from 'node:vm';

const source=(root,name)=>readFileSync(new URL(`${root}${name}`,import.meta.url),'utf8');
const root='../../js/';
const TerrainMaterial={
  bedMaterials:['ROCK','GRAVEL','SILT','SOIL','SAND'],
  bedComposition:t=>t?.bed??null,
  baseTerrain:t=>t?.terrain,
  bedLabel:t=>t?.bedLabel,
  of:t=>t?.material,
  isRock:t=>t?.material==='ROCK'
};
function load(name,symbol,extra={}){
  const ctx={performance,TerrainMaterial,VOLCANIC_FACIES:{},TILE_SIZE:1,ELEVATION_HEIGHT:1,
    SURFACE_RENDER_ORDER:{},CONNECTED_STORED_WATER_MAX_DROP:.18,
    hasStoredWaterDepth:t=>Number(t?.waterDepth||0)>.0001};
  Object.assign(ctx,extra);
  let code=source(root,name).replace(/^import .*;[ \t]*\r?$/gm,'').replace(/^export (class|const|function) /gm,'$1 ');
  vm.runInNewContext(code+`\n;globalThis.__class=${symbol}`,ctx,{filename:name});
  return ctx.__class;
}
const Water=load('water-renderer.js','WaterRenderer');
const Resolver=load('visual-surface-resolver.js','VisualSurfaceResolver');
const plain=x=>JSON.parse(JSON.stringify(x));
function water(){
  const w=Object.create(Water.prototype);
  w.surfaceMeshUpdate={estimatedUploadBytes:0,vertexBufferUploads:0,vertexBufferUploadBytes:0};
  return w;
}
// Mirrors the relevant Babylon 9.40.0 Buffer.create/updateDirectly/_rebuild
// contract. The mock checks logical CPU data AND the re-created GPU payload,
// not just successful calls or the old visible buffer before context loss.
function meshFixture(input,updatable=true){
  let data=Float32Array.from(input),gpu=data.slice(),owner={},calls=[];
  const m={
    getVerticesData:()=>data,getVertexBuffer:()=>({isUpdatable:()=>updatable}),
    updateVerticesDataDirectly(kind,span,offset){
      calls.push('direct');gpu.set(span,offset);data=offset===0?span:null;
    },
    updateVerticesData(kind,full){
      calls.push('update');assert.equal(full.length,gpu.length);
      gpu.set(full);data=full;
    },
    setVerticesData(kind,full){
      calls.push('replace');owner={};data=full;gpu=Float32Array.from(full);
    },
    rebuild(){gpu=data?Float32Array.from(data):new Float32Array(gpu.length)},
    state:()=>({data,gpu,owner,calls})
  };return m;
}
test('middle-only vertex changes retain full CPU backing and exact restored GPU data',()=>{
  const w=water(),m=meshFixture([1,2,3,4,5,6]),owner=m.state().owner;
  const result=w.uploadSurfaceVertexData(m,'position',[1,2,8,4,5,6],3);
  assert.equal(result.changed,true);assert.equal(result.bytes,24);
  assert.deepEqual(m.state().calls,['update']);assert.equal(m.state().owner,owner);
  m.rebuild();assert.deepEqual(Array.from(m.state().gpu),[1,2,8,4,5,6]);
  assert.equal(w.surfaceMeshUpdate.estimatedUploadBytes,24);
});
test('prefix-only edit does not truncate Babylon CPU recovery data',()=>{
  const w=water(),m=meshFixture([1,2,3,4]);
  w.uploadSurfaceVertexData(m,'color',[5,2,3,4],4);
  m.rebuild();assert.deepEqual(Array.from(m.state().gpu),[5,2,3,4]);
  assert.equal(m.state().data.length,4);
});
test('identical float32 payload skips upload even when original JS values differ below float32 precision',()=>{
  const w=water(),m=meshFixture([1.1,2.2,3.3]);
  const result=w.uploadSurfaceVertexData(m,'position',[1.1,2.2,3.3],3);
  assert.equal(result.changed,false);assert.equal(result.bytes,0);
  assert.deepEqual(m.state().calls,[]);
});
test('successive same-size updates never replace owner or lose CPU data',()=>{
  const w=water(),m=meshFixture([1,2,3,4,5,6]),owner=m.state().owner;
  for(let i=0;i<20;i++){
    const next=[1,2,i+.1,4,5,6];
    w.uploadSurfaceVertexData(m,'position',next,3);
    m.rebuild();assert.deepEqual(Array.from(m.state().gpu),Array.from(Float32Array.from(next)));
    assert.equal(m.state().owner,owner);
  }
  assert.ok(m.state().calls.every(c=>c==='update'));
});
test('true layout change uses full replacement',()=>{
  const w=water(),m=meshFixture([1,2,3]);
  w.uploadSurfaceVertexData(m,'position',[1,2,3,4,5,6],3);
  assert.deepEqual(m.state().calls,['replace']);m.rebuild();
  assert.deepEqual(Array.from(m.state().gpu),[1,2,3,4,5,6]);
});
test('non-updatable buffer is replaced rather than pretending upload succeeded',()=>{
  const w=water(),m=meshFixture([1,2,3],false);
  w.uploadSurfaceVertexData(m,'position',[1,2,4],3);
  assert.deepEqual(m.state().calls,['replace']);m.rebuild();assert.equal(m.state().gpu[2],4);
});
function accumulator(w,points,owners){
  const out=w.createSurfaceVertexAccumulator();
  points.forEach((p,i)=>{
    out.positions.push(...p);out.uvs.push(p[0],p[2]);out.colors.push(.1,.2,.3,.4);
    out.vertexContactTiles.push([owners[i]]);out.storedVertexAuthority.push(owners[i].waterDepth>0);
    out.waveWeights.push(.6-i*.01);out.waterDepths.push(owners[i].waterDepth);out.sourceWeights.push(.3);out.sourcePhases.push(.2);
    out.flowXSum.push(i);out.flowZSum.push(i+1);out.flowSpeedSum.push(.4);out.flowSampleCount.push(1);
  });return out;
}
test('conforming no-alias geometry stays untouched',()=>{
  const w=water();w.surfaceEdgeContinuous=(a,b)=>a===b;
  const tile={waterDepth:1},out=accumulator(w,[[0,0,0],[1,0,0],[0,0,1]],[tile,tile,tile]);
  const before=plain(out),polys=[[0,1,2]];
  assert.equal(w.closeSurfaceVertexContacts(out,new Map(),polys,new Map()),0);
  assert.deepEqual(plain(out),before);assert.deepEqual(polys,[[0,1,2]]);
});
test('exact coincident float32 XYZ welds and remaps polygons',()=>{
  const w=water();w.surfaceEdgeContinuous=()=>false;
  const a={waterDepth:1},b={waterDepth:0},c={waterDepth:1};
  const out=accumulator(w,[[1,2,3],[1+1e-10,2,3],[3,2,1]],[a,b,c]);
  const polys=[[0,1,2]];
  assert.equal(w.closeSurfaceVertexContacts(out,new Map(),polys,new Map()),1);
  assert.deepEqual(polys,[[0,0,1]]);assert.equal(out.positions.length,6);
  assert.equal(out.flowSampleCount[0],2);assert.equal(out.storedVertexAuthority[0],true);
});
test('disconnected cliff levels are not welded at identical XZ',()=>{
  const w=water();w.surfaceEdgeContinuous=()=>false;
  const a={waterDepth:1},b={waterDepth:1};
  const out=accumulator(w,[[1,2,3],[1,4,3]],[a,b]);
  const cache=new Map([['sameXZ',[{index:0,tiles:[a]},{index:1,tiles:[b]}]]]);
  assert.equal(w.closeSurfaceVertexContacts(out,cache,[],new Map()),0);
});
test('continuous D/D aliases retain authoritative hydrology height',()=>{
  const w=water();w.surfaceEdgeContinuous=()=>true;w.waterLevelAtWorld=()=>7;
  const a={waterDepth:1},b={waterDepth:1};
  const out=accumulator(w,[[1,2,3],[1,4,3]],[a,b]);
  const cache=new Map([['sameXZ',[{index:0,tiles:[a]},{index:1,tiles:[b]}]]]);
  assert.equal(w.closeSurfaceVertexContacts(out,cache,[],new Map()),1);
  assert.equal(out.positions[1],7.016);
});
test('motion attributes omit only arrays not consumed by refresh or CPU waves',()=>{
  const w=water();const owners=[{waterDepth:.25},{waterDepth:.75},{waterDepth:1.5}];
  const out=accumulator(w,[[0,0,0],[1,0,0],[0,0,1]],owners),shore=[.125,.5,1];
  const full=w.surfaceMotionAttributes(out,true,shore),cpu=w.surfaceMotionAttributes(out,false,shore);
  for(const key of ['vertexFlowX','vertexFlowZ','vertexFlowSpeeds'])assert.deepEqual(full[key],cpu[key]);
  assert.equal(full.waterAnim.length,12);assert.equal(full.waterSource.length,6);
  // The new shader consumes one vec4 (original x/z plus depth and shore
  // distance), not a parallel copy of the retired vec2. Preserve all values.
  assert.deepEqual(Array.from(full.waterBaseXZDepthShore),[0,0,.25,.125,1,0,.75,.5,0,1,1.5,1]);
  assert.equal(full.minShore,.125);assert.equal(cpu.minShore,1);
  assert.ok(!('waterBaseXZ' in full)&&!('waterBaseXZ' in cpu));
  for(const key of ['waterAnim','waterBaseXZDepthShore','waterSource'])assert.equal(cpu[key].length,0);
});
test('precomputed component signature retains exact sample-cache identity',()=>{
  const w=water(),tile={x:1,y:2,waterDepth:1},polygons=[[{x:1,z:2,level:3}]];
  const component={id:'a'},sources=[{x:3,z:4,rate:.1}];
  const metrics=()=>({tilesReused:0,verticesReused:0,tilesEvaluated:0,verticesEvaluated:0,elapsedMs:0});
  const reuse={previous:new Map(),next:new Map(),dirtyKeys:new Set(),metrics:metrics()};
  const first=w.preparedSurfaceTileSamples(component,tile,polygons,null,sources,null,reuse);
  const reuse2={previous:reuse.next,next:new Map(),dirtyKeys:new Set(),metrics:metrics()};
  const second=w.preparedSurfaceTileSamples(component,tile,polygons,null,sources,null,reuse2,'[[3,4,0.1]]');
  assert.equal(second,first);
  assert.equal(reuse2.metrics.tilesReused,1);
});
const depth=t=>Math.max(0,Number(t?.waterDepth||0)),clamp=x=>Math.max(0,Math.min(1,Number(x||0)));
const smooth=x=>{const t=clamp(x);return t*t*(3-2*t)};
function oldShore(r,tile,byKey,ox=0,oz=0){
  if(!tile||depth(tile)>0)return 0;
  const px=Math.max(-.5,Math.min(.5,Number(ox||0))),pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
  let ground=null;const sampleGround=()=>ground==null?(ground=r.sampleRenderedHeight(tile,byKey,px,pz)):ground;
  const edgeContacts=new Map();
  const contactFor=(water,distance)=>{
    const level=r.waterSurfaceOf(water);if(level==null)return 0;
    const edge=1-smooth(Math.max(0,distance)/.48);if(edge<=0)return 0;
    const height=1-smooth(Math.abs(sampleGround()-level)/.65);
    return clamp(edge*height*smooth(depth(water)/.12));
  };
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const water=r.tileAt(byKey,tile.x+dx,tile.y+dy),distance=.5-px*dx-pz*dy,contact=contactFor(water,distance);
    if(contact>0)edgeContacts.set(`${dx},${dy}`,contact);
  }
  let dry=1;for(const contact of edgeContacts.values())dry*=1-contact;
  let contact=1-dry;
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const sideX=edgeContacts.get(`${sx},0`)||0,sideZ=edgeContacts.get(`0,${sz}`)||0;
    if(sideX<=0&&sideZ<=0)continue;
    const diagonal=r.tileAt(byKey,tile.x+sx,tile.y+sz);
    if(r.waterSurfaceOf(diagonal)==null)continue;
    const dx=.5-px*sx,dz=.5-pz*sz;
    const radial=Math.hypot(Math.max(0,dx),Math.max(0,dz));
    const corner=contactFor(diagonal,radial)*Math.max(sideX,sideZ);
    contact=1-(1-contact)*(1-corner);
  }
  return clamp(contact);
}
function oldWeights(r,tile,byKey,ox=0,oz=0){
  const computeWeights=(value,bed)=>{
    if(bed)return[0,(bed.SILT||0)+(bed.SOIL||0),(bed.ROCK||0)+(bed.GRAVEL||0),bed.SAND||0];
    const terrain=r.baseTerrainOf(value);
    if(terrain==='SAND')return[0,0,0,1];
    if(terrain==='HIGH_GROUND'||terrain==='WALL')return[0,0,1,0];
    if(terrain==='MUD'||terrain==='WATER')return[0,1,0,0];
    if(terrain==='FOREST')return[.72,.28,0,0];
    return[1,0,0,0];
  };
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const bed=TerrainMaterial.bedComposition(tile),local=computeWeights(tile,bed);
  if(bed||depth(tile)>0)return local;
  const px=Math.max(-.5,Math.min(.5,Number(ox||0))),pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
  const sx=Math.sign(px),sz=Math.sign(pz),tx=r.surfaceBlendAmount(px),tz=r.surfaceBlendAmount(pz);
  const connected=(from,to)=>!!to&&depth(to)<=0&&r.canSlope(from,to);
  const rawX=sx?r.tileAt(byKey,tile.x+sx,tile.y):null,rawZ=sz?r.tileAt(byKey,tile.x,tile.y+sz):null;
  const xTile=connected(tile,rawX)?rawX:tile,zTile=connected(tile,rawZ)?rawZ:tile;
  let diagonal=tile;
  if(sx&&sz){
    const candidate=r.tileAt(byKey,tile.x+sx,tile.y+sz);
    const joinsX=candidate&&rawX&&connected(rawX,candidate),joinsZ=candidate&&rawZ&&connected(rawZ,candidate);
    if(candidate&&depth(candidate)<=0&&(joinsX||joinsZ))diagonal=candidate;
    else if(xTile!==tile)diagonal=xTile;else if(zTile!==tile)diagonal=zTile;
  }
  const weights=t=>computeWeights(t,TerrainMaterial.bedComposition(t));
  return mix(mix(local,weights(xTile),tx),mix(weights(zTile),weights(diagonal),tx),tz);
}
function mapFixture(){
  const tiles=[],types=['PLAIN','FOREST','HIGH_GROUND','SAND','MUD','WALL'];
  let seed=7341;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  for(let y=0;y<22;y++)for(let x=0;x<32;x++){
    const elevation=Math.floor(rnd()*3)*.25,waterDepth=rnd()<.6?rnd()*.3:0;
    tiles.push({x,y,elevation,waterDepth,waterSurfaceZ:elevation+waterDepth,
      terrain:types[Math.floor(rnd()*types.length)],...(rnd()<.2?{bed:{SAND:.2,ROCK:.3,SILT:.5}}:{})});
  }
  return{tiles,byKey:new Map(tiles.map(t=>[`${t.x},${t.y}`,t]))};
}
test('XL 704-cell map: every shoreline sample remains exactly equal to old implementation',()=>{
  const r=new Resolver();r.sampleRenderedHeight=(t,m,ox,oz)=>t.elevation+(ox+oz)*.04;
  const {tiles,byKey}=mapFixture();
  for(const tile of tiles)for(const x of [-.5,-.125,.125,.5])for(const y of [-.5,-.125,.125,.5]){
    assert.equal(r.shoreContactAt(tile,byKey,x,y),oldShore(r,tile,byKey,x,y));
  }
});
test('XL 704-cell map: every material pixel remains equal with or without original base-weight cache',()=>{
  const r=new Resolver(),{tiles,byKey}=mapFixture(),weights=new Map();
  for(const tile of tiles)for(const x of [-.375,-.125,.125,.375])for(const y of [-.375,-.125,.125,.375]){
    const expected=oldWeights(r,tile,byKey,x,y);
    assert.deepEqual(Array.from(r.materialWeightsAt(tile,byKey,x,y)),expected);
    assert.deepEqual(Array.from(r.materialWeightsAt(tile,byKey,x,y,weights)),expected);
  }
});
