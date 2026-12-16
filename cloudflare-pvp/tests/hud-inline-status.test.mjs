import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleUI} from '../../js/battle-ui.js';

test('status command uses the same read-only held-tile path for waited, unselected units',()=>{
  const previous=globalThis.document;
  globalThis.document={body:{dataset:{battleMode:'SOLO'}}};
  try{
    const ui=Object.create(BattleUI.prototype);
    ui.runtime={getBattleSnapshot:()=>({units:[{id:'u',x:3,y:7,waited:true,acted:true,selected:false}]})};
    ui.inspectHeldTile=(x,y)=>{assert.deepEqual([x,y],[3,7]);return true};
    assert.equal(ui.openStatus('u'),true);
    assert.equal(ui.openStatus('absent'),false);
  }finally{globalThis.document=previous;}
});
test('inline status uses public online snapshot and never exposes enemy or vanished unit private detail',()=>{
  const original=Object.fromEntries(['document','CardTacticsHeroCard','UnitRuntimeEngine','CharacterDatabase'].map(k=>[k,globalThis[k]]));
  const host={innerHTML:'',querySelectorAll:()=>[],hidden:true};
  globalThis.document={body:{dataset:{battleMode:'PVP'}},getElementById:id=>id==='contextUnitStatusDetails'?host:null};
  globalThis.CharacterDatabase={get:id=>({id,name:'Public identity'})};
  globalThis.UnitRuntimeEngine={getLiveUnit(){throw Error('Online detail must never query local UnitRuntimeEngine')}};
  let calls=0;
  globalThis.CardTacticsHeroCard={detail(card,options){
    calls++;
    assert.equal(options.inline,true);
    assert.equal(options.unit.waited,true);
    assert.equal(options.unit.selected,false);
    return 'VISIBLE DETAIL';
  }};
  try{
    const ui=Object.create(BattleUI.prototype);
    ui.onlineSeat=0;
    ui.onlineSnapshot={units:[
      {id:'owned',team:'PLAYER',characterId:'hero',waited:true,selected:false},
      {id:'enemy',team:'ENEMY',characterId:'hero',waited:true,selected:false},
      {id:'dead',team:'PLAYER',characterId:'hero',alive:false,waited:true,selected:false}
    ]};
    ui.renderInlineStatus('owned');
    assert.equal(host.innerHTML,'VISIBLE DETAIL');
    ui.renderInlineStatus('enemy');
    assert.equal(host.innerHTML,'');
    ui.renderInlineStatus('owned');
    assert.equal(host.innerHTML,'VISIBLE DETAIL');
    ui.renderInlineStatus('dead');
    assert.equal(host.innerHTML,'');
    ui.renderInlineStatus('missing');
    assert.equal(host.hidden,true);
    assert.equal(calls,2);
  }finally{Object.assign(globalThis,original);}
});
