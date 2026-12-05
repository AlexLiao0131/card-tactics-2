import test from 'node:test';
import assert from 'node:assert/strict';
import {PvpLobbyController} from '../../js/pvp-lobby.js';

function fixture(seat=1) {
  const nodes=new Map();
  const element=id=>{
    if(!nodes.has(id))nodes.set(id,{
      dataset:{},setAttribute(){},disabled:false,value:'',textContent:'',hidden:false,
      querySelectorAll:()=>[],
    });
    return nodes.get(id);
  };
  const prior={document:globalThis.document,WebSocket:globalThis.WebSocket};
  globalThis.document={getElementById:element};
  globalThis.WebSocket={OPEN:1};
  const sent=[],rows=[];
  const p=new PvpLobbyController({shell:{},
    createSharedRenderer() {},cardUI:{setRemoteCards() {},clearRemoteCards() {}}});
  Object.assign(p,{
    session:{code:'ABCDEFGH',seat},
    room:{scenario:{mode:'PVE_COOP'},phase:'PLAYER_TACTICAL_PHASE',
      seats:[{seat:0,name:'Captain',online:true},{seat:1,name:'Guest',online:true},{seat:2,ai:true,online:true}]},
    chatAvailable:true,coopAiChatOrders:true,battleVisible:true,
    chatDialog:{open:true},socket:{readyState:1,send:data=>sent.push(JSON.parse(data))},
    appendChatRow:(...args)=>rows.push(args),
    match:{view:{phase:'PLAYER_TACTICAL_PHASE',activeSeat:1-seat}},
  });
  return {p,element,sent,rows,restore:()=>{p.clearChatPending();Object.assign(globalThis,prior);}};
}

test('waiting co-op guest can draft through transient presence and reconnect without queuing a send',()=>{
  const {p,element,sent,restore}=fixture();
  try{
    const draft=element('pvpChatText'),send=element('pvpChatSend');
    p.refreshChat();
    assert.equal(draft.disabled,false);
    assert.equal(send.disabled,false,'teammate’s turn does not disable room chat');
    draft.value='等等跟我去北路';
    p.room.seats[0].online=false;
    p.refreshChat();
    assert.equal(draft.disabled,false,'offline peer cannot disable typing');
    assert.equal(send.disabled,true,'an AI cannot receive ordinary room chat');
    assert.equal(p.sendChat(draft.value,{draft:draft.value}),false);
    assert.deepEqual(sent,[]);
    assert.match(element('pvpChatStatus').textContent,/草稿已保留/);

    p.socket.readyState=3;
    p.chatAvailable=false;
    p.refreshChat();
    assert.equal(draft.disabled,false,'temporary local reconnect cannot disable typing');
    assert.equal(send.disabled,true);
    assert.equal(draft.value,'等等跟我去北路');
    p.socket.readyState=1;
    p.chatAvailable=true;
    p.room.seats[0].online=true;
    p.refreshChat();
    assert.equal(send.disabled,false,'delivery becomes available again');
    assert.deepEqual(sent,[],'no draft was silently sent on reconnection');
  }finally{restore();}
});

test('waiting co-op chat uses its existing confirmation path and preserves newer drafts',()=>{
  const {p,element,sent,rows,restore}=fixture();
  try{
    const draft=element('pvpChatText'),send=element('pvpChatSend');
    draft.value='可以往前了';
    p.commandInFlight=true; // A battle command is not a chat lock.
    assert.equal(p.sendChat(draft.value,{draft:draft.value}),true);
    assert.deepEqual(sent,[{type:'ROOM_CHAT',id:1,text:'可以往前了'}]);
    assert.equal(send.disabled,true,'duplicate room frame awaits acknowledgement');
    assert.equal(draft.disabled,false);
    draft.value='我還有藥水';
    p.receiveChat({type:'ROOM_CHAT',id:1,seat:1,text:'可以往前了'});
    assert.equal(send.disabled,false);
    assert.equal(draft.value,'我還有藥水');
    assert.equal(rows.length,1);
    assert.equal(p.commandInFlight,true);
    assert.equal(p.sendChat('/ai 守住'),false,'waiting guest is still forbidden to issue captain orders');
    assert.equal(sent.length,1);
  }finally{restore();}
});

test('stickers use negotiated room chat, not the AI command or text draft',()=>{
  const {p,element,sent,rows,restore}=fixture();
  try{
    const draft=element('pvpChatText');
    draft.value='我還有藥水';
    assert.equal(p.sendChat(null,{stickerId:'livia_lava'}),false,'old Worker has no sticker capability');
    p.chatStickersAvailable=true;
    assert.equal(p.sendChat(null,{stickerId:'https://invalid.example/file'}),false);
    p.room.seats[0].online=false;
    assert.equal(p.sendChat(null,{stickerId:'livia_lava'}),false,'AI is not a chat peer');
    p.room.seats[0].online=true;
    assert.equal(p.sendChat(null,{stickerId:'livia_lava'}),true);
    assert.deepEqual(sent,[{type:'ROOM_CHAT',id:1,stickerId:'livia_lava'}]);
    p.receiveChat({type:'ROOM_CHAT',id:1,seat:1,stickerId:'livia_lava',text:'又踩岩漿了…'});
    assert.equal(rows[0][2].stickerId,'livia_lava');
    assert.equal(draft.value,'我還有藥水');
    assert.equal(p.chatPending,null);
  }finally{restore();}
});
