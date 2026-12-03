import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL(`../../${p}`,import.meta.url),'utf8');
const overlayCode=read('js/unit-hud-overlay.js').replace(/^import .*;\s*$/gm,'').replace('export class UnitHudOverlay','class UnitHudOverlay')+'\n;globalThis.__overlay=UnitHudOverlay';
const shellCode=read('js/shell-ui.js').replace(/^import .*;\s*$/gm,'').replace('export class ShellUI','class ShellUI')+'\n;globalThis.__shell=ShellUI';
function fixture(storage=new Map(),blockedStorage=false){
  let projects=0;
  const ids=new Map();
  const make=tag=>({tag,style:{},dataset:{},hidden:false,children:[],isConnected:true,classes:new Set(),events:{},
    set id(v){this._id=v;ids.set(v,this)},get id(){return this._id},
    classList:{toggle(){}},appendChild(child){this.children.push(child);child.isConnected=true;return child;},
    append(...children){children.forEach(ch=>this.appendChild(ch))},
    insertBefore(child,before){const at=this.children.indexOf(before);if(at<0)this.appendChild(child);else this.children.splice(at,0,child);},
    remove(){this.removed=true;this.isConnected=false;},setAttribute(){},addEventListener(type,fn){this.events[type]=fn;},
    querySelector(){return null;},getBoundingClientRect(){return{left:0,top:0,width:1000,height:700}}});
  const battleScreen=make('div'),panel=make('div'),settings=make('section');
  ids.set('battleScreen',battleScreen);ids.set('settingsScreen',settings);settings.querySelector=s=>s==='.settings-panel'?panel:null;
  const document={getElementById:id=>ids.get(id)||null,createElement:make};
  const visual={units:{entries:new Map(),activeAnimations:new Map(),animationQueues:new Map()},visualPending:()=>false};
  const callbacks=[];
  const scene={getTransformMatrix:()=>({}),onDisposeObservable:{addOnce(fn){callbacks.push(fn);}}};
  visual.scene=scene;
  class Vector3{constructor(x,y,z){Object.assign(this,{x,y,z});}static Project(p){projects++;return{x:500+p.x*40,y:350-p.y*40+p.z*12,z:.5};}}
  const context={document,performance:{now:()=>1000},BABYLON:{Vector3,Matrix:{Identity:()=>({})}},TILE_SIZE:2,ELEVATION_HEIGHT:.8,UNIT_VISUAL_HEIGHT:1.6,
    localStorage:{getItem:k=>{if(blockedStorage)throw Error('blocked');return storage.get(k)??null;},setItem:(k,v)=>{if(blockedStorage)throw Error('blocked');storage.set(k,v)}}};
  context.globalThis=context;vm.runInNewContext(overlayCode,context);context.UnitHudOverlay=context.__overlay;vm.runInNewContext(shellCode,context);
  const Overlay=context.__overlay;
  const hud=new Overlay(scene,{getRenderWidth:()=>1000,getRenderHeight:()=>700},make('canvas'),{viewport:{toGlobal:()=>({})},getDirection:()=>new Vector3(1,0,0)},visual);
  const setRoster=units=>{hud.units=units;hud.syncHealthBars();hud.updateFrame();};
  const root=(x,y,z)=>({position:{x,y,z},getAbsolutePosition(){return this.position},isDisposed:()=>false,isEnabled:()=>true});
  return{Overlay,hud,visual,root,setRoster,projects:()=>projects,dispose:()=>callbacks.forEach(fn=>fn()),panel,ids,Shell:context.__shell};
}
const unit=(id,hp=100,extra={})=>({id,hp,maxHp:100,team:'PLAYER',...extra});
test('foot bar uses the animated root and resizes with zoom/footprint; HP tone and length update without replacing nodes',()=>{
  const {hud,visual,root,setRoster}=fixture();
  const r=root(2,1.6,3);visual.units.entries.set('a',{root:r,kind:'FIGURE'});
  setRoster([unit('a',80)]);const bar=hud.healthBars.get('a');
  assert.equal(bar.node.hidden,false);assert.equal(bar.fill.style.transform,'scaleX(0.8)');assert.equal(bar.node.dataset.hpTone,'healthy');
  assert.equal(bar.node.style.transform,'translate3d(580px,328px,0) translateX(-50%)');
  assert.equal(bar.node.style.width,'64px');
  r.position.x=4;r.position.y=2.4;setRoster([unit('a',40,{team:'ENEMY',footprint:{width:2,height:2}})]);
  assert.equal(hud.healthBars.get('a'),bar);assert.equal(bar.fill.style.transform,'scaleX(0.4)');assert.equal(bar.node.dataset.hpTone,'warning');assert.equal(bar.node.dataset.team,'ENEMY');
  assert.equal(bar.node.style.width,'128px');assert.equal(bar.node.style.transform,'translate3d(660px,296px,0) translateX(-50%)');
  r.position.x=5;hud.updateFrame();assert.match(bar.node.style.transform,/700px/);
  setRoster([unit('a',25)]);assert.equal(bar.node.dataset.hpTone,'danger');
});
test('capsule anchors to its foot and visible divers anchor to the surface',()=>{
  const {hud,visual,root,setRoster}=fixture();
  visual.units.entries.set('cap',{root:root(0,2.4,0),kind:'CAPSULE',height:1.6});
  visual.units.entries.set('diver',{root:root(1,-1,0),kind:'FIGURE'});
  setRoster([unit('cap'),unit('diver',60,{verticalMode:'DIVING',verticalSurfaceZ:2})]);
  assert.equal(hud.healthBars.get('cap').node.style.transform,'translate3d(500px,292px,0) translateX(-50%)');
  assert.equal(hud.healthBars.get('diver').node.style.transform,'translate3d(540px,292px,0) translateX(-50%)');
});
test('only snapshot-authorized living units receive bars; hidden and dead units remove meters even if mesh is retained',()=>{
  const {hud,visual,root,setRoster}=fixture();
  for(const id of ['a','enemy','zero','dead','hidden'])visual.units.entries.set(id,{root:root(0,0,0),kind:'FIGURE'});
  setRoster([unit('a'),unit('enemy'),unit('zero',0),unit('dead',1,{alive:false}),unit('not-ready')]);
  assert.deepEqual([...hud.healthBars.keys()],['a','enemy','not-ready']);assert.equal(hud.healthBars.get('not-ready').node.hidden,true);
  const old=hud.healthBars.get('enemy').node;
  setRoster([unit('a'),unit('not-ready',0)]);
  assert.equal(old.removed,true);assert.deepEqual([...hud.healthBars.keys()],['a']);
  visual.units.entries.get('a').root.isEnabled=()=>false;hud.updateFrame();assert.equal(hud.healthBars.get('a').node.hidden,true);
});
test('setting defaults on, disables all bar projection, persists across reload, and does not remove floats or inspector nodes',()=>{
  const store=new Map();const {Overlay,hud,visual,root,setRoster,projects,dispose}=fixture(store);
  visual.units.entries.set('a',{root:root(0,0,0),kind:'FIGURE'});setRoster([unit('a')]);
  assert.equal(Overlay.healthBarsEnabled(),true);const old=hud.healthBars.get('a').node;
  const floatNode={remove(){this.removed=true}};hud.floats.push({node:floatNode});
  const inspector={node:{hidden:false}};hud.nodes.set("inspector",inspector);
  Overlay.setHealthBarsEnabled(false);assert.equal(old.removed,true);assert.equal(hud.healthBars.size,0);assert.equal(floatNode.removed,undefined);assert.equal(hud.nodes.get("inspector"),inspector);
  hud.floats=[];const n=projects();hud.updateFrame();setRoster([unit('a',50)]);assert.equal(projects(),n);
  const reloaded=fixture(store);assert.equal(reloaded.Overlay.healthBarsEnabled(),false);
  Overlay.setHealthBarsEnabled(true);assert.equal(hud.healthBars.size,1);assert.equal(hud.healthBars.get('a').ratio,.5);
  dispose();assert.equal(hud.healthBars.size,0);Overlay.setHealthBarsEnabled(false);Overlay.setHealthBarsEnabled(true);assert.equal(hud.healthBars.size,0);
});
test('PvP second seat uses official friendlyToViewer relation and does not recolor neutral units',()=>{
  const {hud,setRoster}=fixture();
  setRoster([unit('self',100,{team:'ENEMY',friendlyToViewer:true}),unit('other',100,{team:'PLAYER',friendlyToViewer:false}),unit('monster',100,{team:'NEUTRAL',friendlyToViewer:false})]);
  assert.equal(hud.healthBars.get('self').node.dataset.team,'PLAYER');
  assert.equal(hud.healthBars.get('other').node.dataset.team,'ENEMY');
  assert.equal(hud.healthBars.get('monster').node.dataset.team,'NEUTRAL');
});
test('existing settings panel has one persistent checkbox; change applies even when storage is blocked',()=>{
  const {Overlay,Shell,panel,ids}=fixture(new Map(),true);const shell=Object.create(Shell.prototype);
  shell.bindHealthBarSetting();shell.bindHealthBarSetting();assert.equal(panel.children.length,1);
  const toggle=ids.get('unitHealthBarsToggle');assert.equal(toggle.checked,true);toggle.checked=false;toggle.events.change();assert.equal(Overlay.healthBarsEnabled(),false);
  toggle.checked=true;toggle.events.change();assert.equal(Overlay.healthBarsEnabled(),true);
});
test('all official modes use one HUD module and stylesheet; overlay is non-interactive',()=>{
  const shell=read('js/shell-ui.js'),renderer=read('js/babylon-renderer.js'),css=read('css/unit-hud.css');
  assert.match(shell,/unit-hud-overlay\.js\?v=20261203-foot-hp-owner/);assert.match(renderer,/unit-hud-overlay\.js\?v=20261203-foot-hp-owner/);
  assert.match(renderer,/new UnitHudOverlay\(this\.scene,this\.engine,canvas,this\.camera\.camera,this\.vfxManager\)/);
  assert.doesNotMatch(read('js/unit-hud-overlay.js'),/visualManagerFor/);
  assert.match(shell,/this\.bindHealthBarSetting\(\)/);assert.match(renderer,/this\.unitHud\.sync\(state\)/);assert.match(renderer,/this\.unitHud\.updateFrame\(\)/);
  for(const html of ['index.html','battletestindex.html'])assert.match(read(html),/unit-hud\.css\?v=20261203-foot-hp/);
  assert.match(css,/\.unit-foot-hp\{[^}]*pointer-events:none/);assert.match(css,/\.unit-foot-hp\[hidden\]\{display:none\}/);
});

test('real ESM URL variants have separate VFX registries; HUD uses the actual renderer-owned instance',async()=>{
  const source=read('js/babylon-renderer.js');
  const vfxPath=source.match(/import\s*\{ VfxManager \}\s*from\s*"([^"]+)"/)?.[1];
  const hudPath=source.match(/import\s*\{ UnitHudOverlay \}\s*from\s*"([^"]+)"/)?.[1];
  assert.ok(vfxPath&&hudPath);
  const js=new URL('../../js/',import.meta.url);
  const canonical=await import(new URL('vfx-manager.js',js));
  const loaded=await import(new URL(vfxPath,js));
  const {UnitHudOverlay}=await import(new URL(hudPath,js));
  assert.notEqual(canonical.VfxManager,loaded.VfxManager,'reproduce production URL identity split');
  const oldB=globalThis.BABYLON,oldD=globalThis.document;
  class Vec{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}static Project(p){return{x:500+p.x*40,y:350-p.y*40+p.z*12,z:.5};}}
  class Node{constructor(name){this.name=name;this.position={};this.rotation={};this.scaling={};}setEnabled(){}dispose(){}}
  class Mat{constructor(name){this.name=name;}dispose(){}}
  class Color{constructor(r,g,b){Object.assign(this,{r,g,b});}}
  const builder={};for(const name of ['CreateBox','CreateSphere','CreateTorus','CreateTube','CreateCylinder','CreatePlane','CreateLines'])builder[name]=id=>new Node(id);
  const make=()=>({style:{},dataset:{},children:[],hidden:false,isConnected:true,classList:{toggle(){}},appendChild(n){this.children.push(n);return n},setAttribute(){},remove(){this.isConnected=false;},getBoundingClientRect(){return{left:0,top:0,width:1000,height:700};}});
  const screen=make();
  globalThis.BABYLON={TransformNode:Node,MeshBuilder:builder,StandardMaterial:Mat,Color3:Color,Vector3:Vec,Engine:{ALPHA_ADD:1},Matrix:{Identity:()=>({})}};
  globalThis.document={getElementById:id=>id==='battleScreen'?screen:null,createElement:make};
  try{
    const scene={onDisposeObservable:{addOnce(){}},getTransformMatrix:()=>({})};
    const pose={x:2,y:0,z:1};
    const units={entries:new Map([['hero',{root:{position:pose},kind:'FIGURE'}]])};
    const manager=new loaded.VfxManager(scene,{units});
    assert.equal(loaded.visualManagerFor(scene),manager);
    assert.equal(canonical.visualManagerFor(scene),null,'the old HUD registry could not see the live manager');
    const engine={getRenderWidth:()=>1000,getRenderHeight:()=>700},camera={viewport:{toGlobal:()=>({})},getDirection:()=>new Vec(1,0,0)};
    assert.throws(()=>new UnitHudOverlay(scene,engine,make(),camera),/scene-owned VfxManager/);
    assert.throws(()=>new UnitHudOverlay({},engine,make(),camera,manager),/scene-owned VfxManager/);
    const hud=new UnitHudOverlay(scene,engine,make(),camera,manager);
    hud.units=[unit('hero')];hud.syncHealthBars();hud.updateFrame();
    const bar=hud.healthBars.get('hero');assert.equal(bar.node.hidden,false);
    assert.equal(hud.diagnostics().visibleHealthBars,1);assert.equal(hud.diagnostics().visualOwnerConnected,true);
    const before=bar.node.style.transform;pose.x=4;hud.updateFrame();assert.notEqual(bar.node.style.transform,before);
    hud.units=[];hud.syncHealthBars();assert.equal(hud.diagnostics().visibleHealthBars,0);
    hud.dispose();
  }finally{globalThis.BABYLON=oldB;globalThis.document=oldD;}
});
