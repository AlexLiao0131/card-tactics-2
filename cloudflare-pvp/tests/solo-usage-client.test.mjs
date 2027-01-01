import test from 'node:test';
import assert from 'node:assert/strict';
import {createSoloUsageCounter} from '../../js/solo-usage.js';

test('solo client counts foreground play in coarse slices without player or match IDs',()=>{
 let t=0;const reported=[],counter=createSoloUsageCounter({now:()=>t,send:x=>reported.push(x)});
 counter.begin('SOLO_CAMPAIGN');counter.input();
 counter.character('livia');counter.character('livia');
 t=33_998;counter.visibility(false);
 t=300_000;counter.visibility(true);
 t=415_000;counter.flush();
 assert.deepEqual(reported,[
  {mode:'SOLO_CAMPAIGN',matches:1,seconds:0,characters:[]},
  {mode:'SOLO_CAMPAIGN',matches:0,seconds:30,characters:['livia']}
 ]);
 counter.input();
 t=505_000;counter.end();
 assert.deepEqual(reported.at(-1),{mode:'SOLO_CAMPAIGN',matches:0,seconds:45,characters:[]});
});

test('disabling drops local pending counters and cannot reopen an already-counted match',()=>{
 let t=0;const reported=[],counter=createSoloUsageCounter({now:()=>t,send:x=>reported.push(x)});
 counter.begin('PVP');counter.flush();
 counter.begin('SOLO_AI');counter.input();counter.character('colin');
 t=30_000;counter.discard();counter.end();
 counter.begin('SOLO_AI',false);counter.end();
 assert.deepEqual(reported,[{mode:'SOLO_AI',matches:1,seconds:0,characters:[]}]);
});

test('fixed aggregate disclosure replaces the player toggle without identifiers or storage writes',async()=>{
 const {bindSoloUsage}=await import('../../js/solo-usage.js');
 for(const [lang,phrase] of [['zh-Hant','預設啟用'],['en','enabled by default'],['ja','既定で有効']]){
  const handlers=new Map(),screenHandlers=new Map(),inserted=[],calls=[];
  let now=0,interval;
  const screen={classList:{contains:k=>k==='active'},addEventListener:(k,fn)=>screenHandlers.set(k,fn)};
  const doc={documentElement:{lang},body:{classList:{contains:()=>false},dataset:{battleMode:'LOCAL'}},hidden:false,
    createElement:tag=>({tag,id:'',textContent:''}),addEventListener(){},
  };
  const settings={querySelector:()=>null,insertBefore:node=>inserted.push(node)};
  const win={localStorage:{getItem:key=>{assert.equal(key,'ct2:share-solo-usage');return null;},setItem(){throw Error('must not write a preference')}},addEventListener:(k,fn)=>handlers.set(k,fn),
    MutationObserver:class {observe(){}},setInterval:fn=>{interval=fn;}};
  const fetcher=async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>({soloUsageAnalytics:true})}};
  bindSoloUsage({screen,settings,document:doc,window:win,fetcher,now:()=>now});
  assert.equal(inserted.length,1);assert.equal(inserted[0].tag,'p');assert.equal(inserted[0].id,'soloUsageDisclosure');assert.ok(inserted[0].textContent.includes(phrase));
  handlers.get('cardtactics:solo-start')({detail:{mode:'SOLO_AI'}});
  await new Promise(setImmediate);
  screenHandlers.get('pointerdown')({isTrusted:true,target:{closest:()=>null}});handlers.get('cardtactics:solo-deploy')({detail:{character:'colin'}});
  now=30000;interval();await new Promise(setImmediate);
  const posts=calls.filter(x=>x.opts.method==='POST');assert.equal(posts.length,2);
  assert.deepEqual(posts.map(x=>JSON.parse(x.opts.body)),[{mode:'SOLO_AI',matches:1,seconds:0,characters:[]},{mode:'SOLO_AI',matches:0,seconds:30,characters:['colin']}]);
  assert.ok(calls.every(x=>x.opts.credentials==='omit'&&x.opts.referrerPolicy==='origin'));
 }
});

test('an existing opt-out or unreadable preference sends no requests and never installs a counter',async()=>{
 const {bindSoloUsage}=await import('../../js/solo-usage.js');
 for(const getItem of [()=> 'off',()=>{throw Error('storage unavailable')}]) {
  const inserted=[],calls=[];
  const screen={addEventListener(){assert.fail('disabled statistics must not listen')}};
  const doc={documentElement:{lang:'en'},body:{classList:{contains:()=>false}},createElement:tag=>({tag})};
  const settings={querySelector:()=>null,insertBefore:node=>inserted.push(node)};
  const win={localStorage:{getItem},addEventListener(){assert.fail('disabled statistics must not listen')}};
  bindSoloUsage({screen,settings,document:doc,window:win,fetcher:(...x)=>calls.push(x)});
  assert.equal(inserted.length,1);assert.equal(inserted[0].tag,'p');
  assert.match(inserted[0].textContent,/disabled/);assert.deepEqual(calls,[]);
 }
});
