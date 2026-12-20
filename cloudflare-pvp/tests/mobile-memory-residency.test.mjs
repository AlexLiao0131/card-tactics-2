import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Extract the actual boot-module lifecycle functions without running browser
// boot, network imports or Babylon. The production source is not duplicated.
const source=readFileSync(new URL('../../js/main.js',import.meta.url),'utf8');
const begin=source.indexOf('export function syncInactiveGalleryImages(');
const end=source.indexOf('\nconst bootStatus=',begin);
assert.ok(begin>=0&&end>begin);
const {syncInactiveGalleryImages:sync,canRetireOfflineRenderer:canRetire}=new Function(
 source.slice(begin,end).replaceAll('export function ','function ')+
 '\nreturn {syncInactiveGalleryImages,canRetireOfflineRenderer};')();

function img(attrs={}){
 const map=new Map(Object.entries(attrs));
 return {getAttribute:k=>map.get(k)??null,hasAttribute:k=>map.has(k),
  setAttribute:(k,v)=>map.set(k,v),removeAttribute:k=>map.delete(k),map};
}
function gallery(){
 const deck=[img({src:'card.webp',srcset:'card.webp 1x'}),img({'data-card-scene':'later.webp'})];
 const shop=[img({src:'reward.webp'}),img({srcset:'reward2.webp 2x'})];
 const doc={getElementById:id=>({querySelectorAll:()=>id==='packCards'?deck:shop})};
 return {deck,shop,doc,saved:new WeakMap()};
}
test('enter battle releases only existing gallery image sources; deferred scenes unchanged',()=>{
 const {deck,shop,doc,saved}=gallery();
 assert.deepEqual(sync('battleScreen',doc,saved),{released:3,restored:0});
 assert.equal(deck[0].getAttribute('src'),null);
 assert.equal(deck[0].getAttribute('srcset'),null);
 assert.equal(deck[1].getAttribute('data-card-scene'),'later.webp');
 assert.equal(shop[1].getAttribute('srcset'),null);
});
test('return to deck restores its exact sources and leaves shop suspended',()=>{
 const {deck,shop,doc,saved}=gallery();sync('battleScreen',doc,saved);
 assert.deepEqual(sync('deckScreen',doc,saved),{released:0,restored:1});
 assert.equal(deck[0].getAttribute('src'),'card.webp');
 assert.equal(deck[0].getAttribute('srcset'),'card.webp 1x');
 assert.equal(shop[0].getAttribute('src'),null);
});
test('switch to shop suspends deck and restores srcset-only image',()=>{
 const {deck,shop,doc,saved}=gallery();sync('battleScreen',doc,saved);sync('deckScreen',doc,saved);
 assert.deepEqual(sync('shopScreen',doc,saved),{released:1,restored:2});
 assert.equal(deck[0].getAttribute('src'),null);
 assert.equal(shop[0].getAttribute('src'),'reward.webp');
 assert.equal(shop[1].getAttribute('srcset'),'reward2.webp 2x');
});
test('repeat hidden-screen observer calls are idempotent',()=>{
 const {doc,saved}=gallery();sync('battleScreen',doc,saved);
 assert.deepEqual(sync('menuScreen',doc,saved),{released:0,restored:0});
 assert.deepEqual(sync('settingsScreen',doc,saved),{released:0,restored:0});
});
test('a newer live source is never overwritten by saved source',()=>{
 const {deck,doc,saved}=gallery();sync('battleScreen',doc,saved);
 deck[0].setAttribute('src','updated.webp');sync('deckScreen',doc,saved);
 assert.equal(deck[0].getAttribute('src'),'updated.webp');assert.equal(saved.has(deck[0]),false);
});
test('gallery rebuilt while hidden uses its current source and node identity',()=>{
 const {deck,doc,saved}=gallery();sync('battleScreen',doc,saved);
 deck[0]=img({src:'new-card.webp'});sync('deckScreen',doc,saved);
 assert.equal(deck[0].getAttribute('src'),'new-card.webp');
});
test('missing galleries are safe',()=>{
 assert.deepEqual(sync('battleScreen',{getElementById:()=>null},new WeakMap()),{released:0,restored:0});
});
const offline={mobile:true,screenId:'menuScreen',wasBattle:true,renderer:{},pvp:null};
test('only mobile offline battle exit allows retirement',()=>{
 assert.equal(canRetire(offline),true);
 assert.equal(canRetire({...offline,mobile:false}),false);
 assert.equal(canRetire({...offline,wasBattle:false}),false);
 assert.equal(canRetire({...offline,screenId:'battleScreen'}),false);
 assert.equal(canRetire({...offline,renderer:null}),false);
});
test('never dispose a suspended online room or its tactical bridge',()=>{
 for(const pvp of [{session:{}},{tacticalUI:{}},{isBattleActive:()=>true}])
  assert.equal(canRetire({...offline,pvp}),false);
 assert.equal(canRetire({...offline,pvp:{session:null,tacticalUI:null,isBattleActive:()=>false}}),true);
});
test('offline renderer retirement clears presentation owners and calls disposal once',()=>{
 const a=source.indexOf('  function retireOfflineRenderer(){');
 const b=source.indexOf('  const audioScreens=new MutationObserver',a);
 assert.ok(a>=0&&b>a);
 const image=img({src:'hand.webp',srcset:'hand2.webp','data-card-scene':'scene.webp'});
 const events=[];
 const run=new Function('image','events',`
  const globalThis={CardTacticsDiagnostics:{push:(...a)=>events.push(a)},UnitAnimationEngine:{clear:()=>events.push(['animations'])}};
  let renderer={presentationFrameSync:()=>{},scene:{meshes:[1],materials:[1],skeletons:[1]},engine:{getLoadedTexturesCache:()=>[1]},dispose(){events.push(['dispose']);this.scene.isDisposed=true;this.engine.isDisposed=true;}};
  const old=renderer;globalThis.CardTacticsRenderer=old;
  const shell={renderer},battleUI={renderer,heldInspection:{},context:{classList:{contains:()=>true}},setContextOpen:()=>events.push(['closeInspector'])};
  const cardUI={previewId:'x',detailsOpen:true,previewReadyArt:{},contextRecoveryAt:Infinity,regions:new Map(),regionMarkup:new Map([['hand','markup']]),host:{querySelectorAll:()=>[image],replaceChildren:()=>events.push(['detachHand'])},closePreviewRegions:()=>events.push(['closePreview']),cancelPreviewUpgrade:()=>events.push(['cancelUpgrade'])};
  const campaignUI={sync:r=>events.push(['guide',r])};
  let lastObservedSnapshot={},lastTracedRound='1',focusedEngagementKey='key',presentationDirty=false,signalsPending=4;
  ${source.slice(a,b)}
  retireOfflineRenderer();retireOfflineRenderer();
  return {renderer,old,shell,battleUI,cardUI,lastObservedSnapshot,lastTracedRound,focusedEngagementKey,presentationDirty,signalsPending,globalRenderer:globalThis.CardTacticsRenderer};`);
 const result=run(image,events);
 for(const v of [result.renderer,result.shell.renderer,result.battleUI.renderer,result.globalRenderer,result.lastObservedSnapshot,result.lastTracedRound,result.focusedEngagementKey,result.cardUI.regions,result.cardUI.contextRecoveryAt,result.cardUI.previewId])assert.equal(v,null);
 assert.equal(result.cardUI.regionMarkup.size,0);assert.equal(image.map.size,0);
 assert.equal(result.old.presentationFrameSync,null);assert.equal(result.presentationDirty,true);assert.equal(result.signalsPending,0);
 assert.equal(events.filter(x=>x[0]==='dispose').length,1);
 assert.equal(result.old.scene.isDisposed,true);
 assert.ok(events.some(x=>x[0]==='OFFLINE_RENDERER_RETIRE_END'&&x[1].engineDisposed));
});
