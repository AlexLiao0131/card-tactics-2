import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {UnitAnimationEngine as Anim} from '../../js/unit-animation-engine.js';
import {actionSound,contactSounds,stepSound,createAudioManager} from '../../js/audio-manager.js';
const root=new URL('../../assets/audio/',import.meta.url);
const catalog=JSON.parse(readFileSync(new URL('catalog.json',root),'utf8'));
const action=(sequence=1,unitId='a',type='SLASH')=>({type:'UNIT_ANIMATION',state:'ATTACK',unitId,sequence,skillId:'slash',targetId:'b',audio:{attackType:type}});
const hit=(sequence,actionSequence,index=0,count=1)=>({type:'UNIT_FLOAT_TEXT',kind:'PHYSICAL_DAMAGE',unitId:'b',value:12,sequence,actionSequence,contactIndex:index,contactCount:count});
const state=(units=['a','b'],map='one')=>({round:1,phase:'PLAYER_TURN',map:{id:map,tiles:[]},units:units.map(id=>({id})),presentation:{environment:{weather:'CLEAR'}}});
const settle=()=>new Promise(r=>setImmediate(r));
function harness(){
 let now=0;const played=[],fetched=[];
 const ctx={state:'suspended',destination:{},createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),resume(){this.state='running';return Promise.resolve();},decodeAudioData:async b=>b,createBufferSource(){return{connect(){},disconnect(){},start(){played.push(this.buffer);},stop(){this.onended?.();}};}};
 const a=createAudioManager({root,random:()=>0,clock:()=>now,storage:()=>null,contextFactory:()=>ctx,fetcher:async u=>{fetched.push(u.pathname);return {ok:true,json:async()=>catalog,arrayBuffer:async()=>u.pathname};}});
 return {a,played,fetched,tick(n){now=n;},async flush(){await settle();await settle();}};
}
const has=(h,name)=>h.played.some(p=>p.includes(`/${name}_`));
test('audio catalog has real nonempty files and numbered variations',()=>{
 for(const name of ['slash','pierce','blunt','arrow_impact','parry','shield_block','fire','holy','bgm_battle','step_water','ambient_rain'])assert.ok(catalog.categories[name]?.length,name);
 assert.ok(catalog.categories.slash.length>=2);
 for(const paths of Object.values(catalog.categories))for(const file of paths){assert.ok(existsSync(new URL(file,root)),file);assert.ok(readFileSync(new URL(file,root)).length>100,file);}
});
test('committed action derives INHERIT from actual equipped weapon',()=>{
 Anim.clear();const actor={id:'a',character:{weapons:{sword:{attackType:'STRIKE',element:'FIRE',weaponKind:'HAMMER'}}}};
 const event=Anim.emitAction(actor,{id:'b'},{id:'s',category:'ATTACK',weapon:'sword',attackType:'INHERIT',element:'INHERIT'});
 assert.deepEqual(event.audio,{attackType:'STRIKE',element:'FIRE',weaponKind:'HAMMER',heavy:false,special:null});assert.equal(actionSound(event),'swing');assert.deepEqual(contactSounds([{kind:'PHYSICAL_DAMAGE',value:2}],event),['blunt']);Anim.clear();
});
test('attack categories, defense, misses and real elemental components',()=>{
 for(const [t,n] of [['SLASH','slash'],['PIERCE','pierce'],['STRIKE','blunt'],['SHOT','arrow_impact']])assert.deepEqual(contactSounds([{kind:'DAMAGE',value:2}],action(1,'a',t)),[n]);
 assert.deepEqual(contactSounds([{kind:'MISS'}],action()),[]);
 assert.deepEqual(contactSounds([{kind:'PHYSICAL_DAMAGE',value:2},{kind:'BLOCK',audioDefense:'PARRY'}],action()),['parry']);
 assert.deepEqual(contactSounds([{kind:'PHYSICAL_DAMAGE',value:2},{kind:'MAGIC_DAMAGE',value:3,element:'FIRE'}],action()),['slash','fire']);
 assert.deepEqual(contactSounds([{kind:'HEAL',value:4}],action()),['heal']);
 assert.equal(actionSound(action(1,'a','SHOT')),'bow_release');
});
test('movement uses actual material and vertical modes',()=>{
 assert.equal(stepSound({terrain:'PLAIN',material:'ROCK'},{}),'step_stone');assert.equal(stepSound({terrain:'PLAIN',material:'SOIL'},{}),'step_dirt');
 assert.equal(stepSound({waterDepth:2},{verticalMode:'ICE'}),'step_ice');assert.equal(stepSound({waterDepth:2},{verticalMode:'SWIMMING'}),'step_water');assert.equal(stepSound({waterDepth:2},{verticalMode:'FLYING'}),'wing_flap');
});
test('headless import and unactivated browsers cannot create sound or download media',async()=>{
 const h=harness();h.a.setScreen('battleScreen');h.a.sync(state());assert.equal(await h.a.playSe('slash'),false);assert.equal(h.fetched.length,0);
});
test('one shared action and each authored contact play once, not at submission or retry',async()=>{
 const h=harness();await h.a.unlock();h.a.setScreen('battleScreen');h.a.sync(state());await h.flush();
 const e=action(1),receipts=[e,hit(2,1,0,2),hit(3,1,1,2)];
 h.a.sync(state(),receipts);h.a.sync(state(),receipts);await h.flush();assert.equal(has(h,'slash'),false);
 const units={activeAnimations:new Map([['a',{event:e,startedAt:0,duration:400}]])};const visual={visualPending:()=>true};
 h.tick(10);h.a.frame(units,visual,10);await h.flush();assert.equal(has(h,'swing'),true);assert.equal(has(h,'slash'),false);
 h.tick(100);h.a.frame(units,visual,100);await h.flush();assert.equal(h.played.filter(x=>x.includes('/slash_')).length,1);
 h.tick(300);h.a.frame(units,visual,300);h.a.frame(units,visual,300);await h.flush();assert.equal(h.played.filter(x=>x.includes('/slash_')).length,2);
});
test('fog-hidden source, hidden target, and stale scene events cannot trigger combat audio',async()=>{
 const h=harness();await h.a.unlock();h.a.setScreen('battleScreen');h.a.sync(state(['b']));await h.flush();
 const hidden=action(1,'a');h.a.sync(state(['b']),[hidden,hit(2,1)]);h.a.frame({activeAnimations:new Map([['a',{event:hidden,startedAt:0,duration:100}]])},{visualPending:()=>false},10);await h.flush();assert.equal(has(h,'swing'),false);assert.equal(has(h,'slash'),false);
 h.a.sync(state());const e=action(3);h.a.sync(state(),[e,hit(4,3)]);h.a.setScreen('menuScreen');h.a.setScreen('battleScreen');h.a.sync(state(['a','b'],'new'));h.a.frame({activeAnimations:new Map([['a',{event:e,startedAt:0,duration:100}]])},{visualPending:()=>false},50);await h.flush();assert.equal(has(h,'swing'),false);assert.equal(has(h,'slash'),false);
});
test('a missing file or category is nonfatal and never changes simulation',async()=>{
 const h=harness();await h.a.unlock();assert.equal(await h.a.playSe('unknown_category'),false);h.a.setSeEnabled(false);assert.equal(await h.a.playSe('slash'),false);
});

test('all volumes zero: turn transitions and ambient loops remain silent',async()=>{
 const h=harness();await h.a.unlock();h.a.setScreen('battleScreen');h.a.setBgmVolume(0);h.a.setSeVolume(0);h.a.setAmbientVolume(0);
 const s=state();s.map.tiles=[{x:0,y:0,atmosphericVisible:true,river:true,waterDepth:2,effects:['FIRE']}];s.presentation.environment.weather='RAIN';
 h.a.sync(s);h.a.sync({...s,phase:'ENEMY_TURN'});h.a.sync({...s,phase:'PLAYER_TURN'});await h.flush();
 assert.equal(h.a.diagnostics().voices,0);assert.equal(h.a.diagnostics().issues.length,0);assert.equal(has(h,'turn_start'),false);assert.equal(has(h,'ambient_river'),false);
 assert.ok(h.a.diagnostics().recent.some(x=>x.type==='blocked'&&x.reason==='muted'&&x.category==='turn_start'));
});
test('river and fire coexist and are not restarted by unchanged phase snapshots',async()=>{
 const h=harness();await h.a.unlock();h.a.setScreen('battleScreen');const s=state();s.map.tiles=[{x:0,y:0,atmosphericVisible:true,river:true,waterDepth:2,effects:['FIRE']}];
 h.a.sync(s);await h.flush();assert.ok(has(h,'ambient_river'));assert.ok(has(h,'ambient_fire'));
 h.a.sync({...s,phase:'ENEMY_TURN'});h.a.sync({...s,phase:'PLAYER_TURN'});await h.flush();
 assert.equal(h.played.filter(x=>x.includes('/ambient_river_')).length,1);assert.equal(h.played.filter(x=>x.includes('/ambient_fire_')).length,1);
 h.a.setMasterVolume(0);assert.equal(h.a.diagnostics().voices,0);assert.equal(h.a.diagnostics().masterGain,0);assert.equal(await h.a.playSe('slash'),false);
});
test('muting during decode cancels a stale one-shot even if immediately unmuted',async()=>{
 let release;const deferred=new Promise(r=>{release=r;});const played=[];
 const ctx={state:'suspended',destination:{},createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),resume(){this.state='running';return Promise.resolve();},decodeAudioData:()=>deferred,createBufferSource(){return{connect(){},disconnect(){},start(){played.push(this.buffer);},stop(){this.onended?.();}};}};
 const a=createAudioManager({root,storage:()=>null,contextFactory:()=>ctx,fetcher:async()=>({ok:true,json:async()=>catalog,arrayBuffer:async()=>new ArrayBuffer(1)})});
 await a.unlock();const p=a.playSe('slash');await settle();a.setMasterEnabled(false);a.setMasterEnabled(true);release('slash');assert.equal(await p,false);assert.equal(played.length,0);
});
test('battle options reuse settings and original PvP navigation',()=>{
 const shell=readFileSync(new URL('../../js/shell-ui.js',import.meta.url),'utf8');
 assert.match(shell,/dialog\.append\(panel\)/);assert.match(shell,/dialog\.showModal\(\)/);assert.match(shell,/s\.screen\.append\(s\.panel\)/);assert.match(shell,/this\.pvp\?\.isBattleActive\(\)\?this\.pvp\.backToLobby\(\)/);
});
test('ambient PCM joins the end to the next consecutive head sample',async()=>{
 const makeBuffer=(channels,length,sampleRate)=>{const samples=Array.from({length:channels},()=>new Float32Array(length));return {numberOfChannels:channels,length,sampleRate,duration:length/sampleRate,getChannelData:i=>samples[i]};};
 const original=makeBuffer(1,100,100);original.getChannelData(0).set(Array.from({length:100},(_,i)=>i/100));const played=[];
 const ctx={state:'suspended',destination:{},createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),resume(){this.state='running';return Promise.resolve();},decodeAudioData:async()=>original,createBuffer:makeBuffer,createBufferSource(){return{connect(){},disconnect(){},start(){played.push(this.buffer);},stop(){this.onended?.();}};}};
 const a=createAudioManager({root,storage:()=>null,contextFactory:()=>ctx,fetcher:async()=>({ok:true,json:async()=>catalog,arrayBuffer:async()=>new ArrayBuffer(1)})});
 a.setBgmEnabled(false);await a.unlock();a.setScreen('battleScreen');const s=state();s.map.tiles=[{atmosphericVisible:true,river:true,waterDepth:1}];a.sync(s);await settle();await settle();
 assert.equal(played.length,1);assert.equal(played[0].length,75);const dst=played[0].getChannelData(0);assert.ok(Math.abs(dst[0]-.25)<1e-6);assert.ok(Math.abs(dst.at(-1)-.24)<1e-6);
 assert.equal(a.diagnostics().assets[0].crossfadeSeconds,.25);
});
test('versioned imports within one browser document share the mixer',async()=>{
 const first=await import('../../js/audio-manager.js?audio-test-one');const second=await import('../../js/audio-manager.js?audio-test-two');assert.equal(first.AudioManager,second.AudioManager);
});

test('BGM streams original media through existing gains and releases it when muted, without a full decode',async()=>{
 const stream=[],decoded=[],fetched=[],disposed=[];
 const ctx={state:'suspended',destination:{},createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),resume(){this.state='running';return Promise.resolve();},decodeAudioData:async b=>{decoded.push(b);return b;},createMediaElementSource:media=>({media,connect(){},disconnect(){disposed.push('node');}}),createBufferSource(){return{connect(){},disconnect(){},start(){},stop(){this.onended?.()}}}};
 const mediaFactory=()=>({duration:65.5,loop:false,src:'',play(){stream.push(this.src);return Promise.resolve();},pause(){disposed.push('pause')},removeAttribute(key){if(key==='src')this.src=''},load(){disposed.push('load')}});
 const a=createAudioManager({root,random:()=>0,storage:()=>null,contextFactory:()=>ctx,mediaFactory,fetcher:async u=>{fetched.push(u.pathname);return {ok:true,json:async()=>catalog,arrayBuffer:async()=>u.pathname};}});
 await a.unlock();a.setScreen('battleScreen');await settle();await settle();
 assert.equal(stream.length,1);assert.match(stream[0],/bgm_battle_01.mp3$/);assert.equal(decoded.length,0);
 assert.ok(!fetched.some(p=>p.endsWith('.mp3')));
 assert.equal(a.diagnostics().memory.streamingVoices,1);assert.equal(a.diagnostics().memory.uniqueDecodedBytes,0);
 a.setBgmEnabled(false);assert.equal(a.diagnostics().voices,0);assert.deepEqual(disposed,['pause','load','node']);
});

test('long ambient keeps only active processed PCM; stopped sound and short cache budget are bounded',async()=>{
 const makeBuffer=(channels,length,sampleRate)=>{const samples=Array.from({length:channels},()=>new Float32Array(length));return {numberOfChannels:channels,length,sampleRate,duration:length/sampleRate,getChannelData:i=>samples[i]};};
 const long=makeBuffer(1,2400000,48000),short=makeBuffer(1,1600,48000);let decodes=0;
 const ctx={state:'suspended',destination:{},createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),resume(){this.state='running';return Promise.resolve();},decodeAudioData:async b=>{decodes++;return b.includes('ambient_river')?long:short;},createBuffer:makeBuffer,createBufferSource(){return{connect(){},disconnect(){},start(){},stop(){this.onended?.();}};}};
 const a=createAudioManager({root,random:()=>0,storage:()=>null,contextFactory:()=>ctx,fetcher:async u=>({ok:true,json:async()=>catalog,arrayBuffer:async()=>u.pathname})});
 a.setBgmEnabled(false);await a.unlock();a.setScreen('battleScreen');const s=state();s.map.tiles=[{atmosphericVisible:true,river:true,waterDepth:1}];a.sync(s);await settle();await settle();
 const active=a.diagnostics().memory;
 assert.equal(active.cacheBytes,0);assert.equal(active.activeBytes,(2400000-12000)*4);assert.equal(active.uniqueDecodedBytes,active.activeBytes);
 a.setAmbientEnabled(false);assert.equal(a.diagnostics().memory.uniqueDecodedBytes,0);
 await a.playSe('slash');const cache=a.diagnostics().memory;assert.equal(cache.cacheBytes,6400);assert.equal(cache.uniqueDecodedBytes,6400);assert.ok(cache.cacheBytes<=cache.cacheLimitBytes);assert.equal(decodes,2);
});

test('blocked native media playback uses the original buffered BGM without caching a long PCM copy',async()=>{
 const played=[],stops=[];const buffer={numberOfChannels:2,length:3200000,sampleRate:48000,duration:3200000/48000};
 const ctx={state:'suspended',destination:{},createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),resume(){this.state='running';return Promise.resolve();},decodeAudioData:async()=>buffer,createMediaElementSource:()=>({connect(){},disconnect(){stops.push('node')}}),createBufferSource(){return{connect(){},disconnect(){},start(){played.push(this.buffer)},stop(){this.onended?.()}};}};
 const a=createAudioManager({root,storage:()=>null,contextFactory:()=>ctx,mediaFactory:()=>({play:()=>Promise.reject(Error('NotAllowedError')),pause(){stops.push('pause')},removeAttribute(){},load(){}}),fetcher:async()=>({ok:true,json:async()=>catalog,arrayBuffer:async()=>new ArrayBuffer(1)})});
 await a.unlock();a.setScreen('battleScreen');await settle();await settle();
 assert.equal(played.length,1);assert.equal(a.diagnostics().memory.activeBytes,25600000);assert.equal(a.diagnostics().memory.cacheBytes,0);
 assert.deepEqual(stops,['pause','node']);a.setBgmEnabled(false);assert.equal(a.diagnostics().memory.uniqueDecodedBytes,0);
});
