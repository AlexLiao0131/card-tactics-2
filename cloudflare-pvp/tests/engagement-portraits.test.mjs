import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BattleUI} from '../../js/battle-ui.js';
import {PvpTacticalUI} from '../../js/pvp-tactical-ui.js';
import {BattleCommandMenuUI} from '../../js/battle-command-menu-ui.js';

const node=tag=>({tag,children:[],classList:{add(){},remove(){}},setAttribute(){},
  appendChild(child){this.children.push(child);return child;},replaceChildren(){this.children=[];}});
const root=node('div'),lookups=[];
globalThis.document={createElement:node,getElementById:()=>root};
globalThis.VisualDatabase={characterHudPortrait(id){lookups.push(id);return id==='missing'?null:'hud/'+id;}};
const unit=(id,team,name=id)=>({id,team,name,characterId:id});
function header(){
  const [left,copy,right]=root.children.find(n=>n.className==='engagement-threat').children;
  return {left,right,names:copy.children[0].textContent};
}
function offline(units,mode='support-select'){
  lookups.length=0;
  const ui=Object.create(BattleUI.prototype);
  let choice;
  ui.runtime={getBattleSnapshot:()=>({units}),getEngagementPresentation:()=>({mode,attackerId:'a',defenderId:'b',
    attackerName:'PRIVATE',actions:[{id:'confirm',payload:{n:1}}]}),handleEngagementUIAction:(...args)=>choice=args};
  ui.renderEngagement();
  root.children.at(-1).onclick();
  assert.deepEqual(choice,['confirm',{n:1}]);
  return header();
}
test('local projection, localized names and unchanged confirmation',()=>{
  for(const name of ['帝國錘兵','帝国の槌兵','Imperial Hammer']){
    const h=offline([unit('a','PLAYER',name),unit('b','ENEMY')]);
    assert.equal(h.names,name+' → b');
    assert.equal(h.left.className,'engagement-portrait friend');
    assert.equal(h.right.className,'engagement-portrait enemy');
    assert.deepEqual(lookups,['a','b']);
  }
});
test('incoming PvE, neutral and unrevealed opponents',()=>{
  for(const [team,color] of [['ENEMY','enemy'],['NEUTRAL','neutral']]){
    const h=offline([unit('a',team),unit('b','PLAYER')],'enemy-reaction');
    assert.ok(h.left.className.endsWith(color));assert.ok(h.right.className.endsWith('friend'));
  }
  const h=offline([unit('b','PLAYER')],'enemy-reaction');
  assert.doesNotMatch(h.names,/PRIVATE/);assert.deepEqual(lookups,['b']);
  assert.equal(h.left.children.length,1);
});
test('missing asset and load error retain initial and ring',()=>{
  const h=offline([{...unit('a','PLAYER','Alex'),characterId:'missing'},unit('b','ENEMY')]);
  assert.equal(h.left.children.length,1);assert.equal(h.left.children[0].textContent,'A');
  const [initial,img]=h.right.children;img.onload();assert.ok(initial.hidden);
  img.onerror();assert.ok(img.hidden);assert.equal(initial.hidden,false);
});
function online(seat,units,coop=false){
  lookups.length=0;
  return Object.assign(Object.create(PvpTacticalUI.prototype),{seat,match:{view:{units,coop}},
    menuUI:new BattleCommandMenuUI(root),reactionStage:'overview'});
}
for(const seat of [0,1]){
  const own=seat?'E':'P',other=seat?'P':'E';
  test('projected PvP preview, incoming and guard seat '+seat,()=>{
    const actor=unit('a',own),enemy=unit('b',other);
    actor.aimOptions=[{type:'DECLARE_ATTACK',skillId:'smash',attackForecasts:{b:{}}}];
    const ui=online(seat,[actor,enemy]);
    ui.selectedUnit=()=>actor;ui.attackPreview={attackerId:'a',targetId:'b',skillId:'smash'};
    assert.equal(ui.renderAttackPreview(),true);
    assert.ok(header().left.className.endsWith('friend'));assert.ok(header().right.className.endsWith('enemy'));
    for(const stage of ['overview','defense','guardian','guard-method','guard-result']){
      ui.reactionStage=stage;ui.reactionGuard='c';ui.reactionMethod='guard';
      ui.renderReaction({attackerId:'b',targetId:'a',guardians:[{guardianId:'c',methods:[]}]});
      assert.ok(header().left.className.endsWith('enemy'));assert.ok(header().right.className.endsWith('friend'));
      assert.equal(header().names,'b → a');
    }
  });
}
test('co-op ally is friendly even when controlled by partner, no hidden lookups',()=>{
  for(const flag of [{hidden:true},{visible:false},{revealed:false},{redacted:true},null]){
    const ui=online(1,[unit('a','P'),...(flag?[{...unit('secret','E'),...flag}]:[])],true);
    ui.renderReaction({attackerId:'secret',targetId:'a'});
    assert.ok(header().right.className.endsWith('friend'));
    assert.doesNotMatch(header().names,/secret/);assert.deepEqual(lookups,['a']);
  }
});
test('seat-private projection can carry only a visible characterId',()=>{
  const original=globalThis.CharacterDatabase;
  const ids=[];
  try{
    globalThis.CharacterDatabase={get(id){ids.push(id);return {name:'Imperial Hammer'};}};
    const ui=online(1,[{id:'a',team:'E',characterId:'imperial_hammer'}]);
    ui.renderReaction({attackerId:'secret',targetId:'a'});
    assert.deepEqual(ids,['imperial_hammer']);
    assert.ok(header().names.endsWith(' → Imperial Hammer'));
  }finally{globalThis.CharacterDatabase=original;}
});

test('compact portrait stylesheet invalidates old browser cache in every battle entry',()=>{
  for(const entry of ['index.html','index.zh.playtest.html','index.en.playtest.html','index.ja.playtest.html','battletestindex.html']){
    const html=readFileSync(new URL('../../'+entry,import.meta.url),'utf8');
    assert.match(html,/unit-hud\.css\?v=20270102-authored-portrait-focus/);
    assert.doesNotMatch(html,/unit-hud\.css\?v=20261205-crystal-pendant/);
  }
  const css=readFileSync(new URL('../../css/unit-hud.css',import.meta.url),'utf8');
  assert.match(css,/\.engagement-portrait\{position:relative;width:36px;height:36px;[^}]*overflow:hidden/);
  const h=offline([unit('a','PLAYER'),unit('b','ENEMY')]);
  for(const ring of [h.left,h.right]){
    const img=ring.children[1];
    assert.equal(img.width,30);
    assert.equal(img.height,30);
  }
});

test('all registered HUD portraits share bounded square crop metadata',async()=>{
  const {CHARACTERS}=await import('../../js/character-database.js');
  await import('../../js/card-database.js');
  const {VisualDatabase}=await import('../../js/visual-database.js');
  const registered=Object.keys(CHARACTERS).filter(id=>VisualDatabase.characterHudPortrait(id));
  assert.equal(registered.length,73);
  for(const id of registered){
    for(const [width,height] of [[128,192],[192,128],[84,96],[1024,1536]]){
      const crop=VisualDatabase.hudPortraitCrop(id,width,height);
      assert.ok(crop,id);
      assert.ok(crop.width>=100&&crop.height>=100&&crop.left<=0&&crop.top<=0,id);
      assert.ok(crop.width+crop.left>=100-1e-8&&crop.height+crop.top>=100-1e-8,id);
      assert.ok(Math.abs(crop.width/width-crop.height/height)<1e-8,id);
    }
  }
  assert.equal(VisualDatabase.hudPortraitCrop('not-registered',128,192),null);
  const img={naturalWidth:128,naturalHeight:192,style:{setProperty(k,v){this[k]=v;}},setAttribute(k,v){this[k]=v;}};
  assert.ok(VisualDatabase.applyHudPortraitCrop(img,'vampire_assassin'));
  assert.ok(img.style['--portrait-left'].startsWith('-'));
});
