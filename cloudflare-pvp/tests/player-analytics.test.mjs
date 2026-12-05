import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { PlayerAnalyticsStore,analyticsRoute,analyticsObjectRequest,createRoomActivityPublisher,roomActivityEvent,soloUsageRoute,isAnalyticsObject,ANALYTICS_OBJECT_NAME } from '../src/player-analytics.mjs';

const t=Date.parse('2026-12-05T11:00:00.000Z');
const id='1'.repeat(64),different='2'.repeat(64),key='abc12345'.repeat(8);
const day=86_400_000;
function fixture(){
  const db=new DatabaseSync(':memory:');
  let alarm=null;
  const storage={
    sql:{exec(query,...params){
      const result=query.trim().startsWith('CREATE')?(db.exec(query),[]):db.prepare(query).all(...params);
      return {toArray:()=>result};
    }},
    transactionSync(fn){
      db.exec('BEGIN IMMEDIATE');
      try{const result=fn();db.exec('COMMIT');return result;}
      catch(err){db.exec('ROLLBACK');throw err;}
    },
    async getAlarm(){return alarm},
    async setAlarm(value){alarm=value}
  };
  const store=new PlayerAnalyticsStore(storage);
  function record({at=t,mode='PVP',seat=0,character='livia',closed=false,...rest}={}){
    assert.equal(store.record({id,mode,seat,at,character,closed,...rest},at),true);
  }
  return {db,storage,store,record};
}
const mode=(r,m)=>r.modes.find(x=>x.mode===m);
const incoming=(path,headers={},method='GET')=>new Request('https://example.com'+path,{headers,method});

test('playtime is seat-separated with idle cutoff and cap; repeat picks not counted',()=>{
  const {store,record}=fixture();
  record();
  record({at:t+1_000}); // 1s
  record({at:t+241_000}); // 4 minutes becomes 2
  record({at:t+620_000}); // long hiatus counts zero
  record({seat:1,at:t+630_000}); // same character in another seat counted
  record({seat:1,at:t+690_000}); // 1 min
  record({mode:'PVPVE',id:different,at:t+620_000});
  record({mode:'PVE_COOP',id:'3'.repeat(64),seat:3,character:'colin',at:t+620_000});
  const result=store.report(t+690_000);
  assert.equal(mode(result,'PVP').active,1);
  assert.equal(mode(result,'PVP').matched,1);
  assert.equal(mode(result,'PVP').playerMinutes,181_000/60_000);
  assert.equal(mode(result,'PVPVE').active,1);
  assert.equal(mode(result,'PVE_COOP').active,1);
  assert.deepEqual(result.characters.map(({mode,character,picks})=>[mode,character,picks]),
    [['PVP','livia',2],['PVE_COOP','colin',1],['PVPVE','livia',1]]);
  const text=JSON.stringify(result);
  assert.ok(!text.includes(id)&&!text.includes(different)&&!text.includes('last_at')&&!text.includes('seat'));
});

test('settled and stale matches not active, and raw rows plus daily aggregates age out',()=>{
  const {store,record}=fixture();
  record();
  record({at:t+30_000,closed:true});
  record({at:t+45_000}); // late event may not reopen terminal match
  record({id:different});
  assert.equal(mode(store.report(t+60_000),'PVP').active,1);
  assert.equal(mode(store.report(t+301_000),'PVP').active,0);
  assert.equal(store.prune(t+day+31_000),true);
  for(const table of ['analytics_matches','analytics_seats','analytics_picks'])
    assert.equal(store.rows('SELECT COUNT(*) AS n FROM '+table)[0].n,0);
  assert.equal(mode(store.report(t+day*29),'PVP').matched,2);
  assert.equal(store.prune(t+day*30),false);
  assert.equal(mode(store.report(t+day*30),'PVP').matched,0);
  assert.deepEqual(store.report(t+day*30).characters,[]);
});

test('owner endpoint rejects missing/incorrect key, third-party origin and URL key',async()=>{
  const {storage}=fixture();
  let verdicts=[];
  const env={CT2_ANALYTICS_ADMIN_KEY:key,ROOMS:{
    idFromName:name=>name,get:()=>({fetch:async(url,init)=>{verdicts.push(init.body);return analyticsObjectRequest(new Request(url,init),storage,env)}})
  }};
  const auth={'Authorization':'Bearer '+key};
  assert.equal((await analyticsRoute(incoming('/analytics'),{})).status,404);
  assert.equal((await analyticsRoute(incoming('/v1/analytics'),env)).status,401);
  assert.equal((await analyticsRoute(incoming('/v1/analytics',{Authorization:'Bearer '+id}),env)).status,401);
  assert.equal((await analyticsRoute(incoming('/v1/analytics?key='+key,auth),env)).status,403);
  assert.equal((await analyticsRoute(incoming('/v1/analytics',{...auth,Origin:'https://unrelated.example'}),env)).status,403);
  assert.equal((await analyticsRoute(incoming('/v1/analytics',auth,'POST'),env)).status,405);
  assert.deepEqual(verdicts,['0']);
  const html=await analyticsRoute(incoming('/analytics'),env);
  assert.equal(html.status,200);
  assert.match(html.headers.get('Content-Security-Policy'),/default-src 'none';.*connect-src 'self'.*frame-ancestors 'none'/);
  assert.doesNotMatch(await html.text(),new RegExp(key));
  const report=await analyticsRoute(incoming('/v1/analytics',auth),env);
  assert.equal(report.status,200);
  assert.equal(report.headers.get('Cache-Control'),'no-store, private');
  assert.equal(report.headers.has('Access-Control-Allow-Origin'),false);
  assert.equal((await report.json()).ok,true);
  assert.deepEqual(verdicts,['0','1']);
  assert.equal(isAnalyticsObject({id:ANALYTICS_OBJECT_NAME},env),true);
  assert.equal(isAnalyticsObject({id},env),false);
  assert.equal(isAnalyticsObject({},env),false);
  assert.equal(isAnalyticsObject({id},{}),false);
  assert.equal(isAnalyticsObject({id:ANALYTICS_OBJECT_NAME},{ROOMS:env.ROOMS}),true,
    'still identify the analytics object for retention cleanup after the secret is removed');
});

test('records only whitelisted fields from canonical action, coop AI and opening omitted',()=>{
  const state={phase:'PLAYER_TACTICAL_PHASE',round:1,token:'redact'};
  const room={code:'TOPSECRET',seats:[{nickname:'personal',characterCardId:'livia_card',ready:true},{ai:true,characterCardId:'colin_card'}]};
  const options={id,room,state,seat:0,now:t,action:{type:'DEPLOY_CARD',cardId:'livia_card',token:'redact'}};
  assert.deepEqual(roomActivityEvent(options),{id,mode:'PVP',seat:0,at:t,character:'livia',closed:false});
  assert.equal(roomActivityEvent({...options,action:{type:'WAIT_UNIT',cardId:'livia_card'}}).character,null);
  assert.equal(roomActivityEvent({...options,action:{type:'DEPLOY_CARD',cardId:'__proto__'}}).character,null);
  assert.equal(roomActivityEvent({...options,state:{...state,phase:'OPENING_HAND'}}),null);
  assert.equal(roomActivityEvent({...options,seat:1}),null);
  const coop={...room,scenario:{mode:'PVE_COOP'}};
  assert.equal(roomActivityEvent({...options,room:coop,action:{type:'WAIT_UNIT'}}).character,'livia');
});

test('internal events validate bounded canonical schema, and sampling has no effect on room failures',async()=>{
  const {storage,store}=fixture();
  const env={CT2_ANALYTICS_ADMIN_KEY:key,ROOMS:{idFromName:name=>name,get:()=>({
    fetch:async(url,init)=>analyticsObjectRequest(new Request(url,init),storage,env)
  })}};
  const sent=[];
  const ctx={id,waitUntil:job=>sent.push(job)};
  const publish=createRoomActivityPublisher(),now=Date.now();
  const options={room:{seats:[{}]},state:{phase:'PLAYER_TACTICAL_PHASE',round:1},seat:0,action:{type:'WAIT_UNIT'}};
  publish(ctx,{}, {...options,now});
  assert.equal(sent.length,0);
  publish(ctx,env, {...options,now});
  publish(ctx,env, {...options,now:now+100});
  publish(ctx,env, {...options,now:now+101,action:{type:'DEPLOY_CARD',cardId:'livia_card'}});
  publish(ctx,env, {...options,now:now+200,action:{type:'DEPLOY_CARD',cardId:'livia_card'}});
  assert.deepEqual((await Promise.all(sent)).map(r=>r.status),[204,204]);
  assert.equal(mode(store.report(now),'PVP').active,1);
  assert.equal(store.report(now).characters[0].picks,1);
  assert.ok((await storage.getAlarm())>now);
  assert.equal(store.record({id,mode:'PVP',seat:3,character:'livia',at:now,closed:false},now),false);
  assert.equal(store.record({id,mode:'PVP',seat:1,character:'unknown',at:now,closed:false},now),false);
  const p=createRoomActivityPublisher();
  const broken={...env,ROOMS:{...env.ROOMS,get:()=>({fetch:async()=>{throw Error('isolated')}})}};
  assert.doesNotThrow(()=>p(ctx,broken,{...options,now}));
  await assert.doesNotReject(sent.at(-1));
});

test('solo reports merge only whitelisted coarse counters, never active rooms or identifiers',async()=>{
  const {store,storage}=fixture();
  const key='abc12345'.repeat(8),origin='https://test.github.io';
  const env={CT2_ANALYTICS_ADMIN_KEY:key,ROOMS:{idFromName:name=>name,
    get:()=>({fetch:(url,init)=>analyticsObjectRequest(new Request(url,init),storage,env)})}};
  const input={mode:'SOLO_AI',matches:1,seconds:30,characters:['livia','colin']};
  const post=(data,from=origin,configuration=env)=>soloUsageRoute(new Request('https://worker.test/v1/analytics/solo',{
    method:'POST',headers:{Origin:from,'Content-Type':'text/plain'},body:JSON.stringify(data)
  }),configuration,origin,{'Access-Control-Allow-Origin':origin});
  assert.equal((await post(input,'https://foreign.test')).status,403);
  assert.equal((await post(input,origin,{})).status,404);
  for(const bad of [{id:'private'},{mode:'PVP'},{seconds:1},{seconds:999999},{matches:2},{characters:['livia','livia']},
    {characters:['unknown']},{characters:Array(400).fill('long_fake_id')}]){
    assert.equal((await post({...input,...bad})).status,400);
  }
  assert.equal((await post(input)).status,204);
  const late={mode:'SOLO_AI',matches:0,seconds:15,characters:[]};
  const fallback=(referer,originHeader)=>soloUsageRoute(new Request('https://worker.test/v1/analytics/solo',{
    method:'POST',headers:{Referer:referer,'Content-Type':'text/plain',...(originHeader?{Origin:originHeader}:{})},body:JSON.stringify(late)
  }),env,origin,{});
  assert.equal((await fallback('https://foreign.test')).status,403);
  assert.equal((await fallback(origin,'https://foreign.test')).status,403);
  const accepted=await fallback(origin+'/');
  assert.equal(accepted.status,204);
  assert.equal(accepted.headers.get('Access-Control-Allow-Origin'),origin);
  const report=store.report(Date.now());
  assert.deepEqual(mode(report,'SOLO_AI'),{mode:'SOLO_AI',label:'單機｜內建 AI',active:null,matched:1,playerMinutes:.75});
  assert.equal(mode(report,'PVP').matched,0);
  assert.equal(report.soloRecentlyActive,true);
  assert.equal(store.report(Date.now()+6*60_000).soloRecentlyActive,false);
  assert.deepEqual(report.characters.map(x=>[x.character,x.picks]),[['colin',1],['livia',1]]);
  for(const table of ['analytics_matches','analytics_seats','analytics_picks'])
    assert.equal(store.rows('SELECT COUNT(*) AS n FROM '+table)[0].n,0);
});

test('owner login accepts an unchanged 10-character key, not only the old 64 hex characters',async()=>{
  const {storage}=fixture(),short='Mixed-Key!';
  assert.equal(short.length,10);
  const calls=[];
  const env={CT2_ANALYTICS_ADMIN_KEY:short,ROOMS:{idFromName:name=>name,
    get:()=>({fetch:async(url,init)=>{calls.push(init.body);return analyticsObjectRequest(new Request(url,init),storage,env)}})}};
  const html=await analyticsRoute(incoming('/analytics'),env);
  assert.equal(html.status,200);
  const body=await html.text();
  assert.match(body,/minlength="10"/);
  assert.ok(!body.includes(short));
  assert.equal((await analyticsRoute(incoming('/analytics'),{...env,CT2_ANALYTICS_ADMIN_KEY:'too-short'})).status,404);
  assert.equal((await analyticsRoute(incoming('/v1/analytics',{Authorization:'Bearer mixed-key!'}),env)).status,401);
  const encoded=Buffer.from(short,'utf8').toString('base64url');
  assert.equal((await analyticsRoute(incoming('/v1/analytics',{Authorization:'CT2-Key '+encoded}),env)).status,200);
  env.CT2_ANALYTICS_ADMIN_KEY='測試私鑰🌋一二三四五';
  const unicode=Buffer.from(env.CT2_ANALYTICS_ADMIN_KEY,'utf8').toString('base64url');
  assert.equal((await analyticsRoute(incoming('/v1/analytics',{Authorization:'CT2-Key '+unicode}),env)).status,200);
  assert.deepEqual(calls,['0','1','1']);
  assert.equal((await analyticsObjectRequest(new Request('https://room.internal/statistics'),storage,env)).status,404);
});

test('persistent global failure budget throttles correct and incorrect guesses until the next window',()=>{
  const {store,storage}=fixture();
  const start=Math.floor(t/60_000)*60_000+1400;
  for(let i=0;i<5;i++)assert.equal(store.authorizeReport(false,start+i),401);
  assert.equal(new PlayerAnalyticsStore(storage).authorizeReport(true,start+500),429);
  assert.equal(store.authorizeReport(false,start+1500),429);
  assert.equal(store.authorizeReport(true,start+60_000),200);
  assert.equal(store.authorizeReport(false,start+60_000),401);
  assert.equal(store.authorizeReport(true,start+60_000),200);
});
