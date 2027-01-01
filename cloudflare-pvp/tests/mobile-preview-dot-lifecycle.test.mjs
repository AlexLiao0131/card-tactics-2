import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=name=>readFileSync(new URL('../../'+name,import.meta.url),'utf8');

function load(name,className,context={}){
  const sandbox={performance:{now:()=>1000},URL,...context};
  sandbox.globalThis=sandbox;
  const source=read(name).replace(/^import .*;\s*$/gm,'')
    .replace(/^export (function|class|const) /gm,'$1 ')
    .replaceAll('import.meta.url','"https://example.test/js/fixture.js"');
  vm.runInNewContext(source+`\n;globalThis.__subject=${className};`,sandbox,{filename:name});
  return {Class:sandbox.__subject,context:sandbox};
}
function dom(){
  let count=0,removed=0,peak=0;
  const node=tag=>{
    count++;
    const classes=new Set();
    return {tag,hidden:false,isConnected:true,style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}},
      dataset:{},children:[],classList:{toggle(k,v){v?classes.add(k):classes.delete(k)},remove(...keys){for(const k of keys)classes.delete(k)},contains(k){return classes.has(k)}},
      setAttribute(){},removeAttribute(k){delete this[k]},parentNode:null,
      appendChild(child){if(child.parentNode)child.remove();this.children.push(child);child.parentNode=this;child.isConnected=true;
        if(this.tag==='float-root')peak=Math.max(peak,this.children.length);return child;},
      append(...children){children.forEach(ch=>this.appendChild(ch))},
      replaceChildren(...children){this.replacements=(this.replacements||0)+1;for(const ch of [...this.children])ch.remove();this.append(...children)},
      remove(){if(this.parentNode){const a=this.parentNode.children;const i=a.indexOf(this);if(i>=0)a.splice(i,1);this.parentNode=null;}this.isConnected=false;removed++;},
      querySelectorAll(selector){const all=[];const walk=n=>{for(const ch of n.children){if(selector==='img'&&ch.tag==='img')all.push(ch);walk(ch);}};walk(this);return all;},
      querySelector(){return null},getBoundingClientRect(){return{left:0,top:0,width:1000,height:700}}};
  };
  const screen=node('screen');
  return {node,screen,document:{getElementById:()=>screen,createElement:node,createElementNS:(_,tag)=>node(tag),baseURI:'https://example.test/',body:{dataset:{}}},stats:()=>({count,removed,peak})};
}
function hudFixture(mobile=true){
  let now=1000;
  const d=dom(),scene={getTransformMatrix:()=>({})};
  const visual={scene,units:{entries:new Map(),activeAnimations:new Map(),animationQueues:new Map()},
    visualPending(action){return [...this.units.animationQueues.values()].some(q=>q.some(e=>e.sequence===action.sequence))}};
  const events=[];
  const {Class,context}=load('js/unit-hud-overlay.js','UnitHudOverlay',{
    document:d.document,navigator:{},isMobileGraphicsDevice:()=>mobile,performance:{now:()=>now},
    TILE_SIZE:1,ELEVATION_HEIGHT:1,UNIT_VISUAL_HEIGHT:2,
    BABYLON:{Vector3:class{constructor(x,y,z){Object.assign(this,{x,y,z})}static Project(p){return{x:p.x+100,y:p.y+100,z:.5}}},
      Matrix:{Identity:()=>({})}},
    resourceAppearance:()=>({color:'#123'}),resourceDisplayLabel:id=>id,
    UnitAnimationEngine:{statusIndicators:u=>u.effects||[]},
    CardTacticsDiagnostics:{isEnabled:()=>true,push:(type,data)=>events.push({type,data})}
  });
  const hud=new Class(scene,{getRenderWidth:()=>1000,getRenderHeight:()=>700},
    {getBoundingClientRect:()=>({left:0,top:0,width:1000,height:700})},{viewport:{toGlobal:()=>({})}},visual);
  hud.root.tag='float-root';
  const snapshot=units=>({map:{id:'map'},units,presentation:{}});
  return {hud,visual,d,events,context,snapshot,advance:ms=>now+=ms};
}
const unit=(id='target',hp=20)=>({id,name:id,team:'PLAYER',hp,maxHp:20,characterId:'test',x:1,y:1,resources:{blood:{value:1,max:3}},character:{weapons:{sword:{id:'sword',name:'Sword',weaponKind:'SWORD'}}},effects:[]});
const dot=(value=9,extra={})=>({type:'UNIT_FLOAT_TEXT',kind:'DOT',label:'流血',value,unitId:'target',x:1,y:1,renderZ:0,...extra});
test('no inspector DOM or portrait work for a 20-unit snapshot or subsequent DOT tick',()=>{
  const {hud,d,snapshot}=hudFixture();
  const units=Array.from({length:20},(_,i)=>unit('u'+i));
  const before=d.stats().count;
  hud.sync(snapshot(units));
  hud.sync(snapshot(units.map(u=>({...u,hp:8,effects:[{id:'BLEEDING',name:'流血',remaining:1}]}))));
  assert.equal(hud.nodes.size,0);assert.equal(d.stats().count,before);assert.equal(hud.units.length,20);
});
test('open inspector uses latest snapshot and HP-only updates retain equipment, resource and status nodes',()=>{
  const {hud,d,snapshot}=hudFixture();
  hud.sync(snapshot([unit('target',11),unit('other')]));
  const host=d.node('inspector');
  assert.equal(hud.mountInInspector('target',host),true);
  const panel=hud.nodes.get('target'),equipment=panel.equipment.children[0],resource=panel.resourceBox.children[0];
  assert.equal(panel.hp.textContent,'11/20');
  hud.sync(snapshot([unit('target',7),unit('other',4)]));
  assert.equal(panel.hp.textContent,'7/20');
  assert.equal(panel.equipment.children[0],equipment);
  assert.equal(panel.resourceBox.children[0],resource);
  assert.equal(panel.statuses.replacements,1);
  assert.equal(hud.nodes.size,1);
  assert.equal(hud.mountInInspector('target',host),true);
  assert.equal(hud.nodes.get('target'),panel);
});
test('DOT status duration updates status section only, without rebuilding equipment or resources',()=>{
  const {hud,d,snapshot}=hudFixture();
  const u=unit();u.effects=[{id:'BLEEDING',name:'流血',remaining:2}];
  hud.sync(snapshot([u]));hud.mountInInspector('target',d.node('inspector'));
  const p=hud.nodes.get('target'),status=p.statuses.children[0],eq=p.equipment.children[0];
  hud.sync(snapshot([{...u,hp:10,effects:[{...u.effects[0],remaining:1}]}]));
  assert.notEqual(p.statuses.children[0],status);
  assert.equal(p.equipment.children[0],eq);
  assert.equal(p.resourceBox.replacements,1);
});
test('closing, switching and defeat release inspector DOM and callbacks',()=>{
  const {hud,d,snapshot}=hudFixture();
  hud.sync(snapshot([unit(),unit('other')]));
  const host=d.node('inspector');
  hud.mountInInspector('target',host);
  const old=hud.nodes.get('target');old.image.src='example.png';
  hud.mountInInspector('other',host);
  assert.equal(hud.nodes.size,1);assert.equal(old.image.src,undefined);
  assert.equal(old.image.onload,null);assert.equal(old.node.isConnected,false);
  hud.sync(snapshot([unit()]));
  assert.equal(hud.nodes.size,0);assert.equal(hud.inspectorUnitId,null);
  hud.mountInInspector('target',host);hud.releaseInspectorHud();
  assert.equal(hud.nodes.size,0);
});
test('a map change clears old inspector and retained results',()=>{
  const {hud,d,snapshot}=hudFixture();
  hud.sync(snapshot([unit()]));hud.mountInInspector('target',d.node('inspector'));
  hud.presentEvents([dot()]);
  hud.sync({map:{id:'new'},units:[unit()],presentation:{}});
  assert.equal(hud.nodes.size,0);assert.equal(hud.floats.length,0);
});
test('mass DOT mounts only last 40 results; no transient 100-node burst',()=>{
  const {hud,d,snapshot,events}=hudFixture();
  hud.sync(snapshot([unit()]));
  const before=d.stats().count;
  hud.presentEvents(Array.from({length:100},(_,i)=>dot(i+1)));
  assert.equal(d.stats().count-before,40);
  assert.equal(d.stats().peak,40);
  assert.equal(hud.floats.length,40);
  assert.equal(hud.floats[0].node.textContent,'流血 -61');
  assert.equal(hud.floats.at(-1).node.textContent,'流血 -100');
  assert.equal(events.at(-1).type,'HUD_DOT_FLOAT_BATCH');
  assert.equal(events.at(-1).data.dropped,60);
  hud.presentEvents([dot(101)]);
  assert.equal(d.stats().peak,40);
  assert.equal(hud.floats.at(-1).node.textContent,'流血 -101');
});
test('mobile DOT uses same projected position/lifetime, no forced 3D transform or layer hint',()=>{
  const {hud,snapshot,advance}=hudFixture(true);
  hud.sync(snapshot([unit()]));hud.presentEvents([dot()]);
  const f=hud.floats[0];assert.equal(f.node.hidden,true);
  assert.equal(f.node.style.willChange,'auto');
  hud.updateFrame();assert.equal(f.node.hidden,false);
  assert.match(f.node.style.transform,/^translate\(/);
  assert.equal(f.node.textContent,'流血 -9');
  advance(1350);hud.updateFrame();assert.equal(hud.floats.length,0);
  assert.equal(f.node.isConnected,false);
});
test('desktop retains 3D float transform and existing styling',()=>{
  const {hud,snapshot}=hudFixture(false);
  hud.sync(snapshot([unit()]));hud.presentEvents([dot()]);hud.updateFrame();
  assert.match(hud.floats[0].node.style.transform,/^translate3d\(/);
  assert.equal(hud.floats[0].node.style.willChange,undefined);
});
test('after-death DOT remains visible for its official duration; unseen non-death result ignored',()=>{
  const {hud,snapshot,advance}=hudFixture();
  hud.sync(snapshot([]));
  hud.presentEvents([dot(8),dot(9,{afterDeath:true})]);
  assert.equal(hud.floats.length,1);hud.updateFrame();
  assert.equal(hud.floats[0].node.hidden,false);
  advance(1350);hud.updateFrame();assert.equal(hud.floats.length,0);
});
test('multi-contact skill retains official action linkage and timing',()=>{
  const {hud,visual,snapshot,advance}=hudFixture();
  hud.sync(snapshot([unit()]));
  const action={type:'UNIT_ANIMATION',sequence:10,unitId:'actor',targetId:'target',skillId:'combo',state:'ATTACK'};
  hud.presentEvents([action,...[0,1,2].map(i=>({...dot(11+i),kind:'PHYSICAL_DAMAGE',skillId:'combo',actionSequence:10,contactIndex:i,contactCount:3}))]);
  visual.units.activeAnimations.set('actor',{event:action,startedAt:1000,duration:600});
  hud.updateFrame();assert.ok(hud.floats.every(x=>x.node.hidden));
  advance(101);hud.updateFrame();assert.equal(hud.floats[0].node.hidden,false);assert.equal(hud.floats[1].node.hidden,true);
  advance(200);hud.updateFrame();assert.equal(hud.floats[1].node.hidden,false);assert.equal(hud.floats[2].node.hidden,true);
  advance(200);hud.updateFrame();assert.equal(hud.floats[2].node.hidden,false);
  assert.deepEqual(Array.from(hud.floats,x=>x.node.textContent),['-11','-12','-13']);
});
test('zero direct damage creates no node; old receipts remain untouched',()=>{
  const {hud,d,snapshot}=hudFixture();hud.sync(snapshot([unit()]));
  const before=d.stats().count;hud.presentEvents([{...dot(0),kind:'PHYSICAL_DAMAGE'}]);
  assert.equal(hud.floats.length,0);assert.equal(d.stats().count,before);
});
function handFixture(mobile=true){
  const d=dom(),card={id:'a',name:'A',type:'SPELL',description:'Test',cost:2};
  const helpers=load('js/battle-command-menu-ui.js','fitCardTitle',{document:d.document}).context;
  const {Class,context}=load('js/card-hand-ui.js','CardHandUI',{
    fitCardTitle:helpers.fitCardTitle,refreshCardTitles:helpers.refreshCardTitles,
    document:d.document,isMobileGraphicsDevice:()=>mobile,CardDatabase:{get:id=>id==='a'?card:null},
    performance:{now:()=>1000}
  });
  const hand=Object.create(Class.prototype);
  const state={zones:{hand:['a']},mulliganAvailable:false,mulliganDone:true};
  const runtime={getCardState:()=>state,getPhase:()=> 'CARD_PHASE',getPendingCard:()=>null};
  const host=d.node('host'),regions=new Map([['details',d.node('details')],['preview',d.node('preview')]]);
  Object.assign(hand,{runtime,host,regions,previewId:'a',detailsOpen:false,remoteCards:null,compactBattlePreview:mobile,previewReadyArt:{id:'a',src:'https://example.test/a.png'},contextRecoveryAt:null});
  let full=0;const updates=[];
  hand.render=()=>{full++};hand.syncRegion=(region,markup)=>updates.push({region,markup});hand.upgradePreviewArt=()=>{};
  return{hand,state,runtime,updates,card,context,full:()=>full};
}
test('mobile preview updates exactly preview and details regions, not the full hand',()=>{
  const {hand,updates,full}=handFixture();
  hand.renderPreviewOnly();
  assert.equal(full(),0);assert.deepEqual(updates.map(x=>x.region),['preview','details']);
  assert.match(updates[0].markup,/https:\/\/example.test\/a.png/);
  assert.match(updates[0].markup,/confirmCardUse/);
});
test('cancel clears preview and details without rebuilding hand or leaving overlay classes',()=>{
  const {hand,updates,full}=handFixture();
  hand.host.classList.toggle('hero-preview-open',true);
  hand.host.classList.toggle('hero-info-open',true);
  hand.previewId=null;hand.renderPreviewOnly();
  assert.equal(full(),0);assert.deepEqual(updates.map(x=>[x.region,x.markup]),[['preview',''],['details','']]);
  assert.equal(hand.previewReadyArt,null);assert.equal(hand.host.classList.contains('hero-preview-open'),false);
  assert.equal(hand.host.classList.contains('hero-info-open'),false);
});
test('PVP preview retains server canAct constraint',()=>{
  const {hand,updates,full}=handFixture();
  hand.remoteCards={phase:'CARD_PHASE',handIds:['a'],canAct:false};
  hand.renderPreviewOnly();assert.equal(full(),0);
  assert.match(updates[0].markup,/id="confirmCardUse" disabled/);
});
for(const [name,mutate] of [
  ['desktop',f=>f.hand.compactBattlePreview=false],
  ['opening mulligan',f=>{f.state.mulliganAvailable=true;f.state.mulliganDone=false}],
  ['pending target',f=>f.runtime.getPendingCard=()=>({id:'a'})],
  ['stale card',f=>f.state.zones.hand=[]],
  ['enemy phase',f=>f.runtime.getPhase=()=> 'ENEMY_TURN'],
  ['remote tactical',f=>f.hand.remoteCards={phase:'TACTICAL_PHASE',handIds:['a']}],
  ['remote hidden hand',f=>f.hand.remoteCards={phase:'CARD_PHASE',handIds:['a'],hideHand:true}],
])test(`${name}: canonical full render remains authoritative`,()=>{
  const f=handFixture();mutate(f);f.hand.renderPreviewOnly();assert.equal(f.full(),1);assert.equal(f.updates.length,0);
});
test('mobile CSS effects are scoped to the live battle hand, not deck/collection',()=>{
  const css=read('css/hero-card.css');
  assert.match(css,/\.card-phase-panel\.ct2-mobile-composition \.hero-card__figure,\s*\.card-phase-panel\.ct2-mobile-composition \.hero-card__frame \{ filter: none; \}/);
  assert.match(css,/\.hero-card__figure\s*\{[\s\S]*?filter: drop-shadow/);
  assert.match(css,/\.card-phase-panel\.ct2-mobile-composition \.hero-info-overlay \{[\s\S]*?backdrop-filter: none;/);
});
