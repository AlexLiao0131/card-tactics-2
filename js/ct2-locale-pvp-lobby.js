const pvpTerms=Object.freeze({"我方卡牌階段":["Your Card Phase","味方カードフェーズ"],"敵方卡牌階段":["Enemy Card Phase","敵カードフェーズ"],"我方戰棋階段":["Your Tactics Phase","味方戦術フェーズ"],"敵方戰棋階段":["Enemy Tactics Phase","敵戦術フェーズ"],"你的戰棋階段":["Your Tactics Phase","あなたの戦術フェーズ"],"隊友的戰棋階段":["Ally Tactics Phase","味方の戦術フェーズ"],"AI 隊友的戰棋階段":["AI Ally Tactics Phase","AIの戦術フェーズ"],"你的受擊應對":["Your Reaction","あなたの迎撃対応"],"等待隊友應對":["Waiting for Ally Reaction","味方の迎撃対応を待機中"],"交戰應對":["Combat Reaction","交戦対応"],"準備進入戰場":["Preparing Battlefield","戦場準備中"],"對戰中":["Battle in Progress","対戦中"],"戰鬥結束":["Battle Over","戦闘終了"],"勝利":["Victory","勝利"],"戰敗":["Defeat","敗北"],"平手":["Draw","引き分け"],"投降":["Surrender","降参"],"遠古紅龍已被擊殺":["Ancient Red Dragon Defeated","古代赤竜を討伐"],"隊伍全滅":["Party Defeated","部隊全滅"],"可作戰兵力與增援耗盡":["No combatants or reinforcements remain","戦力と増援が尽きた"],"核心被摧毀":["Core Destroyed","コア破壊"],"龍晶":["Dragon Crystals","竜晶"],"已複製邀請連結。":["Invite link copied.","招待リンクをコピーしました。"],"邀請連結：":["Invite link: ","招待リンク："],"確定要投降？對手將獲勝，這場對戰會立即結束。":["Surrender? The opponent wins and the match ends immediately.","降参しますか？相手の勝利となり、対戦はすぐに終了します。"],"請先建立或加入房間。":["Create or join a room first.","先にルームを作成するか参加してください。"],"對戰已建立，不能再更換牌組。":["The match has started. The deck cannot be changed.","対戦開始後はデッキを変更できません。"],"正在提交正式 20 張出擊牌組…":["Submitting the official 20-card deck…","正式な20枚デッキを送信中…"],"出擊牌組已驗證；等待兩位玩家準備。":["Deck verified. Waiting for both players to ready up.","デッキ確認済み。両プレイヤーの準備を待機中。"],"已離開房間畫面。":["Left the room screen.","ルーム画面から退出しました。"],"請輸入玩家暱稱。":["Enter a player name.","プレイヤー名を入力してください。"],"建立房間中…":["Creating room…","ルームを作成中…"],"請輸入玩家暱稱與合法房間碼。":["Enter a player name and a valid room code.","プレイヤー名と有効なルームコードを入力してください。"],"加入房間中…":["Joining room…","ルームに参加中…"],"Cloudflare Worker 未開啟戰棋權威連線，請核對已部署的 Worker 版本。":["The deployed Cloudflare Worker does not support authoritative battle. Check the Worker version.","Cloudflare Worker は権威サーバー対戦に未対応です。デプロイ済みバージョンを確認してください。"],"正在取得一次性連線票證…":["Requesting a one-time connection ticket…","一時接続チケットを取得中…"],"已連上房間。":["Connected to the room.","ルームに接続しました。"],"WebSocket 連線異常。":["WebSocket connection error.","WebSocket 接続エラー。"],"房間已過期，請重新建立。":["The room has expired. Create a new room.","ルームの有効期限が切れました。作成し直してください。"],"同席位已由其他裝置連線。":["This seat is connected on another device.","同じ席が別の端末で接続されています。"],"自動重連失敗，請使用「重新連線」。":["Automatic reconnection failed. Choose Reconnect.","自動再接続に失敗しました。「再接続」を選択してください。"],"建立房間失敗：{0}":["Room creation failed: {0}","ルーム作成失敗：{0}"],"加入房間失敗：{0}":["Could not join room: {0}","ルーム参加失敗：{0}"],"無法選擇角色：{0}":["Could not select character: {0}","キャラクター選択失敗：{0}"],"提交操作失敗：{0}":["Command submission failed: {0}","操作の送信に失敗しました：{0}"],"PVP 3D 畫面未完成（版本 {0}）：{1}":["PVP 3D scene incomplete (revision {0}): {1}","PVP 3D 画面未完了（リビジョン {0}）：{1}"],"權威 3D 畫面產生失敗：{0}":["Authoritative 3D scene generation failed: {0}","権威サーバーの3D画面生成に失敗しました：{0}"],"伺服器拒絕操作：{0}":["Server rejected command: {0}","サーバーが操作を拒否しました：{0}"],"連線中斷，重試中（{0}/5）…":["Connection interrupted. Retrying ({0}/5)…","接続が切断されました。再試行中（{0}/5）…"],"連線失敗：{0}":["Connection failed: {0}","接続に失敗しました：{0}"],"卡牌資料庫版本不一致，請重新整理網頁並確認 PVP Worker 已成功部署。":["Card catalog version mismatch. Reload and check that the PvP Worker has been deployed successfully.","カードカタログのバージョンが一致しません。再読み込みし、PvP Worker のデプロイを確認してください。"],"PVP｜起手牌確認":["PVP｜Confirm Opening Hand","PVP｜初期手札の確認"]});
const pvpDisplayText=(source,...values)=>{ const lang=document.documentElement.lang; const pair=Object.hasOwn(pvpTerms,source)?pvpTerms[source]:null; const text=(lang==='en'?pair?.[0]:lang==='ja'?pair?.[1]:null)??source; return values.length?text.replace(/\{(\d+)\}/g,(_,i)=>pvpDisplayText(String(values[Number(i)]??''))):text; };
/**
 * Online session coordinator for the EXISTING Card Tactics 2.0 game shell.
 *
 * The room has no game renderer, deck editor, battle rules, or independent
 * gameplay scene. ShellUI owns screen changes and the official battle screen;
 * DeckEngine/ItemInventoryEngine own preparation; the server owns outcomes.
 * This module owns only authenticated room I/O, reconnects, and private views.
 */
import { PVP_API_BASE } from './pvp-config.js';
import { DeckEngine } from './deck-engine.js';
import { CARDS,CardDatabase } from './card-database.js';
import { SkillDatabase } from './skill-database.js';
import { ItemInventoryEngine } from './item-inventory-engine.js';
import { PvpTacticalUI } from './pvp-tactical-ui.js';
import { PvpBattleRenderBridge } from './pvp-battle-render-bridge.js';
import { applyRenderUpdate } from './pvp-render-delta.js';
import { presentBattleOverview, presentBattleWeather } from './battle-ui.js';
import { PVP_ROOM_CHAT_VERSION, PVP_ROOM_CHAT_MAX_LENGTH, PVP_ROOM_STICKERS, pvpRoomStickerLabel, normalizePvpRoomChat, readCoopChatOrder, roomCommandErrorCode } from '../shared/pvp-room-chat.mjs';

const $=id=>document.getElementById(id);
const CHAT_LOCAL_LIMIT=40;
const CHAT_PREVIEW_MS=4500;
const stickerUrl=id=>new URL(`../assets/images/stickers/${id}.webp`,import.meta.url).href;
const CHAT_ERRORS={
  CHAT_SESSION_EXPIRED:'房間聊天已過期，請重新連線。',
  CHAT_TEXT_INVALID:'請輸入 160 字以內的訊息。',
  CHAT_STICKER_INVALID:'這張貼圖無法送出。',
  CHAT_RATE_LIMIT:'發得太快了，等一下再送。',
  CHAT_PEER_OFFLINE:'其他玩家不在線，訊息未送出，草稿已保留。',
  COOP_AI_ORDER_UNKNOWN:'可用指令：/ai 跟我、/ai 守住、/ai 自由行動。',
  COOP_AI_ORDER_CAPTAIN_ONLY:'只有房主能指揮內建 AI。',
  COOP_AI_ORDER_NO_TEAMMATE:'這個房間沒有內建 AI 隊友。',
  COOP_AI_ORDER_BATTLE_ONLY:'進入迷宮後才可指揮 AI。',
  COOP_AI_ORDER_NOT_SAVED:'指令未儲存，請重試。'
};
const SESSION_KEY='ct2:pvp-lobby-session:v1';
const COOP_PARTY_ID=/^party_([0-3])$/; // Existing BattleSetupEngine seat identity, never inferred from a character name.
const GAME_PHASES=new Set(['BATTLEFIELD_READY','PLAYER_CARD_PHASE','PLAYER_TACTICAL_PHASE',
  'ENEMY_CARD_PHASE','ENEMY_TACTICAL_PHASE','PVP_REACTION_PENDING','MATCH_ENDED']);
function codeOrNull(input){
  const code=String(input||'').toUpperCase().replace(/[\s-]/g,'');
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code)?code:null;
}
function nameOrNull(input){
  return String(input||'').normalize('NFKC').trim().replace(/\s+/g,' ').slice(0,24)||null;
}
function apiOrigin(){
  try {
    const origin=new URL(PVP_API_BASE);
    return origin.protocol==='https:'&&!origin.username&&!origin.password&&
      !origin.search&&!origin.hash&&origin.pathname==='/'?origin.origin:null;
  }catch{return null;}
}
function isValidSession(value){
  return !!(value&&codeOrNull(value.code)===value.code&&
    /^[a-f0-9]{64}$/.test(value.token||'')&&Number.isInteger(value.seat)&&value.seat>=0&&value.seat<4);
}
export class PvpLobbyController {
  constructor({shell,createSharedRenderer,cardUI,battleUI,unitControlUI}={}){
    if(!shell||typeof createSharedRenderer!=='function'||
       typeof cardUI?.setRemoteCards!=='function'||typeof cardUI?.clearRemoteCards!=='function')
      throw Error('NATIVE_PVP_SHELL_REQUIRED');
    this.shell=shell;
    this.createSharedRenderer=createSharedRenderer;
    this.cardUI=cardUI;
    this.battleUI=battleUI||null;
    this.unitControlUI=unitControlUI||null;
    this.session=null;
    this.socket=null;
    this.room=null;
    this.match=null;
    this.tacticalUI=null;
    this.reconnects=0;
    this.reconnectTimer=null;
    this.commandInFlight=false;
    this.lastCommand=null;
    this.renderError=null;
    this.generation=0;
    this.readyToBattle=false;
    this.battleVisible=false;
    this.suspendedBattle=false;
    this.pendingRender=null;
    this.coopPartyRows=new Map();
    this.coopPartyRoster=null;
    this.renderBaseline=null;
    this.renderResyncPending=false;
    this.renderFailureRevisions=new Map();
    this.chatDialog=null;
    this.chatTrigger=null;
    this.chatAvailable=false;this.chatStickersAvailable=false;
    this.chatErrorSharingAvailable=false;
    this.shareRoomErrors=false;
    this.chatUnread=false;
    this.chatPreviewTimer=null;
    this.chatPending=null;
    this.chatSequence=0;
    this.chatTimeout=null;
  }
  isBattleActive(){return !!(this.session&&this.battleVisible);}
  isConnected(){return this.socket?.readyState===WebSocket.OPEN;}
  status(message,bad=false){
    message=pvpDisplayText(message);
    $('lobbyStatus').textContent=message;
    $('lobbyStatus').dataset.error=String(bad);
    if(this.battleVisible&&bad){const display=$('turnStatus');
      // Server command rejection is not a dropped socket. Preserve the exact
      // reason instead of mislabeling every gameplay validation as a disconnect.
      if(display)display.textContent=message;}
  }
  async api(path,{name,token,cards,inventory,scenario,cardId}={}){
    const origin=apiOrigin();if(!origin)throw Error('PVP_SERVER_NOT_CONFIGURED');
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetch(`${origin}${path}`,{
        ...(path==='/health'?{method:'GET',cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json',
          ...(token?{'Authorization':`Bearer ${token}`}:{})},
        body:JSON.stringify(cardId?{cardId,cardCatalogVersion:CardDatabase.catalogVersion()}:cards?{cards,cardCatalogVersion:CardDatabase.catalogVersion(),...(inventory?{inventory}:{})}:name?{name,...(scenario?{scenario}:{})}:{} )}),signal:controller.signal
      });
      const body=await response.json();
      if(!response.ok){
        if(body.error==='CARD_CATALOG_VERSION_MISMATCH')throw Error('卡牌資料庫版本不一致，請重新整理網頁並確認 PVP Worker 已成功部署。');
        if(body.error==='INVALID_DECK')throw Error(`INVALID_DECK${body.reason?`：${body.reason}`:''}${body.cardId?`（${body.cardId}）`:''}；請確認牌組及 Worker 更新版本。`);
        throw Error(body.error||`HTTP_${response.status}`);
      }
      return body;
    }finally{clearTimeout(timeout);}
  }
  bindChat(){
    const dialog=$('pvpRoomChat');
    if(!dialog||this.chatDialog)return;
    this.chatDialog=dialog;
    this.stickerToggle=$('pvpChatStickerToggle');
    this.stickerTray=$('pvpChatStickers');
    if(this.stickerToggle&&this.stickerTray){
      this.stickerToggle.onclick=()=>this.showStickerTray(this.stickerTray.hidden);
    }
    const input=$('pvpChatText');
    input.maxLength=PVP_ROOM_CHAT_MAX_LENGTH;
    const lobbyChat=$('pvpLobbyChat');
    if(lobbyChat)lobbyChat.onclick=()=>this.openChat(lobbyChat);
    $('pvpChatClose').onclick=()=>this.closeChat();
    const share=$('pvpChatShareErrors');
    if(share)share.onchange=()=>{
      this.shareRoomErrors=share.checked;
      this.syncRoomErrorSharing();
    };
    $('pvpChatForm').onsubmit=event=>{
      event.preventDefault();
      if(this.chatComposing||event.isComposing)return;
      this.sendChat(input.value,{draft:input.value});
    };
    input.oncompositionstart=()=>{this.chatComposing=true;};
    input.oncompositionend=()=>{this.chatComposing=false;};
    for(const button of $('pvpChatQuick').querySelectorAll('button'))
      button.onclick=()=>this.sendChat(button.dataset.aiOrder||button.textContent);
    const viewport=globalThis.visualViewport;
    const adjust=()=>{
      if(!dialog.open||!viewport)return;
      const bottom=Math.max(0,globalThis.innerHeight-(viewport.height+viewport.offsetTop));
      dialog.style.setProperty('--pvp-chat-ime', bottom+'px');
      dialog.style.setProperty('--pvp-chat-viewport', viewport.height+'px');
    };
    this.adjustChatViewport=adjust;
    viewport?.addEventListener('resize',adjust);
    viewport?.addEventListener('scroll',adjust);
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      this.chatComposing=false;
      this.showStickerTray(false);
      const trigger=this.chatTrigger;
      this.chatTrigger=null;
      trigger?.setAttribute('aria-expanded','false');
      if(trigger?.isConnected&&!trigger.hidden&&trigger.getClientRects().length)
        trigger.focus({preventScroll:true});
    });
  }
  showStickerTray(open){
    const tray=this.stickerTray,toggle=this.stickerToggle;
    if(!tray||!toggle)return;
    if(open&&!tray.firstElementChild){
      for(const [id,label] of Object.entries(PVP_ROOM_STICKERS)){
        const button=document.createElement('button'),image=document.createElement('img');
        button.type='button';button.title=label;button.setAttribute('aria-label',label);
        image.alt='';image.src=stickerUrl(id);image.decoding='async';
        image.onerror=()=>{image.remove();button.textContent=label;};
        button.append(image);
        button.onclick=()=>{
          if(this.sendChat(null,{stickerId:id})){
            this.showStickerTray(false);
            if(document.activeElement===button)toggle.focus();
          }
        };
        tray.append(button);
      }
    }
    if(!open&&tray.contains(document.activeElement))toggle.focus();
    tray.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
  }
  openChat(trigger){
    const dialog=this.chatDialog;
    if(!this.session||!dialog||dialog.open)return;
    dialog.showModal();
    this.chatTrigger=trigger??null;
    trigger?.setAttribute('aria-expanded','true');
    this.chatUnread=false;this.clearChatPreview();this.refreshChat();
    this.adjustChatViewport?.();
    const log=$('pvpChatLog');log.scrollTop=log.scrollHeight;
  }
  closeChat({restoreFocus=true}={}){
    const dialog=this.chatDialog;
    this.clearChatPreview();
    if(!restoreFocus){
      this.chatTrigger?.setAttribute('aria-expanded','false');
      this.chatTrigger=null;
    }
    if(dialog?.open)dialog.close();
    this.chatComposing=false;
  }
  coopChatActive(){return this.room?.scenario?.mode==='PVE_COOP';}
  chatPeerOnline(){
    return this.coopChatActive()?this.room?.seats?.some(s=>s?.online&&s.ai!==true&&s.seat!==this.session?.seat):
      this.room?.seats?.[1-this.session?.seat]?.online===true;
  }
  canIssueCoopOrder(){
    return this.coopChatActive()&&this.coopAiChatOrders===true&&this.session?.seat===0&&
      this.battleVisible&&this.room.seats.some(s=>s?.ai===true)&&this.room.phase!=='MATCH_ENDED';
  }
  refreshChat({message}={}){
    if(!this.chatDialog)return;
    const battleButton=$('pvpBattleChat'),lobbyButton=$('pvpLobbyChat');
    if(battleButton){
      battleButton.hidden=!this.session||!this.battleVisible;
      battleButton.dataset.chatUnread=String(this.chatUnread);
      const badge=battleButton.querySelector?.('.chat-unread-badge');
      if(badge)badge.hidden=!this.chatUnread;
      else battleButton.textContent=this.chatUnread?'聊天・新':'聊天';
      battleButton.setAttribute('aria-label',this.chatUnread?'房間聊天，有新訊息':'房間聊天');
    }
    if(lobbyButton){
      lobbyButton.dataset.chatUnread=String(this.chatUnread);
      const badge=lobbyButton.querySelector?.('.chat-unread-badge');
      if(badge)badge.hidden=!this.chatUnread;
      else lobbyButton.textContent=this.chatUnread?'房間聊天・有新訊息':'房間聊天';
      lobbyButton.setAttribute('aria-label',this.chatUnread?'房間聊天，有新訊息':'房間聊天');
    }
    const online=this.session&&this.isConnected();
    const peerOnline=online&&this.chatPeerOnline(),orderAvailable=online&&this.canIssueCoopOrder();
    const share=$('pvpChatShareErrors'),shareOptions=$('pvpChatShareOptions');
    if(share&&shareOptions){
      shareOptions.hidden=!this.chatErrorSharingAvailable;
      share.checked=this.shareRoomErrors;
      share.disabled=!online;
    }
    // Typing belongs to the room, not the tactical turn or transient socket
    // presence. Keep the existing field editable during a wait/reconnect so
    // a presence packet cannot blur it or cancel the mobile IME.
    $('pvpChatText').disabled=!this.session;
    $('pvpChatSend').disabled=!this.chatAvailable||(!peerOnline&&!orderAvailable)||!!this.chatPending;
    if(this.stickerToggle){
      this.stickerToggle.hidden=!this.chatStickersAvailable;
      this.stickerToggle.disabled=!peerOnline||!!this.chatPending;
      if(!peerOnline||!this.chatStickersAvailable)this.showStickerTray(false);
    }
    for(const button of $('pvpChatQuick').querySelectorAll('button')){
      if(button.dataset.aiOrder){
        button.hidden=!orderAvailable;button.disabled=$('pvpChatSend').disabled;
      }else button.disabled=!peerOnline||$('pvpChatSend').disabled;
    }
    const orderLabel={FOLLOW:'跟我',HOLD:'守住',AUTO:'自由行動'}[this.room?.coopAiOrder]||'自由行動';
    $('pvpChatStatus').textContent=message??(!online?(this.session?'尚未連上房間，可先輸入草稿。':'尚未連上房間。'):
      !this.chatAvailable?'等待房間確認（若未恢復，可能是 Worker 尚未更新）。':
      this.chatPending?'傳送中…':orderAvailable?`AI 現在：${orderLabel}`:!peerOnline?'等待其他玩家連線，可先輸入草稿。':'');
  }
  clearChatPending(){
    clearTimeout(this.chatTimeout);this.chatTimeout=null;this.chatPending=null;
  }
  sendChat(raw,{draft=null,stickerId=null}={}){
    if(!this.session||!this.chatAvailable||!this.isConnected()||this.chatPending)return false;
    if(stickerId!==null&&(!this.chatStickersAvailable||!pvpRoomStickerLabel(stickerId)))return false;
    const text=stickerId===null?normalizePvpRoomChat(raw):pvpRoomStickerLabel(stickerId);
    if(!text){this.refreshChat({message:CHAT_ERRORS.CHAT_TEXT_INVALID});return false;}
    const order=stickerId===null&&this.coopChatActive()?readCoopChatOrder(text):undefined;
    if(order!==undefined&&!this.canIssueCoopOrder()){
      this.refreshChat({message:'進入迷宮後，只有有內建 AI 隊友的房主可以下指令。'});return false;
    }
    if(order===undefined&&!this.chatPeerOnline()){
      this.refreshChat({message:CHAT_ERRORS.CHAT_PEER_OFFLINE});return false;
    }
    const id=++this.chatSequence;
    try{this.socket.send(JSON.stringify({type:'ROOM_CHAT',id,...(stickerId===null?{text}:{stickerId})}));}
    catch{this.refreshChat({message:'訊息未送出，請重試。'});return false;}
    this.chatPending={id,draft};
    this.chatTimeout=setTimeout(()=>{
      this.clearChatPending();
      this.refreshChat({message:'未收到送達確認，請查看聊天紀錄後再試。'});
    },5000);
    this.refreshChat();
    return true;
  }
  syncRoomErrorSharing(){
    if(!this.chatErrorSharingAvailable||!this.isConnected())return;
    try{this.socket.send(JSON.stringify({type:'SET_ROOM_ERROR_SHARING',enabled:this.shareRoomErrors}));}
    catch{this.refreshChat({message:'尚未同步共享設定，重新連線後會再試。'});}
  }
  clearChatPreview(){
    clearTimeout(this.chatPreviewTimer);
    this.chatPreviewTimer=null;
    const preview=$('pvpBattleChatPreview');
    if(preview&&!preview.hidden){preview.hidden=true;preview.textContent='';}
  }
  showChatPreview(authorName,text){
    const preview=$('pvpBattleChatPreview');
    if(!preview||!this.session||!this.battleVisible||this.chatDialog?.open)return;
    const author=document.createElement('b');
    author.textContent=authorName;
    preview.replaceChildren(author,document.createTextNode(`：${text}`));
    preview.hidden=false;
    clearTimeout(this.chatPreviewTimer);
    this.chatPreviewTimer=setTimeout(()=>this.clearChatPreview(),CHAT_PREVIEW_MS);
  }
  appendChatRow(authorName,text,{system=false,unread=false,forceScroll=false,stickerId=null}={}){
    const dialog=this.chatDialog;
    if(!dialog)return;
    const log=$('pvpChatLog');
    const shouldScroll=forceScroll||log.scrollHeight-log.scrollTop-log.clientHeight<=24;
    const row=document.createElement('p'),author=document.createElement('b');
    if(system)row.className='pvp-chat-system';
    author.textContent=authorName;
    row.append(author,document.createTextNode('：'));
    const stickerLabel=!system&&pvpRoomStickerLabel(stickerId);
    if(stickerLabel){
      const image=document.createElement('img');
      image.className='pvp-chat-sticker';image.alt=stickerLabel;image.title=stickerLabel;
      image.src=stickerUrl(stickerId);image.decoding='async';
      image.onerror=()=>image.replaceWith(document.createTextNode(stickerLabel));
      row.append(image);
    }else row.append(document.createTextNode(text));
    log.append(row);
    while(log.childElementCount>CHAT_LOCAL_LIMIT)log.firstElementChild.remove();
    if(dialog.open&&shouldScroll)log.scrollTop=log.scrollHeight;
    if(unread&&!dialog.open){
      this.chatUnread=true;
      if(!system)this.showChatPreview(authorName,stickerLabel||text);
    }
  }
  reportCommandError(packet,pending){
    const error=roomCommandErrorCode(packet.error);
    const view=this.match?.view,round=Number.isSafeInteger(view?.round)?view.round:null;
    const action=pending?.action;
    const skillName=action?.skillId?SkillDatabase.get(action.skillId)?.name:null;
    const diagnostic={error,round,phase:view?.phase??null,revision:pending?.baseRevision??null,
      command:action?.type??null,skillId:action?.skillId??null};
    globalThis.CardTacticsDiagnostics?.push?.('PVP_COMMAND_REJECTED',diagnostic);
    this.appendChatRow('系統・僅自己可見',
      (round!=null?`第 ${round} 回合｜`:'')+(skillName?`${skillName}｜`:'')+error,
      {system:true,unread:true});
    this.refreshChat();
  }
  receiveSharedRoomError(packet){
    if(!this.session||!this.chatErrorSharingAvailable||packet.seat!==1-this.session.seat||
      !Number.isSafeInteger(packet.round)||packet.round<1)return;
    this.appendChatRow('系統・對手回報',
      `第 ${packet.round} 回合｜${roomCommandErrorCode(packet.error)}`,{system:true,unread:true});
    this.refreshChat();
  }
  receiveChat(packet){
    const dialog=this.chatDialog;
    if(!this.session||!this.chatAvailable||!dialog)return;
    if(packet.type==='ROOM_CHAT_ERROR'){
      if(this.chatPending?.id!==packet.id)return;
      this.clearChatPending();
      this.refreshChat({message:CHAT_ERRORS[packet.error]||'訊息未送出。'});
      return;
    }
    const text=normalizePvpRoomChat(packet.text);
    if(!text||!Number.isInteger(packet.seat)||packet.seat<0||packet.seat>=(this.coopChatActive()?4:2))return;
    const mine=packet.seat===this.session.seat;
    this.appendChatRow(mine?'你':this.room?.seats?.[packet.seat]?.name||'對手',text,
      {unread:!mine,forceScroll:mine,stickerId:packet.stickerId});
    if(mine&&this.chatPending?.id===packet.id){
      const input=$('pvpChatText');
      if(this.chatPending.draft===input.value)input.value='';
      this.clearChatPending();
    }
    this.refreshChat();
  }
  bind(){
    this.bindChat();
    $('createRoom').onclick=()=>this.createRoom();
    $('joinRoom').onclick=()=>this.joinRoom();
    $('pvpRoomBack').onclick=()=>this.leaveLobby();
    const coopSelect=$('coopCharacter');
    if(coopSelect){
      for(const card of Object.values(CARDS).filter(c=>CardDatabase.partyCharacter(c.id)))
        coopSelect.add(new Option(card.name,card.id));
      coopSelect.onchange=()=>this.selectCoopCharacter();
    }
    $('pvpPrepareDeck').onclick=()=>this.openPreparation();
    $('pvpResumeBattle').onclick=()=>this.enterBattle();
    $('readyToggle').onclick=()=>{
      if(!this.isConnected()||!this.room||!this.session)return;
      const me=this.room.seats?.[this.session.seat];
      this.socket.send(JSON.stringify({type:'SET_READY',ready:!me?.ready}));
    };
    $('retryRoom').onclick=()=>{this.reconnects=0;void this.connect();};
    $('exitRoom').onclick=()=>this.exitRoom();
    $('copyInvite').onclick=async()=>{
      if(!this.session)return;
      const filename=new URL(location.href).pathname.split('/').at(-1);
      const playtest=Object.hasOwn({'index.zh.playtest.html':1,'index.en.playtest.html':1,'index.ja.playtest.html':1},filename);
      const locale=playtest?document.documentElement.lang:null;
      const invite=new URL(playtest?'./'+filename:'./index.html',location.href);
      if(locale==='en'||locale==='ja'||locale==='zh-Hant')invite.searchParams.set('lang',locale);
      invite.searchParams.set('mode',this.room?.scenario?.mode==='PVE_COOP'?'cooptest':'pvp');
      invite.searchParams.set('room',this.session.code);
      try{await navigator.clipboard.writeText(invite.href);this.status(pvpDisplayText('已複製邀請連結。'));}
      catch{this.status(pvpDisplayText('邀請連結：')+invite.href);}
    };
    $('joinCode').value=codeOrNull(new URL(location.href).searchParams.get('room'))||'';
    const origin=apiOrigin();
    $('connect').textContent=origin?`連線伺服器：${origin}`:'Cloudflare 伺服器網址尚未設定';
    $('createRoom').disabled=!origin;
    $('joinRoom').disabled=!origin;
    try{
      const saved=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');
      if(isValidSession(saved))this.setSession(saved);
    }catch{sessionStorage.removeItem(SESSION_KEY);}
    const entry=new URL(location.href).searchParams.get('mode');
    if(entry==='pvp'||(entry==='cooptest'&&(this.session||$('joinCode').value)))this.openLobby();
    this.refreshRoom();
  }
  openLobby(requestedScenario=undefined){
    if(requestedScenario!==undefined)this.requestedScenario=requestedScenario;
    const scenario=this.session?this.room?.scenario:this.requestedScenario;
    if($("versusMode"))$("versusMode").value=scenario?.mode==="PVE_COOP"?"PVE":scenario?.mode||"PVP";
    if(scenario&&$("versusMapSize"))$("versusMapSize").value=scenario.mapSize;
    if($("versusPartner"))$("versusPartner").value=scenario?.partner==="AI"?"AI":"PLAYER";
    if(scenario?.mode==="PVE_COOP"){
      if($("versusPartySize"))$("versusPartySize").value=String(scenario.partySize);
      if($("versusHumanSeats"))$("versusHumanSeats").value=String(globalThis.MapGenerator.coopHumanSeats(scenario));
    }
    this.shell.updateVersusMeta?.();
    this.cardUI.clearRemoteCards();
    delete document.body.dataset.pvpPhase;
    this.battleVisible=false;
    this.clearCoopPartyRoster();
    this.syncSurrenderControl();
    this.refreshChat();
    this.tacticalUI?.setPresented(false);
    this.battleUI?.leaveOnline?.();
    this.shell.show('pvpRoomScreen');
    if(this.session&&!this.isConnected())void this.connect();
    this.refreshRoom();
  }
  backToLobby(){this.suspendedBattle=true;this.openLobby();}
  leaveLobby(){
    this.cardUI.clearRemoteCards();
    delete document.body.dataset.pvpPhase;
    // Returning to the mode menu suspends this online presentation. Remote
    // packets continue to be received without stealing the native battle UI.
    this.suspendedBattle=true;
    this.battleVisible=false;
    this.clearCoopPartyRoster();
    this.syncSurrenderControl();
    this.refreshChat();
    this.tacticalUI?.setPresented(false);
    this.battleUI?.leaveOnline?.();
    this.shell.show('versusScreen');
  }
  // Going to a local/Gemini match leaves the room connected but hands all
  // presentation and input ownership to the original local game runtime.
  suspendForLocalBattle(){
    if(!this.session)return;
    this.cardUI.clearRemoteCards();
    delete document.body.dataset.pvpPhase;
    this.suspendedBattle=true;
    this.battleVisible=false;
    this.clearCoopPartyRoster();
    this.syncSurrenderControl();
    this.refreshChat();
    this.tacticalUI?.setPresented(false);
    this.battleUI?.leaveOnline?.();
  }
  openPreparation(){
    if(!this.session)return this.status('請先建立或加入房間。',true);
    if(this.room?.phase&&this.room.phase!=='LOBBY')return this.status('對戰已建立，不能再更換牌組。',true);
    // EXACTLY the same ShellUI collection -> deck -> equipment preparation
    // workflow as local/Gemini: no PvP-specific deck picker or replica rules.
    this.shell.openDeck({from:'pvpRoomScreen',deploy:true});
  }
  async submitPreparedDeck(deck){
    if(!this.session||this.room?.phase!=='LOBBY')
      throw Error('ROOM_NOT_ACCEPTING_DECK');
    const checked=DeckEngine.validate(deck);
    if(!checked.valid)throw Error(checked.errors.join('；'));
    this.status('正在提交正式 20 張出擊牌組…');
    const seat=this.session;
    const result=await this.api(`/v1/rooms/${seat.code}/deck`,{
      token:seat.token,cards:checked.deck,inventory:ItemInventoryEngine.matchPreparationForDeck(checked.deck)
    });
    if(this.session!==seat)throw Error('SESSION_CHANGED');
    if(!result.deckSubmitted)throw Error('DECK_NOT_SUBMITTED');
    this.status('出擊牌組已驗證；等待兩位玩家準備。');
    this.refreshRoom();
    return true;
  }
  setSession(value){
    this.cardUI.clearRemoteCards();
    delete document.body.dataset.pvpPhase;
    this.closeSocket();
    this.tacticalUI?.close();this.tacticalUI=null;
    this.battleUI?.leaveOnline?.();
    this.closeChat({restoreFocus:false});
    this.chatUnread=false;
    if(this.chatDialog){$('pvpChatLog').replaceChildren();$('pvpChatText').value='';}
    this.shareRoomErrors=false;
    this.session=value;
    this.room=null;this.match=null;this.ownCoopCharacter=null;
    this.readyToBattle=false;this.battleVisible=false;
    this.clearCoopPartyRoster();
    this.suspendedBattle=false;this.pendingRender=null;
    this.renderBaseline=null;this.renderResyncPending=false;
    this.renderError=null;
    if(value)sessionStorage.setItem(SESSION_KEY,JSON.stringify(value));
    else sessionStorage.removeItem(SESSION_KEY);
    this.refreshRoom();
  }
  closeSocket(){
    this.generation++;
    clearTimeout(this.reconnectTimer);this.reconnectTimer=null;
    const previous=this.socket;
    this.socket=null;
    this.chatAvailable=false;this.chatStickersAvailable=false;this.chatErrorSharingAvailable=false;this.clearChatPending();this.refreshChat();
    if(previous){
      previous.onopen=previous.onmessage=previous.onerror=previous.onclose=null;
      try{previous.close(1000,'CLOSED');}catch{}
    }
    this.commandInFlight=false;
  }
  exitRoom(){
    this.setSession(null);
    this.shell.show('versusScreen');
    document.body.dataset.battleMode='LOCAL';
    this.status('已離開房間畫面。');
  }
  async createRoom(){
    const name=nameOrNull($('playerName').value);
    if(!name)return this.status('請輸入玩家暱稱。',true);
    $('createRoom').disabled=true;
    try{
      this.status('建立房間中…');
      const scenario=this.requestedScenario;
      if(scenario){
        const health=await this.api('/health');
        if(scenario.mode==='PVE_COOP'){
          if(health.coopBattleTest!==true)throw Error('伺服器未開放合作戰鬥測試。');
          if(scenario.humanSeats!==undefined&&health.coopMixedParty!==true)throw Error('伺服器尚未支援混編隊伍。');
        }else if(health.volcanoMatch!==true)throw Error('伺服器尚未開放火山屠龍戰，未建立房間。');
      }
      const response=await this.api('/v1/rooms',{name,scenario});
      if(scenario&&(response.scenario?.mode!==scenario.mode||response.scenario?.mapSize!==scenario.mapSize||response.scenario?.partySize!==scenario.partySize||response.scenario?.partner!==scenario.partner||response.scenario?.humanSeats!==scenario.humanSeats))
        throw Error('伺服器未接受指定的地圖或隊伍編制，未加入該房。');
      this.setSession({code:response.code,token:response.token,seat:response.seat});
      await this.connect();
    }catch(error){this.status(pvpDisplayText("建立房間失敗：{0}",error.message),true);}
    finally{$('createRoom').disabled=false;}
  }
  async joinRoom(){
    const name=nameOrNull($('playerName').value),code=codeOrNull($('joinCode').value);
    if(!name||!code)return this.status('請輸入玩家暱稱與合法房間碼。',true);
    $('joinRoom').disabled=true;
    try{
      this.status('加入房間中…');
      const response=await this.api(`/v1/rooms/${code}/join`,{name});
      this.setSession({code:response.code,token:response.token,seat:response.seat});
      await this.connect();
    }catch(error){this.status(pvpDisplayText("加入房間失敗：{0}",error.message),true);}
    finally{$('joinRoom').disabled=false;}
  }
  async selectCoopCharacter(){
    const select=$('coopCharacter'),session=this.session,cardId=select?.value;
    if(!select?.value||this.room?.scenario?.mode!=='PVE_COOP'||!session)return;
    select.disabled=true;this.coopSelectionPending=true;this.refreshRoom();
    try{
      const result=await this.api(`/v1/rooms/${session.code}/character`,{token:session.token,cardId});
      if(this.session===session)this.ownCoopCharacter=result.ownCharacterCardId;
    }catch(error){
      if(this.session===session)this.status(pvpDisplayText("無法選擇角色：{0}",error.message),true);
    }finally{
      this.coopSelectionPending=false;this.refreshRoom();
    }
  }
  refreshRoom(){
    this.refreshChat();
    $('setupView').hidden=!!this.session;
    $('roomView').hidden=!this.session;
    const coop=(this.room?.scenario??this.requestedScenario)?.mode==='PVE_COOP';
    if($('pvpRoomTitle'))$('pvpRoomTitle').textContent=coop?'合作屠龍測試':'雙人連線 PVP';
    if(!this.session){
      if($('coopCharacter'))$('coopCharacter').disabled=true;
      return;
    }
    $('roomCode').textContent=this.session.code;
    const scenario=this.room?.scenario,region=$('pvpRoomScenario');
    if($('copyInvite'))$('copyInvite').hidden=scenario?.partner==='AI';
    if(region){
      region.hidden=!scenario;
      if(scenario){
        const map=globalThis.MapGenerator.roomMapPreset(scenario);
        const humans=globalThis.MapGenerator.coopHumanSeats(scenario),bots=scenario.partySize-humans;
        region.textContent=coop?`合作屠龍測試｜${map.width} × ${map.height}｜${humans} 位真人${bots?`＋${bots} 位內建 AI`:""}`:`火山屠龍戰｜${map.label} ${map.width} × ${map.height}｜拆 Core 或先擊殺遠古紅龍`;
      }
    }
    for(let i=0;i<4;i++){
      const source=this.room?.seats?.[i]||null,root=$(['seatA','seatB','seatC','seatD'][i]);
      if(!root)continue;
      root.hidden=i>=(coop?scenario?.partySize??2:2);
      root.querySelector('[data-name]').textContent=source?.name||'等待玩家加入';
      root.querySelector('[data-status]').textContent=source?.ai?'AI 隊友｜已準備':source
        ?`${source.online?'在線':'離線'}｜${source.ready?'準備完成':'尚未準備'}｜${coop?(source.characterSelected?'已選角色':'未選角色'):(source.deckSubmitted?'牌組已提交':'尚未提交')}${this.session.seat===i?'｜你':''}`
        :'空位';
    }
    const stage=this.room?.phase||'LOBBY',me=this.room?.seats?.[this.session.seat];
    $('pvpPrepareDeck').hidden=coop;
    $('pvpPrepareDeck').disabled=stage!=='LOBBY'||coop;
    const coopSelect=$('coopCharacter');
    if(coopSelect){
      $('coopCharacterRow').hidden=!coop;
      // The requested mode is enough to show the picker, not to enable it.
      // WebSocket OPEN can arrive before the first authenticated room snapshot.
      coopSelect.disabled=scenario?.mode!=='PVE_COOP'||stage!=='LOBBY'||!this.isConnected()||this.coopSelectionPending===true;
      if(!this.coopSelectionPending)coopSelect.value=this.ownCoopCharacter||'';
    }
    $('pvpResumeBattle').hidden=!this.readyToBattle;
    $('readyToggle').disabled=stage!=='LOBBY'||!this.isConnected()||!(coop?me?.characterSelected:me?.deckSubmitted)||this.coopSelectionPending===true;
    $('readyToggle').textContent=me?.ready?'取消準備':'我已準備';
    $('pvpDeckSummary').textContent=coop?(this.ownCoopCharacter?`已選：${CardDatabase.get(this.ownCoopCharacter)?.name||''}`:'請選一張出擊角色卡。'):me?.deckSubmitted?'已提交：伺服器確認合法的 20 張牌組'
      :'請先使用原本卡牌整備流程選定出擊牌組（20 張）。';
    $('bothReady').textContent=stage==='MATCH_ENDED'?this.matchOutcomeLabel()||'戰鬥結束':
      stage==='LOBBY'?(scenario?.partner==='AI'?'請選角色並準備，AI 隊友將一同出擊。':coop?'等待隊員選角及準備':'等待雙方提交牌組及準備'):
      stage==='OPENING_HAND'?'雙方確認起手牌中':
      '已進入伺服器權威對局；返回戰場可繼續操作。';
    if(stage!=='LOBBY'){
      $('pvpPrepareDeck').disabled=true;
    }
  }
  syncNativeCards(){
    const view=this.match?.view;
    if(view?.coop){
      if(this.battleVisible){
        document.body.dataset.pvpPhase='TACTICAL_PHASE';
        // The deployment hand is optional; closing it does not end the tactical seat.
        const turnKey=view.activeSeat===this.session.seat&&view.phase==='PLAYER_TACTICAL_PHASE'&&
          view.own?.hand?.length?`${this.session.code}:${view.round}`:null;
        if(this.coopGeneratedHand!==turnKey)this.coopGeneratedHand=null;
        const open=!!turnKey&&this.coopGeneratedHand===turnKey;
        const inactive=()=>false;
        this.cardUI.setRemoteCards({phase:open?'CARD_PHASE':'TACTICAL_PHASE',matchId:this.session.code,seat:this.session.seat,
          coopDeploy:true,hand:open?view.own.hand:[],deckCount:0,opponentHandCount:0,hideHand:!open,
          canAct:open&&this.isConnected()&&!this.commandInFlight,crystals:open?view.own.crystals:null,
          playableCardIds:(view.deployableTiles?.length||Object.values(view.deployableTilesByCard||{}).some(tiles=>tiles.length))?view.own?.playableCardIds:[],
          onDecision:inactive,onPlayCard:id=>this.tacticalUI?.chooseCard(id)||false,
          onEndCard:()=>{this.coopGeneratedHand=null;this.tacticalUI?.cancelCardTarget();this.syncNativeCards();return false;},
          onCancel:()=>this.tacticalUI?.cancelCardTarget()});
      }else this.cardUI.clearRemoteCards();
      return;
    }
    const opening=view?.phase==='OPENING_HAND';
    const cardPhase=['PLAYER_CARD_PHASE','ENEMY_CARD_PHASE'].includes(view?.phase);
    const tacticalPhase=['PLAYER_TACTICAL_PHASE','ENEMY_TACTICAL_PHASE','PVP_REACTION_PENDING'].includes(view?.phase);
    // The original CardHandUI stays mounted through tactical and reaction phases.
    // The authority's private hand must never be replaced by the offline hand.
    if(!this.battleVisible||(!opening&&!cardPhase&&!tacticalPhase)){
      this.cardUI.clearRemoteCards();
      delete document.body.dataset.pvpPhase;
      return;
    }
    document.body.dataset.pvpPhase=opening?'OPENING_HAND':cardPhase?'CARD_PHASE':'TACTICAL_PHASE';
    this.cardUI.setRemoteCards({
      phase:opening?'OPENING_HAND':cardPhase?'CARD_PHASE':'TACTICAL_PHASE',
      matchId:this.session.code,seat:this.session.seat,
      hand:view.own?.hand||[],deckCount:view.own?.deckCount,
      opponentHandCount:view.opponent?.handCount,
      crystals:cardPhase?view.own?.crystals??null:null,
      playableCardIds:view.own?.playableCardIds??null,graveyardCardIds:view.own?.graveyardCardIds||[],
      canAct:(opening||cardPhase)&&view.activeSeat===this.session.seat&&
        (!opening||view.own?.openingDecisionAvailable===true)&&
        this.isConnected()&&!this.commandInFlight,
      onDecision:action=>this.sendCommand(action),
      onPlayCard:(cardId,graveyardCardId)=>this.tacticalUI?.chooseCard(cardId,graveyardCardId)||false,
      onEndCard:()=>this.sendCommand({type:'END_CARD_PHASE'}),
      onCancel:()=>this.tacticalUI?.cancelCardTarget()
    });
    if(opening)$('turnStatus').textContent=pvpDisplayText('PVP｜起手牌確認');
  }
  clearCoopPartyRoster(){
    this.coopPartyRoster?.remove();
    this.coopPartyRoster=null;
    this.coopPartyRows?.clear();
  }
  syncCoopPartyRoster(snapshot=this.tacticalUI?.serverSnapshot){
    const view=this.match?.view;
    if(!this.battleVisible||view?.coop!==true||view.seat!==this.session?.seat){
      this.clearCoopPartyRoster();return;
    }
    const host=$('battleScreen');
    if(!host)return;
    // Only already authorized PLAYER heroes with the canonical co-op seat
    // identity belong here. Allied summons, neutral bosses, enemies and the
    // seat-private skill/loadout payload never enter this presentation.
    const party=(view.units||[]).flatMap(unit=>{
      const id=unit?.team==='P'&&COOP_PARTY_ID.exec(unit.id);
      return id?[{unit,seat:Number(id[1])}]:[];
    }).sort((a,b)=>a.seat-b.seat);
    if(!party.length){this.clearCoopPartyRoster();return;}
    if(!this.coopPartyRoster){
      this.coopPartyRoster=document.createElement('ul');
      this.coopPartyRoster.className='coop-party-roster';
      this.coopPartyRoster.setAttribute('aria-label','合作隊伍血量與行動順序');
      host.appendChild(this.coopPartyRoster);
    }
    const rows=this.coopPartyRows;
    const kept=new Set(party.map(({unit})=>unit.id));
    for(const [id,row] of rows)if(!kept.has(id)){row.node.remove();rows.delete(id);}
    const art=globalThis.VisualDatabase;
    // The scene snapshot adds max HP/name to the same authenticated units.
    // Defeated units are removed from the scene, so retain their last observed
    // max HP, never invent an unknown cap after joining an ongoing battle.
    const presentUnits=new Map((snapshot?.units||[]).filter(u=>u.team==='PLAYER').map(u=>[u.id,u]));
    // In ordinary cooperative tactics the authority advances through living
    // seats in order. A reaction's activeSeat is instead its defender; do
    // not mistake it (or a neutral phase) for the team's position in line.
    const activeOrder=view.phase==='PLAYER_TACTICAL_PHASE'&&Number.isInteger(view.activeSeat);
    const activePosition=activeOrder?party.findIndex(({seat})=>seat===view.activeSeat):-1;
    const remainingPositions=new Map();
    if(activePosition>=0){
      let away=0;
      for(const {unit,seat} of party.slice(activePosition+1))
        if(unit.alive!==false)remainingPositions.set(seat,++away);
    }
    for(const {unit,seat} of party){
      let row=rows.get(unit.id);
      if(!row){
        const node=document.createElement('li'),ring=document.createElement('span'),portrait=document.createElement('span'),
          image=document.createElement('img'),letter=document.createElement('span'),numbers=document.createElement('span'),
          swipe=document.createElement('span'),number=document.createElement('b'),marker=document.createElement('span');
        ring.className='coop-party-hp-ring';
        ring.setAttribute('aria-hidden','true');
        portrait.className='coop-party-portrait';
        image.alt='';image.decoding='async';image.hidden=true;
        image.addEventListener('error',()=>{image.hidden=true;});
        image.addEventListener('load',()=>{globalThis.VisualDatabase?.applyHudPortraitCrop?.(image,row.portraitCharacterId);image.hidden=false;});
        swipe.className='coop-party-swipe';
        portrait.append(letter,image,swipe);
        number.className='coop-party-order';
        number.textContent=String(seat+1);
        marker.className='coop-party-state';
        ring.append(portrait,number,marker);
        numbers.className='coop-party-hp';
        node.append(ring,numbers);
        const later=[...rows.values()].filter(candidate=>candidate.seat>seat).sort((a,b)=>a.seat-b.seat)[0];
        this.coopPartyRoster.insertBefore(node,later?.node||null);
        row={node,image,letter,numbers,ring,number,marker,seat,maxHp:null,portraitPath:null};
        rows.set(unit.id,row);
      }
      const present=presentUnits.get(unit.id);
      if(Number.isFinite(present?.maxHp)&&present.maxHp>0)row.maxHp=present.maxHp;
      const name=present?.name||globalThis.CharacterDatabase?.get?.(unit.characterId)?.name||`隊員 ${seat+1}`;
      const characterId=unit.characterId||present?.characterId;
      const path=art?.characterHudPortrait?.(characterId)||null;
      if(path!==row.portraitPath||characterId!==row.portraitCharacterId){
        row.portraitPath=path;row.portraitCharacterId=characterId;row.image.hidden=true;
        if(path)row.image.src=new URL(path,document.baseURI).href;
        else row.image.removeAttribute('src');
      }
      const fallen=unit.alive===false,self=seat===view.seat;
      const active=!fallen&&activePosition>=0&&view.activeSeat===seat;
      const reacting=!fallen&&view.phase==='PVP_REACTION_PENDING'&&view.activeSeat===seat;
      const orderState=fallen?'fallen':active?'active':reacting?'reaction':activePosition<0?'paused':
        seat<view.activeSeat?'completed':'waiting';
      // The discrete swipe visual encodes ordered steps, not seconds.
      const swipeAngle=orderState==='waiting'?Math.min(3,remainingPositions.get(seat)??1)*90:0;
      const hp=fallen?0:Number.isFinite(unit.hp)?Math.max(0,unit.hp):null;
      const displayHp=hp==null?'—':String(Math.round(hp));
      const displayMax=row.maxHp==null?'—':String(Math.round(row.maxHp));
      const healthAngle=(row.maxHp!=null&&hp!=null?Math.min(1,hp/row.maxHp):0)*360;
      const label=`${name}${self?'（你）':''}`;
      const status={fallen:'倒下',active:'行動中',reaction:'受擊應對',paused:'行動順序暫停',
        completed:'已完成行動',waiting:'等待行動'}[orderState];
      const numbers=`${displayHp}/${displayMax}`;
      // A local selection can request the same revision. No DOM or image
      // recreation and no timer: the next authoritative turn moves the swipe.
      const key=JSON.stringify([label,numbers,status,hp,row.maxHp,orderState,swipeAngle]);
      if(row.key===key)continue;
      row.key=key;
      row.letter.textContent=name.slice(0,1);
      row.numbers.textContent=numbers;
      row.node.setAttribute('aria-label',`${label}｜血量 ${numbers}｜隊伍順序 ${seat+1}・${status}`);
      row.node.dataset.self=String(self);row.node.dataset.active=String(active);
      row.node.dataset.fallen=String(fallen);row.node.dataset.orderState=orderState;
      row.ring.style.setProperty('--coop-health-angle',`${healthAngle}deg`);
      row.ring.style.setProperty('--coop-order-swipe',`${swipeAngle}deg`);
      row.marker.textContent={completed:'✓',reaction:'應',fallen:'倒'}[orderState]||'';
      row.marker.hidden=!row.marker.textContent;
    }
  }
  // Same original Core presenter, updated from the lightweight authority view.
  // It must not depend on completion of an unrelated Babylon rendering cycle.
  syncMatchCoreHud(){
    if(!this.battleVisible||!this.match?.view?.battlefield?.cores)return;
    const view=this.match.view,battlefield=view.battlefield;
    const stage={mode:'VERSUS',ruleset:'CORE_CAPTURE',competitiveObjective:battlefield?.meta?.competitiveObjective,name:battlefield?.meta?.competitiveObjective?battlefield.meta.label:null,
      deploymentPoints:battlefield.deploymentPoints||[],
      generatedBattlefield:{size:battlefield.meta?.size,seed:battlefield.meta?.seed}};
    presentBattleOverview({snapshot:{units:this.tacticalUI?.serverSnapshot?.units||[],
      map:battlefield.map,presentation:{deploymentPoints:stage.deploymentPoints}},
      cores:battlefield.cores,stage,phase:view.phase,seat:view.coop?0:this.session?.seat,online:true});
  }
  createTacticalUI(){
    if(this.tacticalUI)return this.tacticalUI;
    const seat=this.session.seat;
    this.tacticalUI=new PvpTacticalUI({
      onRendered:snapshot=>this.presentServerBattle(snapshot),
      renderOfficialEngagement:(model,onAction)=>
        this.battleUI?.renderEngagementModel?.(model,onAction),
      root:$('skillBar'),canvas:$('battleCanvas'),seat,
      onInspect:id=>this.battleUI?.openStatus(id),
      onOpenGeneratedCards:()=>{
        const v=this.match?.view;
        if(!v?.coop||!v?.own?.hand?.length||v.activeSeat!==seat||v.phase!=='PLAYER_TACTICAL_PHASE')return;
        this.coopGeneratedHand=`${this.session.code}:${v.round}`;this.syncNativeCards();
      },
      onSelection:(unit,options)=>this.unitControlUI?.renderOnline(unit,options),
      sendCommand:action=>this.sendCommand(action),
      isConnected:()=>this.isConnected(),
       onRenderFailure:(packet,error)=>this.handleRenderFailure(packet,error),
      ensureBabylon:async()=>{
        if(typeof globalThis.BABYLON?.Engine!=='function')throw Error('BABYLON_RUNTIME_NOT_LOADED');
      },
      createBridge:async(options)=>new PvpBattleRenderBridge({
        ...options,ownsRenderer:false,
        createRenderer:(canvas,snapshot)=>this.createSharedRenderer(canvas,snapshot)
      })
    });
    this.tacticalUI.setPresented(this.battleVisible);
    return this.tacticalUI;
  }
  displayMatch(data){
    if(!this.session||data?.view?.seat!==this.session.seat)return;
    if(this.match&&data.revision<this.match.revision)return;
    this.match=data;
    // The original ItemInventoryEngine reconciles canonical consumptions once
    // per room/seat, including WebSocket reconnect and repeated revisions.
    if(data.view?.own?.itemConsumptions)
      ItemInventoryEngine.reconcileMatchConsumption(this.session.code,this.session.seat,
        data.view.own.itemConsumptions);
    if(data.view?.coop&&data.view.matchOutcome?.result==='VICTORY'&&data.view.expeditionClearReward)
      ItemInventoryEngine.reconcileExpeditionClear(this.session.code,this.session.seat,data.view.expeditionClearReward);
    this.commandInFlight=false;
    const view=data.view;
    if(view.phase==='OPENING_HAND'){
      this.readyToBattle=true;
      this.refreshRoom();
      if(!this.battleVisible&&!this.suspendedBattle)this.enterBattle();
      else this.syncNativeCards();
      return;
    }
    if(GAME_PHASES.has(view.phase)){
      if(data.tacticalEnabled!==true){
        this.syncNativeCards();
        this.status('Cloudflare Worker 未開啟戰棋權威連線，請核對已部署的 Worker 版本。',true);
        return;
      }
      this.readyToBattle=true;
      this.createTacticalUI().receiveMatch(data);
      this.syncNativeCards();
      this.syncMatchCoreHud();
      this.syncCoopPartyRoster();
      this.syncSurrenderControl();
      if(view.phase==='MATCH_ENDED'&&this.battleVisible&&$('turnStatus'))
        $('turnStatus').textContent=this.matchOutcomeLabel()||pvpDisplayText('戰鬥結束');
      if(view.phase==='BATTLEFIELD_READY'&&this.session.seat===0)
        this.sendCommand({type:'BEGIN_BATTLE'});
      if(!this.battleVisible&&!this.suspendedBattle)this.enterBattle();
    }else{
      this.syncNativeCards();
      this.refreshRoom();
      this.openLobby();
    }
  }
  enterBattle(){
    if(!this.session||!this.readyToBattle)return;
    this.suspendedBattle=false;
    this.battleVisible=true;
    document.body.dataset.battleMode='PVP';
    this.syncNativeCards();
    this.shell.show('battleScreen');
    this.refreshChat();
    this.syncSurrenderControl();
    this.syncMatchCoreHud();
    this.syncCoopPartyRoster();
    this.tacticalUI?.setPresented(true);
    if(this.pendingRender){
      const latest=this.pendingRender;this.pendingRender=null;
      void this.tacticalUI?.receiveRender(latest);
    }
  }
  presentServerBattle(snapshot){
    this.syncCoopPartyRoster(snapshot);
    // HUD is the SAME presenter used by the single-player BattleUI. Server
    // presentation is read-only; this never derives or changes battle rules.
    const battlefield=this.match?.view?.battlefield;
    const cores=battlefield?.cores||snapshot?.cores||[];
    const stage={mode:'VERSUS',ruleset:'CORE_CAPTURE',competitiveObjective:battlefield?.meta?.competitiveObjective,name:battlefield?.meta?.competitiveObjective?battlefield.meta.label:null,
      deploymentPoints:battlefield?.deploymentPoints||snapshot?.presentation?.deploymentPoints||[],
      generatedBattlefield:{size:battlefield?.meta?.size,seed:battlefield?.meta?.seed}};
    if(this.battleUI)this.battleUI.presentOnline(snapshot,{cores,stage,
      phase:this.match?.view?.phase,seat:this.match?.view?.coop?0:this.session?.seat,
      battleLog:this.match?.view?.battleLog||[]});
    else{
      presentBattleOverview({snapshot,cores,stage,
        phase:this.match?.view?.phase,seat:this.match?.view?.coop?0:this.session?.seat,online:true});
      presentBattleWeather(snapshot);
    }
    const phase=this.match?.view?.phase||'',seat=this.session?.seat;
    const mine=this.match?.view?.activeSeat===seat;
    const phaseLabel=phase==='MATCH_ENDED'?this.matchOutcomeLabel()||'戰鬥結束':
      phase==='PVP_REACTION_PENDING'?(this.match?.view?.coop?(mine?'你的受擊應對':'等待隊友應對'):'交戰應對'):
      phase==='BATTLEFIELD_READY'?'準備進入戰場':
      phase.includes('CARD_PHASE')?`${mine?'我方':'敵方'}卡牌階段`:
      phase.includes('TACTICAL_PHASE')?`${this.match?.view?.coop?(mine?'你的':this.match?.view?.coopAiActive?'AI 隊友的':'隊友的'):(mine?'我方':'敵方')}戰棋階段`:'對戰中';
    const chapter=this.match?.view?.expedition?.title;
    $('turnStatus').textContent=`Round ${snapshot.round}｜${chapter?`${chapter}｜`:''}${pvpDisplayText(phaseLabel)}`;
  }
  tilePicked(x,y,options){
    if(this.battleVisible)return this.tacticalUI?.tilePicked({seat:this.session?.seat,x,y,aimOnly:options?.aimOnly===true,friendlyUnitId:options?.friendlyUnitId});
  }
  matchOutcomeLabel(){
    const outcome=this.match?.view?.matchOutcome;
    if(!outcome)return null;
    const title={VICTORY:'勝利',DEFEAT:'戰敗',DRAW:'平手'}[outcome.result];
    const reason=outcome.reason==='SURRENDER'?'投降':
      outcome.reason==='BOSS_DEFEATED'?'遠古紅龍已被擊殺':
      outcome.reason==='PARTY_DEFEATED'?'隊伍全滅':
      outcome.reason==='BATTLE_EXHAUSTED'?'可作戰兵力與增援耗盡':'核心被摧毀';
    const loot=this.match?.view?.expeditionClearReward;
    const earned=loot&&outcome.result==='VICTORY'?`｜${pvpDisplayText('龍晶')} +${loot.amount}`:'';
    return title?`${pvpDisplayText('戰鬥結束')}｜${pvpDisplayText(title)}（${pvpDisplayText(reason)}）${earned}`:null;
  }
  syncSurrenderControl(){
    const button=$('pvpSurrender');
    if(button)button.hidden=!this.battleVisible||this.match?.view?.canSurrender!==true;
  }
  requestSurrender(){
    if(!this.battleVisible||this.match?.view?.canSurrender!==true||!this.isConnected()||this.commandInFlight)
      return false;
    if(!globalThis.confirm(pvpDisplayText('確定要投降？對手將獲勝，這場對戰會立即結束。')))return false;
    return this.sendCommand({type:'SURRENDER'});
  }
  sendCommand(action){
    if(!this.session||!this.match||this.commandInFlight||!this.isConnected())return false;
    const allowed=action?.type==='SURRENDER'?this.match.view?.canSurrender===true:
      this.match.view?.activeSeat===this.session.seat ||
      (action?.type==='BEGIN_BATTLE'&&this.session.seat===0&&this.match.view?.phase==='BATTLEFIELD_READY');
    if(!allowed)return false;
    const commandId=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
    this.commandInFlight=true;
    // Prevent repeated online mulligans until a newer server state/ACK arrives.
    if(this.match.view?.phase==='OPENING_HAND')this.syncNativeCards();
    this.lastCommand={type:'MATCH_COMMAND',envelope:{
      protocol:this.match.protocol,baseRevision:this.match.revision,commandId,action
    }};
    try{this.socket.send(JSON.stringify(this.lastCommand));return true;}
    catch(error){this.commandInFlight=false;this.syncNativeCards();this.status(pvpDisplayText("提交操作失敗：{0}",error.message),true);return false;}
  }
  // Rendering failure is not a successful network delta commit. A frame can
  // be decoded but rejected by Babylon's existing subsystem commit audit.
  // Request the SAME authoritative frame again; never synthesize tiles/units.
  // Bounded per-revision retry prevents a permanently invalid WebGL frame from
  // creating an unbounded WebSocket resynchronization loop.
  handleRenderFailure(packet,error){
    if(!this.battleVisible||!this.session||packet?.seat!==this.session.seat)return false;
    const revision=Number(packet.revision);
    if(!Number.isSafeInteger(revision))return false;
    const reason=String(error?.message||error||'RENDER_FAILED');
    const count=this.renderFailureRevisions.get(revision)||0;
    if(count>=2){
      this.status(pvpDisplayText("PVP 3D 畫面未完成（版本 {0}）：{1}",revision,reason),true);
      return false;
    }
    this.renderFailureRevisions.set(revision,count+1);
    if(this.renderFailureRevisions.size>12)
      this.renderFailureRevisions.delete(this.renderFailureRevisions.keys().next().value);
    this.renderBaseline=null;
    this.renderResyncPending=false;
    return this.requestFullRender();
  }
  requestFullRender(){
    if(this.renderResyncPending||!this.isConnected()||!this.session)return false;
    this.renderResyncPending=true;
    try {this.socket.send(JSON.stringify({type:'REQUEST_RENDER_SNAPSHOT'}));return true;}
    catch {this.renderResyncPending=false;return false;}
  }
  async connect(){
    if(!this.session)return;
    this.closeSocket();
    const generation=this.generation;
    const session=this.session;
    this.status('正在取得一次性連線票證…');
    try{
      const response=await this.api(`/v1/rooms/${session.code}/ticket`,{token:session.token});
      if(generation!==this.generation||this.session!==session)return;
      const socket=new WebSocket(`${apiOrigin().replace(/^https:/,'wss:')}/v1/rooms/${session.code}/socket?ticket=${response.ticket}`);
      this.socket=socket;
      this.renderBaseline=null;
      this.renderResyncPending=false;
      this.pendingRender=null;
      socket.onopen=()=>{
        if(socket!==this.socket)return;
        this.reconnects=0;
        this.status('已連上房間。');
        this.refreshRoom();this.tacticalUI?.update();this.syncNativeCards();
        if(this.match?.view?.phase==='BATTLEFIELD_READY'&&session.seat===0)
          this.sendCommand({type:'BEGIN_BATTLE'});
      };
      socket.onmessage=event=>{
        if(socket!==this.socket)return;
        let packet;
        try{packet=JSON.parse(event.data);}catch{return;}
        if(!packet||typeof packet!=='object')return;
        if(packet.type==='ROOM_STATE'||packet.type==='WELCOME'){
          if(packet.room?.code===session.code){
            if(packet.type==='WELCOME'&&packet.seat===session.seat){
              this.ownCoopCharacter=packet.ownCharacterCardId??null;
              this.chatAvailable=packet.chatVersion===PVP_ROOM_CHAT_VERSION;
              this.chatStickersAvailable=this.chatAvailable&&packet.roomStickers===true;
              this.coopAiChatOrders=packet.coopAiChatOrders===true;
              this.chatErrorSharingAvailable=this.chatAvailable&&packet.roomErrorSharing===true;
              if(this.shareRoomErrors)this.syncRoomErrorSharing();
            }
            this.room=packet.room;this.refreshRoom();
          }
        }
        if(packet.type==='ROOM_CHAT'||packet.type==='ROOM_CHAT_ERROR'){this.receiveChat(packet);return;}
        if(packet.type==='ROOM_COMMAND_ERROR_REPORT'){this.receiveSharedRoomError(packet);return;}
        if(packet.type==='MATCH_STATE')this.displayMatch(packet.match);
        if(packet.type==='PVP_RENDER_SNAPSHOT'||packet.type==='PVP_RENDER_DELTA'){
          // Decode against the authenticated seat stream, never local game rules.
          // A lost delta is repaired by an explicit server FULL, not guessed.
          try {
            const full=applyRenderUpdate(this.renderBaseline,packet);
            if(full.matchId!==this.session.code||full.seat!==this.session.seat)
              throw Error('PVP_RENDER_SESSION_MISMATCH');
            this.renderBaseline=full;
            this.renderResyncPending=false;
            if(this.battleVisible)void this.tacticalUI?.receiveRender(full);
            else if(!this.pendingRender||full.revision>=this.pendingRender.revision)
              this.pendingRender=full;
          } catch {
            this.requestFullRender();
          }
        }
        if(packet.type==='PVP_RENDER_ERROR'){
          this.renderError=packet.error;
          this.status(pvpDisplayText("權威 3D 畫面產生失敗：{0}",packet.error),true);
        }
        if(packet.type==='MATCH_ACK'){
          const pending=this.lastCommand?.envelope;
          if(pending && packet.commandId!==pending.commandId)return;
          // Server committed the requested card, not merely received a socket
          // frame. Only NOW may the shared hand and battlefield exit aiming.
          if(pending?.commandId===packet.commandId &&
              ['DEPLOY_CARD','PLAY_TARGET_CARD'].includes(pending.action?.type)){
            this.tacticalUI?.cancelCardTarget();
            this.cardUI?.acceptRemoteCardTarget?.();
          }
          this.commandInFlight=false;
          this.lastCommand=null;
          this.syncNativeCards();
        }
        if(packet.type==='ERROR'){
          const pending=this.lastCommand?.envelope;
          const commandError=packet.matchCommand===true||(!this.chatErrorSharingAvailable&&!!pending);
          if(commandError&&packet.commandId&&pending&&packet.commandId!==pending.commandId)return;
          // A declined deployment does NOT consume the card or end targeting.
          if(commandError){
            this.reportCommandError(packet,pending);
            this.commandInFlight=false;
            this.lastCommand=null;
            this.syncNativeCards();
          }
          this.status(pvpDisplayText("伺服器拒絕操作：{0}",roomCommandErrorCode(packet.error)),true);
          this.tacticalUI?.update();
        }
      };
      socket.onerror=()=>this.status('WebSocket 連線異常。',true);
      socket.onclose=event=>{
        if(socket!==this.socket||!this.session)return;
        this.socket=null;
        this.chatAvailable=false;this.chatStickersAvailable=false;this.chatErrorSharingAvailable=false;this.clearChatPending();
        this.refreshRoom();
        this.tacticalUI?.update();this.syncNativeCards();
        if(event.code===4002){this.status('房間已過期，請重新建立。',true);return;}
        if(event.code===4001){this.status('同席位已由其他裝置連線。',true);return;}
        if(this.reconnects>=5){this.status('自動重連失敗，請使用「重新連線」。',true);return;}
        this.reconnects++;
        this.status(pvpDisplayText("連線中斷，重試中（{0}/5）…",this.reconnects),true);
        this.reconnectTimer=setTimeout(()=>void this.connect(),Math.min(15000,1000*2**this.reconnects));
      };
    }catch(error){this.status(pvpDisplayText("連線失敗：{0}",error.message),true);}
  }
}
