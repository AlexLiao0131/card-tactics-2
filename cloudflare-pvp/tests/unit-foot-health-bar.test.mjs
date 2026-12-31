import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {UnitRenderer} from '../../js/unit-renderer.js';
import {TILE_SIZE,ELEVATION_HEIGHT} from '../../js/coordinate-system.js';
const read=p=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');
const u=(id,hp=100,extra={})=>({id,hp,maxHp:100,team:'PLAYER',x:0,y:0,...extra});
function fixture(){
  const prev=globalThis.BABYLON;let builds=0,samples=0;
  class Color{constructor(r,g,b){Object.assign(this,{r,g,b});}static Black(){return new Color(0,0,0);}}
  class Mesh{constructor(name){this.name=name;this.rotation={y:0};this.enabled=true;this.updates=0;builds++;}setEnabled(v){this.enabled=v;}updateVerticesData(kind,positions,extents){assert.equal(extents,true);this.updates++;this.positions=Array.from(positions);}}
  class VertexData{applyToMesh(mesh,updatable){assert.equal(updatable,true);mesh.indices=this.indices;mesh.positions=Array.from(this.positions);}}
  globalThis.BABYLON={Color3:Color,Mesh,VertexData,VertexBuffer:{PositionKind:'position'}};
  const r=Object.create(UnitRenderer.prototype);Object.assign(r,{scene:{},entries:new Map(),groundHealthEnabled:true,groundHealthTarget:null,markerTiles:new Map(),markerSurfaceRevision:0});r.mat=(name,color)=>({name,color});
  const resolver={renderedSurfaceGeometryRevision:1,sampleRenderedHeight(tile,tiles,ox,oz){samples++;return tile.elevation+ox*.2;},waterSurfaceOf:tile=>tile.waterSurfaceZ??null};r.markerTerrain={surfaceResolver:resolver};
  const state={map:{id:'a',tiles:Array.from({length:25},(_,i)=>({x:i%5,y:Math.floor(i/5),elevation:1}))},units:[]};r.syncGroundMarkerSurface(state);
  const add=unit=>{const root={position:{x:unit.x*TILE_SIZE,y:ELEVATION_HEIGHT,z:unit.y*TILE_SIZE},rotation:{y:0}},pointer={position:{},setEnabled(v){this.enabled=v;}};const e={facingMarker:{root,meshes:[pointer]},lastUnit:unit};r.entries.set(unit.id,e);state.units.push(unit);r.syncGroundMarker(e,unit);return e;};
  const update=(entry,unit)=>{entry.lastUnit=unit;r.syncGroundMarker(entry,unit);};
  return{r,state,add,update,resolver,builds:()=>builds,samples:()=>samples,restore:()=>{globalThis.BABYLON=prev;}};
}
function withFixture(fn){const f=fixture();try{fn(f);}finally{f.restore();}}
const on=(e,k)=>e.groundMarker?.[k]?.enabled===true;
const tone=(e,k)=>e.groundMarker[k].mesh.material.name;
test('only clicked unit gets HP ring; enemy and neutral are inspectable; empty tile clears',()=>withFixture(({r,state,add,builds})=>{
  const a=add(u('a',100,{x:1,y:1})),b=add(u('b',50,{team:'ENEMY',friendlyToViewer:false,x:2,y:1})),c=add(u('c',20,{team:'NEUTRAL',x:3,y:1}));
  assert.equal(builds(),3);for(const e of [a,b,c]){assert.equal(on(e,'outer'),true);assert.equal(on(e,'health'),false);}
  r.pickGroundHealthTarget(1,1,state);assert.equal(on(a,'health'),true);assert.equal(on(b,'health'),false);assert.match(tone(a,'health'),/healthy$/);assert.equal(on(a,'track'),false);
  r.pickGroundHealthTarget(2,1,state);assert.equal(on(a,'health'),false);assert.equal(on(b,'health'),true);assert.equal(on(b,'track'),true);assert.match(tone(b,'health'),/warning$/);
  r.pickGroundHealthTarget(3,1,state);assert.equal(on(b,'health'),false);assert.equal(on(c,'health'),true);assert.match(tone(c,'health'),/danger$/);
  r.pickGroundHealthTarget(4,4,state);assert.equal(on(c,'health'),false);assert.equal(on(c,'outer'),true);
}));
test('health colors independent of viewer-relative team, including seat two; reuse meshes and exact ratio',()=>withFixture(({r,state,add,update})=>{
  const a=add(u('a',80,{team:'ENEMY',friendlyToViewer:true,x:1,y:1}));assert.match(tone(a,'outer'),/player$/);
  r.pickGroundHealthTarget(1,1,state);const band=a.groundMarker.health;assert.match(tone(a,'health'),/healthy$/);assert.equal(a.groundMarkerRatio,.8);
  update(a,u('a',40,{team:'PLAYER',friendlyToViewer:false,x:1,y:1}));assert.equal(a.groundMarker.health,band);assert.match(tone(a,'outer'),/enemy$/);assert.match(tone(a,'health'),/warning$/);assert.equal(a.groundMarkerRatio,.4);
  const end=band.positions.length-6,angle=.4*Math.PI*2;assert.ok(Math.abs(band.positions[end]-Math.sin(angle)*band.radii[0]*TILE_SIZE*a.groundMarkerScale)<1e-6);
  update(a,u('a',20,{team:'NEUTRAL',friendlyToViewer:false,x:1,y:1}));assert.match(tone(a,'outer'),/neutral$/);assert.match(tone(a,'health'),/danger$/);
  assert.equal(band.mesh.isPickable,false);assert.equal(band.mesh.metadata.castShadow,false);assert.equal(band.mesh.parent,a.facingMarker.root);
}));
test('surface vertices follow exact sampled ground/water and animated anchor; unchanged frame avoids geometry writes',()=>withFixture(({r,state,add,samples,resolver})=>{
  const a=add(u('a',60,{x:1,y:1}));r.pickGroundHealthTarget(1,1,state);const band=a.groundMarker.health,root=a.facingMarker.root;
  const y=band.positions[1]+root.position.y;assert.ok(Math.abs(y-(ELEVATION_HEIGHT+.045))<1e-6);
  const n=band.mesh.updates,before=samples();r.refreshGroundMarker(a);assert.equal(band.mesh.updates,n);assert.equal(samples(),before);
  root.position.x+=.1;root.position.y+=2;r.refreshGroundMarker(a);assert.ok(band.mesh.updates>n);assert.ok(band.positions[1]+root.position.y<root.position.y);
  state.map.tiles[6].waterSurfaceZ=3;resolver.renderedSurfaceGeometryRevision++;r.refreshGroundMarker(a);assert.ok(Math.abs(band.positions[1]+root.position.y-(3*ELEVATION_HEIGHT+.045))<1e-6);
  root.rotation.y=Math.PI/2;r.refreshGroundMarker(a);assert.equal(band.mesh.rotation.y,-Math.PI/2);
}));
test('settings disable inner bands without hiding team ring and re-enable only focused character',()=>withFixture(({r,state,add,builds})=>{
  const a=add(u('a',60,{x:1,y:1})),b=add(u('b',80,{x:2,y:1}));r.setHealthBarsEnabled(false);r.pickGroundHealthTarget(1,1,state);assert.equal(builds(),2);assert.equal(on(a,'outer'),true);assert.equal(on(a,'health'),false);
  r.setHealthBarsEnabled(true);assert.equal(on(a,'health'),true);assert.equal(on(b,'health'),false);r.setHealthBarsEnabled(false);assert.equal(on(a,'health'),false);assert.equal(on(a,'outer'),true);
}));
test('large footprint can be inspected from any occupied cell; dead or hidden retained entry loses marker',()=>withFixture(({r,state,add,update})=>{
  const a=add(u('a',50,{x:1,y:1,footprint:{width:2,height:2}}));r.pickGroundHealthTarget(2,2,state);assert.equal(on(a,'health'),true);assert.equal(a.groundMarkerScale,2);
  r.hideGroundMarker(a);assert.equal(on(a,'outer'),false);assert.equal(on(a,'health'),false);assert.equal(r.groundHealthTarget,null);
  update(a,u('a',0));assert.equal(on(a,'outer'),false);
  const b=add(u('b',70,{x:3,y:3}));r.pickGroundHealthTarget(3,3,state);assert.equal(on(b,'health'),true);r.syncGroundMarkerSurface({map:{id:'new',tiles:[]}});r.refreshGroundMarker(b);assert.equal(on(b,'health'),false);
}));
test('existing preference persists and broadcasts with one settings checkbox; old overlay no longer creates bars',()=>{
  const store=new Map(),listeners=[],ids=new Map(),panel={children:[],querySelector:()=>null,insertBefore(n){this.children.push(n);}};
  const make=()=>({children:[],append(...n){this.children.push(...n);},set id(v){ids.set(v,this);},addEventListener(type,fn){this[type]=fn;}});
  const ctx={document:{getElementById:id=>id==='settingsScreen'?{querySelector:()=>panel}:ids.get(id),createElement:make},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}};ctx.globalThis=ctx;
  const strip=(code,klass)=>code.replace(/^import .*;\s*$/gm,'').replace('export class '+klass,'class '+klass)+'\n;globalThis.'+klass+'='+klass;
  vm.runInNewContext(strip(read('js/unit-hud-overlay.js'),'UnitHudOverlay'),ctx);vm.runInNewContext(strip(read('js/shell-ui.js'),'ShellUI'),ctx);
  const O=ctx.UnitHudOverlay,S=Object.create(ctx.ShellUI.prototype),unsubscribe=O.subscribeHealthBars(v=>listeners.push(v));S.bindHealthBarSetting();S.bindHealthBarSetting();assert.equal(panel.children.length,1);
  const input=ids.get('unitHealthBarsToggle');assert.equal(input.checked,true);input.checked=false;input.change();assert.deepEqual(listeners,[false]);assert.equal(store.get('cardtactics:display:unit-health-bars'),'0');unsubscribe();O.setHealthBarsEnabled(true);assert.deepEqual(listeners,[false]);
  assert.doesNotMatch(read('js/unit-hud-overlay.js'),/syncHealthBars|unit-foot-hp|updateHealthBarPositions/);assert.doesNotMatch(read('css/unit-hud.css'),/\.unit-foot-hp/);
});
test('production wiring uses shared renderer terrain and actual tap callback; aim drag cannot focus HP',()=>{
  const s=read('js/babylon-renderer.js');assert.match(s,/new UnitRenderer\(this\.scene,\{terrain:this\.terrain\}\)/);assert.match(s,/UnitHudOverlay\.subscribeHealthBars\(enabled=>this\.units\.setHealthBarsEnabled\(enabled\)\)/);assert.match(s,/new UnitHudOverlay\(this\.scene,this\.engine,canvas,this\.camera\.camera,this\.vfxManager\)/);
  assert.match(s,/onTilePicked:\(x,y,options\)=>\{if\(!options\?\.aimOnly\)this\.units\.pickGroundHealthTarget\(x,y,this\.lastState\);return onTilePicked\?\.\(x,y,options\);\}/);
  const hudVersion=s.match(/unit-hud-overlay\.js\?v=([\w-]+)/)?.[1];
  assert.ok(hudVersion,'renderer must import a versioned shared HUD');
  assert.equal(read('js/shell-ui.js').match(/unit-hud-overlay\.js\?v=([\w-]+)/)?.[1],hudVersion);
  for(const page of ['index.html','battletestindex.html'])
    assert.equal(read(page).match(/unit-hud\.css\?v=([\w-]+)/)?.[1],hudVersion);
  assert.match(read('js/unit-renderer.js'),/if\(this\.hasDeathPending\(id\)\)\{this\.hideGroundMarker/);assert.match(read('js/unit-renderer.js'),/!visible\.has\(this\.groundHealthTarget\)/);
});

test('identical Float32 ring geometry on a new publication avoids redundant uploads but real surface changes still upload',()=>withFixture(({r,state,add,resolver,samples})=>{
  const a=add(u('a',60,{x:1,y:1})),band=a.groundMarker.outer;
  const n=band.mesh.updates,initial=Array.from(band.positions),before=samples();
  // A fresh immutable snapshot has a new revision even if only unrelated game fields changed.
  r.syncGroundMarkerSurface({map:{id:'a',tiles:state.map.tiles.map(t=>({...t}))}});
  r.refreshGroundMarker(a);
  assert.ok(samples()>before,'resample the authoritative surface');
  assert.equal(band.mesh.updates,n,'do not reupload identical Float32 vertices');
  assert.deepEqual(Array.from(band.positions),initial);
  resolver.renderedSurfaceGeometryRevision++;r.markerTiles.get('1,1').waterSurfaceZ=3;
  r.refreshGroundMarker(a);assert.equal(band.mesh.updates,n+1);
  assert.notDeepEqual(Array.from(band.positions),initial);
  assert.deepEqual(band.mesh.positions,Array.from(band.positions));
}));
