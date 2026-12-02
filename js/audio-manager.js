/* Presentation only. The official unit animation and outcome events are the
 * sole combat clock. Audio never changes game state, RNG or network commands. */
const ROOT=new URL('../assets/audio/',import.meta.url);
const PHYSICAL=Object.freeze({SLASH:'slash',PIERCE:'pierce',STRIKE:'blunt',SHOT:'arrow_impact'});
const ELEMENT=Object.freeze({FIRE:'fire',THUNDER:'thunder',ICE:'ice',WATER:'water',WIND:'wind',HOLY:'holy',LIGHT:'holy',DARK:'dark',NATURE:'nature'});
const SPECIAL=Object.freeze({TORNADO:'wind',LIGHTNING:'thunder',STARFALL:'heavy_impact',EXPLOSION:'explosion',TSUNAMI:'water',WHIRLPOOL:'water'});
const OUTCOME=Object.freeze({PARRY:'parry',BLOCK:'shield_block',DODGE:'evade',GRAZE:null,MISS:null});
const WEATHER=Object.freeze({RAIN:'ambient_rain',HEAVY_RAIN:'ambient_heavy_rain',THUNDERSTORM:'ambient_heavy_rain',TYPHOON:'ambient_blizzard',BLIZZARD:'ambient_blizzard',SNOW:'ambient_wind'});
const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
const uid=v=>String(v??'');
const actionKey=e=>`${e.unitId}:${e.sequence}`;
export function actionSound(e){
  const a=e?.audio||{};
  if(e?.state==='DEATH')return 'body_fall';
  if(e?.state!=='ATTACK'&&e?.state!=='CAST')return null;
  if(a.special&&SPECIAL[a.special])return SPECIAL[a.special];
  if(a.attackType==='SHOT')return 'bow_release';
  if(PHYSICAL[a.attackType])return 'swing';
  if(a.attackType==='MAGIC'||e.state==='CAST')return 'cast';
  return null;
}
export function contactSounds(events,action){
  const a=action?.audio||{}, result=new Set();
  const outcome=events.find(e=>['PARRY','BLOCK','DODGE','MISS'].includes(e.kind));
  if(outcome&&OUTCOME[outcome.audioDefense||outcome.kind])result.add(OUTCOME[outcome.audioDefense||outcome.kind]);
  for(const e of events){
    if(['HEAL','HEAL_CRITICAL'].includes(e.kind)){result.add('heal');continue;}
    if(!['DAMAGE','CRITICAL','PHYSICAL_DAMAGE','PHYSICAL_CRITICAL','MAGIC_DAMAGE','MAGIC_CRITICAL'].includes(e.kind)||!(Number(e.value)>0))continue;
    const magic=e.kind.startsWith('MAGIC_')||(!e.kind.startsWith('PHYSICAL_')&&(a.attackType==='MAGIC'||action?.state==='CAST'&&!PHYSICAL[a.attackType]));
    if(magic){result.add(ELEMENT[e.element]||ELEMENT[a.element]||'magic');continue;}
    // A blocked blow must not also sound like an unguarded flesh strike.
    if(outcome)continue;
    const weapon=a.weaponKind;
    result.add(weapon==='FANGS'?'bite':a.heavy?'heavy_impact':PHYSICAL[a.attackType]||'impact');
  }
  return [...result];
}
export function stepSound(tile,unit){
  if(unit?.flying===true||unit?.verticalMode==='FLYING'||unit?.verticalLayer==='AIR')return 'wing_flap';
  if(!tile)return null;
  if(unit?.verticalMode==='ICE'||globalThis.ClimateEngine?.isSolidIce?.(tile))return 'step_ice';
  if(Number(tile.waterDepth)>0)return 'step_water';
  if(Number(tile.snowDepth)>0)return 'step_snow';
  if(tile.terrain==='MUD')return 'step_mud';
  if(tile.terrain==='FOREST')return 'step_grass';
  if(tile.material==='ROCK'||tile.material==='STONE')return 'step_stone';
  if(tile.material==='SAND')return 'step_sand';
  return 'step_dirt';
}
export function createAudioManager({root=ROOT,random=Math.random,clock=()=>performance.now(),fetcher=(...args)=>fetch(...args),contextFactory=()=>{const C=globalThis.AudioContext||globalThis.webkitAudioContext;return C?new C():null;},storage=()=>globalThis.localStorage}={}){
  const settings={bgm:true,se:true,ambient:true,bgmVolume:.55,seVolume:.7,ambientVolume:.35};
  const storageKey='ct2-audio-settings-v1';
  try{const saved=JSON.parse(storage()?.getItem(storageKey)||'{}');for(const k of Object.keys(settings))if(typeof saved[k]===typeof settings[k])settings[k]=typeof settings[k]==='number'?clamp(saved[k]):saved[k];}catch{}
  let context=null,master=null,gains={},catalog=null,catalogPromise=null,unlocked=false,sceneActive=false,epoch=0,sceneKey=null,snapshot=null,lastPhase=null,lastRound=null;
  let bgmCategory=null,ambientCategory=null,localAmbientCategory=null;
  const buffers=new Map(),voices=new Set(),loops=new Map(),seen=new Set(),pending=new Map(),actionMap=new Map(),played=new Set(),lastCategory=new Map();
  const persist=()=>{try{storage()?.setItem(storageKey,JSON.stringify(settings));}catch{}};
  const volume=bus=>{const group=bus==='localAmbient'?'ambient':bus;return settings[group]===true?settings[`${group}Volume`]:0;};
  function apply(){if(context)for(const bus of Object.keys(gains))gains[bus].gain.value=volume(bus);}
  function set(key,value){settings[key]=key.endsWith('Volume')?clamp(value):!!value;apply();persist();}
  function loadCatalog(){
    if(!catalogPromise)catalogPromise=Promise.resolve().then(()=>fetcher(new URL('catalog.json',root))).then(r=>{if(!r.ok)throw Error('AUDIO_CATALOG');return r.json();}).then(data=>catalog=data.categories||{}).catch(()=>{catalogPromise=null;return null;});
    return catalogPromise;
  }
  async function unlock(){
    try{if(!context){context=contextFactory();if(!context)return false;master=context.createGain();master.gain.value=.75;master.connect(context.destination);for(const bus of ['bgm','se','ambient','localAmbient']){const g=context.createGain();g.connect(master);gains[bus]=g;}apply();}
      // Must call resume from an actual browser user gesture, before awaiting IO.
      await context.resume();unlocked=context.state==='running';if(unlocked){loadCatalog();refreshLoops();}return unlocked;
    }catch{return false;}
  }
  function bufferFor(path){
    if(!buffers.has(path)){
      const task=Promise.resolve().then(()=>fetcher(new URL(path,root))).then(r=>{if(!r.ok)throw Error('AUDIO_ASSET');return r.arrayBuffer();}).then(b=>context.decodeAudioData(b)).catch(()=>null);
      buffers.set(path,task);if(buffers.size>64)buffers.delete(buffers.keys().next().value);
    }return buffers.get(path);
  }
  function stopVoice(v){try{v.source.stop();}catch{}voices.delete(v);}
  function stopLoop(bus){const item=loops.get(bus);if(item?.voice)stopVoice(item.voice);loops.delete(bus);}
  async function play(category,{bus='se',loop=false,level=1,valid=()=>true}={}){
    if(!category||!unlocked||!context||context.state!=='running'||!volume(bus))return false;
    const begin=clock(),token=epoch,db=catalog||await loadCatalog();
    if(!db||(bus!=='bgm'&&token!==epoch)||!valid())return false;
    const paths=db[category];if(!Array.isArray(paths)||!paths.length)return false;
    const path=paths[Math.min(paths.length-1,Math.floor(random()*paths.length))];
    if(typeof path!=='string'||!/^[-a-z0-9_/.]+\.(mp3|ogg|wav|m4a)$/.test(path)||path.includes('..')||path.startsWith('/'))return false;
    const buffer=await bufferFor(path);if(!buffer||(bus!=='bgm'&&token!==epoch)||!valid()||context.state!=='running'||(!loop&&clock()-begin>1000)||!volume(bus))return false;
    if(!loop){
      // Grouped area damage may contain dozens of targets. Limit only presentation,
      // never the actual number of hits or server/game RNG.
      if(clock()-(lastCategory.get(category)??-Infinity)<45)return false;
      lastCategory.set(category,clock());
      const ones=[...voices].filter(v=>!v.loop);if(ones.length>=10)stopVoice(ones[0]);
    }
    try{const source=context.createBufferSource(),gain=context.createGain();source.buffer=buffer;source.loop=loop;gain.gain.value=clamp(level);source.connect(gain);gain.connect(gains[bus]);const v={source,gain,bus,loop};voices.add(v);source.onended=()=>{voices.delete(v);try{source.disconnect();gain.disconnect();}catch{}};source.start();return v;}catch{return false;}
  }
  function loop(bus,category){
    if(loops.get(bus)?.category===category)return;
    stopLoop(bus);if(!category||!unlocked||!volume(bus))return;
    const entry={category};loops.set(bus,entry);
    play(category,{bus,loop:true,level:bus==='bgm'?.4:bus==='localAmbient'?.32:.6,valid:()=>loops.get(bus)===entry}).then(v=>{if(loops.get(bus)===entry){if(v)entry.voice=v;else loops.delete(bus);}else if(v)stopVoice(v);});
  }
  function refreshLoops(){loop('bgm',bgmCategory);loop('ambient',sceneActive?ambientCategory:null);loop('localAmbient',sceneActive?localAmbientCategory:null);}
  function clearBattle(){epoch++;pending.clear();actionMap.clear();played.clear();seen.clear();lastCategory.clear();lastPhase=null;lastRound=null;for(const v of [...voices])if(v.bus!=='bgm')stopVoice(v);stopLoop('ambient');stopLoop('localAmbient');}
  function setScreen(id){const active=id==='battleScreen';if(sceneActive!==active){clearBattle();sceneActive=active;sceneKey=null;snapshot=null;ambientCategory=null;localAmbientCategory=null;}
    const next=active?'bgm_battle':id==='preparationScreen'||id==='deckScreen'?'bgm_preparation':'bgm_menu';
    if(bgmCategory!==next){bgmCategory=next;stopLoop('bgm');}refreshLoops();}
  function remember(set,key,limit=2048){set.add(key);if(set.size>limit)set.delete(set.values().next().value);}
  function sync(state,events=[]){
    if(!sceneActive)return;
    const key=uid(state?.map?.id);if(sceneKey!==key||Number(state?.round)<Number(lastRound)){clearBattle();sceneKey=key;snapshot=null;ambientCategory=null;localAmbientCategory=null;}
    const previous=snapshot;
    snapshot=state;
    const before=new Set((previous?.map?.id===state?.map?.id?(previous?.units||[]):[]).map(u=>uid(u.id)));
    const visible=new Set((state?.units||[]).map(u=>uid(u.id)));
    const weather=state?.presentation?.environment?.weather;const ambient=WEATHER[weather]||null;
    if(ambientCategory!==ambient){ambientCategory=ambient;refreshLoops();}
    const visibleTiles=(state?.map?.tiles||[]).filter(t=>t.fogged!==true&&t.atmosphericVisible===true);
    const local=visibleTiles.some(t=>t.effects?.includes('FIRE')||t.effects?.includes('BURNING'))?'ambient_fire':visibleTiles.some(t=>t.river&&Number(t.waterDepth)>0)?'ambient_river':null;
    if(localAmbientCategory!==local){localAmbientCategory=local;refreshLoops();}
    if(lastPhase!==null&&state.phase!==lastPhase&&['PLAYER_CARD_PHASE','PLAYER_TACTICAL_PHASE','ENEMY_CARD_PHASE','ENEMY_TACTICAL_PHASE','CARD_PHASE','PLAYER_TURN','ENEMY_TURN'].includes(state.phase))void play('turn_start');
    lastPhase=state?.phase;lastRound=state?.round;
    const fresh=[];for(const e of events){if(!e||!Number.isSafeInteger(e.sequence))continue;
      // Offline raw drains may contain hidden actors; PVP already filters on the
      // server. Apply the same previous/current identification gate here too.
      if(e.type==='UNIT_ANIMATION'||e.type==='UNIT_FLOAT_TEXT'||e.type==='TEMPLAR_VERDICT_IMPACT'){
        if(!before.has(uid(e.unitId))||(!visible.has(uid(e.unitId))&&e.state!=='DEATH'&&!e.afterDeath))continue;
      }
      if(e.type==='MASS_FLOW'&&(!Array.isArray(e.path)||!e.path.length||!e.path.every(p=>visibleTiles.some(t=>t.x===p.x&&t.y===p.y))))continue;
      const k=`${e.type}:${e.sequence}:${e.unitId??''}`;if(seen.has(k))continue;remember(seen,k);fresh.push(e);}
    const actions=fresh.filter(e=>e.type==='UNIT_ANIMATION'&&['ATTACK','CAST'].includes(e.state));
    for(const e of actions){actionMap.set(e.sequence,e);if(actionMap.size>512)actionMap.delete(actionMap.keys().next().value);}
    for(const e of fresh){
      if(e.type==='UNIT_FLOAT_TEXT'){
        if(e.kind==='DOT'||e.kind==='STATUS')continue;
        const linked=Number.isSafeInteger(e.actionSequence)?actionMap.get(e.actionSequence):null;
        // Missing explicit receipt means source was filtered or never rendered.
        // Never reconstruct a hidden enemy's weapon, element, skill or position.
        if(Number.isSafeInteger(e.actionSequence)&&!linked)continue;
        const a=linked||actions.filter(x=>e.skillId?e.skillId===x.skillId:uid(x.targetId)===uid(e.unitId)).sort((x,y)=>Math.abs(x.sequence-e.sequence)-Math.abs(y.sequence-e.sequence))[0]||null;
        if(!a&&!['HEAL','HEAL_CRITICAL'].includes(e.kind))continue;
        const group=a?`${actionKey(a)}:${e.contactIndex??0}:${e.unitId}`:`heal:${e.sequence}`;
        let item=pending.get(group);if(!item){item={a,events:[],index:e.contactIndex??0,count:e.contactCount??1};pending.set(group,item);}item.events.push(e);
      }else if(e.type==='MASS_FLOW')void play('heavy_impact');
      else if(e.type==='TEMPLAR_VERDICT_IMPACT'&&e.targetId&&before.has(uid(e.targetId)))void play('holy');
    }
    while(pending.size>256)pending.delete(pending.keys().next().value);
  }
  function frame(units,visual,now=clock()){
    if(!sceneActive||!snapshot)return;
    const active=units?.activeAnimations||new Map();
    for(const [id,p] of active){const e=p?.event;if(!e||!Number.isSafeInteger(e.sequence)||!seen.has(`UNIT_ANIMATION:${e.sequence}:${e.unitId??''}`))continue;const key=actionKey(e);
      if(!played.has(key)){remember(played,key);const s=actionSound(e);if(s)void play(s);}
      if(e.state==='WALK'&&Array.isArray(e.path)&&e.path.length>1){
        const step=Math.min(e.path.length-2,Math.max(0,Math.floor((now-p.startedAt)/Math.max(1,p.duration)*(e.path.length-1))));const k=`${key}:step:${step}`;
        if(!played.has(k)){remember(played,k);const point=e.path[step+1];const tile=snapshot.map?.tiles?.find(t=>t.x===point.x&&t.y===point.y);const u=snapshot.units?.find(u=>uid(u.id)===uid(id));
          if(tile&&tile.fogged!==true&&tile.atmosphericVisible!==false)void play(stepSound(tile,u),{level:.65});}
      }
    }
    for(const [key,item] of pending){const a=item.a,p=a?(active.get(uid(a.unitId))||active.get(a.unitId)):null;
      if(a){const started=p?.event?.sequence===a.sequence&&uid(p.event.unitId)===uid(a.unitId);if(started){const count=Math.max(1,item.count),index=Math.min(count-1,Math.max(0,item.index));const beat=count===1?0:(index+.5)/count;if((now-p.startedAt)/Math.max(1,p.duration)<beat)continue;}else if(visual?.visualPending?.(a))continue;else if(!played.has(actionKey(a))){pending.delete(key);continue;}}
      pending.delete(key);for(const s of contactSounds(item.events,a))void play(s);
    }
  }
  let bound=false;
  function bind(doc=globalThis.document){if(bound||!doc)return;bound=true;
    const unlockGesture=()=>{void unlock();};doc.addEventListener('pointerdown',unlockGesture,{passive:true});doc.addEventListener('keydown',unlockGesture);
    doc.addEventListener('click',e=>{if(e.target?.closest?.('button:not([disabled])'))void play('ui_click');});
    const panel=doc.querySelector?.('#settingsScreen .settings-panel');if(panel&&!doc.getElementById('ambientToggle')){for(const [id,label,type] of [['ambientToggle','環境音效','checkbox'],['ambientVolume','環境音量','range']]){const row=doc.createElement('label'),span=doc.createElement('span'),input=doc.createElement('input');span.textContent=label;input.id=id;input.type=type;if(type==='range'){input.min='0';input.max='100';}row.append(span,input);panel.append(row);}}
    for(const bus of ['bgm','se','ambient']){const toggle=doc.getElementById(`${bus}Toggle`),slider=doc.getElementById(`${bus}Volume`);if(toggle){toggle.checked=settings[bus];toggle.addEventListener('change',()=>{set(bus,toggle.checked);if(!settings[bus]){if(bus!=='se'){stopLoop(bus);if(bus==='ambient')stopLoop('localAmbient');}else for(const v of [...voices])if(v.bus==='se')stopVoice(v);}refreshLoops();});}if(slider){slider.value=String(Math.round(settings[`${bus}Volume`]*100));slider.addEventListener('input',()=>{set(`${bus}Volume`,Number(slider.value)/100);if(bus!=='se'){if(!volume(bus)){stopLoop(bus);if(bus==='ambient')stopLoop('localAmbient');}refreshLoops();}});}}
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden){for(const v of [...voices])if(!v.loop)stopVoice(v);pending.clear();context?.suspend?.().catch(()=>{});}else if(unlocked){context?.resume?.().then(refreshLoops).catch(()=>{});}});
  }
  return {settings,bind,unlock,sync,frame,setScreen,clearBattle,playSe:category=>play(category),playBgm:category=>{bgmCategory=category;refreshLoops();},setBgmEnabled:v=>{set('bgm',v);if(!v)stopLoop('bgm');refreshLoops();},setBgmVolume:v=>{set('bgmVolume',v);if(!volume('bgm'))stopLoop('bgm');refreshLoops();},setSeEnabled:v=>set('se',v),setSeVolume:v=>set('seVolume',v),diagnostics:()=>({unlocked,voices:voices.size,pending:pending.size,catalog:!!catalog,buffers:buffers.size})};
}
export const AudioManager=createAudioManager();
globalThis.AudioManager=AudioManager;
