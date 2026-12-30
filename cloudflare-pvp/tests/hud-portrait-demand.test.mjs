import test from 'node:test';
import assert from 'node:assert/strict';
import {UnitHudOverlay} from '../../js/unit-hud-overlay.js';

test('HUD only requests art for the shown inspector and reuses the decoded portrait',()=>{
  const original=globalThis.document;
  globalThis.document={baseURI:'https://example.test/game/'};
  try{
    function entry(portraitPath){
      return {portraitPath,node:{},writes:[],image:{set src(url){cursor.writes.push(url);}}};
    }
    let cursor;
    const first=entry('assets/first.webp'),second=entry('assets/second.webp');
    const ui=Object.assign(Object.create(UnitHudOverlay.prototype),{
      nodes:new Map([['a',first],['b',second]]),inspectorUnitId:null,loadIcons(){},
    });
    ui.applyVisibility();
    assert.equal(first.node.hidden,true);
    assert.deepEqual(first.writes,[]);
    ui.inspectorUnitId='a';cursor=first;
    ui.applyVisibility();ui.applyVisibility();
    assert.equal(first.node.hidden,false);
    assert.deepEqual(first.writes,['https://example.test/game/assets/first.webp']);
    assert.deepEqual(second.writes,[]);
    ui.inspectorUnitId='b';cursor=second;ui.applyVisibility();
    assert.equal(first.node.hidden,true);
    assert.deepEqual(second.writes,['https://example.test/game/assets/second.webp']);
  }finally{globalThis.document=original;}
});

test('reopening permits one retry after a terminal portrait failure, never on a frame',()=>{
  const original=globalThis.document;
  globalThis.document={baseURI:'https://example.test/game/'};
  try{
    let writes=0;
    const unit={id:'target'};
    const hud={node:{style:{removeProperty(){}}},image:{removeAttribute(){},set src(value){writes++;}},
      portraitPath:'assets/same.webp',portraitAttempts:0};
    const ui=Object.assign(Object.create(UnitHudOverlay.prototype),{
      units:[unit],nodes:new Map([[unit.id,hud]]),updateContent(){},loadIcons(){},
      releaseInspectorHud(){this.inspectorUnitId=null;},
    });
    const host={appendChild(){}};
    ui.mountInInspector(unit.id,host);
    hud.portraitFailed=true;ui.applyVisibility();ui.applyVisibility();
    assert.equal(writes,1);
    ui.mountInInspector(unit.id,host);
    assert.equal(writes,1,'same open inspector is not a reopening');
    ui.releaseInspectorHud();
    ui.mountInInspector(unit.id,host);
    assert.equal(writes,2,'explicit close and reopen permits one retry');
    hud.portraitFailed=true;ui.applyVisibility();
    ui.mountInInspector(unit.id,host);
    ui.releaseInspectorHud();
    ui.mountInInspector(unit.id,host);
    assert.equal(writes,2);
  }finally{globalThis.document=original;}
});


test('one reusable HUD card notice confirms own instant card but rejects enemy trap or hidden cast',()=>{
 const original=globalThis.document,originalDb=globalThis.CardDatabase;
 const cards={steal_hand_card:{type:'SPELL',name:'Steal',effect:{type:'STEAL_HAND'}},bear_trap_card:{type:'SPELL',name:'Trap',effect:{type:'TRAP'}},miracle_card:{type:'SPELL',name:'Miracle',effect:{type:'AREA_HEAL'}}};
 const node=()=>({children:[],hidden:false,setAttribute(){},append(...n){this.children.push(...n)},appendChild(n){this.children.push(n);}});
 globalThis.document={createElement:node};
 globalThis.CardDatabase={get:id=>cards[id]};
 try{
 const root=node(),hud=Object.assign(Object.create(UnitHudOverlay.prototype),{
  root,cardNoticeSeen:new Set(),cardNoticeSnapshot:{revision:4,presentation:{viewerOwner:'PLAYER'},map:{tiles:[{x:0,y:0,atmosphericVisible:true},{x:1,y:0,atmosphericVisible:false}]}}
 });
 const e={type:'CARD_EFFECT',team:'P',cardId:'steal_hand_card',sequence:1};
 hud.showCardNotice([e,{...e,sequence:2,team:'E'},{...e,sequence:3,team:'E',cardId:'bear_trap_card',x:0,y:0},{...e,sequence:4,team:'E',cardId:'miracle_card',x:1,y:0}]);
 assert.equal(root.children.length,1);assert.equal(hud.cardNoticeName.textContent,'Steal');
 const first=hud.cardNotice;
 hud.showCardNotice([{...e,sequence:5,team:'E',cardId:'miracle_card',x:0,y:0}]);
 assert.equal(hud.cardNoticeName.textContent,'Miracle');assert.equal(first,hud.cardNotice);
 hud.showCardNotice([e]);assert.equal(hud.cardNoticeName.textContent,'Miracle','duplicate old receipt does not replace current notice');
 }finally{globalThis.document=original;globalThis.CardDatabase=originalDb;}
});
