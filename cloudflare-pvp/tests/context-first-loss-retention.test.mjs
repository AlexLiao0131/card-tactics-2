
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../js/diagnostics.js',import.meta.url),'utf8');
const f=name=>source.slice(source.indexOf('function '+name+'('),source.indexOf('\nfunction ',source.indexOf('function '+name+'(')+1));
function simulate(limit){
 let saved=null,attempts=0;
 const ctx=vm.createContext({enabled:true,crashWindow:null,sessionId:'test',battleRelease:'release',
  lifecycle:'ACTIVE',storageWarning:'QuotaExceededError',CRASH_NOW:'test',performance:{now:()=>100},
  now:()=>new Date(1234).toISOString(),numeric:Math.round,sampleResourceFootprint:()=>({estimated:9}),saveTexturePeak(){},
  writeStorage(_,json){attempts++;if(json.length>limit)return false;saved=JSON.parse(json);return true;},
  window:{CardTacticsRenderer:{lastState:{phase:'PLAYER_TURN',revision:978,map:{tiles:Array(704)},
   presentation:{environment:{weather:'CLEAR'}}}}},lastGameRound:15});
 vm.runInContext(f('resourceBoundary').split('// Record only changes')[0]+'\n'+f('writeCrashWindow'),ctx);
 vm.runInContext(`resourceBoundary("WEBGL_CONTEXT_LOST",{},false);
  resourceBoundary("WEBGL_CONTEXT_RESTORED",{},false);
  resourceBoundary("WEBGL_RECOVERY_FIRST_FRAME_BEGIN",{},false);
  resourceBoundary("WEBGL_RECOVERY_FIRST_FRAME_END",{},false);
  resourceBoundary("WEBGL_CONTEXT_LOST",{},false);
  resourceBoundary("WEBGL_CONTEXT_RESTORED",{},false);
  writeCrashWindow();`,ctx);
 return{saved,attempts};
}
for(const limit of [10000,1050])test('two interruptions preserve the first independently; storage limit '+limit,()=>{
 const {saved,attempts}=simulate(limit);
 assert.ok(saved);assert.equal(saved.contextLossCount,2);
 assert.equal(saved.firstContextLoss.lossNumber,1);
 assert.equal(saved.firstContextLoss.revision,978);
 assert.equal(saved.firstContextLoss.mapTiles,704);
 assert.equal(saved.firstContextLoss.weather,'CLEAR');
 assert.equal(saved.contextEvents.at(-1).stage,'WEBGL_CONTEXT_RESTORED');
 assert.ok(!saved.contextEvents.some(e=>e.lossNumber===1));
 if(limit===1050)assert.ok(attempts>1);
});
