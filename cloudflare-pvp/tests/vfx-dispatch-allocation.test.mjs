import test from 'node:test';
import assert from 'node:assert/strict';
import {VfxManager,vfxRoutesForEvent} from '../../js/vfx-manager.js';
import {VfxDatabase} from '../../js/vfx-database.js';
const modules=VfxDatabase.modules(), instance=()=>({instances:new Map(modules.map(m=>[m,{sync(){calls++}}])),seen:new Map(modules.map(m=>[m,new Set()])),errors:new Map(),particlePool:{available:false},mapId:null});
let calls=0;
const snapshot={map:{id:'XL'},round:1},event={type:'UNIT_ANIMATION',state:'ATTACK',sequence:1,skillId:'leon_slash'};

test('empty revisions preserve all aura refreshes without dispatch sets',()=>{
  const ctx=instance(), S=Set, M=Map;
  let sets=0,maps=0;
  calls=0;
  globalThis.Set=class extends S{constructor(...a){super(...a);sets++}};
  globalThis.Map=class extends M{constructor(...a){super(...a);maps++}};
  try{
    for(let i=0;i<1000;i++)VfxManager.prototype.sync.call(ctx,snapshot,[]);
  }finally{globalThis.Set=S;globalThis.Map=M}
  assert.equal(calls,modules.length*1000);
  assert.equal(sets,0);
  assert.ok(maps<=1000);
});
test('routed actions retry after failure, deduplicate only sequenced receipts and reset on rewind',()=>{
  const ctx=instance(), [route]=vfxRoutesForEvent(event), deliveries=[];
  assert.ok(ctx.instances.has(route));
  const other={...event,sequence:undefined}, batch=[event,event,other,other];
  ctx.instances.set(route,{sync(state,list,{actions,receipts}){
    assert.equal(actions.get(1),event);
    assert.equal(receipts,batch);
    deliveries.push(list.slice());
    list.length=0;
    if(deliveries.length===1)throw Error('retry');
  }});
  const sync=round=>VfxManager.prototype.sync.call(ctx,{...snapshot,round,revision:1},batch);
  assert.throws(()=>sync(2),/VFX_SYNC_FAILED.*retry/);
  assert.equal(ctx.seen.get(route).size,0);
  sync(2);sync(2);sync(1);
  assert.equal(ctx.errors.size,0);
  const full=[event,other,other];
  assert.deepEqual(deliveries,[full,full,[other,other],full]);
});
