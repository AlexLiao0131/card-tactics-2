import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../../js/visual-surface-resolver.js',import.meta.url),'utf8')
  .replace(/^import .*;[ \t]*\r?$/gm,'').replace(/^export (class|const|function) /gm,'$1 ');
const TerrainMaterial={bedMaterials:['ROCK','GRAVEL','SILT','SOIL','SAND'],
  bedComposition:t=>t?.bed??null,baseTerrain:t=>t?.terrain,bedLabel:t=>t?.bedLabel,
  of:t=>t?.material,isRock:t=>t?.material==='ROCK'};
const ctx={TerrainMaterial,VOLCANIC_FACIES:{},TILE_SIZE:1,ELEVATION_HEIGHT:1};
vm.runInNewContext(code+'\n;globalThis.Resolver=VisualSurfaceResolver',ctx);
const Resolver=ctx.Resolver;
const offsets=[-.5,-1/6,1/6,.5];
const elevation=t=>Number(t?.elevation||0);
// Exact arithmetic and order of the previous public height sampler.
function oldRingHeight(centerHeight,ring,ox,oz){
  const px=Math.max(-.5,Math.min(.5,Number(ox||0)));
  const pz=Math.max(-.5,Math.min(.5,Number(oz||0)));
  if(Math.abs(px)<=1e-8&&Math.abs(pz)<=1e-8)return Number(centerHeight||0);
  const center={x:0,z:0,height:Number(centerHeight||0)};
  for(let i=0;i<ring.length;i++){
    const b={x:Number(ring[i].ox),z:Number(ring[i].oz),height:Number(ring[i].height)};
    const next=ring[(i+1)%ring.length];
    const c={x:Number(next.ox),z:Number(next.oz),height:Number(next.height)};
    const denom=(b.z-c.z)*(center.x-c.x)+(c.x-b.x)*(center.z-c.z);
    if(Math.abs(denom)<=1e-8)continue;
    const wa=((b.z-c.z)*(px-c.x)+(c.x-b.x)*(pz-c.z))/denom;
    const wb=((c.z-center.z)*(px-c.x)+(center.x-c.x)*(pz-c.z))/denom;
    const wc=1-wa-wb;
    if(wa>=-1e-6&&wb>=-1e-6&&wc>=-1e-6)return wa*center.height+wb*b.height+wc*c.height;
  }
  return center.height;
}
function oldSample(r,tile,byKey,ox=0,oz=0){
  if(!tile)return 0;
  const x=Math.max(-.5,Math.min(.5,ox)),z=Math.max(-.5,Math.min(.5,oz));
  const col=Math.min(2,Math.floor((x+.5)*3)),row=Math.min(2,Math.floor((z+.5)*3));
  const u=(x-offsets[col])*3,v=(z-offsets[row])*3,ring=r.ringSamples(tile,byKey,true);
  const h=(c,q)=>oldRingHeight(elevation(tile),ring,offsets[c],offsets[q]);
  const nw=h(col,row),ne=h(col+1,row),sw=h(col,row+1),se=h(col+1,row+1);
  if(((Number(tile.x)+Number(tile.y)+row+col)&1)===0)
    return u>=v?nw*(1-u)+ne*(u-v)+se*v:nw*(1-v)+se*u+sw*(v-u);
  return u+v<=1?nw*(1-u-v)+ne*u+sw*v:ne*(1-v)+se*(u+v-1)+sw*(1-u);
}
function fixture(w=32,h=22){
  let seed=78231;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296;
  const tiles=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)tiles.push({x,y,elevation:Math.round(rnd()*20)/4-1,terrain:'PLAIN',waterDepth:rnd()*.7});
  return {tiles,byKey:new Map(tiles.map(t=>[`${t.x},${t.y}`,t]))};
}
test('XL terrain, exact 45,056 rendered samples including edge, cliff, and interior points',()=>{
  const r=new Resolver(),old=new Resolver(),{tiles,byKey}=fixture();
  const coords=[-.5,-.4,-1/6,0,.1,1/6,.4,.5];
  for(const t of tiles)for(const x of coords)for(const y of coords)
    assert.equal(r.sampleRenderedHeight(t,byKey,x,y),oldSample(old,t,byKey,x,y));
});
test('one ring calculation and at most 16 barycentric vertex calculations for 64 points on one tile',()=>{
  const r=new Resolver(),{tiles,byKey}=fixture(4,4),t=tiles[5];
  let rings=0,vertices=0;
  const origRing=r.ringSamples,origVertex=r.sampleHeightFromRing;
  r.ringSamples=function(...args){rings++;return origRing.apply(this,args)};
  r.sampleHeightFromRing=function(...args){vertices++;return origVertex.apply(this,args)};
  const coords=[-.5,-.4,-1/6,0,.1,1/6,.4,.5];
  for(const x of coords)for(const z of coords)r.sampleRenderedHeight(t,byKey,x,z);
  assert.equal(rings,1);assert.equal(vertices,16);
});
test('same mutable snapshot, changed neighbor elevation invalidates the exact ring',()=>{
  const r=new Resolver(),old=new Resolver(),{tiles,byKey}=fixture(3,3),t=tiles[4];
  for(const cell of tiles)cell.elevation=0;
  const first=r.sampleRenderedHeight(t,byKey,.5,0);
  tiles[5].elevation=1;
  const next=r.sampleRenderedHeight(t,byKey,.5,0);
  assert.notEqual(next,first);assert.equal(next,oldSample(old,t,byKey,.5,0));
});
test('center elevation, removed/added neighbor, and slope threshold all invalidate',()=>{
  const r=new Resolver(),old=new Resolver(),{tiles,byKey}=fixture(3,3),t=tiles[4];
  for(const cell of tiles)cell.elevation=0;
  const check=()=>assert.equal(r.sampleRenderedHeight(t,byKey,.5,.5),oldSample(old,t,byKey,.5,.5));
  check();let before=r.heightPatchFor(t,byKey);
  t.elevation=.5;check();assert.notEqual(r.heightPatchFor(t,byKey),before);
  before=r.heightPatchFor(t,byKey);byKey.delete('2,2');check();assert.notEqual(r.heightPatchFor(t,byKey),before);
  before=r.heightPatchFor(t,byKey);byKey.set('2,2',tiles[8]);check();assert.notEqual(r.heightPatchFor(t,byKey),before);
  before=r.heightPatchFor(t,byKey);r.maxVisualSlopeDelta=old.maxVisualSlopeDelta=.1;check();assert.notEqual(r.heightPatchFor(t,byKey),before);
});
test('new neighbor objects with identical heights can safely reuse; altered heights do not',()=>{
  const r=new Resolver(),old=new Resolver(),{tiles,byKey}=fixture(3,3),t=tiles[4];
  const before=r.heightPatchFor(t,byKey);
  const next=new Map([...byKey].map(([key,cell])=>[key,{...cell,waterDepth:10}]));
  assert.equal(r.heightPatchFor(t,next),before);
  next.get('2,1').elevation+=.123;
  assert.notEqual(r.heightPatchFor(t,next),before);
  assert.equal(r.sampleRenderedHeight(t,next,.3,.2),oldSample(old,t,next,.3,.2));
});
test('no reuse for malformed neighbor coordinates',()=>{
  const r=new Resolver(),old=new Resolver(),{tiles,byKey}=fixture(3,3),t=tiles[4];
  byKey.set('2,1',{...tiles[5],x:7});
  const a=r.heightPatchFor(t,byKey),b=r.heightPatchFor(t,byKey);
  assert.notEqual(a,b);
  assert.equal(r.sampleRenderedHeight(t,byKey,.3,.2),oldSample(old,t,byKey,.3,.2));
});
test('publication boundary releases the prior patch cache',()=>{
  const r=new Resolver(),{tiles,byKey}=fixture(3,3),t=tiles[4];
  const cache=r.renderedHeightPatchCache,before=r.heightPatchFor(t,byKey);
  r.beginPublishedSurfaceSampling();
  assert.notEqual(r.renderedHeightPatchCache,cache);
  assert.notEqual(r.heightPatchFor(t,byKey),before);
  const cache2=r.renderedHeightPatchCache;
  r.clearRenderedSurfaceGeometry();
  assert.notEqual(r.renderedHeightPatchCache,cache2);
});
test('generic height-only query matches old full-color ring but never asks for color',()=>{
  const r=new Resolver(),old=new Resolver(),{tiles,byKey}=fixture(4,4);
  r.colorOf=()=>{throw Error('height sampler must not ask for color')};
  for(const t of tiles)for(const x of [-.5,0,.25,.5])for(const z of [-.5,0,.25,.5]){
    const expected=oldRingHeight(elevation(t),old.ringSamples(t,byKey),x,z);
    assert.equal(r.sampleHeight(t,byKey,x,z),expected);
  }
});
test('height cache stores no tile or map references in values',()=>{
  const r=new Resolver(),{tiles,byKey}=fixture(3,3),t=tiles[4];
  r.sampleRenderedHeight(t,byKey,.25,.25);
  const p=r.renderedHeightPatchCache.get(t);
  assert.equal(p.levels.length,8);assert.equal(p.heights.length,16);assert.equal(p.ring.length,8);
  for(const entry of p.ring)assert.deepEqual(Object.keys(entry).sort(),['height','ox','oz']);
  assert.ok(p.levels.every(v=>v===null||typeof v==='number'));
});

test('each changed neighbor preserves the old patch and invalid grids never replace it',()=>{
  const r=new Resolver(),{tiles,byKey}=fixture(3,3),center=tiles[4];
  for(const n of tiles){
    if(n===center)continue;
    const key=n.x+','+n.y,old=r.heightPatchFor(center,byKey),before=[...old.levels];
    byKey.set(key,{...n,elevation:Number(n.elevation||0)+1});
    const next=r.heightPatchFor(center,byKey);
    assert.notEqual(old,next);
    assert.deepEqual([...old.levels],before);
    assert.equal(next,r.heightPatchFor(center,byKey));
    for(const bad of [{...n,x:999},{...n,elevation:Infinity},{...n,elevation:'bad'}]){
      byKey.set(key,bad);
      assert.notEqual(r.heightPatchFor(center,byKey),r.heightPatchFor(center,byKey));
      assert.equal(r.renderedHeightPatchCache.get(center),next);
    }
    byKey.delete(key);
    const missing=r.heightPatchFor(center,byKey);
    assert.notEqual(next,missing);
    byKey.set(key,n);
    assert.notEqual(r.heightPatchFor(center,byKey),missing);
  }
  const prior=r.renderedHeightPatchCache;
  r.beginPublishedSurfaceSampling();
  assert.notEqual(prior,r.renderedHeightPatchCache);
  assert.equal(r.renderedHeightPatchCache.has(center),false);
});
