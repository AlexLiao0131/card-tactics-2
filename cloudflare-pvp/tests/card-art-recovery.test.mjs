import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../../js/card-hand-ui.js',import.meta.url),'utf8');
const body=src.slice(src.indexOf('export function ensureHeroCardStyles'),src.indexOf('\nfunction illustratedCardFace')).replace('export ','').replaceAll('import.meta.url','document.baseURI');
function setup(){
 const handlers={},timers=[],actions=[];
 class Img {
  constructor(){
   this.src='https://example.test/game/assets/card.png';this.naturalWidth=0;this.isConnected=true;this.hidden=false;
   this.classList={contains:k=>k==='hero-card__figure'};
  }
  closest(){return {classList:{add:k=>actions.push('+ '+k),remove:k=>actions.push('- '+k)}}}
 }
 const document={baseURI:'https://example.test/game/',querySelector:()=>true,documentElement:{dataset:{}},addEventListener:(k,fn)=>handlers[k]=fn};
 vm.runInNewContext(body+'\nensureHeroCardStyles()', {document,HTMLImageElement:Img,URL,queueMicrotask,setTimeout:fn=>timers.push(fn)});
 return {handlers,timers,actions,img:new Img()};
}
test('later registered fallback source wins without hiding!',async()=>{
 const {handlers,timers,img}=setup();handlers.error({target:img});img.src+='.PNG';
 await Promise.resolve();assert.equal(img.hidden,false);assert.equal(timers.length,0);
});
test('same hand image can revive after transient terminal failure and cannot loop',async()=>{
 const {handlers,timers,img,actions}=setup();
 handlers.error({target:img});await Promise.resolve();assert.equal(img.hidden,true);
 assert.equal(timers.length,1);timers.shift()();assert.match(img.src,/ct2ArtRetry=/);
 handlers.error({target:img});await Promise.resolve();assert.equal(timers.length,0);
 img.naturalWidth=400;handlers.load({target:img});
 assert.equal(img.hidden,false);assert.equal(actions.at(-1),'- hero-card--missing-art');
});
test('rapid close or re-render cannot replace a newer source',async()=>{
 const {handlers,timers,img}=setup();handlers.error({target:img});await Promise.resolve();
 img.src='https://example.test/game/assets/new.png';timers.shift()();
 assert.match(img.src,/new\.png$/);
 img.naturalWidth=800;handlers.load({target:img});assert.equal(img.hidden,false);
});

test('collection retry uses the authored PNG, not a failed case variant',async()=>{
 const {handlers,timers,img}=setup();
 img.src='https://example.test/game/assets/card.PNG';
 img.dataset={ct2ArtPreferredSrc:'https://example.test/game/assets/card.png?art=v1'};
 img.loading='lazy';
 handlers.error({target:img});await Promise.resolve();
 assert.equal(img.hidden,true);assert.equal(timers.length,1);
 timers.shift()();
 const request=new URL(img.src);
 assert.equal(request.pathname,'/game/assets/card.png');
 assert.equal(request.searchParams.get('art'),'v1');
 assert.ok(request.searchParams.has('ct2ArtRetry'));
 assert.equal(img.loading,'eager');
});
