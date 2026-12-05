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
