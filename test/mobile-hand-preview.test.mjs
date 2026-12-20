import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Isolate the actual shared UI module's presentation and interaction logic.
// Browser DOM/GPU and unrelated database modules are deliberately mocked.
const raw=await readFile(new URL('../js/card-hand-ui.js',import.meta.url),'utf8');
const source=raw
  .replace('import {resourceAppearance,resourceDisplayLabel} from "./resource-profile-database.js";',
    'const resourceAppearance=()=>({cardColor:"#fff"}),resourceDisplayLabel=key=>key;')
  .replace('import {isMobileGraphicsDevice} from "./graphics-profile.js";',
    'const isMobileGraphicsDevice=()=>true;');
const {CardHandUI,heroCardFace,spellCardFace}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const hero={id:'hero',type:'CHARACTER',unitType:'HERO',name:'Hero',cost:1};
const spell={id:'spell',type:'SPELL',name:'Spell',cost:1};
const troop={id:'troop',type:'CHARACTER',unitType:'UNIT',name:'Troop',cost:1};
const cardUrl='https://example.test/assets/card.webp';
const sceneUrl='https://example.test/assets/scene.webp';
globalThis.document={baseURI:'https://example.test/'};
globalThis.VisualDatabase={
  artworkUrl:(art,tier)=>art?`assets/${tier}.webp`:null,
  card:()=>({art:'test.png'}),characterCardScenery:()=> 'assets/scene.webp'
};
for(const [label,face,card] of [['hero',heroCardFace,hero],['spell',spellCardFace,spell]]){
  test(`${label}: compact preview reuses ready hand artwork without upgrade`,()=>{
    const html=face(card,{variant:'preview',readyArt:cardUrl,compactPreview:true});
    assert.ok(html.includes(`src="${cardUrl}"`));
    assert.ok(!html.includes('data-preview-upgrade'));
    assert.ok(!html.includes('assets/preview.webp'));
  });
  test(`${label}: missing ready hand artwork requests card tier only`,()=>{
    assert.ok(face(card,{variant:'preview',compactPreview:true}).includes('src="assets/card.webp"'));
  });
  test(`${label}: desktop retains larger preview upgrade`,()=>{
    const html=face(card,{variant:'preview',readyArt:cardUrl});
    assert.ok(html.includes('data-preview-upgrade="assets/preview.webp"'));
  });
}
test('compact hero preview only includes already-ready scenery',()=>{
  assert.ok(!heroCardFace(hero,{variant:'preview',compactPreview:true}).includes('data-card-scene'));
  assert.ok(heroCardFace(hero,{variant:'preview',compactPreview:true,readyScene:sceneUrl}).includes(sceneUrl));
});
test('mobile never starts the detached high-resolution image decode',()=>{
  const ui=Object.create(CardHandUI.prototype);
  ui.compactBattlePreview=true;
  // No region or Image constructor is needed; this must return immediately.
  assert.doesNotThrow(()=>ui.upgradePreviewArt());
});
test('ordinary troop preview reuses the same artwork and scenery',()=>{
  globalThis.CardDatabase={list:()=>[troop],get:()=>troop};
  const ui=Object.create(CardHandUI.prototype);
  Object.assign(ui,{runtime:{getCardState:()=>({zones:{hand:['troop'],deck:[]},mulliganDone:true}),getPhase:()=> 'CARD_PHASE',getPendingCard:()=>null,canPlayCard:()=>true},
    host:{classList:{toggle(){}}},remoteCards:null,mulligan:new Set(),previewId:'troop',previewReadyArt:{id:'troop',src:cardUrl,scene:sceneUrl},detailsOpen:false,compactBattlePreview:true,
    regions:new Map([['details',{querySelector:()=>null}]]),ensureRegions(){},syncHand(){}});
  let html;
  ui.syncRegion=(name,markup)=>{if(name==='preview')html=markup;};
  ui.render();
  assert.ok(html.includes(cardUrl));assert.ok(html.includes(sceneUrl));assert.ok(!html.includes('assets/preview.webp'));
});
test('loss and restore gate holds until a completed draw',()=>{
  const ui=Object.create(CardHandUI.prototype);ui.contextRecoveryAt=null;
  let lost=true;
  globalThis.CardTacticsRenderer={engine:{_gl:{isContextLost:()=>lost}},lastCompletedDrawAt:20};
  assert.ok(ui.cardRecoveryPending());
  lost=false;ui.contextRecoveryAt=Infinity;assert.ok(ui.cardRecoveryPending());
  ui.contextRecoveryAt=30;assert.ok(ui.cardRecoveryPending());
  globalThis.CardTacticsRenderer.lastCompletedDrawAt=31;assert.equal(ui.cardRecoveryPending(),false);
  assert.equal(ui.contextRecoveryAt,null);
  delete globalThis.CardTacticsRenderer;
});
test('preview close detaches and clears previous image nodes',()=>{
  const ui=Object.create(CardHandUI.prototype);let removed=[],events=[];
  const old={removeAttribute:key=>removed.push(key)};
  const region={querySelectorAll:()=>[old],innerHTML:'old'};
  Object.assign(ui,{regions:new Map([['preview',region]]),regionMarkup:new Map([['preview','old']]),mountedPreviewId:'hero',previewReadyArt:{src:cardUrl},previewUpgrade:null,tracePreview:(stage,id)=>events.push([stage,id])});
  ui.syncRegion('preview','');
  assert.equal(region.innerHTML,'');assert.deepEqual(removed,['src','data-card-scene']);
  assert.deepEqual(events,[['CARD_PREVIEW_CLOSE','hero']]);assert.equal(ui.previewReadyArt,null);
});
function clickConfirm(remote){
  const order=[];const ui=Object.create(CardHandUI.prototype);
  globalThis.Element=class{};
  const button=Object.assign(new Element(),{id:'confirmCardUse',dataset:{},disabled:false,closest:selector=>selector==='button'?button:null});
  globalThis.CardDatabase={get:()=>hero};
  globalThis.CardTacticsRenderer={units:{rosterPilot:{warmConfirmedCard:()=>order.push('warm')}}};
  Object.assign(ui,{host:{contains:()=>true},runtime:{getCardState:()=>({zones:{hand:['hero']}}),getPhase:()=> 'CARD_PHASE',playCard:()=>order.push('play'),getPendingCard:()=>hero},
    remoteCards:remote,previewId:'hero',detailsOpen:false,contextRecoveryAt:null,tracePreview(){},closePreviewRegions:()=>order.push('close'),render:()=>order.push('render')});
  if(remote)remote.onPlayCard=()=>{order.push('remote');return remote.result;};
  ui.handleClick({target:button});
  delete globalThis.CardTacticsRenderer;delete globalThis.Element;
  return {order,ui};
}
test('offline confirmation releases preview before action and warm-up',()=>{
  assert.deepEqual(clickConfirm(null).order,['close','play','warm','render']);
});
test('PVP accepted confirmation releases preview before warm-up',()=>{
  assert.deepEqual(clickConfirm({phase:'CARD_PHASE',handIds:['hero'],canAct:true,result:'TARGET'}).order,['remote','close','warm','render']);
});
test('PVP rejected confirmation keeps preview',()=>{
  const {order,ui}=clickConfirm({phase:'CARD_PHASE',handIds:['hero'],canAct:true,result:false});
  assert.deepEqual(order,['remote']);assert.equal(ui.previewId,'hero');
});
