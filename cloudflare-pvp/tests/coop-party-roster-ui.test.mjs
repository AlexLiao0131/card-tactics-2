import test from 'node:test';
import assert from 'node:assert/strict';
import {PvpLobbyController} from '../../js/pvp-lobby.js';

function el(){
  return {attributes:{},children:[],style:{setProperty(k,v){this[k]=v;}},dataset:{},hidden:false,
    setAttribute(k,v){this.attributes[k]=v;},
    removeAttribute(k){delete this.attributes[k];},
    addEventListener(k,cb){(this.events??={})[k]=cb;},
    append(...nodes){for(const node of nodes)this.appendChild(node);},
    appendChild(node){this.insertBefore(node,null);},
    insertBefore(node,before){node.parent=this;this.children.splice(before?this.children.indexOf(before):this.children.length,0,node);},
    remove(){this.parent?.children.splice(this.parent.children.indexOf(this),1);this.parent=null;},
    set src(value){this.attributes.src=value;this.srcWrites=(this.srcWrites||0)+1;}
  };
}

test('the co-op party rail shows only sanctioned heroes in stable seat order and keeps official portraits across live HP updates',()=>{
  const battle=el(),imageLookups=[];
  const before=Object.fromEntries(['document','VisualDatabase','CharacterDatabase'].map(k=>[k,globalThis[k]]));
  globalThis.document={createElement:el,getElementById:id=>id==='battleScreen'?battle:null,baseURI:'https://example.test/game/index.html'};
  globalThis.VisualDatabase={characterHudPortrait(id){imageLookups.push(id);return id==='livia'?'assets/livia.png':null;}};
  globalThis.CharacterDatabase={get:id=>({name:id==='livia'?'莉維亞':'隊友'})};
  try{
    const lobby=Object.assign(Object.create(PvpLobbyController.prototype),{session:{seat:2},battleVisible:true,coopPartyRows:new Map()});
    const units=[
      {id:'party_2',team:'P',characterId:'livia',hp:200,alive:true},
      {id:'summon45',team:'P',characterId:'demon',hp:20,alive:true},
      {id:'party_1',team:'E',characterId:'enemy',hp:999,alive:true},
      {id:'party_0',team:'P',characterId:'colin',hp:330,alive:true},
      {id:'party_3',team:'N',characterId:'boss',hp:1000,alive:true}
    ];
    lobby.match={view:{units,seat:2,activeSeat:2,coop:true,phase:'PLAYER_TACTICAL_PHASE'}};
    const snapshot={units:[
      {id:'party_2',team:'PLAYER',maxHp:240,name:'莉維亞'},
      {id:'party_0',team:'PLAYER',maxHp:330,name:'寇林'},
      {id:'party_1',team:'ENEMY',maxHp:999,name:'不應顯示'}
    ]};
    lobby.syncCoopPartyRoster(snapshot);
    assert.deepEqual([...lobby.coopPartyRows.keys()],['party_0','party_2']);
    assert.deepEqual(imageLookups,['colin','livia']);
    const own=lobby.coopPartyRows.get('party_2');
    const ally=lobby.coopPartyRows.get('party_0');
    assert.equal(own.node.attributes['aria-label'],'莉維亞（你）｜血量 200/240｜隊伍順序 3・行動中');
    assert.equal(own.node.dataset.orderState,'active');
    assert.equal(ally.node.dataset.orderState,'completed');
    assert.equal(ally.marker.textContent,'✓');
    assert.equal(own.number.textContent,'3');
    assert.equal(own.ring.style['--coop-health-angle'],'300deg');
    assert.equal(own.numbers.textContent,'200/240');
    assert.equal(own.image.attributes.src,'https://example.test/game/assets/livia.png');
    assert.equal(own.image.srcWrites,1);
    own.image.events.load();
    assert.equal(own.image.hidden,false);
    assert.equal(ally.image.hidden,true);
    lobby.match.view.activeSeat=0;
    lobby.syncCoopPartyRoster(snapshot);
    assert.equal(own.node.dataset.orderState,'waiting');
    assert.equal(own.ring.style['--coop-order-swipe'],'90deg','skips non-party seats in the wait swipe');
    assert.equal(ally.node.dataset.orderState,'active');
    lobby.match.view.activeSeat=2;
    lobby.match.view.phase='PVP_REACTION_PENDING';
    lobby.syncCoopPartyRoster(snapshot);
    assert.equal(own.node.dataset.orderState,'reaction');
    assert.equal(own.node.dataset.active,'false');
    assert.equal(own.marker.textContent,'應');
    assert.equal(ally.node.dataset.orderState,'paused','does not treat the defender as ordinary turn progress');
    units[0].hp=48;
    lobby.match.view.phase='ENEMY_TACTICAL_PHASE';
    lobby.syncCoopPartyRoster(snapshot);
    assert.equal(own.numbers.textContent,'48/240');
    assert.equal(own.ring.style['--coop-health-angle'],'72deg');
    assert.equal(own.node.dataset.orderState,'paused');
    assert.equal(own.ring.style['--coop-order-swipe'],'0deg');
    assert.equal(own.node.dataset.active,'false');
    assert.equal(own.image.srcWrites,1);
    units[0].hp=0;units[0].alive=false;
    lobby.syncCoopPartyRoster({units:[snapshot.units[1]]});
    assert.equal(own.numbers.textContent,'0/240');
    assert.equal(own.ring.style['--coop-health-angle'],'0deg');
    assert.equal(own.node.dataset.orderState,'fallen');
    assert.equal(own.marker.textContent,'倒');
    assert.equal(own.node.dataset.fallen,'true');
    lobby.battleVisible=false;
    lobby.syncCoopPartyRoster(snapshot);
    assert.equal(battle.children.length,0);
    assert.equal(lobby.coopPartyRows.size,0);
    lobby.battleVisible=true;
    lobby.match.view.coop=false;
    lobby.syncCoopPartyRoster(snapshot);
    assert.equal(battle.children.length,0);
    lobby.match.view.coop=true;
    lobby.match.view.seat=1;
    lobby.syncCoopPartyRoster(snapshot);
    assert.equal(battle.children.length,0);
    lobby.match.view.seat=2;
    lobby.syncCoopPartyRoster({units:[snapshot.units[1]]});
    assert.equal(lobby.coopPartyRows.get('party_2').numbers.textContent,'0/—');
    assert.equal(lobby.coopPartyRows.get('party_2').ring.style['--coop-health-angle'],'0deg');
  }finally{
    Object.assign(globalThis,before);
  }
});
