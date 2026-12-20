import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
const root=fileURLToPath(new URL('../../js/',import.meta.url));
const load=(dir,name,symbol,extra={})=>{
 const ctx={performance,TILE_SIZE:1,ELEVATION_HEIGHT:1,VOLCANIC_FACIES:{},VOLCANO:{geology:{basementDepth:3}},
  TerrainMaterial:{bedMaterials:['ROCK','GRAVEL','SILT','SOIL','SAND'],bedComposition:t=>t?.bed??null,
    bedSignature:t=>JSON.stringify(t?.bed??null),baseTerrain:t=>t?.dryTerrain||t?.terrain,bedLabel:t=>t?.bedLabel,
    of:t=>t?.material,isRock:t=>t?.material==='ROCK'},
  getSceneGraphicsProfile:()=>({id:'performance'}),isMobileGraphicsDevice:()=>true,
  SURFACE_RENDER_ORDER:{},CONNECTED_STORED_WATER_MAX_DROP:.18,hasStoredWaterDepth:t=>Number(t?.waterDepth||0)>.0001,...extra};
 const code=readFileSync(join(dir,name),'utf8').replace(/^import .*;[ \t]*\r?$/gm,'').replace(/^export (class|const|function) /gm,'$1 ');
 vm.runInNewContext(code+`\n;globalThis.__result={cls:${symbol},colors:typeof VISUAL_TERRAIN_COLORS==='undefined'?null:VISUAL_TERRAIN_COLORS};`,ctx,{filename:name});
 return ctx.__result;
};
class Mesh{
 constructor(name){this.name=name;this.buffers={};this.indices=[];this.calls=[];this.metadata={};}
 getVerticesData(k){return this.buffers[k]}
 getVertexBuffer(k){return this.buffers[k]?{isUpdatable:()=>true}:null}
 getIndices(){return this.indices}
 getTotalVertices(){return (this.buffers.position?.length||0)/3}
 setVerticesData(k,v){this.buffers[k]=v;this.calls.push(['set',k]);}
 updateVerticesData(k,v){this.buffers[k]=v;this.calls.push(['update',k]);}
 setIndices(v){this.indices=v;this.calls.push(['indices']);}
 dispose(){this.disposed=true;this.calls.push(['dispose']);}
 isDisposed(){return this.disposed===true}
}
class VertexData{
 applyToMesh(m){for(const [k,n] of [['position','positions'],['normal','normals'],['uv','uvs'],['color','colors']])if(this[n])m.setVerticesData(k,this[n]);m.setIndices(this.indices);}
}
const B={Mesh,VertexData,VertexBuffer:{PositionKind:'position',NormalKind:'normal',UVKind:'uv',ColorKind:'color'}};
function terrainFixture(dir=root){
 const R=load(dir,'visual-surface-resolver.js','VisualSurfaceResolver');
 const T=load(dir,'terrain-renderer.js','TerrainRenderer',{BABYLON:B,VisualSurfaceResolver:R.cls,VISUAL_TERRAIN_COLORS:R.colors}).cls;
 const t=Object.create(T.prototype);
 Object.assign(t,{scene:{},surfaceResolver:new R.cls(),textureBounds:{minX:-.5,minY:-.5,spanX:32,spanY:22},
  meshes:new Map(),surfaceColorBindings:[],cliffColorBindings:[],landformFragments:{surface:new Map(),cliffs:new Map()},
  landformWork:{surfaceRebuilt:0,surfaceReused:0,cliffRebuilt:0,cliffReused:0,topologyReused:0,topologyUploads:0},
  updateCounts:{surfaceBuilds:0,cliffBuilds:0},colorInvalidationAudit:{},materialTileSignatures:new Map(),
  materialPixels:null,materialMapBounds:null,textureSignature:'',surfaceMaterial:{mixTexture1:{getSize:()=>({width:128,height:88}),update(p){this.pixels=p;this.uploads=(this.uploads||0)+1}}},detailTextures:[],cliffMaterial:{}});
 return t;
}
function grid(){
 let seed=7154;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const tiles=[];for(let y=0;y<22;y++)for(let x=0;x<32;x++){
  const elevation=Math.floor(rand()*4)*.7,waterDepth=rand()<.4?rand()*.3:0;
  tiles.push({x,y,elevation,waterDepth,waterSurfaceZ:elevation+waterDepth,soilMoisture:rand()*.4,soilCapacity:.45,terrain:rand()<.4?'FOREST':'PLAIN'});
 }
 return tiles;
}
const map=tiles=>new Map(tiles.map(t=>[`${t.x},${t.y}`,t]));
const plain=x=>JSON.parse(JSON.stringify(x));
function build(t,tiles,old){
 const by=map(tiles);
 const surface=t.buildSurface(tiles,by,old?.surface);
 const cliffs=t.buildCliffs(tiles,by,old?.cliffs);
 t.meshes.set('surface',surface);if(cliffs)t.meshes.set('cliffs',cliffs);
 return{surface,cliffs};
}
function snapshot(t,meshes){
 return plain({surface:meshes.surface.buffers,surfaceIndices:meshes.surface.indices,
 cliffs:meshes.cliffs?.buffers,cliffIndices:meshes.cliffs?.indices,
 surfaceBindings:t.surfaceColorBindings,cliffBindings:t.cliffColorBindings,
 publishedSurface:[...t.surfaceResolver.renderedSurfaceGeometry],
 publishedCliffs:[...t.surfaceResolver.renderedCliffGeometry]});
}
test('same topology and exact CPU payload keep existing Babylon buffers',()=>{
 const t=terrainFixture(),m=new Mesh('test'),out={positions:[1,2,3,4,5,6,7,8,9],normals:[0,1,0,0,1,0,0,1,0],uvs:[0,0,1,0,1,1],indices:[0,1,2]};
 t.commitLandformMesh(m,null,out,'surface');m.calls=[];
 assert.equal(t.commitLandformMesh(m,m,out,'surface'),true);
 assert.deepEqual(m.calls,[]);
 const next={...out,positions:out.positions.slice()};next.positions[3]+=1;
 t.commitLandformMesh(m,m,next,'surface');
 assert.deepEqual(m.calls,[['update','position']]);
 assert.deepEqual(m.getVerticesData('position'),next.positions);
});
test('preallocated terrain merge preserves fragment order, double precision and binding offsets',()=>{
 const t=terrainFixture(),fragments=new Map();
 for(let i=0;i<4;i++)fragments.set('tile'+i,{out:{positions:[i+.123456789,2,3],normals:[0,1,0],colors:[.1,.2,.3,1],uvs:[0,1],indices:[0]},binding:{key:'tile'+i,samples:[],vertices:[{offset:0,sample:0,lightFactor:1}]}});
 const out=t.mergeLandformFragments(fragments,'surface');
 assert.deepEqual(plain(out.indices),[0,1,2,3]);
 assert.equal(out.positions[0],.123456789);assert.equal(out.positions[9],3+.123456789);
 assert.deepEqual(plain(t.surfaceColorBindings.map(b=>b.vertices[0].offset)),[0,4,8,12]);
 assert.equal(out.positions.length,12);assert.equal(out.colors.length,16);
});
test('terrain material map computes changed signatures but skips byte-identical RawTexture uploads',()=>{
 const t=terrainFixture(),tiles=grid(),tex=t.surfaceMaterial.mixTexture1;
 t.syncMaterialMap(tiles,map(tiles));assert.equal(tex.uploads,1);
 const old=t.materialPixels.slice();
 const tile=tiles.find(t=>t.waterDepth===0&&t.terrain==='PLAIN');tile.material='changed-label';
 t.syncMaterialMap(tiles,map(tiles));assert.equal(tex.uploads,1);
 assert.deepEqual(t.materialPixels,old);
 tile.terrain='FOREST';t.syncMaterialMap(tiles,map(tiles));assert.equal(tex.uploads,2);
 assert.notDeepEqual(t.materialPixels,old);
});
test('one-publication shoreline edge cache returns exactly equal color results',()=>{
 const t=terrainFixture(),r=t.surfaceResolver,tiles=grid(),by=map(tiles),cache=new Map();
 let calls=0;const old=r.transitionColorAt.bind(r);r.transitionColorAt=(...args)=>{calls++;return old(...args)};
 const samples=[-.5,-1/6,1/6,.5];
 const expected=[];for(const tile of tiles)for(const ox of samples)for(const oz of samples)expected.push(plain(r.surfaceColorAt(tile,by,ox,oz)));
 const uncached=calls;calls=0;let i=0;
 for(const tile of tiles)for(const ox of samples)for(const oz of samples)assert.deepEqual(plain(r.surfaceColorAt(tile,by,ox,oz,cache)),expected[i++]);
 assert.ok(calls<uncached);console.log('EDGE_COLOR',JSON.stringify({uncached,cached:calls,samples:i}));
});
const W=load(root,'water-renderer.js','WaterRenderer',{BABYLON:B}).cls;
test('obsolete water and runoff owners retire before any replacement allocation',()=>{
 const w=Object.create(W.prototype),log=[],metrics={disposed:0};
 const make=id=>({dispose(){log.push('dispose:'+id);this.dead=true},isDisposed(){return !!this.dead}});
 const keep=make('keep'),old=make('old'),dead=make('dead');dead.dead=true;
 const prev=new Map([['keep',keep],['old',old],['dead',dead]]);
 w.retireObsoleteWaterMeshes(prev,new Set(['keep','new']),metrics);log.push('allocate:new');
 assert.deepEqual(log,['dispose:old','allocate:new']);assert.equal(metrics.disposed,2);
 assert.deepEqual([...prev.keys()],['keep']);assert.equal(prev.get('keep'),keep);
});
test('frozen water wave attributes skip unchanged uploads and retain full backing on freeze/thaw',()=>{
 const w=Object.create(W.prototype),m=new Mesh('water');
 w.surfaceMeshUpdate={attributeUploads:0,estimatedUploadBytes:0,vertexBufferUploads:0,vertexBufferUploadBytes:0};
 w.gpuSurfaceWaves=true;
 // Map instance must belong to the actual WaterRenderer vm realm, matching browser use.
 const realmMap=W.prototype.constructor.constructor('return Map')();
 m.metadata={tileIndexRanges:new realmMap([['0,0',{startIndex:0,indexCount:3}]])};m.indices=[0,1,2];
 const entry={mesh:m,basePositions:new Float32Array(9),authoredWaveWeights:Float32Array.of(.5,.6,.7),authoredSourceWeights:Float32Array.of(.1,.2,.3),waveWeights:new Float32Array(3),sourceWeights:new Float32Array(3),sourcePhases:Float32Array.of(0,1,2),flowX:Float32Array.of(1,1,1),flowZ:Float32Array.of(0,0,0),flowSpeeds:Float32Array.of(.3,.3,.3),frozenWaveSignature:null};
 w.surfaceAnimations=new Map([['water',entry]]);
 const dry={map:{tiles:[{x:0,y:0,waterDepth:.1,iceThickness:0}]}};
 const ice={map:{tiles:[{x:0,y:0,waterDepth:.1,iceThickness:1}]}};
 w.syncFrozenSurfaceWaves(dry);assert.equal(w.surfaceMeshUpdate.attributeUploads,2);
 entry.frozenWaveSignature=null;w.syncFrozenSurfaceWaves(dry);assert.equal(w.surfaceMeshUpdate.attributeUploads,2);
 w.syncFrozenSurfaceWaves(ice);assert.equal(w.surfaceMeshUpdate.attributeUploads,4);
 assert.deepEqual(Array.from(entry.waveWeights),[0,0,0]);assert.equal(m.getVerticesData('waterAnim').length,12);
 w.syncFrozenSurfaceWaves(dry);assert.equal(w.surfaceMeshUpdate.attributeUploads,6);
 assert.deepEqual(Array.from(entry.waveWeights),Array.from(entry.authoredWaveWeights));
 w.gpuSurfaceWaves=false;w.syncFrozenSurfaceWaves(ice);assert.equal(w.surfaceMeshUpdate.attributeUploads,6);
 assert.deepEqual(Array.from(entry.sourceWeights),[0,0,0]);
});
test('XL terrain actual builders preserve all geometry, buffer and published triangle outputs vs original', {skip:!process.env.CT2_BASE_JS},()=>{
 const old=terrainFixture(process.env.CT2_BASE_JS),next=terrainFixture(),tiles=grid();
 let a=build(old,tiles),b=build(next,tiles);assert.deepEqual(snapshot(next,b),snapshot(old,a));
 // A localized elevation edit exercises old/new fragment reuse and offset changes.
 const tile=tiles[11*32+16];tile.elevation+=1.4;
 a=build(old,tiles,a);b=build(next,tiles,b);assert.deepEqual(snapshot(next,b),snapshot(old,a));
 // Wetness/color-only refresh keeps actual geometry, published triangles and all buffer values.
 for(let i=0;i<tiles.length;i+=3){tiles[i].waterDepth=.2;tiles[i].waterSurfaceZ=tiles[i].elevation+.2;tiles[i].soilMoisture=.45;}
 const by=map(tiles);old.updateSurfaceColors(by);next.updateSurfaceColors(by);old.updateCliffColors(by);next.updateCliffColors(by);
 assert.deepEqual(snapshot(next,b),snapshot(old,a));
 console.log('XL_TERRAIN_MATCH',JSON.stringify({tiles:tiles.length,surfaceVertices:b.surface.getTotalVertices(),cliffVertices:b.cliffs.getTotalVertices()}));
});

test('actual WaterRenderer.sync retires obsolete components before the new surface and runoff builds',()=>{
 const w=Object.create(W.prototype),log=[],t={x:0,y:0,waterDepth:.5},component={id:'new',group:'visible',tiles:[t]};
 const owner=id=>({metadata:{},dispose(){log.push('dispose:'+id);this.dead=true},isDisposed(){return !!this.dead}});
 const priorSurface=owner('oldSurface'),priorRunoff=owner('oldRunoff');
 for(const key of ['surfaceMeshes','surfaceAnimations','surfaceMeshSignatures','surfaceGeometrySignatures','surfaceComponentMembership',
   'surfaceComponentSourceSignatures','surfaceComponentGeometryVersions','surfacePolygonTriangulations','surfaceTileOwnedPolygons','surfaceTopologyLayouts',
   'sheetFlowNetwork','sheetFlowSurfaces','sheetFlowMeshes','surfacePresentation','surfaceTileInputSignatures','cascades','cascadeMeshSignatures',
   'runoffs','runoffMeshSignatures','sourceFootprints','publishedWaterTileTriangles'])w[key]=new Map();
 w.surfaceMeshes.set('old',priorSurface);w.runoffs.set('oldRunoff',priorRunoff);
 w.surfaceTopologyLayouts.set('old',{});w.surfaceSignature='previous';w.publishedSurfaceSourcesSignature='[]';
 Object.assign(w,{visualInputAudit:{syncs:0},seamAuditRevision:0,publishedWaterGeometryRevision:0,componentGeometryVersionSerial:0,
   surfaceRebuildHistory:[],lastWaterVisualInput:null,wind:{strength:0},gpuSurfaceWaves:false,
   surfaceResolver:{beginPublishedSurfaceSampling(){},presentationWaterSurfaces(){return new Map([['0,0',{tile:t,stored:true,polygons:[]}]])}},
   syncMolten(){},setWind(){},waterTiles(){return[t]},runoffEdges(){return[{id:'newRunoff',runoffSegments:[{start:0,end:1}]}]},
   cascadeEdges(){return[]},activeHydrologySources(){return[]},surfaceSignatureFor(){return 'newSignature'},
   allByKey(){return new Map([['0,0',t]])},surfaceTileInputs(){return new Map([['0,0','[]']])},
   surfaceInputChangeReasons(){return{}},changedSurfaceTileKeys(){return new Set(['0,0'])},
   presentationComponents(){return[component]},canReuseUnchangedSurfaceComponent(){return false},
   componentSurfacePolygons(){return{tiles:[]}},componentHydrologySources(){return[]},
   surfaceMeshSignatureFor(){return 'newMeshSig'},surfaceGeometrySignatureFor(){return 'newGeoSig'},
   resetWaterSeamRegistry(){},surfaceComponentMembershipSignature(){return 'newMember'},
   buildSurface(){log.push('build:newSurface');return owner('newSurface')},
   syncFrozenSurfaceWaves(){},syncRogueWaveEvents(){},syncWhirlpools(){},
   runoffMeshSignatureFor(){return 'newRunoffSig'},buildRunoff(){log.push('build:newRunoff');return owner('newRunoff')},
   sourceFootprintSignatureFor(){return 'none'}});
 w.sync({map:{tiles:[t],objects:[]},revision:2,round:11});
 assert.ok(log.indexOf('dispose:oldSurface')<log.indexOf('build:newSurface'));
 assert.ok(log.indexOf('dispose:oldRunoff')<log.indexOf('build:newRunoff'));
 assert.equal(w.surfaceMeshUpdate.disposed,1);assert.equal(w.runoffMeshUpdate.disposed,1);
 assert.equal(w.surfaceMeshes.has('old'),false);assert.equal(w.surfaceTopologyLayouts.has('old'),false);
 assert.equal(w.surfaceMeshes.has('new'),true);assert.equal(w.runoffs.has('newRunoff'),true);
});
