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
