import test from 'node:test';
import assert from 'node:assert/strict';
import {VisualSurfaceResolver} from '../../js/visual-surface-resolver.js';

const OFFSETS=[-.5,-1/6,1/6,.5];
function fullColorPath(r,tile,byKey,ox,oz){
 const x=Math.max(-.5,Math.min(.5,ox)),z=Math.max(-.5,Math.min(.5,oz));
 const col=Math.min(2,Math.floor((x+.5)*3)),row=Math.min(2,Math.floor((z+.5)*3));
 const u=(x-OFFSETS[col])*3,v=(z-OFFSETS[row])*3,ring=r.ringSamples(tile,byKey);
 const height=(c,j)=>r.sampleHeightFromRing(r.elevationOf(tile),ring,OFFSETS[c],OFFSETS[j]);
 const topLeft=height(col,row),topRight=height(col+1,row);
 const bottomLeft=height(col,row+1),bottomRight=height(col+1,row+1);
 if(((tile.x+tile.y+row+col)&1)===0)
   return u>=v?topLeft*(1-u)+topRight*(u-v)+bottomRight*v:topLeft*(1-v)+bottomRight*u+bottomLeft*(v-u);
 return u+v<=1?topLeft*(1-u-v)+topRight*u+bottomLeft*v:topRight*(1-v)+bottomRight*(u+v-1)+bottomLeft*(1-u);
}
test('height-only slope sampling preserves the full-color surface triangles without mixing unused colors',()=>{
 const width=20,height=14,r=new VisualSurfaceResolver();
 const terrains=['PLAIN','FOREST','WATER','HIGH_GROUND','MUD','WALL'];
 const tiles=Array.from({length:width*height},(_,i)=>{
  const x=i%width,y=Math.floor(i/width),z=((x*13+y*17+x*y)%17)/4;
  const terrain=terrains[(x*7+y*11+x*y)%terrains.length];
  return {x,y,terrain,dryTerrain:terrain==='WATER'?'SAND':terrain,elevation:z,
   waterDepth:terrain==='WATER'?.32:0,waterSurfaceZ:terrain==='WATER'?z+.32:null,
   soilCapacity:1,soilMoisture:((x*71+y*29)%100)/100,material:terrain==='HIGH_GROUND'?'ROCK':'SOIL'};
 });
 const map=new Map(tiles.map(t=>[t.x+','+t.y,t]));
 const points=[[-.49,-.15],[.43,.48],[.5,.5],[-.5,0],[0,0],[1/6,-1/6]];
 const baseline=tiles.map(t=>points.map(p=>fullColorPath(r,t,map,...p)));
 assert.ok(r.ringSamples(tiles[0],map).every(sample=>Array.isArray(sample.color)));
 const omitColor=()=>assert.fail('height lookup must not evaluate terrain color');
 r.colorOf=omitColor;r.mixTileColors=omitColor;
 const candidate=tiles.map(t=>points.map(p=>r.sampleRenderedHeight(t,map,...p)));
 assert.deepEqual(candidate,baseline);
 assert.equal(r.sampleRenderedHeight(null,map),0);
});
