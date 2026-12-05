import {PVP_API_BASE} from './pvp-config.js';
import {SOLO_USAGE_MODES,SOLO_USAGE_MAX_CHARACTERS,SOLO_USAGE_MAX_SECONDS,SOLO_USAGE_QUANTUM_SECONDS,SOLO_USAGE_PATH} from '../shared/solo-usage-contract.mjs';

const PREF='ct2:share-solo-usage';
const ACTIVE_WINDOW=45_000, QUANTUM=1000*SOLO_USAGE_QUANTUM_SECONDS;
const FLUSH_MS=60_000;

// No clock timestamp or identifier leaves the device. No offline queue.
export function createSoloUsageCounter({now=()=>performance.now(),send}={}){
  let state=null;
  const sendSafe=payload=>{try{Promise.resolve(send?.(payload)).catch(()=>{});}catch{}};
  function count(visible){
    if(!state)return;
    const time=now();
    if(visible&&state.lastInput!==null)
      state.ms+=Math.max(0,Math.min(time,state.lastInput+ACTIVE_WINDOW)-state.anchor);
    state.anchor=time;
  }
  function flush(visible=true){
    if(!state)return;
    count(visible);
    const seconds=Math.min(SOLO_USAGE_MAX_SECONDS,Math.floor(state.ms/QUANTUM)*SOLO_USAGE_QUANTUM_SECONDS);
    const characters=[...state.pending].sort();
    if(!seconds&&!characters.length&&!state.start)return;
    const matches=state.start?1:0;
    state.start=false;
    state.ms-=seconds*1000;
    state.pending.clear();
    sendSafe({mode:state.mode,matches,seconds,characters});
  }
  return Object.freeze({
    begin(mode,countStart=true){
      if(!Object.hasOwn(SOLO_USAGE_MODES,mode))return;
      state={mode,start:countStart,ms:0,anchor:now(),lastInput:null,seen:new Set(),pending:new Set()};
      flush(false);
    },
    input(){if(state){count(true);state.lastInput=state.anchor;}},
    character(id){
      if(state&&typeof id==='string'&&/^[a-z0-9_]{1,60}$/.test(id)&&
          state.seen.size<SOLO_USAGE_MAX_CHARACTERS&&!state.seen.has(id)){
        state.seen.add(id);state.pending.add(id);
      }
    },
    visibility(visible){
      if(!state)return;
      if(!visible){flush(true);state.lastInput=null;}
      else count(false);
    },
    flush,
    end(visible=true){flush(visible);state=null;},
    discard(){state=null;}
  });
}

export function bindSoloUsage({screen,settings,window:win=window,document:doc=document,fetcher=fetch,...options}={}){
  if(!screen||!settings||doc.body.classList.contains('battletest-page'))return;
  let enabled=false;
  try{enabled=win.localStorage.getItem(PREF)!=='off';}catch{}
  let capability=null;
  let currentMode=null,pendingMode=null;
  const request=(path,init)=>fetcher(new URL(path,PVP_API_BASE).href,{mode:'cors',credentials:'omit',referrerPolicy:'origin',...init});
  const available=()=>capability??=(request('/health',{cache:'no-store'}).then(r=>r.ok?r.json():null)
    .then(x=>x?.soloUsageAnalytics===true).catch(()=>false));
  let epoch=0;
  const send=data=>{
    const captured=epoch;
    if(enabled)return available().then(ok=>{
      if(ok&&enabled&&captured===epoch)return request(SOLO_USAGE_PATH,{method:'POST',cache:'no-store',
        headers:{'Content-Type':'text/plain;charset=UTF-8'},keepalive:true,body:JSON.stringify(data)});
    });
  };
  const counter=createSoloUsageCounter({send,...options});
  const label=doc.createElement('label'),title=doc.createElement('span'),input=doc.createElement('input');
  title.textContent='單機用量統計（只記模式、出戰角色與估算時數）';
  input.id='soloUsageToggle';input.type='checkbox';input.checked=enabled;label.append(title,input);
  settings.insertBefore(label,settings.querySelector(':scope > label'));
  input.addEventListener('change',()=>{
    enabled=input.checked;epoch++;
    try{win.localStorage.setItem(PREF,enabled?'on':'off');}catch{}
    counter.discard();
    if(enabled&&currentMode&&screen.classList.contains('active'))counter.begin(currentMode,false);
  });
  const visible=()=>!doc.hidden;
  const active=()=>screen.classList.contains('active')&&doc.body.dataset.battleMode==='LOCAL';
  const begin=()=>{
    if(!pendingMode||!active())return;
    currentMode=pendingMode;pendingMode=null;
    if(enabled)counter.begin(currentMode);
  };
  win.addEventListener('cardtactics:battle-screen-enter',begin);
  win.addEventListener('cardtactics:solo-start',event=>{
    const mode=event.detail?.mode;
    if(doc.body.dataset.battleMode!=='LOCAL'||!Object.hasOwn(SOLO_USAGE_MODES,mode))return;
    counter.end(visible());currentMode=null;pendingMode=mode;
    // A reset from within an already visible local battle starts directly.
    begin();
  });
  win.addEventListener('cardtactics:solo-deploy',event=>{
    if(active())counter.character(event.detail?.character);
  });
  const end=()=>{if(currentMode){counter.end(visible());currentMode=null;}};
  win.addEventListener('cardtactics:solo-finish',end);
  // Use the existing Shell navigation class so leaving for any other screen
  // ends this match, without coupling to a button order or starting a UI loop.
  new win.MutationObserver(()=>{if(!active()){pendingMode=null;end();}}).observe(screen,{attributes:true,attributeFilter:['class']});
  const inputEvent=event=>{
    if(event.isTrusted&&active()&&visible()&&!event.target?.closest?.('dialog, .battle-options, input, textarea, select'))
      counter.input();
  };
  screen.addEventListener('pointerdown',inputEvent,{passive:true});
  screen.addEventListener('keydown',inputEvent);
  doc.addEventListener('visibilitychange',()=>counter.visibility(visible()));
  win.addEventListener('pagehide',()=>counter.visibility(false));
  win.setInterval(()=>{if(active()&&visible())counter.flush();},FLUSH_MS);
}
