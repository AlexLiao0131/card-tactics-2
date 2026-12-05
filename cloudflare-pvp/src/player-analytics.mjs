/* Isolated owner-only gameplay aggregate. No visitor, identity, deck or chat logging. */
import { CARDS, CardDatabase } from '../../js/card-database.js';
import { CHARACTERS } from '../../js/character-database.js';
import { SOLO_USAGE_MODES,SOLO_USAGE_MAX_CHARACTERS,SOLO_USAGE_MAX_SECONDS,
  SOLO_USAGE_QUANTUM_SECONDS,SOLO_USAGE_PATH } from '../../shared/solo-usage-contract.mjs';

const DAY=86_400_000;
const ACTIVE_MS=5*60_000;
const MAX_CREDIT_MS=2*60_000;
const UPDATE_MS=45_000;
const DAYS=30;
const HEX=/^[a-f0-9]{64}$/; // Internal room object IDs, not admin keys.
const ADMIN_KEY_MIN=10, ADMIN_KEY_MAX=128;
const AUTH_FAILURE_LIMIT=5, AUTH_WINDOW_MS=60_000;
function usableAdminKey(value){
  if(typeof value!=='string'||value.length>ADMIN_KEY_MAX*2||
      /[\x00-\x1f\x7f]/u.test(value)||!value.trim())return false;
  const size=[...value].length;
  return size>=ADMIN_KEY_MIN&&size<=ADMIN_KEY_MAX;
}
function suppliedAdminKey(value){
  if(value.startsWith('Bearer '))return value.slice(7); // Existing integrations.
  if(!value.startsWith('CT2-Key '))return null;
  const encoded=value.slice(8);
  if(!/^[a-zA-Z0-9_-]{1,684}$/.test(encoded))return null;
  try{
    const raw=atob(encoded.replace(/-/g,'+').replace(/_/g,'/'));
    return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0)));
  }catch{return null;}
}
export const ANALYTICS_OBJECT_NAME='analytics:card-tactics:owner:v1';
const MODES={'PVP':'PVP 對戰','PVPVE':'PVPVE 火山混戰','PVE_COOP':'PVE 合作副本'};
const REPORT_MODES={...MODES,...SOLO_USAGE_MODES};
const SOLO_MAX_BYTES=4096, SOLO_AGGREGATE_PER_MINUTE=1800;
const dayOf=now=>Math.floor(now/DAY);
export const analyticsEnabled=env=>usableAdminKey(env?.CT2_ANALYTICS_ADMIN_KEY);
export const isAnalyticsPath=path=>path==='/analytics'||path==='/v1/analytics';
export const isAnalyticsObject=(ctx,env)=>!!ctx?.id&&
  typeof env?.ROOMS?.idFromName==='function'&&
  ctx.id.toString()===env.ROOMS.idFromName(ANALYTICS_OBJECT_NAME).toString();
const responseHeaders={
  'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
  'Cross-Origin-Resource-Policy':'same-origin'
};
const json=(value,status=200)=>Response.json(value,{status,headers:responseHeaders});
const error=(status)=>json({ok:false},status);
const stub=env=>env.ROOMS.get(env.ROOMS.idFromName(ANALYTICS_OBJECT_NAME));

async function sameKey(a,b){
  const enc=new TextEncoder();
  const [left,right]=await Promise.all([a,b].map(async key=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(key)))));
  let difference=0;
  for(let i=0;i<left.length;i++)difference|=left[i]^right[i];
  return difference===0;
}
export async function analyticsRoute(request,env){
  if(!analyticsEnabled(env))return error(404);
  if(request.method!=='GET')return error(405);
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  if((origin&&origin!==url.origin)||url.search)return error(403);
  if(url.pathname==='/analytics')return dashboard();
  const candidate=suppliedAdminKey(request.headers.get('Authorization')||'');
  if(!usableAdminKey(candidate))return error(401);
  try{
    const matched=await sameKey(candidate,env.CT2_ANALYTICS_ADMIN_KEY);
    // Only the decision goes to the private Durable Object. The user key,
    // supplied guesses, IP and browser identifiers never enter its storage.
    return await stub(env).fetch('https://room.internal/statistics',{method:'POST',body:matched?'1':'0'});
  }catch{return error(503);}
}

function soloAggregate(value){
  if(!value||Array.isArray(value)||Object.keys(value).sort().join(',')!=='characters,matches,mode,seconds'||
      !Object.hasOwn(SOLO_USAGE_MODES,value.mode)||![0,1].includes(value.matches)||
      !Number.isInteger(value.seconds)||value.seconds<0||value.seconds>SOLO_USAGE_MAX_SECONDS||
      value.seconds%SOLO_USAGE_QUANTUM_SECONDS!==0||!Array.isArray(value.characters)||
      value.characters.length>SOLO_USAGE_MAX_CHARACTERS||
      value.characters.some(id=>!character(id))||new Set(value.characters).size!==value.characters.length||
      !(value.matches||value.seconds||value.characters.length))return null;
  return {mode:value.mode,matches:value.matches,seconds:value.seconds,characters:value.characters};
}
async function boundedJson(request){
  if(Number(request.headers.get('Content-Length'))>SOLO_MAX_BYTES||!request.body)return null;
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,data='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>SOLO_MAX_BYTES){void reader.cancel().catch(()=>{});return null;}
      data+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(data+decoder.decode());
  }catch{return null;}
  finally{reader.releaseLock();}
}
export async function soloUsageRoute(request,env,allowed,cors){
  const headers={...responseHeaders,...cors};
  const status=code=>new Response(null,{status:code,headers});
  if(!analyticsEnabled(env))return status(404);
  if(request.method!=='POST')return status(405);
  const origin=request.headers.get('Origin');
  let source=origin;
  // Some webviews and fetch intermediaries omit Origin. Use only the
  // canonical public site origin as a fallback, never store the referrer.
  if(!source){
    try{source=new URL(request.headers.get('Referer')).origin;}catch{}
  }
  if(source!==allowed||new URL(request.url).search)return status(403);
  headers['Access-Control-Allow-Origin']=allowed;
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='text/plain')return status(415);
  const aggregate=soloAggregate(await boundedJson(request));
  if(!aggregate)return status(400);
  try{
    const stored=await stub(env).fetch('https://room.internal/record-solo',{method:'POST',
      body:JSON.stringify(aggregate)});
    return status(stored.status===204?204:stored.status===429?429:503);
  }catch{return status(503);}
}
export { SOLO_USAGE_PATH };

const character=id=>typeof id==='string'&&Object.hasOwn(CHARACTERS,id)?id:null;
/** Translate a committed game command into a finite, non-user-authored record.
 * Caller checks receipt freshness, tactical enablement and trusted human seat. */
export function roomActivityEvent({id,room,state,seat,action,now,finished=false}){
  const mode=room?.scenario?.mode??'PVP';
  if(!Object.hasOwn(MODES,mode)||!HEX.test(id)||!room?.seats?.[seat]||room.seats[seat].ai===true||
     !state||!Number.isSafeInteger(now)||!Number.isInteger(seat)||seat<0||seat>3||
     ['BATTLEFIELD_READY','OPENING_HAND','AWAITING_TACTICAL'].includes(state.phase)||
     !(state.round>=1)||!action?.type)return null;
  const cardId=mode==='PVE_COOP'?room.seats[seat].characterCardId:action.type==='DEPLOY_CARD'?action.cardId:null;
  const pickedCard=typeof cardId==='string'&&Object.hasOwn(CARDS,cardId)?CardDatabase.get(cardId):null;
  return {id,mode,seat,at:now,character:character(pickedCard?.characterId),closed:finished||!!state.matchResult};
}

/** Room-local, best-effort sampling. Batched from existing authenticated typed
 * commands, with no browser requests. Never put telemetry on the battle path. */
export function createRoomActivityPublisher(){
  const lastBySeat=new Map(),selections=new Set();
  let closed=false;
  return (ctx,env,options)=>{
    if(!analyticsEnabled(env)||closed)return;
    try{
      const event=roomActivityEvent({...options,id:ctx.id.toString()});
      if(!event)return;
      const pick=event.character==null?null:`${event.seat}:${event.character}`;
      const hasNewPick=pick!==null&&!selections.has(pick);
      if(!event.closed&&!hasNewPick&&event.at-(lastBySeat.get(event.seat)??-Infinity)<UPDATE_MS)return;
      lastBySeat.set(event.seat,event.at);
      if(hasNewPick)selections.add(pick);
      closed=event.closed;
      const output=stub(env).fetch('https://room.internal/record',{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(event)})
        .catch(()=>{/* Instrumentation must never block the room. */});
      ctx.waitUntil(output);
    }catch{/* Instrumentation disabled or storage unavailable. */}
  };
}

export class PlayerAnalyticsStore{
  constructor(storage){
    this.storage=storage;
    this.sql=storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS analytics_admin_limit (id INTEGER PRIMARY KEY CHECK(id=1), window INTEGER, failures INTEGER);
      CREATE TABLE IF NOT EXISTS analytics_solo_budget (id INTEGER PRIMARY KEY CHECK(id=1), minute INTEGER, count INTEGER);
      CREATE TABLE IF NOT EXISTS analytics_matches(id TEXT PRIMARY KEY, mode TEXT NOT NULL, last_at INTEGER NOT NULL, closed INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS analytics_matches_active ON analytics_matches(closed,last_at);
      CREATE TABLE IF NOT EXISTS analytics_seats(id TEXT NOT NULL, seat INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY(id,seat));
      CREATE TABLE IF NOT EXISTS analytics_picks(id TEXT NOT NULL, seat INTEGER NOT NULL, character TEXT NOT NULL, PRIMARY KEY(id,seat,character));
      CREATE TABLE IF NOT EXISTS analytics_mode_daily(day INTEGER NOT NULL, mode TEXT NOT NULL, matches INTEGER NOT NULL DEFAULT 0, play_ms INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,mode));
      CREATE TABLE IF NOT EXISTS analytics_character_daily(day INTEGER NOT NULL, mode TEXT NOT NULL, character TEXT NOT NULL, picks INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,mode,character));
    `);
  }
  rows(query,...args){return this.sql.exec(query,...args).toArray();}
  record(event,now){
    if(!event||typeof event.id!=='string'||!HEX.test(event.id)||!Object.hasOwn(MODES,event.mode)||
       !Number.isInteger(event.seat)||event.seat<0||event.seat>(event.mode==='PVE_COOP'?3:1)||
       !Number.isSafeInteger(event.at)||event.at<now-DAY||event.at>now+5_000||
       !(event.character===null||character(event.character))||typeof event.closed!=='boolean')return false;
    this.storage.transactionSync(()=>{
      const {id,mode,seat,at,character:pick,closed}=event;
      const old=this.rows('SELECT mode,closed,last_at FROM analytics_matches WHERE id=?',id)[0];
      if(old&&(old.closed||old.mode!==mode))return;
      const day=dayOf(at);
      const previous=this.rows('SELECT last_at FROM analytics_seats WHERE id=? AND seat=?',id,seat)[0]?.last_at;
      const elapsed=at-previous;
      const playMs=elapsed>0&&elapsed<=ACTIVE_MS?Math.min(elapsed,MAX_CREDIT_MS):0;
      if(old)this.sql.exec('UPDATE analytics_matches SET last_at=MAX(last_at,?),closed=? WHERE id=?',at,Number(closed),id);
      else this.sql.exec('INSERT INTO analytics_matches VALUES(?,?,?,?)',id,mode,at,Number(closed));
      this.sql.exec(`INSERT INTO analytics_seats VALUES(?,?,?)
        ON CONFLICT(id,seat) DO UPDATE SET last_at=MAX(last_at,excluded.last_at)`,id,seat,at);
      if(!old||playMs>0)this.sql.exec(`INSERT INTO analytics_mode_daily VALUES(?,?,?,?)
        ON CONFLICT(day,mode) DO UPDATE SET matches=matches+excluded.matches,play_ms=play_ms+excluded.play_ms`,day,mode,old?0:1,playMs);
      if(pick&&!this.rows('SELECT 1 FROM analytics_picks WHERE id=? AND seat=? AND character=?',id,seat,pick).length){
        this.sql.exec('INSERT INTO analytics_picks VALUES(?,?,?)',id,seat,pick);
        this.sql.exec(`INSERT INTO analytics_character_daily VALUES(?,?,?,1)
          ON CONFLICT(day,mode,character) DO UPDATE SET picks=picks+1`,day,mode,pick);
      }
    });
    return true;
  }
  recordSolo(event,now){
    return this.storage.transactionSync(()=>{
      // One global request budget, not a per-person rate limiter. Only
      // counters are stored; no browser identity, nonce, raw report or IP.
      const minute=Math.floor(now/60_000);
      const budget=this.rows('SELECT minute,count FROM analytics_solo_budget WHERE id=1')[0];
      if(budget?.minute===minute&&budget.count>=SOLO_AGGREGATE_PER_MINUTE)return false;
      this.sql.exec(`INSERT INTO analytics_solo_budget VALUES(1,?,1)
        ON CONFLICT(id) DO UPDATE SET minute=excluded.minute,
        count=CASE WHEN minute=excluded.minute THEN count+1 ELSE 1 END`,minute);
      const day=dayOf(now);
      this.sql.exec(`INSERT INTO analytics_mode_daily VALUES(?,?,?,?)
        ON CONFLICT(day,mode) DO UPDATE SET matches=matches+excluded.matches,play_ms=play_ms+excluded.play_ms`,
        day,event.mode,event.matches,event.seconds*1000);
      for(const id of event.characters)this.sql.exec(`INSERT INTO analytics_character_daily VALUES(?,?,?,1)
        ON CONFLICT(day,mode,character) DO UPDATE SET picks=picks+1`,day,event.mode,id);
      return true;
    });
  }
  authorizeReport(matched,now){
    return this.storage.transactionSync(()=>{
      // A global failure window, intentionally not tied to an IP/device.
      const window=Math.floor(now/AUTH_WINDOW_MS);
      const last=this.rows('SELECT window,failures FROM analytics_admin_limit WHERE id=1')[0];
      if(last?.window===window&&last.failures>=AUTH_FAILURE_LIMIT)return 429;
      if(matched)return 200;
      this.sql.exec(`INSERT INTO analytics_admin_limit VALUES(1,?,1)
        ON CONFLICT(id) DO UPDATE SET window=excluded.window,
        failures=CASE WHEN window=excluded.window THEN failures+1 ELSE 1 END`,window);
      return 401;
    });
  }
  report(now){
    const cutoff=dayOf(now)-DAYS+1;
    const activity=this.rows('SELECT mode,COUNT(*) AS active FROM analytics_matches WHERE closed=0 AND last_at>=? GROUP BY mode',now-ACTIVE_MS);
    const totals=this.rows('SELECT mode,SUM(matches) AS matches,SUM(play_ms) AS playMs FROM analytics_mode_daily WHERE day>=? GROUP BY mode',cutoff);
    const modes=Object.entries(REPORT_MODES).map(([mode,label])=>({mode,label,active:Object.hasOwn(SOLO_USAGE_MODES,mode)?null:(activity.find(row=>row.mode===mode)?.active??0),
      matched:totals.find(row=>row.mode===mode)?.matches??0,
      playerMinutes:(totals.find(row=>row.mode===mode)?.playMs??0)/60_000}));
    const characters=this.rows(`SELECT mode,character,SUM(picks) AS picks FROM analytics_character_daily WHERE day>=?
      GROUP BY mode,character ORDER BY picks DESC,character,mode`,cutoff)
      .map(({mode,character,picks})=>({mode,character,name:CHARACTERS[character]?.name??character,picks}));
    const soloMinute=this.rows('SELECT minute FROM analytics_solo_budget WHERE id=1')[0]?.minute;
    const soloRecentlyActive=Number.isInteger(soloMinute)&&soloMinute>Math.floor((now-ACTIVE_MS)/60_000);
    return {ok:true,updatedAt:new Date(now).toISOString(),activeWindowMinutes:ACTIVE_MS/60_000,
      historyDays:DAYS,soloRecentlyActive,modes,characters};
  }
  prune(now){
    this.storage.transactionSync(()=>{
      this.sql.exec('DELETE FROM analytics_admin_limit WHERE window<?',Math.floor(now/AUTH_WINDOW_MS));
      this.sql.exec('DELETE FROM analytics_solo_budget WHERE minute<?',Math.floor((now-ACTIVE_MS)/60_000));
      for(const table of ['analytics_seats','analytics_picks'])
        this.sql.exec(`DELETE FROM ${table} WHERE id IN (SELECT id FROM analytics_matches WHERE last_at<=?)`,now-DAY);
      this.sql.exec('DELETE FROM analytics_matches WHERE last_at<=?',now-DAY);
      for(const table of ['analytics_mode_daily','analytics_character_daily'])
        this.sql.exec(`DELETE FROM ${table} WHERE day<?`,dayOf(now)-DAYS+1);
    });
    const active=this.rows('SELECT 1 FROM analytics_matches LIMIT 1').length;
    const aggregates=this.rows('SELECT 1 FROM analytics_mode_daily LIMIT 1').length;
    return !!(active||aggregates);
  }
}

export async function analyticsObjectRequest(request,storage,env){
  if(!analyticsEnabled(env))return error(404);
  try{
    const now=Date.now(),path=new URL(request.url).pathname;
    if(path==='/statistics'&&request.method==='POST'){
      const verdict=await request.text();
      if(verdict!=='0'&&verdict!=='1')return error(400);
      const store=new PlayerAnalyticsStore(storage);
      const status=store.authorizeReport(verdict==='1',now);
      if(status===429)return Response.json({ok:false},{status,headers:{
        ...responseHeaders,'Retry-After':String(Math.ceil((AUTH_WINDOW_MS-now%AUTH_WINDOW_MS)/1000))
      }});
      if(status!==200)return error(status);
      return json(store.report(now));
    }
    if(path==='/record-solo'&&request.method==='POST'){
      const aggregate=soloAggregate(await boundedJson(request));
      if(!aggregate)return error(400);
      if(!new PlayerAnalyticsStore(storage).recordSolo(aggregate,now))return error(429);
      if(await storage.getAlarm()===null)await storage.setAlarm((dayOf(now)+1)*DAY);
      return new Response(null,{status:204,headers:responseHeaders});
    }
    if(path!=='/record'||request.method!=='POST')return error(404);
    const body=await request.text();
    if(body.length>512)return error(400);
    const store=new PlayerAnalyticsStore(storage);
    if(!store.record(JSON.parse(body),now))return error(400);
    if(await storage.getAlarm()===null)await storage.setAlarm((dayOf(now)+1)*DAY);
    return new Response(null,{status:204,headers:responseHeaders});
  }catch{return error(503);}
}
export async function analyticsObjectAlarm(storage){
  const now=Date.now();
  if(new PlayerAnalyticsStore(storage).prune(now))await storage.setAlarm((dayOf(now)+1)*DAY);
}

function dashboard(){
  const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  return new Response(`<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Card Tactics 2.0｜遊玩統計</title>
<style nonce="${nonce}">
:root{color-scheme:dark;font:16px system-ui;background:#100e14;color:#f8f2f9}*{box-sizing:border-box}body{margin:0}main{max-width:64rem;margin:auto;padding:1.25rem}
header,p{color:#cbbdd2} h1,h2{color:#fff}section,form{border:1px solid #46374e;border-radius:.75rem;background:#1c1623;padding:1rem;margin:1rem 0}
input,button,select{font:inherit;padding:.55rem .7rem;border:1px solid #796483;border-radius:.4rem;color:#fff;background:#252030}
input{max-width:100%;margin:.25rem .25rem .25rem 0} button{background:#594273;cursor:pointer}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #e0b8ff}
.kpis{display:grid;gap:.6rem;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr))}.kpis div{border:1px solid #46374e;padding:.75rem;border-radius:.5rem}
.kpis strong{display:block;font-size:1.5rem}.table{overflow:auto}table{border-collapse:collapse;width:100%;text-align:left}td,th{padding:.55rem;border-bottom:1px solid #46374e}th{color:#e0b8ff}
</style></head><body><main>
<header>Card Tactics 2.0<h1>遊玩統計</h1>私人管理頁，只顯示彙總數字。</header>
<form id="unlock" autocomplete="off"><label for="key">管理金鑰</label><div><input id="key" type="password" required minlength="${ADMIN_KEY_MIN}" maxlength="${2*ADMIN_KEY_MAX}" autocapitalize="none" spellcheck="false" autocomplete="off"><button>查看統計</button></div></form>
<p id="status" role="status" aria-live="polite"></p>
<div id="stats" hidden>
<div><button id="refresh" type="button">重新整理資料</button> <button id="lock" type="button">鎖定</button></div>
<section aria-label="總覽" class="kpis"><div>線上活躍對局<strong id="active"></strong></div><div>近期單機活動<strong id="solo-active"></strong></div><div>近 30 天對局<strong id="matches"></strong></div><div>估算遊玩時數<strong id="hours"></strong></div></section>
<section><h2>模式</h2><div class="table"><table><thead><tr><th>模式</th><th>活躍</th><th>近 30 天</th><th>時數</th></tr></thead><tbody id="modes"></tbody></table></div></section>
<section><h2>角色選用</h2><label for="filter">模式篩選</label> <select id="filter"></select>
<div class="table"><table><thead><tr><th>角色</th><th>模式</th><th>選用次數</th></tr></thead><tbody id="characters"></tbody></table></div></section>
</div>
<p>活躍指最近 5 分鐘內有真人完成對局操作，並非即時在線人數。時數只估算真人遊玩，不計等待大廳或 AI。單機活動只表示近 5 分鐘收到紀錄，不估在線人數；前景且有操作才計時，離線不補送。統計包含你自己的測試，不區分玩家身份。對戰與單機只計實際部署的角色，合作計有操作真人席的出戰角色；同席同局同角色只算一次。</p>
<script nonce="${nonce}">
const get=id=>document.getElementById(id);
const number=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
let key='',data=null,generation=0;
function showText(id,value){get(id).textContent=value}
function rows(id,records){
  get(id).replaceChildren(...records.map(cells=>{
    const tr=document.createElement('tr');
    for(const value of cells){const td=document.createElement('td');td.textContent=value;tr.append(td)}
    return tr;
  }));
}
function renderCharacters(){
  const mode=get('filter').value;
  const listed=data.characters.filter(item=>!mode||item.mode===mode);
  const modeLabel=id=>data.modes.find(m=>m.mode===id)?.label||id;
  rows('characters',listed.length?listed.map(item=>[item.name,modeLabel(item.mode),number.format(item.picks)]):[['尚無紀錄','—','—']]);
}
function lock(){
  key='';data=null;generation++;get('key').value='';get('stats').hidden=true;
  for(const id of ['modes','filter','characters'])get(id).replaceChildren();
  for(const id of ['active','solo-active','matches','hours'])showText(id,'');
  get('unlock').hidden=false;get('key').focus();
}
async function load(){
  const ticket=++generation;
  showText('status','正在讀取…');
  try{
    const encoded=btoa(String.fromCharCode(...new TextEncoder().encode(key)))
      .split('+').join('-').split('/').join('_').split('=')[0];
    const response=await fetch('/v1/analytics',{headers:{Authorization:'CT2-Key '+encoded},cache:'no-store',redirect:'error'});
    if(ticket!==generation)return;
    if(response.status===401){lock();return showText('status','金鑰不正確。')}
    if(response.status===429){
      lock();return showText('status','嘗試次數太多，請稍候 '+(response.headers.get('Retry-After')||'60')+' 秒再試。');
    }
    if(!response.ok)throw Error();
    const payload=await response.json();
    if(ticket!==generation)return;
    data=payload;
    for(const [id,source,factor] of [['active','active',1],['matches','matched',1],['hours','playerMinutes',60]])
      showText(id,number.format(data.modes.reduce((sum,m)=>sum+m[source],0)/factor));
    showText('solo-active',data.soloRecentlyActive?'有':'無');
    rows('modes',data.modes.map(m=>[m.label,m.active===null?"—":number.format(m.active),number.format(m.matched),number.format(m.playerMinutes/60)]));
    const filter=get('filter'),value=filter.value;
    filter.replaceChildren(new Option('全部模式',''),...data.modes.map(m=>new Option(m.label,m.mode)));
    filter.value=value;renderCharacters();
    get('unlock').hidden=true;get('stats').hidden=false;
    showText('status','更新時間：'+new Date(data.updatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}));
  }catch{if(ticket===generation)showText('status','暫時無法讀取。請重試或檢查 Worker 設定。')}
}
get('unlock').addEventListener('submit',e=>{e.preventDefault();key=get('key').value;get('key').value='';load()});
get('filter').addEventListener('change',renderCharacters);
get('refresh').addEventListener('click',load);
get('lock').addEventListener('click',()=>{lock();showText('status','已鎖定。')});
</script></main></body></html>`,{headers:{...responseHeaders,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`}});
}
