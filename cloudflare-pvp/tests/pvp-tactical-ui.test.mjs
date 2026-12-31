import test from 'node:test';
import assert from 'node:assert/strict';
import {PvpTacticalUI} from '../../js/pvp-tactical-ui.js';
import {BattleCommandMenuUI,battleSkillsForMenu} from '../../js/battle-command-menu-ui.js';
import {SkillDatabase} from '../../js/skill-database.js';

function element(tag='div'){
  const classes=new Set();
  return {tagName:tag.toUpperCase(),id:'',type:'',className:'',textContent:'',style:{},dataset:{},
    disabled:false,hidden:false,children:[],attributes:{},
    classList:{add:(...xs)=>xs.forEach(x=>classes.add(x)),remove:(...xs)=>xs.forEach(x=>classes.delete(x)),contains:x=>classes.has(x)},
    setAttribute(k,v){this.attributes[k]=v},
    appendChild(child){this.children.push(child);return child},
    replaceChildren(...children){this.children=[...children]},
    click(){if(!this.disabled)this.onclick?.()}
  };
}
function fixture(seat=0){
  const oldDocument=globalThis.document;
  const controls={endTurn:element('button'),nextUnit:element('button'),turnStatus:element('div')};
  globalThis.document={createElement:element,getElementById:id=>controls[id]||null};
  const root=element('section');root.id='skillBar';
  const commands=[],render=[],inspect=[];
  const ui=new PvpTacticalUI({root,canvas:element('canvas'),seat,
    sendCommand:action=>(commands.push(action),true),isConnected:()=>true,
    onInspect:id=>inspect.push(id),ensureBabylon:async()=>{},
    createBridge:async()=>({accept:packet=>(render.push(packet.revision),true),close:()=>render.push('closed')})});
  ui.setPresented(true);
  return {ui,root,commands,inspect,render,controls,restore:()=>{globalThis.document=oldDocument},
    button(label){const button=root.children.find(child=>child.tagName==='BUTTON'&&child.textContent===label);
      assert.ok(button,`native #skillBar must have ${label}; found ${root.children.map(c=>c.textContent).join(' / ')}`);
      return button;},
    click(label){this.button(label).click()}};
}
const soldier={id:'unit1',team:'P',characterId:'imperial_swordsman',x:2,y:3,
  alive:true,acted:false,moved:false,waited:false,reachableTiles:[{x:3,y:3,cost:1}],attackSkills:[{id:'slash',name:'斬擊'}]};
const game=(seat,phase,revision,units=[soldier])=>({revision,view:{seat,phase,round:2,
  activeSeat:phase==='BATTLEFIELD_READY'?null:seat,
  own:{hand:[{id:'imperial_swordsman_card',name:'帝國劍士',cost:1}],crystals:4},
  opponent:{handCount:5},tacticalProjectionContract:'CT2_NATIVE_TACTICAL_V3',units,deployableTiles:phase==='PLAYER_CARD_PHASE'||phase==='ENEMY_CARD_PHASE'?[{x:1,y:2}]:[],
  battlefield:{map:{id:'map',width:10,height:10},cores:[{owner:'E',x:8,y:7}]}}});
const clickActor=(f,unit=soldier)=>f.ui.tilePicked({seat:f.ui.seat,x:unit.x,y:unit.y});

// The HTML is the same as the original local/Gemini tactical menu; its
// presenter is not a separate PvP-specific button or rules implementation.
test('online battle reuses official #skillBar action-button presenter, not a select-only PvP panel',()=>{
  const f=fixture();try{
    const local=new BattleCommandMenuUI(f.root);f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',2));
    clickActor(f);const original=f.button('攻擊');
    assert.equal(original.className,local.button('測試',()=>{}).className);
    assert.equal(f.root.id,'skillBar');
    assert.ok(f.root.children.some(c=>c.className==='battle-command-close'));
    assert.equal(f.controls.endTurn.hidden,false);
    assert.equal(f.controls.nextUnit.hidden,false);
  }finally{f.restore()}
});
test('native PvP battle entry has NO extra Start Battle button or dummy selection prompt',()=>{
  const f=fixture();try{
    f.ui.receiveMatch(game(0,'BATTLEFIELD_READY',0));
    assert.equal(f.root.children.length,0);
    assert.deepEqual(f.commands,[],'automatic battle transition belongs to the lobby transport');
    f.ui.receiveMatch(game(0,'PLAYER_CARD_PHASE',1));
    assert.equal(f.root.children.length,0);
    assert.equal(f.controls.endTurn.hidden,true);
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',2));
    assert.equal(f.root.children.length,0,'no 點選自己的角色 overlay');
  }finally{f.restore()}
});
test('fan-hand deployment uses official card and does not submit until map tile selected',()=>{
  const f=fixture();try{
    f.ui.receiveMatch(game(0,'PLAYER_CARD_PHASE',2));
    assert.equal(f.ui.chooseCard('imperial_swordsman_card'),'TARGET');
    assert.deepEqual(f.commands,[]);
    assert.equal(f.ui.tilePicked({seat:0,x:1,y:2}),true);
    assert.deepEqual(f.commands,[{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:1,y:2}]);
  }finally{f.restore()}
});
test('fan-hand instant card sends one canonical card identifier, no weather calculation',()=>{
  const f=fixture();try{
    const match=game(0,'PLAYER_CARD_PHASE',4);match.view.own.hand.push({id:'fog_card',name:'霧',cost:3});
    f.ui.receiveMatch(match);
    assert.equal(f.ui.chooseCard('fog_card'),'SENT');
    assert.deepEqual(f.commands,[{type:'PLAY_INSTANT_CARD',cardId:'fog_card'}]);
  }finally{f.restore()}
});
test('fan-hand area card targets using same original battlefield tile',()=>{
  const f=fixture();try{
    const match=game(0,'PLAYER_CARD_PHASE',5);match.view.own.hand.push({id:'starfall_card',name:'星隕',cost:10});
    f.ui.receiveMatch(match);assert.equal(f.ui.chooseCard('starfall_card'),'TARGET');
    f.ui.tilePicked({seat:0,x:6,y:7});
    assert.deepEqual(f.commands,[{type:'PLAY_TARGET_CARD',cardId:'starfall_card',x:6,y:7}]);
  }finally{f.restore()}
});
test('native item UI displays original item submenu, and sends only server-certified payload',()=>{
 const f=fixture();try{
  const actor={...soldier,itemChoices:[{payloadId:'item1',itemId:'hp_potion_small',name:'小型生命藥水',usable:true},
    {payloadId:'item2',itemId:'stealth_potion',name:'隱身藥水',usable:false}]};
  f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',66,[actor]));clickActor(f);
  f.click('道具');
  assert.equal(f.button('使用｜隱身藥水').disabled,true);
  f.click('使用｜小型生命藥水');
  assert.deepEqual(f.commands.at(-1),{type:'USE_BATTLE_ITEM',unitId:'unit1',payloadId:'item1'});
  f.click('返回');assert.ok(f.button('攻擊'));
 }finally{f.restore()}
});

test('native capture menu uses only the official certified point from the server',()=>{
 const f=fixture();try{
   f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',64));clickActor(f);
   assert.equal(f.root.children.some(b=>b.textContent?.startsWith('佔領')),false);
   const certified={...soldier,capturePoint:{id:'POINT',name:'中央據點'}};
   f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',65,[certified]));
   f.click('佔領｜中央據點');
   assert.deepEqual(f.commands.at(-1),{type:'CAPTURE_POINT',unitId:soldier.id});
 }finally{f.restore()}
});

test('native UnitControlUI shares online selection, orientation and flight buttons with server authority',()=>{
  const f=fixture();try{
    const actor={...soldier,flightControl:{min:0,max:4,step:1,altitude:2}};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',61,[actor]));
    assert.equal(f.ui.selectUnit(actor.id),true);
    assert.equal(f.ui.rotateFacing(1),true);
    assert.equal(f.ui.adjustAltitude(-1),true);
    assert.deepEqual(f.commands,[
      {type:'ROTATE_UNIT',unitId:actor.id,steps:1},
      {type:'ADJUST_FLIGHT_ALTITUDE',unitId:actor.id,steps:-1}
    ]);
    assert.equal(f.ui.adjustAltitude(2),false,'no invented step size');
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',62,[{...actor,acted:true}]));
    assert.equal(f.ui.rotateFacing(1),false,'a completed unit cannot be rotated');
  }finally{f.restore()}
});

test('original SkillDatabase long-press registry is shared with PvP buttons',()=>{
  const f=fixture();try{
    const actor={...soldier,attackSkills:[{id:'slash',name:'劍斬'}]};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',63,[actor]));
    f.ui.selectUnit(actor.id);f.click('攻擊');
    const button=f.button('劍斬');
    assert.equal(BattleCommandMenuUI.skillRegistry.get(button)?.id,'slash');
  }finally{f.restore()}
});

test('native actor command, movement and end turn only propose canonical instructions',()=>{
  const f=fixture();try{
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',6));clickActor(f);
    f.click('狀態');assert.deepEqual(f.inspect,['unit1']);
    assert.equal(f.root.children.some(x=>x.textContent==='移動'),false);
    f.ui.tilePicked({seat:0,x:3,y:3});
    f.ui.endPhase();
    assert.deepEqual(f.commands,[{type:'MOVE_UNIT',unitId:'unit1',x:3,y:3},{type:'END_TACTICAL_PHASE'}]);
    f.click('道具');assert.equal(f.button('沒有可用道具').disabled,true);
  }finally{f.restore()}
});
test('original battlefield command mode allows map movement without a second MOVE panel',()=>{
  const f=fixture();try{
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',7));clickActor(f);
    f.ui.tilePicked({seat:0,x:3,y:3});
    assert.deepEqual(f.commands,[{type:'MOVE_UNIT',unitId:'unit1',x:3,y:3}]);
  }finally{f.restore()}
});
test('offensive skill choice survives display refresh, attacks enemy, or targets original core',()=>{
  const f=fixture();try{
    const actor={...soldier,coreAttackSkillIds:['slash','heavy_slash'],attackSkills:[{id:'slash',name:'斬擊'},{id:'heavy_slash',name:'特殊斬擊'}]};
    const enemy={...soldier,id:'victim',team:'E',x:3,y:3};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',8,[actor,enemy]));clickActor(f);
    f.click('攻擊');f.click('特殊斬擊');
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',9,[actor,enemy]));
    f.ui.tilePicked({seat:0,x:3,y:3});
    assert.deepEqual(f.commands,[{type:'DECLARE_ATTACK',attackerId:'unit1',targetId:'victim',skillId:'heavy_slash'}]);
    f.click('攻擊');f.click('斬擊');
    f.ui.tilePicked({seat:0,x:8,y:7});
    assert.deepEqual(f.commands.at(-1),{type:'ATTACK_CORE',unitId:'unit1',skillId:'slash',coreOwner:'E'});
  }finally{f.restore()}
});
test('native special skill menu uses official ally heal and map-target magic options',()=>{
  const f=fixture();try{
    const caster={...soldier,effectSkills:[{id:'saint_hero_heal',name:'治療',target:'ALLY'}],mapSkills:[{id:'nereia_tsunami',name:'海嘯'}],aimOptions:[{type:'CAST_MAP_SKILL',skillId:'nereia_tsunami',actionableTiles:[{x:5,y:4}],areaFootprints:{'5,4':[{x:5,y:4}]}}]};
    const ally={...soldier,id:'ally',x:3,y:3};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',10,[caster,ally]));clickActor(f);
    f.click('魔法／特殊技能');f.click('治療');f.ui.tilePicked({seat:0,x:3,y:3});
    assert.deepEqual(f.commands.at(-1),{type:'CAST_EFFECT_SKILL',unitId:'unit1',skillId:'saint_hero_heal',targetId:'ally'});
    f.click('魔法／特殊技能');f.click('海嘯');f.ui.tilePicked({seat:0,x:5,y:4});
    assert.equal(f.commands.length,1,'aim does not submit');f.click('確認海嘯｜影響 1 格');
    assert.deepEqual(f.commands.at(-1),{type:'CAST_MAP_SKILL',unitId:'unit1',skillId:'nereia_tsunami',x:5,y:4});
  }finally{f.restore()}
});
test('enemy-target status spell can be selected only on enemy and sent without forged targeting data',()=>{
 const f=fixture();try{
   const caster={...soldier,effectSkills:[{id:'ophi_forest_entangle',name:'森之束縛',target:'ENEMY'}]};
   const enemy={...soldier,id:'enemy',team:'E',x:3,y:3};
   f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',17,[caster,enemy]));clickActor(f);
   f.click('魔法／特殊技能');f.click('森之束縛');
   assert.equal(f.ui.tilePicked({seat:0,x:2,y:3}),false);
   assert.equal(f.commands.length,0);
   assert.equal(f.ui.tilePicked({seat:0,x:3,y:3}),true);
   assert.deepEqual(f.commands.at(-1),{type:'CAST_EFFECT_SKILL',unitId:'unit1',skillId:'ophi_forest_entangle',targetId:'enemy'});
 }finally{f.restore()}
});
test('native special commands handle enchant, terrain, shadow, burst, area field, perception and transport',()=>{
  const f=fixture();try{
    const caster={...soldier,enchantmentOptions:[{skillId:'elemental_enchant',skillName:'火元素',variantId:'ENCHANT_FIRE',
      targetId:'unit1',targetName:'自己',weaponSlot:'sword',weaponName:'劍'}],
      enchantedTerrainSkills:[{id:'slash',name:'斬擊'}],
      bloodShadowOptions:[{skillId:'seraphina_blood_drain',skillName:'血影瞬襲',targetId:'enemy',targetName:'敵軍'},
        {skillId:'seraphina_blood_drain',skillName:'血影瞬襲',targetId:'enemy2',targetName:'另一敵軍'}],
      bloodBurstSkills:[{id:'seraphina_blood_burst',name:'血爆'}],areaFieldSkills:[{id:'saint_sanctuary',name:'聖域'}],
      perceptionSkills:[{id:'velsa_cognitive_corruption',name:'認知污染'}],
      transportOptions:[{skillId:'angel_carry_ally',skillName:'空運',targetId:'ally',targetName:'友軍',landingTiles:[{x:6,y:3}]}],aimOptions:[{type:'CAST_AREA_FIELD',skillId:'saint_sanctuary',fixedArea:[{x:2,y:3}]}]};
    const enemy={...soldier,id:'enemy',team:'E',x:5,y:3};
    const ally={...soldier,id:'ally',x:3,y:4}, enemy2={...enemy,id:'enemy2',x:5,y:4};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',11,[caster,enemy,enemy2,ally]));clickActor(f);
    f.click('魔法／特殊技能');f.click('元素附魔');f.click('火元素');
    assert.ok(f.root.children.some(x=>x.textContent==='自己'));f.click('　⚔ 劍｜確認附魔');
    f.click('魔法／特殊技能');
    assert.equal(f.root.children.filter(x=>x.textContent==='血影瞬襲').length,1);
    f.click('血影瞬襲');assert.equal(f.commands.length,1,'skill selection does not cast');
    assert.equal(f.ui.tilePicked({seat:0,x:3,y:4}),false,'cannot target ally');
    f.ui.tilePicked({seat:0,x:5,y:3});
    assert.deepEqual(f.commands.at(-1),{type:'CAST_BLOOD_SHADOW',unitId:'unit1',skillId:'seraphina_blood_drain',targetId:'enemy'});
    f.click('魔法／特殊技能');f.click('血爆');
    f.click('魔法／特殊技能');f.click('聖域');f.click('確認聖域｜影響 1 格');
    f.click('魔法／特殊技能');f.click('地形｜斬擊');f.ui.tilePicked({seat:0,x:4,y:3});
    f.click('魔法／特殊技能');f.click('認知污染');f.ui.tilePicked({seat:0,x:5,y:3});
    f.click('魔法／特殊技能');f.click('空運友軍');
    assert.equal(f.ui.tilePicked({seat:0,x:5,y:3}),false,'cannot pick a non-authorized passenger');
    f.ui.tilePicked({seat:0,x:3,y:4});assert.equal(f.commands.length,6,'passenger choice does not submit');
    assert.equal(f.ui.tilePicked({seat:0,x:5,y:4}),false,'not a certified landing');
    f.ui.tilePicked({seat:0,x:6,y:3});
    assert.deepEqual(f.commands.map(c=>c.type),['CAST_ENCHANTMENT','CAST_BLOOD_SHADOW',
      'CAST_BLOOD_BURST','CAST_AREA_FIELD','ATTACK_ENCHANTED_TERRAIN','CAST_PERCEPTION','CAST_TRANSPORT']);
    assert.deepEqual(f.commands[0],{type:'CAST_ENCHANTMENT',unitId:'unit1',skillId:'elemental_enchant',
      variantId:'ENCHANT_FIRE',targetId:'unit1',weaponSlot:'sword'});
    assert.deepEqual(f.commands.at(-1),{type:'CAST_TRANSPORT',unitId:'unit1',skillId:'angel_carry_ally',targetId:'ally',x:6,y:3});
  }finally{f.restore()}
});
test('Angel PvP skill rows follow solo roster order, and multiple passengers do not duplicate a row',()=>{
  const f=fixture();try{
    const skills=SkillDatabase.list(['angel_lift_drop','angel_bow_shot','angel_heal','angel_holy_arrow_rain','angel_carry_ally','angel_holy_wing_barrier']);
    const actor={...soldier,skillCatalog:skills,attackSkills:[SkillDatabase.get('angel_bow_shot')],
      effectSkills:[SkillDatabase.get('angel_heal')],
      mapSkills:SkillDatabase.list(['angel_holy_wing_barrier','angel_holy_arrow_rain']),
      transportOptions:[
        {skillId:'angel_lift_drop',targetId:'enemy'},
        {skillId:'angel_carry_ally',targetId:'ally1'},
        {skillId:'angel_carry_ally',targetId:'ally2'}
      ]};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',12,[actor]));clickActor(f);
    const registered=()=>f.root.children.map(x=>BattleCommandMenuUI.skillRegistry.get(x)?.id).filter(Boolean);
    f.click('攻擊');
    assert.deepEqual(registered(),battleSkillsForMenu(skills,{mode:'attack-menu'}).map(s=>s.id));
    f.click('返回');f.click('魔法／特殊技能');
    assert.deepEqual(registered(),battleSkillsForMenu(skills,{mode:'special-menu'}).map(s=>s.id));
    assert.equal(f.root.children.filter(x=>x.textContent==='空運友軍').length,1);
  }finally{f.restore()}
});
test('charge variants open from one official row, and only the chosen authorized target commits',()=>{
  const f=fixture();try{
    const charge=SkillDatabase.get('templar_charge');
    const assault=SkillDatabase.resolveVariant(charge,'CHARGE_ASSAULT');
    const rescue=SkillDatabase.resolveVariant(charge,'CHARGE_RESCUE');
    const actor={...soldier,attackSkills:[],skillCatalog:[charge],chargeOptions:[
      {skillId:charge.id,variantId:assault.variantId,name:assault.name,target:'ENEMY'},
      {skillId:charge.id,variantId:rescue.variantId,name:rescue.name,target:'ALLY'}]};
    const enemy={...soldier,id:'enemy',team:'E',x:5,y:3};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',14,[actor,enemy]));clickActor(f);
    f.click('攻擊');
    assert.equal(f.root.children.filter(x=>x.textContent===charge.name).length,1);
    f.click(charge.name);
    assert.ok(f.button(assault.name));assert.ok(f.button(rescue.name));
    assert.deepEqual(f.commands,[]);
    f.click('返回');assert.ok(f.button(charge.name));
    f.click(charge.name);f.click(assault.name);
    assert.deepEqual(f.commands,[]);
    f.ui.tilePicked({seat:0,x:5,y:3});
    assert.deepEqual(f.commands,[{type:'CAST_CHARGE',unitId:actor.id,skillId:charge.id,
      variantId:assault.variantId,targetId:enemy.id}]);
  }finally{f.restore()}
});
test('pending enchantment only offers original weapon followup and finish',()=>{
  const f=fixture();try{
    const actor={...soldier,attackSkills:[{id:'black_slash',name:'黑劍',weaponSlot:'sword'},
      {id:'bow_shot',name:'弓',weaponSlot:'bow'}]};
    const match=game(0,'PLAYER_TACTICAL_PHASE',12,[actor]);
    match.view.enchantmentFollowup={unitId:'unit1',weaponSlot:'sword'};
    f.ui.receiveMatch(match);f.ui.selectUnit('unit1');
    assert.ok(f.button('攻擊｜黑劍'));
    assert.ok(!f.root.children.some(x=>x.textContent==='攻擊｜弓'));
    f.click('保留附魔並待機');
    assert.deepEqual(f.commands,[{type:'END_ENCHANT_FOLLOWUP',unitId:'unit1'}]);
  }finally{f.restore()}
});
test('pending blood memory uses same native action menu with optional skip',()=>{
  const f=fixture();try{
    const match=game(0,'PLAYER_TACTICAL_PHASE',13,[soldier]);
    match.view.bloodMemoryChoice={unitId:'unit1',options:[{id:'slash',name:'斬擊'}]};
    f.ui.receiveMatch(match);f.click('斬擊');f.click('略過');
    assert.deepEqual(f.commands,[{type:'CHOOSE_BLOOD_MEMORY',unitId:'unit1',skillId:'slash'},
      {type:'CHOOSE_BLOOD_MEMORY',unitId:'unit1',skillId:null}]);
  }finally{f.restore()}
});
test('reaction uses original multi-stage counter/defense/guard menu, no flat parallel PVP controls',()=>{
  const f=fixture();try{
    const match=game(0,'PVP_REACTION_PENDING',14,[soldier]);
    match.view.pendingAttack={attackerId:'enemy',targetId:'unit1',skillId:'slash'};
    match.view.reactionOptions={attackerId:'enemy',targetId:'unit1',skillId:'slash',
      choices:['ACCEPT','EVADE','DEFENSE','COUNTER','GUARD'],
      defenses:[{id:'parry',name:'長劍招架'}],counters:[{id:'slash',name:'斬擊'}],
      guardians:[{guardianId:'ally',methods:[{id:'block',name:'格擋'}]}]};
    f.ui.receiveMatch(match);
    assert.equal(f.root.classList.contains('enemy-reaction-panel'),true);
    assert.ok(f.button('反擊'));assert.ok(f.button('防禦'));assert.ok(f.button('迴避'));
    assert.ok(f.button('援護防禦'));
    f.click('防禦');f.click('長劍招架');f.click('返回');
    f.click('反擊');f.click('斬擊');f.click('返回');
    f.click('援護防禦');f.click('ally｜格擋');f.click('格擋');
    f.click('援護承受｜原目標不反擊');
    f.click('原目標反擊｜斬擊');f.click('返回防禦方式');
    f.click('返回');f.click('返回');f.click('迴避');
    assert.deepEqual(f.commands,[
      {type:'REACT_ATTACK',reaction:'DEFENSE',methodId:'parry'},
      {type:'REACT_ATTACK',reaction:'COUNTER',skillId:'slash'},
      {type:'REACT_ATTACK',reaction:'GUARD',guardianId:'ally',methodId:'block'},
      {type:'REACT_ATTACK',reaction:'GUARD',guardianId:'ally',methodId:'block',counterSkillId:'slash'},
      {type:'REACT_ATTACK',reaction:'EVADE'}]);
  }finally{f.restore()}
});
test('offline screen cannot be overwritten by delayed online match/socket render, cross-seat packet rejected',async()=>{
  const f=fixture();try{
    f.ui.setPresented(false);f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',15));
    assert.equal(f.root.children.length,0);
    f.ui.setPresented(true);assert.equal(f.root.children.length,0,'no dummy PvP selection prompt');
    f.ui.setPresented(false);f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',16));
    assert.equal(f.root.children.length,0);
    assert.equal(f.ui.receiveMatch(game(1,'PLAYER_TACTICAL_PHASE',17)),false);
    assert.equal(await f.ui.receiveRender({seat:1,revision:16}),false);
    f.ui.close();assert.equal(f.root.children.length,0);
  }finally{f.restore()}
});
test('next native unit cycles own actionable army only',()=>{
  const f=fixture();try{
    const ally={...soldier,id:'ally',x:1,y:1},enemy={...soldier,id:'enemy',team:'E',x:5,y:5};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',18,[soldier,ally,enemy]));
    f.ui.nextUnit();assert.equal(f.ui.selectedUnitId,'unit1');
    f.ui.nextUnit();assert.equal(f.ui.selectedUnitId,'ally');
    f.ui.nextUnit();assert.equal(f.ui.selectedUnitId,'unit1');
  }finally{f.restore()}
});
test('render bridge obeys server revision, synchronizes only after Babylon resources exist',async()=>{
  const f=fixture();try{
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',19));
    assert.equal(await f.ui.receiveRender({seat:0,revision:18}),false);
    assert.equal(await f.ui.receiveRender({seat:0,revision:19}),true);
    assert.deepEqual(f.render,[19]);
    f.ui.close();assert.equal(f.render.at(-1),'closed');
  }finally{f.restore()}
});

test('same original native item menu handles drop, pickup and ally transfer with server-published choices',()=>{
 const f=fixture();try{
  const actor={...soldier,itemInteractionAvailable:true,
   itemChoices:[{payloadId:'owned-potion',itemId:'hp_potion_small',name:'小型生命藥水',usable:true}],
   groundItemChoices:[{groundId:'ground-torch',itemId:'torch',name:'火把'}],
   itemTransferTargets:[{unitId:'friend',name:'友軍'}]};
  f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',80,[actor]));clickActor(f);f.click('道具');
  f.click('放到地上');
  f.click('放到地上｜小型生命藥水');
  f.click('返回');
  f.click('交付隊友');
  f.click('交給 友軍｜小型生命藥水');
  f.click('返回');
  f.click('撿拾｜火把');
  assert.deepEqual(f.commands,[
   {type:'DROP_BATTLE_ITEM',unitId:'unit1',payloadId:'owned-potion'},
   {type:'TRANSFER_BATTLE_ITEM',unitId:'unit1',payloadId:'owned-potion',targetUnitId:'friend'},
   {type:'PICKUP_BATTLE_ITEM',unitId:'unit1',groundId:'ground-torch'}
  ]);
  assert.equal(f.root.id,'skillBar');
 }finally{f.restore()}
});

test('the native skill category, name, range and resources are shared by online PVP',()=>{
  const f=fixture();try{
    const actor={...soldier,attackSkills:[
      {id:'slash',name:'制式斬擊',range:{min:1,max:1},resourceLabel:'不消耗',usable:true},
      {id:'magic_bolt',name:'魔力彈',range:{min:2,max:4},resourceLabel:'10 MP',usable:true}
    ]};
    const enemy={...soldier,id:'enemy1',team:'E',x:4,y:3};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',99,[actor,enemy]));clickActor(f);
    f.click('攻擊');
    assert.ok(f.button('制式斬擊｜射程 1-1｜不消耗'));
    assert.equal(f.root.children.some(x=>x.textContent?.includes('魔力彈')),false,
      'MAGIC must not be silently reclassified as ATTACK');
    f.click('返回');f.click('魔法／特殊技能');
    assert.ok(f.button('魔力彈｜射程 2-4｜10 MP'));
    assert.equal(f.root.children.some(x=>x.textContent?.includes('攻擊 Core')),false,
      'no invented extra Core button');
    f.click('魔力彈｜射程 2-4｜10 MP');
    f.ui.tilePicked({seat:0,x:4,y:3});
    assert.deepEqual(f.commands,[{type:'DECLARE_ATTACK',attackerId:'unit1',targetId:'enemy1',skillId:'magic_bolt'}]);
  }finally{f.restore()}
});

test('a missing server capability cannot fabricate Core attacks or an illegal skill choice',()=>{
  const f=fixture();try{
    const actor={...soldier,attackSkills:[{id:'invalid_future_skill',name:'錯誤技能'},
      {id:'slash',name:'制式斬擊'}]};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',101,[actor]));clickActor(f);
    f.click('攻擊');assert.ok(f.button('制式斬擊'));
    assert.equal(f.root.children.some(x=>x.textContent==='錯誤技能'),false);
    f.click('制式斬擊');
    assert.equal(f.ui.tilePicked({seat:0,x:8,y:7}),false,
      'server has not certified this actor and skill for core attack');
    assert.deepEqual(f.commands,[]);
    assert.equal(f.root.children.some(x=>x.textContent==='結束戰棋階段'),false,
      'the original end-turn button is the sole command');
  }finally{f.restore()}
});

test('native no-selection PvP menu never fabricates an additional end-turn button',()=>{
  const f=fixture();try{
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',106,[soldier]));
    assert.ok(f.controls.endTurn.hidden===false);
    assert.equal(f.root.children.some(x=>x.textContent==='結束戰棋階段'),false);
    assert.equal(f.ui.endPhase(),true);
    assert.deepEqual(f.commands,[{type:'END_TACTICAL_PHASE'}]);
  }finally{f.restore()}
});

test('native movement highlight comes only from server-certified reachable tiles and restores original highlight overlay',()=>{
  const f=fixture();try{
    const own={...soldier,reachableTiles:[{x:3,y:3,cost:1},{x:4,y:3,cost:2}]};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',120,[own]));
    const published=[];const highlights=[];const unitHuds=[];
    f.ui.onRendered=s=>published.push(s);
    f.ui.bridge={renderer:{
      highlights:{sync:s=>highlights.push(s)},unitHud:{sync:s=>unitHuds.push(s)},
      syncActionAnchor:()=>{}
    }};
    const serverFrame={revision:120,round:2,map:{id:'map',width:10,height:10,tiles:[
      {x:2,y:3,reachable:false},{x:3,y:3,reachable:false},{x:4,y:3,reachable:false},
      {x:5,y:3,reachable:false}]},units:[{id:'unit1',selected:false}],cores:[],presentation:{}};
    f.ui.serverSnapshot=serverFrame;
    assert.equal(f.ui.selectUnit('unit1'),true);
    assert.deepEqual(highlights.at(-1).map.tiles.filter(t=>t.reachable).map(t=>[t.x,t.y]),[[3,3],[4,3]]);
    assert.equal(unitHuds.at(-1).units[0].selected,true);
    assert.equal(serverFrame.map.tiles.some(t=>t.reachable),false,'authenticated frame must stay unchanged');
    assert.equal(serverFrame.units[0].selected,false);
    assert.deepEqual(f.commands,[],'selecting a unit is purely local presentation');
    assert.ok(published.length);
    // No legal server tile -> no forged move command.
    assert.equal(f.ui.tilePicked({seat:0,x:5,y:3}),true,'empty non-reachable tile only closes original menu');
    assert.deepEqual(f.commands,[],'no forged move command for non-reachable tile');
    assert.equal(f.root.children.length,0,'no leftover PvP menu column');
    assert.equal(f.ui.tilePicked({seat:0,x:3,y:3}),true);
  }finally{f.restore()}
});
test('server committed move offers original Cancel Move in the SAME command panel',()=>{
  const f=fixture();try{
    const moved={...soldier,x:3,y:3,moved:true,reachableTiles:[]};
    const match=game(0,'PLAYER_TACTICAL_PHASE',121,[moved]);
    match.view.pendingMoveUnitId='unit1';
    f.ui.receiveMatch(match);f.ui.selectUnit('unit1');
    f.click('取消移動');
    assert.deepEqual(f.commands,[{type:'CANCEL_MOVE',unitId:'unit1'}]);
    const committed=game(0,'PLAYER_TACTICAL_PHASE',122,[moved]);
    f.ui.receiveMatch(committed);
    assert.equal(f.root.children.some(x=>x.textContent==='取消移動'),false);
  }finally{f.restore()}
});


test('card targeting uses only the native CardHandUI strip, never a second floating PvP skill column',()=>{
  const f=fixture();try{
    const match=game(0,'PLAYER_CARD_PHASE',140);
    match.view.own.hand.push({id:'starfall_card',name:'星隕',cost:10});
    f.ui.receiveMatch(match);
    assert.equal(f.ui.chooseCard('starfall_card'),'TARGET');
    assert.equal(f.root.children.length,0,'only CardHandUI owns card-target cancellation');
    assert.equal(f.ui.tilePicked({seat:0,x:7,y:7}),true);
    assert.deepEqual(f.commands,[{type:'PLAY_TARGET_CARD',cardId:'starfall_card',x:7,y:7}]);
  }finally{f.restore()}
});

test('no dead online tactical control bar while it is the opponent turn',()=>{
  const f=fixture();try{
    const m=game(0,'ENEMY_TACTICAL_PHASE',142);m.view.activeSeat=1;
    f.ui.receiveMatch(m);
    assert.equal(f.controls.endTurn.hidden,true);
    assert.equal(f.controls.nextUnit.hidden,true);
    assert.equal(f.root.children.length,0);
    const mine=game(0,'PLAYER_TACTICAL_PHASE',143);
    f.ui.receiveMatch(mine);
    assert.equal(f.controls.endTurn.hidden,false);
    assert.equal(f.controls.nextUnit.hidden,false);
  }finally{f.restore()}
});

test('native PvP aim shows only original cancel-cast button, no fabricated instructional prompt',()=>{
  const f=fixture();try{
    const caster={...soldier,attackSkills:[{id:'slash',name:'劍斬'}]};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',144,[caster]));
    f.ui.selectUnit(caster.id);f.click('攻擊');f.click('劍斬');
    assert.equal(f.root.children.length,1);
    f.click('取消施放');
    assert.equal(f.root.children.some(x=>x.textContent==='請點選地圖上的合法目標'),false);
    assert.ok(f.root.children.some(x=>x.textContent==='攻擊'));
  }finally{f.restore()}
});


test('PVP deployment highlights ONLY server-certified legal cells and never sends rejected coordinates',()=>{
 const f=fixture();try{
   const match=game(0,'PLAYER_CARD_PHASE',201);
   match.view.deployableTiles=[{x:1,y:2},{x:1,y:3}];
   f.ui.receiveMatch(match);
   const published=[];
   f.ui.bridge={renderer:{
     highlights:{sync:view=>published.push(view)},unitHud:{sync:()=>{}},
     syncActionAnchor:()=>{}
   }};
   f.ui.serverSnapshot={revision:201,map:{id:'map',width:10,height:10,tiles:[{x:1,y:2},{x:1,y:3},{x:2,y:2}]},units:[]};
   assert.equal(f.ui.chooseCard('imperial_swordsman_card'),'TARGET');
   const view=published.at(-1);
   assert.equal(view.map.tiles.find(t=>t.x===1&&t.y===2).deployable,true);
   assert.equal(view.map.tiles.find(t=>t.x===2&&t.y===2).deployable,false);
   assert.equal(f.ui.tilePicked({seat:0,x:2,y:2}),false);
   assert.deepEqual(f.commands,[],'outside legal projected cells never reaches the socket');
   assert.equal(f.ui.mode,'DEPLOY','invalid tile leaves selected card ready');
   assert.equal(f.ui.tilePicked({seat:0,x:1,y:3}),true);
   assert.deepEqual(f.commands,[{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:1,y:3}]);
   assert.equal(published.at(-1).map.tiles.some(t=>t.deployable),true,
      'WebSocket send is not a server commit; highlight stays until authoritative MATCH_STATE');
   const committed=game(0,'PLAYER_CARD_PHASE',202);
   committed.view.deployableTiles=[{x:1,y:2},{x:1,y:3}];
   committed.view.own.hand=[];
   assert.equal(f.ui.receiveMatch(committed),true);
   assert.equal(f.ui.mode,'SELECT','authoritative consumed card clears pending deployment');
   assert.equal(published.at(-1).map.tiles.some(t=>t.deployable),false,
      'after server commit the deployment highlight and target selection clear');
 }finally{f.restore()}
});

test('seat one accepts only its authenticated server deployment coordinates',()=>{
 const f=fixture(1);try{
   const match=game(1,'ENEMY_CARD_PHASE',202,[]);
   match.view.deployableTiles=[{x:9,y:8}];
   f.ui.receiveMatch(match);
   assert.equal(f.ui.chooseCard('imperial_swordsman_card'),'TARGET');
   assert.equal(f.ui.tilePicked({seat:1,x:1,y:2}),false);
   assert.equal(f.ui.tilePicked({seat:1,x:9,y:8}),true);
   assert.deepEqual(f.commands,[{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:9,y:8}]);
 }finally{f.restore()}
});

for(const seat of [0,1])test(`enchantment steps remain native for seat ${seat} and cancel spends no MP`,()=>{
  const f=fixture(seat);try{
    const actor={...soldier,team:seat===0?'P':'E',enchantmentOptions:[
      {skillId:'elemental_enchant',skillName:'火元素',variantId:'ENCHANT_FIRE',
        targetId:'unit1',targetName:'自己',weaponSlot:'sword',weaponName:'劍'},
      {skillId:'elemental_enchant',skillName:'雷元素',variantId:'ENCHANT_THUNDER',
        targetId:'unit1',targetName:'自己',weaponSlot:'sword',weaponName:'劍'}]};
    f.ui.receiveMatch(game(seat,seat===0?'PLAYER_TACTICAL_PHASE':'ENEMY_TACTICAL_PHASE',215,[actor]));
    f.ui.selectUnit('unit1');f.click('魔法／特殊技能');
    assert.ok(f.button('元素附魔'));
    assert.equal(f.root.children.some(x=>x.textContent?.includes('確認附魔')),false);
    f.click('元素附魔');assert.ok(f.button('火元素'));assert.ok(f.button('雷元素'));
    assert.equal(f.commands.length,0);
    f.click('雷元素');assert.ok(f.button('　⚔ 劍｜確認附魔'));
    f.click('取消附魔（未消耗 MP）');assert.deepEqual(f.commands,[]);
  }finally{f.restore()}
});

test('PVP rejected deployment stays selected until a real server card consumption',()=>{
  const f=fixture();try{
    f.ui.receiveMatch(game(0,'PLAYER_CARD_PHASE',220));
    assert.equal(f.ui.chooseCard('imperial_swordsman_card'),'TARGET');
    assert.equal(f.ui.tilePicked({seat:0,x:1,y:2}),true);
    assert.equal(f.ui.mode,'DEPLOY');
    // A reconnect/refresh can advance the revision without consuming this card.
    assert.equal(f.ui.receiveMatch(game(0,'PLAYER_CARD_PHASE',221)),true);
    assert.equal(f.ui.mode,'DEPLOY');
    assert.deepEqual(f.commands,[{type:'DEPLOY_CARD',cardId:'imperial_swordsman_card',x:1,y:2}]);
  }finally{f.restore()}
});

for(const seat of [0,1])test(`native aim overlays use only server-certified range and targets, seat ${seat}`,()=>{
 const f=fixture(seat);try{
  const actor={...soldier,id:`aim${seat}`,team:seat===0?'P':'E',x:2,y:3,
    aimOptions:[{type:'DECLARE_ATTACK',skillId:'slash',
      tiles:[{x:4,y:3},{x:4,y:4}],actionableTiles:[{x:4,y:4}]},
      {type:'CAST_MAP_SKILL',skillId:'meteor',tiles:[{x:5,y:3}],actionableTiles:[{x:5,y:3}]}]};
  const scene={revision:8,round:2,map:{id:'map',width:10,height:10,
    tiles:[{x:2,y:3},{x:4,y:3},{x:4,y:4},{x:5,y:3}]},
    units:[{id:actor.id,x:2,y:3,team:actor.team}],cores:[],presentation:{}};
  let published=null;
  f.ui.bridge={renderer:{syncInteractionPresentation:state=>(published=state,true)}};
  f.ui.serverSnapshot=scene;
  f.ui.receiveMatch(game(seat,seat===0?'PLAYER_TACTICAL_PHASE':'ENEMY_TACTICAL_PHASE',8,[actor]));
  f.ui.selectUnit(actor.id);
  f.ui.targetAction('DECLARE_ATTACK',{unitId:actor.id,skillId:'slash'});
  const tile=(x,y)=>published.map.tiles.find(t=>t.x===x&&t.y===y);
  assert.equal(tile(4,3).targetRange,true);assert.equal(tile(4,3).attackable,false);
  assert.equal(tile(4,4).targetRange,true);assert.equal(tile(4,4).attackable,true);
  assert.equal(tile(5,3).targetRange,false);
  f.ui.targetAction('CAST_MAP_SKILL',{unitId:actor.id,skillId:'meteor'});
  assert.equal(tile(5,3).targetRange,true);assert.equal(tile(5,3).attackable,true);
  assert.equal(tile(4,4).targetRange,false);
  f.ui.cancelTarget();assert.equal(tile(4,4).targetRange,false);
 }finally{f.restore()}
});

test('native PVP bridge forwards one revision event once, not an unseen enemy attack or duplicate retry',async()=>{
 const f=fixture();try{
  const actor={...soldier,id:'unit1'};f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',22,[actor]));
  const presentationEvents=[];let last=-1;
  f.ui.bridge={renderer:null,accept(packet){
    if(packet.revision<=last)return false;last=packet.revision;
    presentationEvents.push(packet.presentationEvents||[]);return true;
  },close(){}};
  const frame=revision=>({seat:0,revision,matchId:'room',snapshot:{revision,
    map:{id:'map',width:10,height:10,tiles:[]},units:[{id:'unit1',team:'PLAYER'}],cores:[],
    presentation:{battleEvents:[
      {type:'UNIT_FLOAT_TEXT',sequence:1,unitId:'unit1',kind:'DAMAGE',value:9},
      {type:'UNIT_ANIMATION',sequence:2,unitId:'hiddenEnemy',state:'ATTACK'},
      {type:'UNIT_ANIMATION',sequence:3,unitId:'unit1',state:'HURT'}]}}});
  assert.equal(await f.ui.receiveRender(frame(22)),true);
  assert.deepEqual(presentationEvents.at(-1),[],'first frame cannot replay unseen prior turns');
  assert.equal(await f.ui.receiveRender(frame(23)),true);
  assert.deepEqual(presentationEvents.at(-1).map(e=>e.sequence),[1,3]);
  assert.equal(await f.ui.receiveRender(frame(23)),false);
  assert.equal(presentationEvents.length,2);
 }finally{f.restore()}
});

test('server-certified area skill auto-seeds closest forward aim, projects center and footprint, sends only confirmed center',()=>{
 const f=fixture();try{
  const s={id:'viola_firestorm',name:'火風暴'},legal=[{x:1,y:3},{x:3,y:3},{x:4,y:3}];
  const aim={type:'CAST_MAP_SKILL',skillId:s.id,tiles:legal,actionableTiles:legal,areaFootprints:{'1,3':[{x:1,y:3}], '3,3':[{x:3,y:3},{x:3,y:4}], '4,3':[{x:4,y:3},{x:5,y:3}]}};
  const caster={...soldier,facing:'E',mapSkills:[s],aimOptions:[aim]};
  f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',10,[caster]));clickActor(f);
  const frames=[];f.ui.serverSnapshot={revision:10,map:{id:'map',width:10,height:10,tiles:[...legal,{x:3,y:4},{x:5,y:3}]},units:[caster],presentation:{}};
  f.ui.bridge={renderer:{syncInteractionPresentation(view){frames.push(view);return true;}}};
  f.ui.targetAction('CAST_MAP_SKILL',{unitId:caster.id,skillId:s.id});
  assert.deepEqual(f.ui.areaAim,{x:3,y:3});assert.deepEqual(f.commands,[]);
  const first=frames.at(-1);assert.deepEqual(first.presentation.aimCenter,{x:3,y:3});
  assert.ok(first.map.tiles.find(t=>t.x===3&&t.y===3).aimCenter);assert.ok(first.map.tiles.find(t=>t.x===3&&t.y===4).aimPreview);
  assert.ok(first.map.tiles.find(t=>t.x===1&&t.y===3).aimLegal);
  assert.equal(f.ui.tilePicked({seat:0,x:9,y:9,aimOnly:true}),false);assert.deepEqual(f.ui.areaAim,{x:3,y:3});
  assert.equal(f.ui.tilePicked({seat:0,x:4,y:3,aimOnly:true}),true);assert.deepEqual(f.commands,[]);
  f.click('確認火風暴｜影響 2 格');assert.deepEqual(f.commands,[{type:'CAST_MAP_SKILL',unitId:'unit1',skillId:s.id,x:4,y:3}]);
  assert.equal(f.ui.areaAim,null);assert.equal(frames.at(-1).presentation.areaAimActive,false);
 }finally{f.restore()}
});

test('PvP drag updates only existing confirm label and queues certified area without rerendering selection',()=>{
 const f=fixture();try{
  const s={id:'viola_firestorm',name:'火風暴'},legal=[{x:3,y:3},{x:4,y:3}],aim={type:'CAST_MAP_SKILL',skillId:s.id,tiles:legal,actionableTiles:legal,areaFootprints:{'3,3':[{x:3,y:3}],'4,3':[{x:4,y:3},{x:5,y:3}]}},caster={...soldier,facing:'E',mapSkills:[s],aimOptions:[aim]};
  f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',10,[caster]));clickActor(f);
  const frames=[],queued=[];f.ui.serverSnapshot={revision:10,map:{id:'map',width:10,height:10,tiles:legal},units:[caster],presentation:{}};
  f.ui.bridge={renderer:{syncInteractionPresentation(view){frames.push(view);return true;},queueAreaAim(data){queued.push(data);return true;}}};
  f.ui.targetAction('CAST_MAP_SKILL',{unitId:caster.id,skillId:s.id});const btn=f.button('確認火風暴｜影響 1 格'),count=frames.length;
  assert.equal(f.ui.tilePicked({seat:0,x:4,y:3,aimOnly:true}),true);assert.equal(frames.length,count);assert.equal(f.button('確認火風暴｜影響 2 格'),btn);assert.equal(queued.length,1);assert.deepEqual(f.commands,[]);
  btn.click();assert.deepEqual(f.commands,[{type:'CAST_MAP_SKILL',unitId:caster.id,skillId:s.id,x:4,y:3}]);
 }finally{f.restore()}
});

test('space fold submits only a Worker-certified destination, never a range-only or stale tile',()=>{
 const f=fixture();
 try{
  const spell='velsa_space_fold',legal={x:4,y:3},occupied={x:3,y:3};
  const actor={...soldier,characterId:'velsa',mapSkills:[{id:spell}],
   aimOptions:[{type:'CAST_MAP_SKILL',skillId:spell,tiles:[legal,occupied],actionableTiles:[legal]}]};
  f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',51,[actor]));
  clickActor(f,actor);
  f.ui.targetAction('CAST_MAP_SKILL',{unitId:actor.id,skillId:spell});
  assert.equal(f.ui.tilePicked({seat:0,...occupied}),false);
  assert.equal(f.ui.tilePicked({seat:0,x:8,y:3}),false);
  assert.deepEqual(f.commands,[]);
  assert.equal(f.ui.tilePicked({seat:0,...legal}),true);
  assert.deepEqual(f.commands,[{type:'CAST_MAP_SKILL',unitId:actor.id,skillId:spell,...legal}]);
 }finally{f.restore();}
});

test('PVP active attack uses authoritative preview with a cancelable pre-commit step',()=>{
 const f=fixture();
 try{
  const foe={...soldier,id:'foe',team:'E',x:4,y:3};
  const forecasts={foe:{hit:89,normalDamage:33}};
  const actor={...soldier,aimOptions:[
    {type:'DECLARE_ATTACK',skillId:'slash',tiles:[foe],actionableTiles:[foe],attackForecasts:forecasts}
  ]};
  let shown,act;
  f.ui.renderOfficialEngagement=(model,onAction)=>{shown=model;act=onAction;};
  f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',51,[actor,foe]));
  clickActor(f,actor);
  f.ui.targetAction('DECLARE_ATTACK',{unitId:actor.id,skillId:'slash'});
  assert.equal(f.ui.tilePicked({seat:0,x:foe.x,y:foe.y}),true);
  assert.deepEqual(f.commands,[]);
  assert.equal(shown.mode,'support-select');assert.deepEqual(shown.forecast,forecasts.foe);
  assert.equal(act('BACK_SUPPORT'),true);
  assert.deepEqual(f.commands,[]);
  f.ui.tilePicked({seat:0,x:foe.x,y:foe.y});
  assert.equal(act('CONFIRM_ENGAGEMENT'),true);
  assert.deepEqual(f.commands,[{type:'DECLARE_ATTACK',attackerId:actor.id,targetId:foe.id,skillId:'slash'}]);
 }finally{f.restore();}
});

test('PVP reaction zoom waits for matching snapshot, ignores hidden units and deduplicates menu updates',()=>{
 const f=fixture();
 try{
  const frames=[],cancels=[];
  const actor={...soldier,id:'only-visible',renderZ:3};
  const hidden={...soldier,id:'unseen',team:'E',x:3,y:3,renderZ:20};
  const snap={revision:50,units:[actor,hidden]};
  const m=game(0,'PVP_REACTION_PENDING',51,[actor]);
  m.view.pendingAttack={attackerId:hidden.id,defenderId:actor.id,skillId:'slash'};
  f.ui.receiveMatch(m);
  const camera={focusEngagement:(points,key)=>(frames.push({points,key}),true),cancelEngagementFocus:r=>cancels.push(r)};
  const renderer={camera,lastState:snap};f.ui.bridge={renderer};
  assert.equal(f.ui.syncEngagementFocus(renderer,snap),false);
  snap.revision=51;
  assert.equal(f.ui.syncEngagementFocus(renderer,snap),true);
  assert.deepEqual(frames[0].points,[actor]);
  assert.equal(f.ui.syncEngagementFocus(renderer,snap),true);
  assert.equal(frames.length,1);
  f.ui.setPresented(false);
  assert.deepEqual(cancels,['PVP_BATTLE_HIDDEN']);
 }finally{f.restore();}
});

test('co-op renders distinct ground drop, direct ally transfer and exact-cell pickup controls',()=>{
  const f=fixture();try{
    const potion={payloadId:'potion',itemId:'hp_potion_small',name:'小型生命藥水',usable:true};
    const actor={...soldier,controlled:true,itemInteractionAvailable:true,itemChoices:[potion],
      groundItemChoices:[{groundId:'ground-torch',itemId:'torch',name:'火把'}],
      itemTransferTargets:[{unitId:'friend',name:'友軍'}]};
    const match=game(0,'PLAYER_TACTICAL_PHASE',80,[actor]);
    match.view.coop=true;
    f.ui.receiveMatch(match);clickActor(f);f.click('道具');
    assert.equal(f.root.children.some(x=>x.textContent==='放下／轉交'),false);
    f.click('放到地上');
    assert.equal(f.root.children.some(x=>x.textContent.startsWith('交給 ')),false);
    f.click('放到地上｜小型生命藥水');
    f.click('返回');
    f.click('交付隊友');
    assert.equal(f.root.children.some(x=>x.textContent.startsWith('放到地上')),false);
    f.click('交給 友軍｜小型生命藥水');
    f.click('返回');
    f.click('撿拾｜火把');
    assert.deepEqual(f.commands,[
      {type:'DROP_BATTLE_ITEM',unitId:'unit1',payloadId:'potion'},
      {type:'TRANSFER_BATTLE_ITEM',unitId:'unit1',payloadId:'potion',targetUnitId:'friend'},
      {type:'PICKUP_BATTLE_ITEM',unitId:'unit1',groundId:'ground-torch'}
    ]);
  }finally{f.restore()}
});

test('only an eligible co-op chest is offered directly in the native unit menu',()=>{
 const f=fixture();try{
  const actor={...soldier,controlled:true,itemInteractionAvailable:true,
    chestChoices:[{chestId:'safe-chest',name:'前線補給'}]};
  const state=game(0,'PLAYER_TACTICAL_PHASE',80,[actor]);
  state.view.coop=true;
  f.ui.receiveMatch(state);clickActor(f);
  f.click('開箱｜前線補給');
  assert.deepEqual(f.commands,[{type:'OPEN_EXPEDITION_CHEST',unitId:actor.id,chestId:'safe-chest'}]);
  f.click('道具');
  assert.ok(!f.root.children.some(x=>x.textContent.includes('前線補給')));
  const exhausted=game(0,'PLAYER_TACTICAL_PHASE',81,[{...actor,itemInteractionAvailable:false}]);
  exhausted.view.coop=true;
  f.ui.receiveMatch(exhausted);f.click('返回');
  assert.ok(!f.root.children.some(x=>x.textContent==='開箱｜前線補給'));
  f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',82,[actor]));
  assert.ok(!f.root.children.some(x=>x.textContent==='開箱｜前線補給'));
 }finally{f.restore()}
});

test('the shared co-op item menu asks for one authorized resource bottle effect',()=>{
  const f=fixture();try{
    const item={payloadId:'one-bottle',itemId:'expedition_resource_bottle',name:'副本資源瓶',usable:true,
      choices:[{id:'MP',label:'回復魔力',usable:false},{id:'CLASS',label:'回復森靈之魂',usable:true}]};
    const actor={...soldier,controlled:true,itemInteractionAvailable:true,itemChoices:[item]};
    const match=game(0,'PLAYER_TACTICAL_PHASE',83,[actor]);
    match.view.coop=true;
    f.ui.receiveMatch(match);clickActor(f);f.click('道具');
    assert.ok(f.root.children.find(node=>node.textContent==='副本資源瓶｜回復魔力')?.disabled);
    assert.ok(!f.root.children.some(node=>node.textContent==='使用｜副本資源瓶'));
    f.click('副本資源瓶｜回復森靈之魂');
    assert.deepEqual(f.commands,[{type:'USE_BATTLE_ITEM',unitId:'unit1',payloadId:'one-bottle',effectId:'CLASS'}]);
  }finally{f.restore()}
});

test('selected multi-cell actor can move onto a legal anchor inside its existing footprint',()=>{
  const f=fixture();try{
    globalThis.TacticalEngine??={occupiesCell:(u,x,y)=>u.alive&&x>=u.x&&x<u.x+u.footprint.width&&y>=u.y&&y<u.y+u.footprint.height};
    const actor={...soldier,characterId:'ancient_treant',footprint:{width:2,height:2}};
    f.ui.receiveMatch(game(0,'PLAYER_TACTICAL_PHASE',51,[actor]));
    clickActor(f,actor);f.ui.tilePicked({seat:0,x:3,y:3});
    assert.deepEqual(f.commands,[{type:'MOVE_UNIT',unitId:actor.id,x:3,y:3}]);
  }finally{f.restore()}
});

test('deep-water deployment highlights and click authorization are selected-card-specific',()=>{
 const f=fixture();try{
  const match=game(0,'PLAYER_CARD_PHASE',1,[]);
  match.view.own.hand=[{id:'sea_merfolk_spearman_card'},{id:'imperial_swordsman_card'}];
  match.view.normalDeployableTiles=[{x:1,y:2}];
  match.view.deployableTilesByCard={sea_merfolk_spearman_card:[{x:1,y:2},{x:5,y:5}]};
  f.ui.receiveMatch(match);
  f.ui.mode='DEPLOY';f.ui.target={cardId:'imperial_swordsman_card'};
  assert.deepEqual(f.ui.deploymentTiles(),[{x:1,y:2}]);
  assert.equal(f.ui.tilePicked({seat:0,x:5,y:5}),false);
  f.ui.target={cardId:'sea_merfolk_spearman_card'};
  assert.deepEqual(f.ui.deploymentTiles(),[{x:1,y:2},{x:5,y:5}]);
  assert.notEqual(f.ui.tilePicked({seat:0,x:5,y:5}),false);
  assert.deepEqual(f.commands.at(-1),{type:'DEPLOY_CARD',cardId:'sea_merfolk_spearman_card',x:5,y:5});
 }finally{f.restore()}
});

test('native revival card selection sends no command until an own graveyard target is chosen',()=>{
 const f=fixture();try{
  const match=game(0,'PLAYER_CARD_PHASE',4);
  match.view.own.hand.push({id:'resurrection_card',cost:7});
  match.view.own.graveyardCardIds=['livia_card'];
  f.ui.receiveMatch(match);
  assert.equal(f.ui.chooseCard('resurrection_card'),'TARGET');
  assert.deepEqual(f.commands,[]);
  assert.equal(f.ui.chooseCard('resurrection_card','ophi_card'),false);
  assert.equal(f.ui.chooseCard('resurrection_card','livia_card'),'SENT');
  assert.deepEqual(f.commands,[{type:'PLAY_INSTANT_CARD',cardId:'resurrection_card',graveyardCardId:'livia_card'}]);
 }finally{f.restore()}
});

test('card reaction uses native menu and permits only the certified defending-seat center',()=>{
 const f=fixture(1);try{
  const match=game(1,'PLAYER_CARD_PHASE',100);match.view.activeSeat=0;
  match.view.cardReaction={cardId:'starfall_card',attackingSeat:0,defendingSeat:1,x:4,y:3,
    options:[{cardId:'magic_field_card',cost:6,tiles:[{x:4,y:4}]}]};
  f.ui.receiveMatch(match);
  f.click('魔法力場 | 6 水晶');
  assert.equal(f.ui.tilePicked({seat:1,x:9,y:9}),false);assert.deepEqual(f.commands,[]);
  assert.equal(f.ui.tilePicked({seat:1,x:4,y:4}),true);
  assert.deepEqual(f.commands,[{type:'REACT_CARD',cardId:'magic_field_card',x:4,y:4}]);
  assert.equal(f.ui.request({type:'END_CARD_PHASE'}),false);
 }finally{f.restore();}
});
