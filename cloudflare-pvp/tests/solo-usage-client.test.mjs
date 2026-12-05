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
