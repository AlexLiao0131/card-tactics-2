import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {fitCardTitle,refreshCardTitles} from '../../js/battle-command-menu-ui.js';
const src=readFileSync(new URL('../../js/card-hand-ui.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../../css/hero-card.css',import.meta.url),'utf8');
const start=src.indexOf('function installCardScenes('),stop=src.indexOf('\nfunction illustratedCardFace');
const code=src.slice(start,stop).replace('export ','').replaceAll('import.meta.url','document.baseURI');
test('ready portrait scene resumes once after temporary failure; pending images wait for tab visibility',async()=>{
  const timers=[],handlers={},callbacks={},attrs={};
  let clock=1000;
  const urls={portrait:'https://example.test/game/assets/generated/card-art/portrait.webp',scene:'https://example.test/game/assets/images/cards/backgrounds/scene.webp'};
  const p={complete:true,naturalWidth:124,hidden:false};
  const scene={dataset:{cardScene:urls.scene},nodeType:1,isConnected:true,src:"",naturalWidth:0,
    getClientRects:()=>[1],closest:()=>({querySelector:()=>p}),addEventListener:(e,c)=>callbacks[e]=c};
  const doc={hidden:false,baseURI:'https://example.test/game/',documentElement:{dataset:{}},
    body:{nodeType:1,matches:()=>false,querySelectorAll:()=>[scene]},
    querySelector:()=>true,querySelectorAll:()=>[],
    addEventListener:(e,c)=>(handlers[e]??=[]).push(c),removeEventListener(){}};
  let observe;
  function IntersectionObserver(callback){observe=callback;this.observe=()=>{};this.unobserve=()=>{};}
  function MutationObserver(){this.observe=()=>{};}
  class Image {
    constructor(){this.src=urls.portrait;this.hidden=false;this.isConnected=true;this.naturalWidth=0;this.dataset={};this.classList={contains:k=>k==='hero-card__figure'};}
    closest(){return {classList:{add(){},remove(){}},querySelector:()=>attrs};}
  }
  vm.runInNewContext(code+'\nensureHeroCardStyles()', {document:doc,fitCardTitle,refreshCardTitles,HTMLImageElement:Image,IntersectionObserver,MutationObserver,URL,queueMicrotask,Date:{now:()=>clock},setTimeout:(fn,ms)=>timers.push([fn,clock+ms]),VisualDatabase:{originalArtworkFor:url=>url.startsWith(urls.portrait)?'assets/portrait.png':null}});
  observe([{target:scene,isIntersecting:true,intersectionRatio:1}]);
  assert.equal(scene.src,urls.scene);
  doc.hidden=true;
  callbacks.error();
  assert.equal(timers.length,0);
  doc.hidden=false;handlers.visibilitychange.forEach(fn=>fn());
  clock+=35; // Simulate another job running before the next retry is enqueued.
  const img=new Image();handlers.error.forEach(fn=>fn({target:img}));await Promise.resolve();
  assert.equal(img.hidden,true); assert.equal(attrs.textContent,'\u5716\u7247\u8f09\u5165\u5931\u6557');
  assert.equal(timers.length,2);assert.equal(timers[1][1]-timers[0][1],180);
  clock=timers[0][1];timers.shift()[0]();assert.match(scene.src,/scene\.webp\?ct2ArtRetry=/);
  callbacks.error();assert.equal(timers.length,1);
  scene.naturalWidth=384;callbacks.load();assert.equal(scene.dataset.sceneReady,'1');
  clock=timers[0][1];timers.shift()[0]();assert.match(img.src,/portrait\.webp\?ct2ArtRetry=/);
  img.naturalWidth=124;handlers.load.forEach(fn=>fn({target:img}));assert.equal(img.hidden,false);
});
test('author image display cannot override failed image hidden',()=>{
  assert.match(css,/\.hero-card__figure\[hidden\]\s*\{\s*display:none\s*\}/);
});

test('detached card scenery is unobserved even after preview cleanup removes its data marker',()=>{
  for(const name of ['card-hand-ui','ct2-locale-card-hand-ui']){
    const source=readFileSync(new URL(`../../js/${name}.js`,import.meta.url),'utf8');
    const fragment=source.slice(source.indexOf('function installCardScenes('),source.indexOf('\nexport function ensureHeroCardStyles'));
    const registered=new Set();let io,mut;
    const scene={nodeType:1,isConnected:true,dataset:{cardScene:'scene.webp'},
      matches(sel){return sel==='img'||(sel==='img[data-card-scene]'&&!!this.dataset.cardScene);},querySelectorAll:()=>[],
      getClientRects:()=>[1],closest:()=>({querySelector:()=>({complete:false,naturalWidth:0})})};
    const shell={nodeType:1,matches:()=>false,querySelectorAll:sel=>scene.matches(sel)?[scene]:[]};
    const d={documentElement:{dataset:{}},body:shell,querySelectorAll:()=>[],addEventListener(){}};
    function IntersectionObserver(callback){io=callback;this.observe=x=>registered.add(x);this.unobserve=x=>registered.delete(x);}
    function MutationObserver(callback){mut=callback;this.observe=()=>{};}
    vm.runInNewContext(fragment+'\ninstallCardScenes(()=>{})',{document:d,fitCardTitle,refreshCardTitles,IntersectionObserver,MutationObserver});
    assert.ok(registered.has(scene),name);io([{target:scene,isIntersecting:true,intersectionRatio:1}]);
    assert.ok(registered.has(scene),'portrait not ready');
    // CardHandUI.syncRegion detaches, then removes the attr, before the MutationObserver microtask.
    scene.isConnected=false;delete scene.dataset.cardScene;
    mut([{addedNodes:[],removedNodes:[shell]}]);
    assert.equal(registered.size,0,`${name} must release observed removed images`);
  }
});
