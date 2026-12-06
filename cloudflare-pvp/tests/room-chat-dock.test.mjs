import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PvpLobbyController} from '../../js/pvp-lobby.js';

const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');

test('native online chat entry is in lower rail, separate from lobby exit and top battle navigation',async()=>{
  const [html,css,shell]=await Promise.all(['index.html','css/app.css','js/shell-ui.js'].map(read));
  const rail=html.match(/class="battle-right-rail"[^>]*>(.*?)<\/div>/s)?.[1];
  assert.match(rail,/id="endTurn"/);
  assert.doesNotMatch(rail,/id="pvpBattleChat"/,'there is only one dynamic dock');
  assert.match(shell,/const rail=\$\("endTurn"\)\?\.parentElement;[\s\S]*chat\.id="pvpBattleChat"[\s\S]*chat\.setAttribute\("aria-controls","pvpRoomChat"\)[\s\S]*rail\.append\(chat\)/);
  assert.doesNotMatch(rail,/id="battleBack"/);
  const lobby=html.match(/class="pvp-room-actions"[^>]*>(.*?)<\/div>/s)?.[1];
  assert.match(lobby,/id="pvpLobbyChat"[^>]*aria-controls="pvpRoomChat"/);
  assert.doesNotMatch(lobby,/id="exitRoom"/);
  assert.match(html,/class="pvp-room-exit"[^>]*><button id="exitRoom"/);
  assert.match(shell,/menu\.append\(settings,surrender,back\)/);
  assert.match(css,/#pvpBattleChat\s*\{[^}]*min-height:44px;min-width:44px/);
  assert.match(css,/#pvpBattleChat\[hidden\]\{display:none!important\}/);
  assert.match(html,/id="pvpBattleChatPreview" class="pvp-chat-preview" role="status" hidden/);
  assert.match(css,/\.pvp-chat-preview\{[^}]*-webkit-line-clamp:2;[^}]*pointer-events:none/);
  assert.match(css,/\.enemy-reaction-panel,\.engagement-overlay\):not\(:empty\).* #pvpBattleChat\{/);
});

test('one room chat dialog restores its own visible trigger and does not restore a departing screen',()=>{
  const before=globalThis.document, nodes=new Map(), events={};
  const el=id=>{
    if(!nodes.has(id))nodes.set(id,{
      hidden:false,isConnected:true,attrs:{},focused:0,
      setAttribute(key,value){this.attrs[key]=value;},
      getClientRects(){return [true];},
      focus(){this.focused++;},querySelectorAll(){return [];},
    });
    return nodes.get(id);
  };
  globalThis.document={getElementById:el};
  try{
    const dialog=Object.assign(el('pvpRoomChat'),{open:false,
      addEventListener(type,fn){events[type]=fn;},
      showModal(){this.open=true;},
      close(){this.open=false;events.close();}});
    const controller=new PvpLobbyController({shell:{},createSharedRenderer(){},
      cardUI:{setRemoteCards(){},clearRemoteCards(){}}});
    controller.refreshChat=()=>{};
    controller.showStickerTray=()=>{};
    controller.session={seat:0};
    controller.bindChat();
    const dock=el('pvpBattleChat'),lobby=el('pvpLobbyChat');
    controller.openChat(dock);
    assert.equal(dialog.open,true);
    assert.equal(dock.attrs['aria-expanded'],'true');
    el('pvpChatClose').onclick();
    assert.equal(dialog.open,false);
    assert.equal(dock.attrs['aria-expanded'],'false');
    assert.equal(dock.focused,1);
    assert.equal(lobby.focused,0);
    lobby.onclick();
    controller.closeChat({restoreFocus:false});
    assert.equal(lobby.attrs['aria-expanded'],'false');
    assert.equal(lobby.focused,0);
    controller.openChat(dock);
    dock.hidden=true;
    dialog.close();
    assert.equal(dock.focused,1);
  }finally{globalThis.document=before;}
});

for(const mode of ['PVP','PVPVE','PVE_COOP'])test(`${mode} preview fades independently of persistent unread; confirms on opening`,t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const before={document:globalThis.document,WebSocket:globalThis.WebSocket};
  const nodes=new Map(),el=id=>{
    if(!nodes.has(id))nodes.set(id,{dataset:{},attrs:{},children:[],textContent:'',hidden:true,
      setAttribute(k,v){this.attrs[k]=v;},querySelectorAll(){return [];},
      append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},get childElementCount(){return this.children.length;}});
    return nodes.get(id);
  };
  try{
    globalThis.WebSocket={OPEN:1};
    globalThis.document={getElementById:el,createElement:()=>el(Symbol()),createTextNode:String};
    const controller=new PvpLobbyController({shell:{},createSharedRenderer(){},
      cardUI:{setRemoteCards(){},clearRemoteCards(){}}});
    const badge={hidden:true},lobbyBadge={hidden:true},dock=el('pvpBattleChat'),lobby=el('pvpLobbyChat'),
      preview=el('pvpBattleChatPreview'),dialog={open:false,showModal(){this.open=true;}};
    dock.querySelector=()=>badge;lobby.querySelector=()=>lobbyBadge;
    Object.assign(controller,{session:{seat:0},chatDialog:dialog,chatAvailable:true,battleVisible:true,
      socket:{readyState:1},room:{scenario:{mode},seats:[{seat:0,online:true},{seat:1,online:true,name:'友軍'}]}});
    let id=0;
    const incoming=(seat,text)=>controller.receiveChat({type:'ROOM_CHAT',id:++id,seat,text});
    incoming(0,'自己的訊息');assert.equal(badge.hidden,true);assert.equal(preview.hidden,true);
    incoming(1,'第一則');assert.equal(badge.hidden,false);assert.equal(lobbyBadge.hidden,false);
    assert.equal(preview.hidden,false);
    assert.deepEqual(preview.children.map(child=>child.textContent??child),['友軍','：第一則']);
    t.mock.timers.tick(4400);
    incoming(1,'<b>最新</b>');assert.equal(preview.children[1],'：<b>最新</b>');
    t.mock.timers.tick(4400);
    assert.equal(preview.hidden,false,'Only the newest message controls the timer');
    t.mock.timers.tick(100);
    assert.equal(preview.hidden,true);assert.equal(badge.hidden,false);assert.equal(lobbyBadge.hidden,false);
    assert.match(dock.attrs['aria-label'],/有新訊息/);
    assert.match(lobby.attrs['aria-label'],/有新訊息/);
    controller.openChat(dock);assert.equal(badge.hidden,true);assert.equal(lobbyBadge.hidden,true);
    incoming(1,'開啟中收到');assert.equal(badge.hidden,true);assert.equal(preview.hidden,true);
    controller.battleVisible=false;dialog.open=false;dock.querySelector=()=>null;lobby.querySelector=()=>null;
    incoming(1,'快取相容檢查');
    assert.equal(preview.hidden,true,'Lobby never receives a battle preview');
    assert.equal(dock.textContent,'聊天・新');assert.match(lobby.textContent,/有新訊息/);
  }finally{Object.assign(globalThis,before);}
});
