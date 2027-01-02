import test from 'node:test';
import assert from 'node:assert/strict';
import {VisualSurfaceResolver} from '../../js/visual-surface-resolver.js';
import {TILE_SIZE,ELEVATION_HEIGHT} from '../../js/coordinate-system.js';

function floor(resolver,tile){
 const half=TILE_SIZE/2,x=tile.x*TILE_SIZE,z=tile.y*TILE_SIZE;
 const a={x:x-half,y:0,z:z-half},b={x:x+half,y:0,z:z-half};
 const c={x:x+half,y:0,z:z+half},d={x:x-half,y:0,z:z+half};
 resolver.registerRenderedSurfaceGeometry(tile,{triangles:[[a,b,c],[a,c,d]]});
}
const area=points=>Math.abs(points.reduce((sum,p,i)=>{
 const q=points[(i+1)%points.length];return sum+p.x*q.z-p.z*q.x;
},0))/2;
const areaOn=(shapes,id)=>shapes.filter(p=>p.tile===id).reduce((sum,p)=>sum+area(p.points),0);

test('shallow breath residue follows real transport ports without filling the tile; deep molten ground stays broad',()=>{
 const resolver=new VisualSurfaceResolver();
 const flame={x:0,y:0,elevation:0,lavaDepth:.15,lavaBreathFilm:true,lavaOutflows:[{x:1,y:0,volume:.03}]};
 const wing={x:1,y:0,elevation:0,lavaDepth:.1,lavaBreathFilm:true};
 const deep={x:2,y:0,elevation:0,lavaDepth:.75};
 const dry={x:0,y:1,elevation:0,lavaDepth:0};
 for(const tile of [flame,wing,deep,dry])floor(resolver,tile);
 const surfaces=resolver.moltenSurfaceGeometry([flame,wing,deep,dry]);
 for(const lava of [flame,wing]){
  const dryBorderVisible=areaOn(surfaces.polygons,lava);
  assert.ok(dryBorderVisible>0&&dryBorderVisible<TILE_SIZE**2/2,'narrow irregular film in shallow lava cells');
  const seam=surfaces.polygons.filter(p=>p.tile===lava).flatMap(p=>p.points)
   .filter(p=>Math.abs(p.x-TILE_SIZE/2)<.000001);
  assert.ok(seam.length>=2,'the measured positive edge meets the neighboring film');
  assert.ok(seam.every(p=>Math.abs(p.z)<.15*TILE_SIZE),'port narrows to the real seam');
 }
 assert.equal(areaOn(surfaces.polygons,deep),TILE_SIZE**2,'deep hazard remains full on flat terrain');
 assert.equal(areaOn(surfaces.polygons,dry),0);
 assert.equal(flame.lavaDepth,.15,'drawing cannot alter simulation');
 flame.lavaOutflows=[];
 const unlinked=resolver.moltenSurfaceGeometry([flame,wing,deep,dry]);
 assert.ok(unlinked.polygons.filter(p=>p.tile===flame).flatMap(p=>p.points).every(p=>p.x<TILE_SIZE*.4),
  'without a positive transport edge the film does not claim the seam');
});

test('four measured ports leave dry corner gaps instead of filling a convex blanket',()=>{
 const resolver=new VisualSurfaceResolver(),coords=[[0,1],[2,1],[1,0],[1,2]];
 const hub={x:1,y:1,elevation:0,lavaDepth:.26,lavaBreathFilm:true,
  lavaOutflows:coords.map(([x,y])=>({x,y,volume:.2}))};
 const tiles=[hub,...coords.map(([x,y])=>({x,y,elevation:0,lavaDepth:.3,lavaBreathFilm:true}))];
 for(const t of tiles)floor(resolver,t);
 const surface=resolver.moltenSurfaceGeometry(tiles);
 const hubVerts=surface.polygons.filter(p=>p.tile===hub).flatMap(p=>p.points);
 const corner=p=>Math.abs(p.x-TILE_SIZE)>.36*TILE_SIZE&&Math.abs(p.z-TILE_SIZE)>.36*TILE_SIZE;
 assert.ok(hubVerts.length>4&&!hubVerts.some(corner));
 assert.ok(areaOn(surface.polygons,hub)<TILE_SIZE**2/2);
});

test('a zero-width contact at a ridge is not a connected molten seam; real measured runoff bridges it',()=>{
 const resolver=new VisualSurfaceResolver(),f={x:0,y:0,elevation:0,lavaDepth:.25,
  lavaOutflows:[{x:1,y:0,volume:.12}]},t={x:1,y:0,elevation:0,lavaDepth:.25};
 const h=TILE_SIZE/2,level=.25*ELEVATION_HEIGHT;
 const ridge={x:h,y:level,z:0};
 const a={x:-h,y:0,z:-h},b={x:h,y:level+h,z:-h},c={x:h,y:level+h,z:h},d={x:-h,y:0,z:h},m={x:0,y:0,z:0};
 const e={x:3*h,y:0,z:-h},g={x:3*h,y:0,z:h},n={x:2*h,y:0,z:0};
 resolver.registerRenderedSurfaceGeometry(f,{triangles:[[a,b,m],[b,ridge,m],[ridge,c,m],[c,d,m],[d,a,m]]});
 resolver.registerRenderedSurfaceGeometry(t,{triangles:[[b,e,n],[e,g,n],[g,c,n],[c,ridge,n],[ridge,b,n]]});
 const surfaces=resolver.moltenSurfaceGeometry([f,t]);
 assert.ok(surfaces.polygons.length>0);
 for(const p of surfaces.polygons){
  const seam=p.points.filter(v=>Math.abs(v.x-h)<1e-6);
  assert.ok(seam.every(v=>Math.abs(v.z)<1e-6));
 }
 assert.ok(surfaces.runoff.length>0,'point contact requires a real transport corridor');
 assert.ok(surfaces.runoff.every(p=>p.tile===f||p.tile===t));
 assert.ok(surfaces.runoff.flatMap(p=>p.points).every(p=>p.waterY>=p.y));
 f.lavaOutflows=[];
 assert.equal(resolver.moltenSurfaceGeometry([f,t]).runoff.length,0);
});
