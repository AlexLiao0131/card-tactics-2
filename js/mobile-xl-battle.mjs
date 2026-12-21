// V14B: opt-in, normal single-player command driver. No production module imports this.
import {CRASH,readJSON,readSample} from './mobile-xl-soak.mjs';
import {assertRelease,readyTitle,waitUntil,waitDraw,xl,canonicalSpawnRoster,resolveSpawnCard} from './mobile-xl-lab.mjs';
import {defendPlayerTurn,objectiveFacts,CoreEvidence,preferGuardReaction,reconcileCoreStates} from './mobile-xl-defense.mjs';
export const BASE='32d78247e198cb69e57ab161a1359dcedd2ecdf7',STORE='ct:mobile-xl-battle:v14b',SEED=20261221,TARGET=30;
// Legal 20-card decks; the game still performs its own shuffle and AI decisions.
// Symmetric roster intentionally includes multi-cell actors and repeated summoners.
export const DECK=Object.freeze(['livia_card','ophi_card','viola_card','church_saint_card','leon_card','kahn_card','reina_card','colin_card','demon_imp_card','demon_imp_card','demon_warrior_card','demon_warrior_card','imperial_swordsman_card','imperial_swordsman_card','elf_ranger_card','elf_ranger_card','rain_card','thunderstorm_card','fog_card','snow_card']);
export const PLAYER='PLAYER_TURN',CARD='CARD_PHASE',ENEMY='ENEMY_TURN',ENDED='MATCH_ENDED';
const req=(ok,message)=>{if(!ok)throw Error(message)};
const num=v=>Number.isFinite(v)?v:null;
const sorted=(a,b)=>a.y-b.y||a.x-b.x;
const phaseOf=w=>w.CardTacticsRuntime.getPhase();
const roundOf=w=>w.CardTacticsRuntime.debug.state().round;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const textOf=e=>String(e?.text??'');
const safeId=s=>typeof s==='string'&&/^[\w-]{1,100}$/.test(s)?s:null;
const ordered=(seen,wanted)=>wanted.every((x,i)=>seen.includes(x)&&(!i||seen.indexOf(x)>seen.indexOf(wanted[i-1])));
const TRACE=['ROUND_ENTER','ENVIRONMENT_TICK_BEGIN','ENVIRONMENT_TICK_END','WEATHER_RESOLVE_BEGIN','WEATHER_RESOLVE_END','CARD_PHASE_BEGIN','CARD_PHASE_END'];
export function formalFacts(w){
 const rt=w.CardTacticsRuntime,st=rt.debug.state(),cs=rt.getCardState(),es=rt.getEnemyCardState(),z=cs?.zones,ez=es?.zones;
 const m=rt.getBattleMap(),stage=rt.getStage();
 const roster=(st.units??[]).map(a=>{const u=w.UnitRuntimeEngine?.getLiveUnit?.(a.id);return {id:safeId(a.id),characterId:safeId(u?.character?.id),team:safeId(a.team),x:num(a.x),y:num(a.y),hp:num(u?.hp),footprint:u?w.TacticalEngine?.footprintOf?.(u)??null:null,effects:(u?.effects??[]).filter(e=>e.type==='DAMAGE_OVER_TIME').map(e=>({id:safeId(e.id),remaining:num(e.remaining)}))}});
 return {round:st.round,phase:rt.getPhase(),environmentSteps:st.environmentSteps,mapId:m?.id??null,seed:stage?.generatedBattlefield?.seed??null,width:m?.width??null,height:m?.height??null,tiles:m?.tiles?.length??null,weather:st.weather??null,timeOfDay:st.timeOfDay??null,units:st.units?.length??null,roster,pendingCard:safeId(rt.getPendingCard?.()?.id),hand:[...(z?.hand??[])],deck:z?.deck?.length??null,enemyHand:ez?.hand?.length??null,enemyDeck:ez?.deck?.length??null,turnsStarted:cs?.turnsStarted??null,enemyTurnsStarted:es?.turnsStarted??null,cores:(rt.getCores?.()??[]).map(c=>({owner:c.owner,hp:num(c.hp),shield:num(c.shield),x:num(c.x),y:num(c.y)})),points:objectiveFacts(w,(st.units??[]).map(a=>w.UnitRuntimeEngine?.getLiveUnit?.(a.id)).filter(Boolean))};
}
// Reuse only existing resource estimates; never export the diagnostic session ID,
// raw crash log, user agent, stack, URLs or arbitrary application log text.
export function renderFacts(w){
 const s=readSample(w);if(!s)return null;const r=w.CardTacticsRenderer;
 const keys=['round','phase','revision','tiles','width','height','weather','timeOfDay','units','meshes','materials','textures','engineTextures','skeletons','animationGroups','geometry','queued','loading','waitingAttaches','warmingPending','templateCache','fps','frameMs','framePeakMs','renderMs','drawCallsPerFrame','webglVersion','renderWidth','renderHeight','lastDraw','drawAgeMs','contextLost','previewOpen','textureBytes','geometryBytes','textureArrayBytes','heapBytes'];
 return {...Object.fromEntries(keys.map(k=>[k,s[k]??null])),modelStates:Object.fromEntries([...((r?.units?.entries)?.values?.()??[])].reduce((m,e)=>{const key=e?.rosterPilot?.status??'no-pilot-status';m.set(key,(m.get(key)??0)+1);return m},new Map())),rendererErrors:r?.subsystemErrors?.size??null,babylonVersion:w.BABYLON?.Engine?.Version??null};
}
export function makeDeck(w){const result=w.DeckEngine?.validate?.([...DECK]);req(result?.valid&&result.deck?.length===20&&result.deck.every((x,i)=>x===DECK[i]),'DECK_VALIDATION_FAILED');return [...DECK]}
export function reactionChoice(model){const actions=(model?.actions??[]).filter(a=>!a.disabled);
 // Prefer a legal counter, then defense or evade. For submenus choose the actual
 // offered method/skill; never fabricate a reaction or resolve damage directly.
 for(const id of ['GUARD_ACCEPT','COUNTER_SKILL','DEFENSE_METHOD','GUARD_COUNTER','GUARD_METHOD','REACTION_COUNTER','REACTION_DEFENSE','REACTION_EVADE','REACTION_GUARD','GUARDIAN','CONFIRM_ENGAGEMENT']){const a=actions.find(x=>x.id===id);if(a)return a}return null;
}
export function cardChoice(w,round){const rt=w.CardTacticsRuntime,db=w.CardDatabase;
 const cards=[...w.document.querySelectorAll('#cardPhasePanel button[data-card]:not([disabled])')].filter(b=>rt.canPlayCard(b.dataset.card));
 const rank=b=>{const c=db.get(b.dataset.card);if(c?.effect?.type==='WEATHER')return round%3===0?0:2;if(db.isCharacter(c))return round%3===0?1:0;return 3};
 return cards.map((button,index)=>({button,index,rank:rank(button)})).sort((a,b)=>a.rank-b.rank||a.index-b.index)[0]?.button??null;
}
export function legalDeployment(w,cardId,snapshot){
 const rt=w.CardTacticsRuntime,te=w.TacticalEngine,map=rt.getBattleMap(),{units,missing}=canonicalSpawnRoster(w),{character,evidence}=resolveSpawnCard(w,cardId);
 req(!missing.length,'LIVE_ROSTER_MISMATCH');req(character&&evidence.footprint,'CARD_RESOLUTION_FAILED');
 const team=units.find(u=>u.team==='P'||u.team==='PLAYER')?.team??'P';
 const candidates=snapshot.map.tiles.filter(t=>t.deployable===true).sort(sorted),legal=[];
 for(const t of candidates){const proposed={character,characterId:evidence.characterId,alive:true,team,x:t.x,y:t.y};
  if(!w.DeploymentEngine.canDeploy({stage:rt.getStage(),map,units,owner:'PLAYER',x:t.x,y:t.y}))continue;
  if(!te.canOccupyFootprint(map,units,proposed,t.x,t.y,{ignoreElevation:true}))continue;
  if(te.occupiedCells(proposed).some(c=>te.occupantAt(units,c.x,c.y)))continue;
  legal.push({x:t.x,y:t.y,footprint:evidence.footprint});
 }
 return {tile:legal[0]??null,highlighted:candidates.length,legal:legal.length,footprint:evidence.footprint};
}
// Phase receipts are compact, derived only from the official battle log and crash
// recorder. A fake advancing counter without enemy and normal round receipts fails.
export function systemReceipts(entries){const out=[];for(const e of entries??[]){if(e?.type!=='SYSTEM')continue;const t=textOf(e),m=/^Round (\d+)｜(.*)$/.exec(t);if(!m)continue;const n=Number(m[1]);if(!Number.isSafeInteger(n)||n<1||n>TARGET+1)continue;let kind=null;
 if(m[2]==='我方回合開始。')kind='PLAYER_ROUND_START';
 else if(m[2]==='我方回合結束。')kind='PLAYER_END';
 else if(m[2]==='敵方回合開始。')kind='ENEMY_BEGIN';
 else if(m[2]==='敵方／野怪行動結束。')kind='ENEMY_END';
 else if(/^(自動進入|進入)戰棋階段。$/.test(m[2]))kind='CARD_END';
 else if(m[2].startsWith('卡牌階段開始'))kind='CARD_BEGIN';
 else if(m[2].startsWith('牌庫已抽完，跳過卡牌階段'))kind='CARD_SKIPPED';
 if(kind)out.push({round:n,kind});}return out;}
// Merge real observations as a partial order. A chronological snapshot supplies
// only its own adjacent order; the synchronous event stream supplies its own.
// Never sort by round/expected phase to manufacture evidence. A missing link or
// contradictory observed order fails closed, even if all labels are present.
const receiptKey=(r,k)=>`${r}:${k}`;
export class ReceiptEvidence{
 constructor(){this.nodes=new Map();this.edges=new Map();this.lastLive=null;this.liveCount=0;this.dirty=true;}
 add(e,source){const key=receiptKey(e.round,e.kind);let node=this.nodes.get(key);if(!node){node={key,round:e.round,kind:e.kind,live:false,snapshot:false};this.nodes.set(key,node);this.edges.set(key,new Set());}if(!node[source]){node[source]=true;this.dirty=true;}return key;}
 link(a,b){if(a&&b&&a!==b&&!this.edges.get(a).has(b)){this.edges.get(a).add(b);this.dirty=true;}}
 live(detail){for(const e of systemReceipts([detail])){const k=receiptKey(e.round,e.kind),seen=this.nodes.get(k)?.live;this.add(e,'live');if(!seen){this.link(this.lastLive,k);this.lastLive=k;this.nodes.get(k).liveSequence=++this.liveCount;}}}
 snapshot(entries){const keys=[...new Set(systemReceipts(entries).map(e=>this.add(e,'snapshot')))];for(let i=1;i<keys.length;i++)this.link(keys[i-1],keys[i]);}
 reaches(a,b){const seen=new Set(),stack=[...(this.edges.get(a)??[])];while(stack.length){const k=stack.pop();if(k===b)return true;if(seen.has(k))continue;seen.add(k);stack.push(...(this.edges.get(k)??[]));}return false;}
 orderedKeys(){const degree=new Map([...this.nodes.keys()].map(k=>[k,0]));for(const targets of this.edges.values())for(const k of targets)degree.set(k,degree.get(k)+1);const queue=[...degree].filter(([,d])=>d===0).map(([k])=>k),out=[];while(queue.length){const k=queue.shift();out.push(k);for(const b of this.edges.get(k)){degree.set(b,degree.get(b)-1);if(degree.get(b)===0)queue.push(b);}}return out.length===this.nodes.size?out:null;}
 export(){return {nodes:[...this.nodes.values()].map(n=>({...n})),edges:[...this.edges].flatMap(([a,targets])=>[...targets].map(b=>[a,b])),conflict:this.orderedKeys()===null};}
}
// The official diagnostic records pushLog before publication filters. Read it
// only after a failed receipt gate, and never export the raw diagnostic report.
export function prefilterEvidence(w,missingKeys){try{const text=w.CardTacticsDiagnostics?.report?.();if(typeof text!=='string')return {available:false,records:[]};const d=JSON.parse(text.slice(text.indexOf('\n')+1));const records=[];for(const x of d.battleHistory??[]){if(x.kind!=='LOG')continue;for(const e of systemReceipts([x])){const key=receiptKey(e.round,e.kind);if(missingKeys.includes(key)&&x.round===e.round)records.push({key,round:e.round,kind:e.kind,scope:x.scope==='PUBLIC'?'PUBLIC':x.scope==='SEAT'?'SEAT':'OTHER',enemyPerception:x.perception!=null&&x.perception!=='P'&&x.perception!=='PLAYER'});}}return {available:true,records};}catch{return {available:false,records:[]};}}
export class BattleLedger{
 constructor({storage,expected=BASE,now=()=>Date.now()}={}){this.storage=storage;this.now=now;this.lastWrite=-Infinity;this.lastBattle=[];this.seenBoundary=new Set();this.receiptEvidence=new ReceiptEvidence();this.data={schema:2,base:BASE,expectedRelease:expected,seed:SEED,scope:'normal single-player; fixed map seed/decks; unmodified RNG; normal objective defense/move/capture/skill policy; no debug mutations',status:'ACTIVE',deck:[...DECK],enemyDeck:[...DECK],rounds:[],transitions:[],events:[],coverage:{previews:0,deployments:0,weatherCards:0,reactions:0,moves:0,captures:0,holds:0,defenseSkills:0,waits:0,dotLogSamples:0,contextLost:0,restored:0},completed:0,defensePolicy:'V14B_OBJECTIVE_DEFENSE',coreStates:[],coreEvents:[]};
  const prior=readJSON(storage,STORE);if(prior?.status==='ACTIVE')try{storage.setItem(STORE+':prior',JSON.stringify({...prior,status:'INTERRUPTED_UNCONFIRMED'}))}catch{}this.save(true);
 }
 save(force=false){if(!force&&this.now()-this.lastWrite<5000)return;this.lastWrite=this.now();try{this.storage?.setItem(STORE,JSON.stringify(this.data));this.data.storageError=null}catch{this.data.storageError='LOCAL_STORAGE_WRITE_FAILED'}}
 row(round){if(!Number.isInteger(round)||round<1||round>TARGET+1)return null;let r=this.data.rounds.find(x=>x.round===round);if(!r){r={round,receipts:[],trace:[],phases:[],commands:[],previewCards:[],deployments:[],weatherCards:[],defense:[],samples:0,peaks:{},weathers:[],effects:{dotLogSamples:0}};this.data.rounds.push(r)}return r;}
 event(kind,detail={},force=true){const event={kind,...detail};this.data.events.push(event);if(this.data.events.length>100)this.data.events.shift();this.save(force)}
 syncReceipts(){const evidence=this.receiptEvidence;if(!evidence.dirty)return;evidence.dirty=false;const keys=evidence.orderedKeys();this.data.receiptEvidence=evidence.export();if(!keys)return;for(const r of this.data.rounds)r.receipts=[];for(const k of keys){const e=evidence.nodes.get(k),r=this.row(e.round);if(r)r.receipts.push(e.kind);}}
 onOfficialLog(detail){this.receiptEvidence.live(detail);}
 receiptSnapshot(entries){this.receiptEvidence.snapshot(entries);this.syncReceipts();}
 observe(w,{force=false,resources=true}={}){const rt=w.CardTacticsRuntime;if(!rt)return;const r=roundOf(w),phase=phaseOf(w),row=this.row(r);if(!row)return;
  if(!row.phases.includes(phase))row.phases.push(phase);
  this.receiptSnapshot(rt.getBattleLog('SYSTEM')?.entries);
  const crash=readJSON(w.localStorage,CRASH);if(crash?.release!==this.data.expectedRelease)this.data.releaseMismatch=true;
  if(this.crashSession&&crash?.sessionId&&this.crashSession!==crash.sessionId)this.data.sessionChanged=true;this.crashSession=crash?.sessionId??this.crashSession;
  if(crash?.firstContextLoss||crash?.contextLossCount>0)this.data.observedFormalLoss=true;
  for(const s of crash?.steps??[]){if(!TRACE.includes(s.stage))continue;const target=this.row(s.round);if(target&&!target.trace.includes(s.stage))target.trace.push(s.stage)}
  for(const s of crash?.assetEvents??[]){const target=this.row(s.round);if(!target)continue;const key=[s.at,s.stage,s.character,s.round].join('|');if(this.seenBoundary.has(key))continue;this.seenBoundary.add(key);(target.assetBoundaries??=[]).push({stage:safeId(s.stage),character:safeId(s.character),queued:num(s.queued),loading:num(s.loading),drawAgeMs:num(s.drawAgeMs)});if(target.assetBoundaries.length>32)target.assetBoundaries.shift()}
  // Log-derived DOT coverage, bounded by consecutive log suffixes. No raw text exported.
  const battle=(rt.getBattleLog('BATTLE')?.entries??[]).map(textOf);let overlap=Math.min(battle.length,this.lastBattle.length);while(overlap&&!this.lastBattle.slice(-overlap).every((t,i)=>t===battle[i]))overlap--;for(const t of battle.slice(overlap)){if(!/｜DOT \d+ HP/.test(t))continue;row.effects.dotLogSamples++;this.data.coverage.dotLogSamples++}this.lastBattle=battle;
  if(resources){const facts=formalFacts(w),s=renderFacts(w);row.firstFacts??=facts;row.lastFacts=facts;const state={round:r,phase,cores:facts.cores,points:facts.points,eventSequence:this.data.coreEvents.at(-1)?.sequence??0};const prev=this.data.coreStates.at(-1);if(!prev||JSON.stringify([prev.cores,prev.points.map(p=>[p.id,p.owner])])!==JSON.stringify([state.cores,state.points.map(p=>[p.id,p.owner])]))this.data.coreStates.push(state);row.samples++;if(!row.weathers.includes(facts.weather))row.weathers.push(facts.weather);if(s&&s.round===r){row.firstRender??=s;row.lastRender=s;this.data.lastRender=s;for(const k of ['meshes','materials','textures','engineTextures','skeletons','animationGroups','geometry','queued','loading','waitingAttaches','drawCallsPerFrame','drawAgeMs','framePeakMs','textureBytes','textureArrayBytes','geometryBytes','heapBytes'])if(Number.isFinite(s[k]))row.peaks[k]=Math.max(row.peaks[k]??0,s[k]);if(s.contextLost===true)this.data.observedFormalLoss=true;if(s.rendererErrors>0)this.data.rendererErrorObserved=true;}}
  this.save(force);
 }
 command(round,kind,detail={}){const row=this.row(round);if(row){row.commands.push({kind,...detail});if(row.commands.length>100)row.commands.shift()}this.event(kind,{round,...detail})}
 recordDefense(round,e){const row=this.row(round);row.defense.push(e);const field=e.kind==='MOVE_RESULT'&&e.reached?'moves':e.kind==='CAPTURE_RESULT'&&e.after==='PLAYER'?'captures':e.kind==='HOLD_POINT'?'holds':e.kind==='SKILL_RESULT'&&e.consumed?'defenseSkills':e.kind==='WAIT_RESULT'&&e.consumed?'waits':null;if(field)this.data.coverage[field]++;this.save(false)}
 preview(round,cardId){this.row(round).previewCards.push(cardId);this.data.coverage.previews++;this.save(true)}
 completeRound(from,after,w=null){this.syncReceipts();const row=this.row(from),next=this.row(from+1);req(this.data.completed===from-1,'ROUND_LEDGER_ORDER');req(after.round===from+1&&after.environmentSteps===0,'NOT_A_NORMAL_ROUND');
  const missing=['CARD_END','PLAYER_END','ENEMY_BEGIN','ENEMY_END'].filter(x=>!row.receipts.includes(x));if(!next?.receipts.includes('PLAYER_ROUND_START'))missing.push('NEXT_PLAYER_ROUND_START');for(const t of TRACE)if(!next?.trace.includes(t))missing.push('NEXT_'+t);
  if(missing.length){const keys=missing.filter(x=>x==='NEXT_PLAYER_ROUND_START'||!x.startsWith('NEXT_')).map(x=>x==='NEXT_PLAYER_ROUND_START'?receiptKey(from+1,'PLAYER_ROUND_START'):receiptKey(from,x));this.data.missingReceiptEvidence={from,missing:[...missing],prefilter:prefilterEvidence(w??{},keys)};}
  req(!missing.length,'ROUND_RECEIPT_MISSING '+from+':'+missing.join(','));const chain=['CARD_END','PLAYER_END','ENEMY_BEGIN','ENEMY_END'].map(k=>receiptKey(from,k)).concat(receiptKey(from+1,'PLAYER_ROUND_START'));req(!this.data.receiptEvidence.conflict&&(from===1||this.receiptEvidence.reaches(receiptKey(from,'PLAYER_ROUND_START'),chain[0]))&&chain.slice(1).every((k,i)=>this.receiptEvidence.reaches(chain[i],k))&&ordered(row.receipts,['CARD_END','PLAYER_END','ENEMY_BEGIN','ENEMY_END'])&&ordered(next.trace,TRACE),'ROUND_RECEIPT_ORDER '+from);req(after.render?.round===from+1&&after.render?.contextLost===false&&Number.isFinite(after.render?.lastDraw),'ROUND_NOT_DRAWN');
  const prior=this.data.transitions.at(-1);req(!prior||after.render.lastDraw>prior.lastDraw&&after.render.revision>prior.revision,'NONADVANCING_DRAW_OR_REVISION');
  this.data.transitions.push({from,to:from+1,receipts:[...row.receipts],nextTrace:[...next.trace],nextStart:next.receipts.includes('PLAYER_ROUND_START'),receiptKeys:chain,revision:after.render.revision,lastDraw:after.render.lastDraw,environmentSteps:after.environmentSteps});this.data.completed++;this.save(true);
 }
 stop(status,reason=null){this.data.coreAttribution=reconcileCoreStates(this.data.coreStates,this.data.coreEvents);this.data.status=status;this.data.reason=reason;this.save(true)}
}
export async function bootBattle(w,{expected=BASE,options={},onStage=()=>{}}={}){
 onStage('WAIT_TITLE');await waitUntil(()=>readyTitle(w),{...options,label:'正式主程式'});assertRelease(w,expected);req(!w.CardTacticsRenderer,'NEW_RENDERER_REQUIRED');
 const deck=makeDeck(w),d=w.document,rt=w.CardTacticsRuntime;
 // Same normal versus setup as ShellUI, but use explicit decks/seed; no
 // hydrologyTest, debug spawn, setWeather, forced outcomes, or modified RNG.
 // LAB is only the non-PVP DOM ownership tag used by V13D; it avoids
 // counting automated QA as real user solo usage. Runtime is native solo.
 d.body.classList.add('card-tactics-test-mode');d.body.dataset.battleMode='LAB';
 w.CardTacticsBattleSetup={stageId:'versus_core_battle',mapSize:'XLARGE',seed:SEED,deck:[...deck],enemyDeck:[...deck]};
 onStage('RESET_XL');rt.resetBattle();const f=formalFacts(w);req(f.seed===SEED&&f.round===1&&f.environmentSteps===0&&xl(rt.getBattleMap()),'FORMAL_XL_SETUP_MISMATCH');
 const snap=rt.getBattleSnapshot();req(xl(snap.map),'XL_SNAPSHOT_REQUIRED');onStage('ENTER_BATTLE');d.querySelectorAll('.game-screen').forEach(n=>n.classList.toggle('active',n.id==='battleScreen'));
 w.dispatchEvent(new w.CustomEvent('cardtactics:battle-screen-enter'));w.dispatchEvent(new w.CustomEvent('cardtactics:battle-render'));
 onStage('WAIT_FIRST_DRAW');const draw=await waitDraw(w,{expected,revision:snap.revision,mapId:snap.map.id,options});req(draw.webglVersion===2,'WEBGL2_REQUIRED');onStage('READY');return {mapId:snap.map.id,seed:SEED,initialDraw:draw.lastDraw,initialRevision:draw.revision};
}
export async function runBattle(w,ready,ledger,{expected=BASE,options={},onProgress=()=>{},pause=delay}={}){
 const rt=w.CardTacticsRuntime,d=w.document;
 const check=()=>{if(options.signal?.aborted)throw Error('STOP_REQUESTED');assertRelease(w,expected);const f=rt.debug.state();req(f.environmentSteps===0,'DEBUG_ENVIRONMENT_MUTATION');req(rt.getBattleMap().id===ready.mapId,'MAP_CHANGED');req(!ledger.data.observedFormalLoss&&!ledger.data.coverage.contextLost,'WEBGL_LOSS');req(!ledger.data.sessionChanged&&!ledger.data.releaseMismatch,'SESSION_OR_RELEASE_CHANGED');req(!ledger.data.rendererErrorObserved,'RENDERER_ERROR');req(!ledger.data.gameErrorObserved,'GAME_ERROR');req(!ledger.data.observerFailure,'OBSERVER_FAILURE');if(rt.getPhase()===ENDED)throw Error('MATCH_ENDED_NATURALLY_R'+f.round);return f.round};
 const observe=(force=false,resources=force)=>ledger.observe(w,{force,resources});
 // Observe lightweight official phase receipts at state publication even when
 // auto-end crosses a phase before the next frame. Resource samples are 1 Hz.
 const onState=()=>{try{ledger.observe(w,{resources:false})}catch{ledger.data.observerFailure=true}};
 // No reads of runtime state or storage writes in the synchronous log handler.
 // The round is embedded in the official message, not the mutable current round.
 const coreEvidence=new CoreEvidence(rt.getCores(),rt.getStage()?.deploymentPoints??[]);ledger.data.coreEvents=coreEvidence.events;
 const onLog=e=>{try{ledger.onOfficialLog(e.detail);coreEvidence.observe(e.detail)}catch{ledger.data.observerFailure=true}};
 w.addEventListener('cardtactics:log',onLog);
 const loss=()=>{ledger.data.coverage.contextLost++;ledger.event('WEBGL_CONTEXT_LOST',{round:roundOf(w)})};const restored=()=>{ledger.data.coverage.restored++;ledger.event('WEBGL_CONTEXT_RESTORED',{round:roundOf(w)})};
 const gameError=()=>{ledger.data.gameErrorObserved=true;ledger.event('GAME_ERROR',{round:roundOf(w)})};
 w.addEventListener('error',gameError);w.addEventListener('unhandledrejection',gameError);
 const timer=setInterval(()=>{try{observe(false,true);onProgress(ledger.data)}catch{ledger.data.observerFailure=true}},1000);
 d.addEventListener('webglcontextlost',loss,true);d.addEventListener('webglcontextrestored',restored,true);w.addEventListener('cardtactics:state',onState);w.addEventListener('cardtactics:battle-render',onState);
 const draw=async(previousDraw=null)=>{const snap=rt.getBattleSnapshot();const s=await waitDraw(w,{expected,revision:snap.revision,mapId:ready.mapId,previousDraw,options:{...options,timeout:120000}});observe(true);check();return s};
 const wait=async(probe,label,timeout=20000)=>waitUntil(()=>{observe(false);check();return probe()},{...options,timeout,label});
 const command=(kind,detail={})=>ledger.command(roundOf(w),kind,detail);
 const click=(el,kind,detail={})=>{req(el&&!el.disabled,kind+'_UI_NOT_AVAILABLE');command(kind,detail);el.click();observe(true)};
 const previews=async(n)=>{
  const b=cardChoice(w,n);if(!b){command('NO_PLAYABLE_PREVIEW',{hand:rt.getCardState()?.zones?.hand?.length??null});return;}
  const id=b.dataset.card,def=w.CardDatabase.get(id);click(b,'PREVIEW_OPEN',{cardId:id});
  await wait(()=>d.querySelector('#cardPhasePanel .card-preview')&&d.getElementById('cancelCardPreview'),'正式卡牌預覽');
  // Allow the actual DOM image to settle; missing/failed art is an explicit gap.
  const art=()=>{const imgs=[...d.querySelectorAll('#cardPhasePanel .card-preview img')];return imgs.length>0&&imgs.every(i=>i.complete&&i.naturalWidth>0)};
  let artReady=false;try{await wait(art,'預覽圖像就緒',15000);artReady=true}catch(e){if(!String(e.message).includes('預覽圖像就緒逾時'))throw e;command('PREVIEW_ART_NOT_READY',{cardId:id})}
  await pause(350);check();click(d.getElementById('cancelCardPreview'),'PREVIEW_CLOSE',{cardId:id,artReady});await wait(()=>!d.querySelector('#cardPhasePanel .card-preview'),'預覽關閉');ledger.preview(n,id);if(artReady)(ledger.row(n).previewArtReady??=[]).push(id);
  // Play one affordable card per round, through the normal UI. Reserve the rest
  // for subsequent real card phases. No direct hand/deck/resource mutation.
  if(phaseOf(w)!==CARD||!rt.canPlayCard(id))return;
  if(!w.CardDatabase.isCharacter(def)&&def?.effect?.type!=='WEATHER')return;
  const again=[...d.querySelectorAll('#cardPhasePanel button[data-card]:not([disabled])')].find(x=>x.dataset.card===id);if(!again)return;
  click(again,'PLAY_PREVIEW',{cardId:id});await wait(()=>d.getElementById('confirmCardUse'),'正式使用按鈕');const count=rt.getCardState().zones.hand.filter(x=>x===id).length,priorDraw=renderFacts(w)?.lastDraw??null;
  click(d.getElementById('confirmCardUse'),'CONFIRM_CARD',{cardId:id});
  if(w.CardDatabase.isCharacter(def)){
   await wait(()=>rt.getPendingCard()?.id===id,'正式部署選擇');const snap=rt.getBattleSnapshot(),plan=legalDeployment(w,id,snap);
   command('DEPLOY_PLAN',{cardId:id,...plan});if(!plan.tile){req(rt.cancelCard(),'CANCEL_NO_LEGAL_DEPLOY_FAILED');command('NO_LEGAL_DEPLOY');return;}
   const before=new Set(rt.debug.state().units.map(u=>u.id));command('DEPLOY_TILE',{cardId:id,...plan.tile});rt.clickBattleTile(plan.tile.x,plan.tile.y);observe(true);
   const added=rt.debug.state().units.filter(u=>!before.has(u.id)).map(u=>({id:u.id,x:u.x,y:u.y,characterId:w.UnitRuntimeEngine.getLiveUnit(u.id)?.character?.id??null}));
   const consumed=rt.getCardState().zones.hand.filter(x=>x===id).length<count;req(consumed&&!rt.getPendingCard(),'FORMAL_DEPLOY_NOT_COMMITTED');
   const row=ledger.row(n);row.deployments.push({cardId:id,...plan.tile,added,consumed,liveAdded:added.some(u=>u.characterId===def.characterId)});ledger.data.coverage.deployments++;ledger.save(true);
  }else{const consumed=rt.getCardState().zones.hand.filter(x=>x===id).length<count;req(consumed&&!rt.getPendingCard(),'FORMAL_WEATHER_CARD_NOT_COMMITTED');ledger.row(n).weatherCards.push({cardId:id,weather:rt.debug.state().weather,consumed});ledger.data.coverage.weatherCards++;ledger.save(true)}
  if(roundOf(w)===n&&[CARD,PLAYER].includes(phaseOf(w)))await draw(priorDraw);
 };
 let lastReaction=null;
 try{
  observe(true);req(check()===1,'RUN_MUST_START_AT_ROUND_1');
  // A normal opening-hand decision; no direct write to card state.
  if(rt.getCardState()?.mulliganAvailable&&!rt.getCardState()?.mulliganDone){const keep=await wait(()=>d.getElementById('keepOpeningHand'),'起手牌');click(keep,'KEEP_OPENING_HAND');await wait(()=>rt.getCardState()?.mulliganDone,'起手牌完成')}
  for(let n=1;n<=TARGET;n++){
   req(check()===n,'ROUND_SKIPPED_OR_RESET '+n);observe(true);onProgress(ledger.data);lastReaction=null;
   const startDraw=renderFacts(w)?.lastDraw;req(Number.isFinite(startDraw),'NO_START_DRAW');
   // Never issue a second card/turn command in response to a timeout.
   if(phaseOf(w)===CARD){await previews(n);if(roundOf(w)===n&&phaseOf(w)===CARD){command('END_CARD_PHASE');req(rt.endCardPhase()===true,'END_CARD_PHASE_REJECTED');observe(true)}}
   if(roundOf(w)===n&&phaseOf(w)===PLAYER){await defendPlayerTurn(w,{round:n,record:e=>ledger.recordDefense(n,e),draw,wait,check});observe(true);}
   if(roundOf(w)===n&&phaseOf(w)===PLAYER){command('END_PLAYER_TURN');req(rt.endPlayerTurn()===true,'END_PLAYER_TURN_REJECTED');observe(true)}
   // The normal enemy controller owns every AI/neutral action and transition.
   // Respond only to offered reactions, once per distinct focus/mode/choice.
   const deadline=performance.now()+360000;
   while(roundOf(w)===n){check();observe(false);req(performance.now()<deadline,'ROUND_TRANSITION_TIMEOUT_R'+n);const model=phaseOf(w)===ENEMY?rt.getEngagementPresentation?.():null;if(model&&phaseOf(w)===ENEMY){const a=preferGuardReaction(w,model)??reactionChoice(model);req(a,'UNHANDLED_FORMAL_REACTION');const key=JSON.stringify([model.focusId,model.mode,a.id,a.payload]);if(key!==lastReaction){lastReaction=key;command('REACTION',{focusId:model.focusId,mode:model.mode,action:a.id,skillId:a.payload?.skillId??null});rt.handleEngagementUIAction(a.id,a.payload??{});ledger.data.coverage.reactions++;observe(true)}}else if(!model)lastReaction=null;
    if(phaseOf(w)===PLAYER)throw Error('UNEXPECTED_PLAYER_PHASE_AFTER_END_R'+n);
    await pause(200);
   }
   req(roundOf(w)===n+1,'ROUND_JUMP_R'+n);const s=await draw(startDraw);observe(true);req(s.round===n+1,'WRONG_ROUND_DRAW');req(!ledger.data.observerFailure,'OBSERVER_FAILURE');ledger.completeRound(n,{round:roundOf(w),environmentSteps:rt.debug.state().environmentSteps,render:renderFacts(w)},w);onProgress(ledger.data);
  }
  req(ledger.data.completed===30&&roundOf(w)===31,'30_ROUNDS_NOT_COMPLETE');req(!ledger.data.storageError,'STORAGE_EVIDENCE_LOST');
  const missingPreview=[9,10,11,12].filter(n=>!(ledger.row(n).previewArtReady?.length>0));ledger.data.coverage.missingCriticalPreviews=missingPreview;
  ledger.data.coverage.defenseCoverageGap=ledger.data.coverage.moves===0||ledger.data.coverage.captures+ledger.data.coverage.holds===0;
  ledger.stop(missingPreview.length||ledger.data.coverage.deployments===0||ledger.data.coverage.defenseCoverageGap?'ROUND_COMPLETE_COVERAGE_GAP':'COMPLETE');return ledger.data;
 }catch(e){try{observe(true)}catch{}ledger.stop('BLOCKED_OR_FAILED',String(e?.message??e).slice(0,500));throw e}
 finally{w.removeEventListener('cardtactics:log',onLog);clearInterval(timer);d.removeEventListener('webglcontextlost',loss,true);d.removeEventListener('webglcontextrestored',restored,true);w.removeEventListener('cardtactics:state',onState);w.removeEventListener('cardtactics:battle-render',onState);w.removeEventListener('error',gameError);w.removeEventListener('unhandledrejection',gameError)}
}
