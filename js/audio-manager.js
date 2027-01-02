/* Presentation only. The official unit animation and outcome events are the
 * sole combat clock. Audio never changes game state, RNG or network commands. */
const ROOT=new URL('../assets/audio/',import.meta.url);
const PHYSICAL=Object.freeze({SLASH:'slash',PIERCE:'pierce',STRIKE:'blunt',SHOT:'arrow_impact'});
const ELEMENT=Object.freeze({FIRE:'fire',THUNDER:'thunder',ICE:'ice',WATER:'water',WIND:'wind',HOLY:'holy',LIGHT:'holy',DARK:'dark',NATURE:'nature'});
const SPECIAL=Object.freeze({TORNADO:'wind',LIGHTNING:'thunder',STARFALL:'heavy_impact',EXPLOSION:'explosion',TSUNAMI:'water',WHIRLPOOL:'water'});
const OUTCOME=Object.freeze({PARRY:'parry',BLOCK:'shield_block',DODGE:'evade',GRAZE:null,MISS:null});
const WEATHER=Object.freeze({RAIN:'ambient_rain',HEAVY_RAIN:'ambient_heavy_rain',THUNDERSTORM:'ambient_heavy_rain',TYPHOON:'ambient_blizzard',BLIZZARD:'ambient_blizzard',SNOW:'ambient_wind'});
const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
// Presentation constants only; not simulation parameters.
const AMBIENT_FADE=.25, LOOP_SEAM=.25;
const DECODED_CACHE_BYTES=8*1024*1024, DECODED_CACHE_LIMIT=64;
const BUSES=['bgm','se','ambient','riverAmbient','fireAmbient'];
const groupOf=b=>b==='riverAmbient'||b==='fireAmbient'?'ambient':b;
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
export function createAudioManager({root=ROOT,random=Math.random,clock=()=>performance.now(),fetcher=(...args)=>fetch(...args),contextFactory=()=>{const C=globalThis.AudioContext||globalThis.webkitAudioContext;return C?new C():null;},storage=()=>globalThis.localStorage,mediaFactory=()=>typeof globalThis.Audio==='function'?new globalThis.Audio():null}={}){
  const settings={master:true,masterVolume:1,bgm:true,se:true,ambient:true,bgmVolume:.55,seVolume:.7,ambientVolume:.35};
  const storageKey='ct2-audio-settings-v1';
  let storageError=null;
  try{const saved=JSON.parse(storage()?.getItem(storageKey)||'{}');for(const k of Object.keys(settings))if(typeof saved[k]===typeof settings[k])settings[k]=typeof settings[k]==='number'?clamp(saved[k]):saved[k];}catch(e){storageError=String(e?.name||e);}
  let context=null,master=null,gains={},catalog=null,catalogPromise=null,unlocked=false,sceneActive=false,epoch=0,sceneKey=null,snapshot=null,lastPhase=null,lastRound=null;
  let bgmCategory=null,ambientCategory=null,riverCategory=null,fireCategory=null;
  const buffers=new Map(),voices=new Set(),loops=new Map(),seen=new Set(),pending=new Map(),actionMap=new Map(),played=new Set(),lastCategory=new Map();
  const trace=[],controls=new Map(),busEpoch=new Map(),loopBuffers=new WeakMap(),seamReady=new WeakSet(),assets=new Map(),streamFallbackPaths=new Set();
  let boundDocument=null;
  function record(type,detail={}){trace.push({atMs:Math.round(clock()),phase:lastPhase,type,...detail});if(trace.length>100)trace.shift();}
  const persist=()=>{try{storage()?.setItem(storageKey,JSON.stringify(settings));storageError=null;}catch(e){storageError=String(e?.name||e);record('storage-error',{error:storageError});}};
  const masterVolume=()=>settings.master?settings.masterVolume:0;
  const volume=bus=>{const group=groupOf(bus);return masterVolume()>0&&settings[group]===true?settings[`${group}Volume`]:0;};
  function apply(){if(context&&master){master.gain.value=.75*masterVolume();for(const bus of Object.keys(gains))gains[bus].gain.value=volume(bus);}}
  function syncControls(){for(const [key,node] of controls){if(key.endsWith('Volume'))node.value=String(Math.round(settings[key]*100));else node.checked=settings[key];}}
  function set(key,value){
    if(!Object.prototype.hasOwnProperty.call(settings,key))return;
    const next=key.endsWith('Volume')?clamp(value):!!value;
    if(settings[key]===next)return;
    const before=Object.fromEntries(BUSES.map(b=>[b,volume(b)]));
    settings[key]=next;apply();syncControls();persist();record('setting',{key,value:next});
    for(const bus of BUSES)if(!volume(bus)){
      if(before[bus])busEpoch.set(bus,(busEpoch.get(bus)||0)+1);
      stopLoop(bus);for(const v of [...voices])if(v.bus===bus)stopVoice(v);
    }
    refreshLoops();
  }
  function diagnostics(){
    const graph=Object.fromEntries(BUSES.map(bus=>[bus,{setting:volume(bus),gain:gains[bus]?.gain.value??null,effective:volume(bus)*masterVolume()*.75,actual:gains[bus]&&master?gains[bus].gain.value*master.gain.value:null}]));
    const dom=Object.fromEntries([...controls].map(([key,node])=>[key,key.endsWith('Volume')?Number(node.value)/100:node.checked]));
    const active=[...voices].map(v=>({category:v.category,path:v.path,bus:v.bus,loop:v.loop,retiring:!!v.retiring,sourceGain:v.gain?.gain.value??null,duration:v.media?.duration??v.source?.buffer?.duration??null,streamed:!!v.media}));
    const issues=[];
    for(const [key,value] of Object.entries(dom))if(Math.abs(Number(value)-Number(settings[key]))>.005)issues.push('CONTROL_MISMATCH:'+key);
    for(const [bus,g] of Object.entries(graph))if(g.actual!==null&&Math.abs(g.actual-g.effective)>.001)issues.push('GAIN_MISMATCH:'+bus);
    for(const v of active)if(!volume(v.bus))issues.push('ACTIVE_WHILE_MUTED:'+v.bus+':'+v.category);
    if(storageError)issues.push('STORAGE_ERROR:'+storageError);
    if(boundDocument&&globalThis.AudioManager!==api)issues.push('OTHER_AUDIO_MANAGER');
    const externalMedia=boundDocument?[...boundDocument.querySelectorAll('audio,video')].filter(el=>!el.paused&&!el.muted&&el.volume>0).map(el=>({tag:el.tagName,volume:el.volume,muted:el.muted})):[];
    if(externalMedia.length)issues.push('ACTIVE_MEDIA_OUTSIDE_MIXER');
    const cached=new Set([...buffers.values()].map(v=>v.buffer).filter(Boolean));
    const activeBuffers=new Set([...voices].map(v=>v.source?.buffer).filter(Boolean));
    const resident=new Set([...cached,...activeBuffers]);
    const memory={cacheBytes:[...cached].reduce((n,b)=>n+decodedBytes(b),0),activeBytes:[...activeBuffers].reduce((n,b)=>n+decodedBytes(b),0),uniqueDecodedBytes:[...resident].reduce((n,b)=>n+decodedBytes(b),0),streamingVoices:[...voices].filter(v=>v.media).length,cacheLimitBytes:DECODED_CACHE_BYTES};
    return {revision:'audio-diagnostic-20270102-stream',memory,unlocked,contextState:context?.state??null,visibility:boundDocument?.visibilityState??null,sceneActive,phase:lastPhase,round:lastRound,settings:{...settings},controls:dom,masterGain:master?.gain.value??null,graph,voices:voices.size,active,pending:pending.size,catalog:!!catalog,buffers:buffers.size,loops:[...loops].map(([bus,v])=>({bus,category:v.category,started:!!v.voice})),assets:[...assets].map(([path,info])=>({path,...info})),externalMedia,issues,recent:trace.slice()};
  }
  function loadCatalog(){
    if(!catalogPromise)catalogPromise=Promise.resolve().then(()=>fetcher(new URL('catalog.json',root))).then(r=>{if(!r.ok)throw Error('AUDIO_CATALOG');return r.json();}).then(data=>catalog=data.categories||{}).catch(()=>{catalogPromise=null;return null;});
    return catalogPromise;
  }
  async function unlock(){
    try{if(!context){context=contextFactory();if(!context)return false;master=context.createGain();master.gain.value=.75*masterVolume();master.connect(context.destination);for(const bus of BUSES){const g=context.createGain();g.connect(master);gains[bus]=g;}apply();}
      // Must call resume from an actual browser user gesture, before awaiting IO.
      await context.resume();unlocked=context.state==='running';if(unlocked){apply();loadCatalog();refreshLoops();}return unlocked;
    }catch{return false;}
  }
  function decodedBytes(b){
    return Math.max(0,Number(b?.length||0)*Number(b?.numberOfChannels||0)*4);
  }
  function pruneBuffers(){
    let bytes=[...buffers.values()].reduce((n,v)=>n+v.bytes,0);
    while(buffers.size>DECODED_CACHE_LIMIT||bytes>DECODED_CACHE_BYTES){
      const [path,rec]=buffers.entries().next().value;
      buffers.delete(path);bytes-=rec.bytes;
    }
  }
  function rememberDecoded(path,rec,buffer){
    if(buffers.get(path)!==rec)return;
    rec.buffer=buffer;rec.bytes=decodedBytes(buffer);
    // Long streamed/fallback media must never evict the whole fast SE cache.
    if(rec.bytes>DECODED_CACHE_BYTES){buffers.delete(path);return;}
    pruneBuffers();
  }
  function bufferFor(path){
    let rec=buffers.get(path);
    if(rec){buffers.delete(path);buffers.set(path,rec);return rec.promise;}
    rec={buffer:null,bytes:0,promise:null};
    const task=Promise.resolve().then(()=>fetcher(new URL(path,root))).then(r=>{if(!r.ok)throw Error('AUDIO_ASSET');return r.arrayBuffer();}).then(b=>context.decodeAudioData(b)).then(b=>{
      if(b){assets.set(path,{duration:b.duration??null,sampleRate:b.sampleRate??null,decodedBytes:decodedBytes(b)});if(assets.size>64)assets.delete(assets.keys().next().value);rememberDecoded(path,rec,b);}
      else if(buffers.get(path)===rec)buffers.delete(path);
      return b;
    }).catch(e=>{if(buffers.get(path)===rec)buffers.delete(path);record('asset-error',{path,error:String(e?.message||e)});return null;});
    rec.promise=task;buffers.set(path,rec);pruneBuffers();return task;
  }
  function releaseVoice(v){
    if(!voices.delete(v))return;
    if(v.media){
      try{v.media.pause();v.media.onended=null;v.media.onerror=null;v.media.removeAttribute('src');v.media.load();}catch{}
    }else{
      try{v.source.onended=null;v.source.buffer=null;}catch{}
    }
    try{v.source.disconnect();v.gain.disconnect();}catch{}
  }
  function stopVoice(v,fade=false){
    if(!voices.has(v))return;
    if(fade&&!v.media&&!v.retiring&&context?.state==='running'&&typeof v.gain?.gain?.linearRampToValueAtTime==='function'){
      try{const t=context.currentTime;v.retiring=true;v.gain.gain.cancelScheduledValues(t);v.gain.gain.setValueAtTime(v.gain.gain.value,t);v.gain.gain.linearRampToValueAtTime(0,t+AMBIENT_FADE);v.source.stop(t+AMBIENT_FADE);return;}catch{}
    }
    if(!v.media){try{v.source.stop();}catch{}}
    releaseVoice(v);
  }
  async function streamBgm(path,category,bus,level,current){
    if(typeof context?.createMediaElementSource!=='function'||streamFallbackPaths.has(path))return null;
    let v=null,media=null;
    try{
      media=mediaFactory();if(!media)return null;
      media.preload='metadata';media.loop=true;media.src=new URL(path,root).href;
      const source=context.createMediaElementSource(media),gain=context.createGain();
      gain.gain.value=clamp(level);source.connect(gain);gain.connect(gains[bus]);
      v={source,gain,media,bus,loop:true,category,path};voices.add(v);
      media.onended=()=>releaseVoice(v);
      media.onerror=()=>{
        if(!voices.has(v))return;
        streamFallbackPaths.add(path);record('stream-error',{path});
        const retry=current()&&loops.get(bus)?.voice===v;releaseVoice(v);
        if(retry){loops.delete(bus);refreshLoops();}
      };
      if(!current()){stopVoice(v);return null;}
      apply();await media.play();
      if(!current()||!voices.has(v)){stopVoice(v);return null;}
      assets.set(path,{duration:Number.isFinite(media.duration)?media.duration:null,streamed:true,decodedBytes:0});
      record('start',{category,bus,path,loop:true,streamed:true,gain:volume(bus)*masterVolume()*.75});return v;
    }catch(e){
      if(v)stopVoice(v);else if(media)try{media.pause();media.removeAttribute('src');media.load();}catch{}
      streamFallbackPaths.add(path);record('stream-fallback',{path,error:String(e?.message||e)});return null;
    }
  }
  function stopLoop(bus,fade=false){const item=loops.get(bus);loops.delete(bus);if(item?.voice){record('loop-stop',{bus,category:item.category,fade});stopVoice(item.voice,fade);}}
  function loopBuffer(buffer,path){
    if(!buffer||typeof buffer.getChannelData!=='function'||typeof context.createBuffer!=='function'||seamReady.has(buffer))return buffer;
    if(loopBuffers.has(buffer))return loopBuffers.get(buffer);
    const n=buffer.length,fade=Math.min(Math.floor(buffer.sampleRate*LOOP_SEAM),Math.floor(n/4));
    if(fade<2)return buffer;
    try{
      const out=context.createBuffer(buffer.numberOfChannels,n-fade,buffer.sampleRate);let longestQuiet=0;
      for(let ch=0;ch<buffer.numberOfChannels;ch++){
        const src=buffer.getChannelData(ch),dst=out.getChannelData(ch),middle=n-2*fade;
        dst.set(src.subarray(fade,n-fade));
        // Equal-power for uncorrelated ambient noise; edges meet consecutive source samples.
        for(let i=0;i<fade;i++){const w=i/(fade-1)*Math.PI/2;dst[middle+i]=src[n-fade+i]*Math.cos(w)+src[i]*Math.sin(w);}
        if(ch===0){const step=Math.max(1,Math.floor(buffer.sampleRate*.05));let quiet=0;for(let i=0;i<n;i+=step){let sum=0;const count=Math.min(step,n-i);for(let j=0;j<count;j++)sum+=src[i+j]*src[i+j];quiet=Math.sqrt(sum/count)<.001?quiet+count:0;longestQuiet=Math.max(longestQuiet,quiet/buffer.sampleRate);}}
      }
      loopBuffers.set(buffer,out);seamReady.add(out);
      // Keep at most one cached PCM copy. A long active ambient loop owns its
      // processed buffer directly; the original is no longer retained.
      const rec=buffers.get(path);if(rec?.buffer===buffer){rec.promise=Promise.resolve(out);rememberDecoded(path,rec,out);}
      assets.set(path,{...assets.get(path),loopDuration:out.duration,loopDecodedBytes:decodedBytes(out),sourceQuietSeconds:Math.round(longestQuiet*1000)/1000,crossfadeSeconds:fade/buffer.sampleRate});return out;
    }catch(e){record('loop-seam-error',{path,error:String(e?.message||e)});return buffer;}
  }
  async function play(category,{bus='se',loop=false,level=1,valid=()=>true}={}){
    if(!category)return false;
    const reject=reason=>{record('blocked',{category,bus,reason});return false;};
    if(!volume(bus))return reject('muted');
    if(!unlocked||!context||context.state!=='running')return reject('locked');
    const begin=clock(),token=epoch,revision=busEpoch.get(bus)||0,db=catalog||await loadCatalog();
    const current=()=>((bus==='bgm'||token===epoch)&&(busEpoch.get(bus)||0)===revision&&valid()&&context.state==='running'&&volume(bus)>0);
    if(!db)return reject('catalog');if(!current())return reject('stale-or-muted');
    const paths=db[category];if(!Array.isArray(paths)||!paths.length)return reject('missing-category');
    const path=paths[Math.min(paths.length-1,Math.floor(random()*paths.length))];
    if(typeof path!=='string'||!/^[-a-z0-9_/.]+\.(mp3|ogg|wav|m4a)$/.test(path)||path.includes('..')||path.startsWith('/'))return reject('invalid-path');
    // HTML media streams the unmodified BGM through the SAME WebAudio mixer.
    // Safari autoplay/unsupported media falls back to the previous decode path.
    if(bus==='bgm'&&loop){const streamed=await streamBgm(path,category,bus,level,current);if(streamed)return streamed;if(!current())return reject('stale-or-muted');}
    const decoded=await bufferFor(path);if(!decoded)return reject('missing-asset');
    if(!current()||(!loop&&clock()-begin>1000))return reject('stale-or-muted');
    if(!loop){
      // Preserve the existing presentation-only deduplication and voice cap.
      if(clock()-(lastCategory.get(category)??-Infinity)<45)return reject('deduplicated');
      lastCategory.set(category,clock());const ones=[...voices].filter(v=>!v.loop);if(ones.length>=10)stopVoice(ones[0]);
    }
    let v=null;
    try{
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=loop&&groupOf(bus)==='ambient'?loopBuffer(decoded,path):decoded;source.loop=loop;gain.gain.value=clamp(level);
      if(loop&&groupOf(bus)==='ambient'&&typeof gain.gain.linearRampToValueAtTime==='function'){const t=context.currentTime;gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(clamp(level),t+AMBIENT_FADE);}
      source.connect(gain);gain.connect(gains[bus]);v={source,gain,bus,loop,category,path};voices.add(v);
      source.onended=()=>releaseVoice(v);
      if(!current()){stopVoice(v);return reject('stale-or-muted');}
      apply();source.start();record('start',{category,bus,path,loop,gain:volume(bus)*masterVolume()*.75});return v;
    }catch(e){if(v)stopVoice(v);record('play-error',{category,bus,error:String(e?.message||e)});return false;}
  }
  function loop(bus,category){
    if(loops.get(bus)?.category===category)return;
    stopLoop(bus,groupOf(bus)==='ambient'&&volume(bus)>0&&sceneActive);
    if(!category||!unlocked||!volume(bus))return;
    const entry={category};loops.set(bus,entry);
    play(category,{bus,loop:true,level:bus==='bgm'?.4:(bus==='riverAmbient'||bus==='fireAmbient')?.32:.6,valid:()=>loops.get(bus)===entry}).then(v=>{if(loops.get(bus)===entry){if(v)entry.voice=v;else loops.delete(bus);}else if(v)stopVoice(v);});
  }
  function refreshLoops(){loop('bgm',bgmCategory);loop('ambient',sceneActive?ambientCategory:null);loop('riverAmbient',sceneActive?riverCategory:null);loop('fireAmbient',sceneActive?fireCategory:null);}
  function clearBattle(){epoch++;pending.clear();actionMap.clear();played.clear();seen.clear();lastCategory.clear();lastPhase=null;lastRound=null;for(const v of [...voices])if(v.bus!=='bgm')stopVoice(v);for(const bus of BUSES)if(groupOf(bus)==='ambient')stopLoop(bus);}
  function setScreen(id){const active=id==='battleScreen';if(sceneActive!==active){clearBattle();sceneActive=active;sceneKey=null;snapshot=null;ambientCategory=null;riverCategory=null;fireCategory=null;record('screen',{id});}
    const next=active?'bgm_battle':id==='preparationScreen'||id==='deckScreen'?'bgm_preparation':'bgm_menu';
    if(bgmCategory!==next){bgmCategory=next;stopLoop('bgm');}refreshLoops();}
  function remember(set,key,limit=2048){set.add(key);if(set.size>limit)set.delete(set.values().next().value);}
  function sync(state,events=[]){
    if(!sceneActive)return;
    const key=uid(state?.map?.id);if(sceneKey!==key||Number(state?.round)<Number(lastRound)){clearBattle();sceneKey=key;snapshot=null;ambientCategory=null;riverCategory=null;fireCategory=null;}
    const previous=snapshot;
    snapshot=state;
    const before=new Set((previous?.map?.id===state?.map?.id?(previous?.units||[]):[]).map(u=>uid(u.id)));
    const visible=new Set((state?.units||[]).map(u=>uid(u.id)));
    const weather=state?.presentation?.environment?.weather;const ambient=WEATHER[weather]||null;
    if(ambientCategory!==ambient){ambientCategory=ambient;refreshLoops();}
    const visibleTiles=(state?.map?.tiles||[]).filter(t=>t.fogged!==true&&t.atmosphericVisible===true);
    const river=visibleTiles.some(t=>t.river&&Number(t.waterDepth)>0)?'ambient_river':null;
    const fire=visibleTiles.some(t=>t.effects?.includes('FIRE')||t.effects?.includes('BURNING'))?'ambient_fire':null;
    if(riverCategory!==river||fireCategory!==fire){riverCategory=river;fireCategory=fire;refreshLoops();}
    const previousPhase=lastPhase;lastPhase=state?.phase;lastRound=state?.round;
    if(previousPhase!==null&&state.phase!==previousPhase&&['PLAYER_CARD_PHASE','PLAYER_TACTICAL_PHASE','ENEMY_CARD_PHASE','ENEMY_TACTICAL_PHASE','CARD_PHASE','PLAYER_TURN','ENEMY_TURN'].includes(state.phase)){record('phase',{from:previousPhase,to:lastPhase});void play('turn_start');}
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
  function bind(doc=globalThis.document){if(bound||!doc)return;bound=true;boundDocument=doc;
    const unlockGesture=()=>{void unlock();};doc.addEventListener('pointerdown',unlockGesture,{passive:true});doc.addEventListener('keydown',unlockGesture);
    doc.addEventListener('click',e=>{if(e.target?.closest?.('button:not([disabled])')&&!e.target?.closest?.('.audio-diagnostics'))void play('ui_click');});
    const panel=doc.querySelector?.('#settingsScreen .settings-panel');
    if(panel){
      const row=(id,label,type)=>{const el=doc.createElement('label'),span=doc.createElement('span'),input=doc.createElement('input');span.textContent=label;input.id=id;input.type=type;if(type==='range'){input.min='0';input.max='100';}el.append(span,input);return el;};
      if(!doc.getElementById('masterToggle')){const f=doc.createDocumentFragment();f.append(row('masterToggle','主音效','checkbox'),row('masterVolume','主音量','range'));panel.querySelector('header').after(f);}
      if(!doc.getElementById('ambientToggle'))panel.append(row('ambientToggle','環境音效','checkbox'),row('ambientVolume','環境音量','range'));
      if(!doc.getElementById('audioDiagnostics')){
        const section=doc.createElement('section');section.className='audio-diagnostics';
        const title=doc.createElement('h3');title.textContent='音效錯誤偵測';
        const note=doc.createElement('p');note.textContent='異常出現後按偵測，檢查實際增益、聲道、循環與最近播放事件。';
        const detect=doc.createElement('button');detect.type='button';detect.id='audioDiagnostics';detect.textContent='偵測音效狀態';
        const copy=doc.createElement('button');copy.type='button';copy.textContent='複製診斷';copy.disabled=true;
        const summary=doc.createElement('p');summary.setAttribute('aria-live','polite');
        const output=doc.createElement('textarea');output.readOnly=true;output.hidden=true;output.rows=8;output.setAttribute('aria-label','音效診斷資料');
        detect.onclick=()=>{const d=diagnostics();summary.textContent=d.issues.length?'偵測異常：'+d.issues.join('、'):'未發現混音器狀態異常；若仍有聲音，請回報此紀錄。';output.value=JSON.stringify(d,null,2);output.hidden=false;copy.disabled=false;};
        copy.onclick=async()=>{try{await globalThis.navigator.clipboard.writeText(output.value);summary.textContent='已複製診斷資料。';}catch{output.focus();output.select();summary.textContent='請手動複製已選取的診斷資料。';}};
        section.append(title,note,detect,copy,summary,output);panel.append(section);
      }
    }
    for(const bus of ['master','bgm','se','ambient']){
      const toggle=doc.getElementById(`${bus}Toggle`),slider=doc.getElementById(`${bus}Volume`);
      if(toggle){controls.set(bus,toggle);toggle.addEventListener('change',()=>set(bus,toggle.checked));}
      if(slider){controls.set(`${bus}Volume`,slider);const update=()=>set(`${bus}Volume`,Number(slider.value)/100);slider.addEventListener('input',update);slider.addEventListener('change',update);}
    }
    syncControls();
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden){for(const v of [...voices])if(!v.loop)stopVoice(v);pending.clear();context?.suspend?.().catch(()=>{});}else if(unlocked){context?.resume?.().then(()=>{apply();refreshLoops();}).catch(()=>{});}});
  }
  const api={settings,bind,unlock,sync,frame,setScreen,clearBattle,playSe:category=>play(category),playBgm:category=>{bgmCategory=category;refreshLoops();},setMasterEnabled:v=>set('master',v),setMasterVolume:v=>set('masterVolume',v),setBgmEnabled:v=>set('bgm',v),setBgmVolume:v=>set('bgmVolume',v),setSeEnabled:v=>set('se',v),setSeVolume:v=>set('seVolume',v),setAmbientEnabled:v=>set('ambient',v),setAmbientVolume:v=>set('ambientVolume',v),diagnostics};
  return api;
}
// One mixer for every same-document ES module URL, including versioned imports.
const singletonKey=Symbol.for('card-tactics-2.audio-manager');
export const AudioManager=globalThis[singletonKey]??(globalThis[singletonKey]=createAudioManager());
globalThis.AudioManager=AudioManager;
