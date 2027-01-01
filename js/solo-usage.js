import {PVP_API_BASE} from './pvp-config.js';
import {SOLO_USAGE_MODES,SOLO_USAGE_MAX_CHARACTERS,SOLO_USAGE_MAX_SECONDS,SOLO_USAGE_QUANTUM_SECONDS,SOLO_USAGE_PATH} from '../shared/solo-usage-contract.mjs';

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
  // Honor earlier opt-outs and unavailable storage; never silently opt them back in.
  let enabled=false;
  try{enabled=win.localStorage.getItem('ct2:share-solo-usage')!=='off';}catch{}
  let capability=null;
  let currentMode=null,pendingMode=null;
  const request=(path,init)=>fetcher(new URL(path,PVP_API_BASE).href,{mode:'cors',credentials:'omit',referrerPolicy:'origin',...init});
  const available=()=>capability??=(request('/health',{cache:'no-store'}).then(r=>r.ok?r.json():null)
    .then(x=>x?.soloUsageAnalytics===true).catch(()=>false));
  // Aggregate usage remains on for ordinary gameplay while the existing server
  // capability allows it. No local identifiers, account data, or new event fields.
  const send=data=>enabled&&available().then(ok=>{
    if(ok)return request(SOLO_USAGE_PATH,{method:'POST',cache:'no-store',
      headers:{'Content-Type':'text/plain;charset=UTF-8'},keepalive:true,body:JSON.stringify(data)});
  });
  const counter=createSoloUsageCounter({send,...options});
  // Non-interactive disclosure replaces the former checkbox. Explicitly tell
  // players what is reported; do not imply that the setting can still disable it.
  const lang=doc.documentElement?.lang?.split('-')[0]||'zh';
  const notices={
    zh:'遊玩統計預設啟用：僅傳送單機模式、場次、粗略有效遊玩時間與實際部署角色的匿名彙總；不傳送姓名、帳號、裝置識別碼或聊天內容。離線不補送。',
    en:'Play statistics are enabled by default: only anonymous aggregate solo mode, match counts, approximate active play time, and deployed characters are sent. No names, accounts, device IDs, or chat content are sent. Offline play is not queued.',
    ja:'プレイ統計は既定で有効です。匿名のソロモード、試合数、おおよその実プレイ時間、実際に配置したキャラクターの集計のみを送信します。氏名、アカウント、端末 ID、チャット内容は送信せず、オフライン時の送信待ちは行いません。'
  };
  const offNotices={zh:'遊玩統計未啟用：保留您先前的選擇；若無法讀取設定亦不傳送資料。',en:'Play statistics are disabled: your prior preference is respected; if preferences cannot be read, no data is sent.',ja:'プレイ統計は無効です。以前の選択を保持し、設定を読み取れない場合も送信しません。'};
  const disclosure=enabled?notices:offNotices;
  const notice=doc.createElement('p');notice.id='soloUsageDisclosure';notice.textContent=disclosure[lang]||disclosure.zh;
  settings.insertBefore(notice,settings.querySelector(':scope > label'));
  if(!enabled)return;
  const visible=()=>!doc.hidden;
  const active=()=>screen.classList.contains('active')&&doc.body.dataset.battleMode==='LOCAL';
  const begin=()=>{
    if(!pendingMode||!active())return;
    currentMode=pendingMode;pendingMode=null;
    counter.begin(currentMode);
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
