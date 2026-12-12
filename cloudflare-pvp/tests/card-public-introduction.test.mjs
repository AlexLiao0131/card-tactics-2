import assert from 'node:assert/strict';
import test from 'node:test';
import {CHARACTERS} from '../../js/character-database.js';
import '../../js/skill-database.js';
import '../../js/card-hand-ui.js';
import {ShellUI} from '../../js/shell-ui.js';

const internalNotation=/(?:\b\d+\s*V\b|為\s*V\b|\b(?:AGI|INT|WIL|LUK|STR|VIT)\b)/u;
const makeCard=(c)=>({id:c.id+'_card',type:'CHARACTER',unitType:'HERO',characterId:c.id,name:c.name,cost:1});
const cardIntro=(card)=>ShellUI.prototype.cardIntroduction.call({},card);

test('every legacy note-only character has explicit public copy and its old note remains internal',()=>{
  const legacy=[...new Set(Object.values(CHARACTERS))].filter(c=>c?.lore?.notes);
  assert.ok(legacy.length>=19);
  for(const c of legacy){
    const card=makeCard(c);
    assert.ok(c.lore.introduction,c.id);
    assert.equal(cardIntro(card),c.lore.introduction,c.id);
    assert.doesNotMatch(cardIntro(card),internalNotation,c.id);
  }
  assert.match(CHARACTERS.safiya.lore.notes,/3V/);
  assert.deepEqual(CHARACTERS.safiya.genetics.values,['AGI','WIL','LUK']);
  assert.deepEqual([CHARACTERS.safiya.attributes.agi,CHARACTERS.safiya.attributes.wil,CHARACTERS.safiya.attributes.luk],[20,20,20]);
});

test('unknown and note-only characters do not leak internal metadata; spell copy is unchanged',()=>{
  const id='__intro_test__';
  CHARACTERS[id]={id,name:'測試',lore:{notes:'5V 測試資料',role:'公開定位'}};
  try{
    const card=makeCard(CHARACTERS[id]);
    assert.equal(cardIntro(card),'公開定位');
    CHARACTERS[id].lore.role='';
    assert.equal(cardIntro(card),'角色簡介尚未設定。');
    assert.equal(cardIntro({type:'SPELL',description:'法術說明'}),'法術說明');
  }finally{delete CHARACTERS[id];}
});

test('card details and live unit details use the same public text without changing attributes',()=>{
  const c=CHARACTERS.safiya;
  const character={...c,skills:[],passives:[]};
  const prior=globalThis.LoadoutDatabase;
  globalThis.LoadoutDatabase={resolveCharacter:()=>character};
  try{
    const card=makeCard(c);
    for(const opts of [{},{unit:{character,hp:75,mana:24,maxMana:100,resources:{},x:2,y:3}}]){
      const html=globalThis.CardTacticsHeroCard.detail(card,opts);
      assert.ok(html.includes('<p class="hero-info-intro">'+cardIntro(card)+'</p>'));
      assert.ok(!html.includes(c.lore.notes));
      assert.match(html,/<span>AGI<\/span><strong>20<\/strong>/);
      if(opts.unit)assert.match(html,/<span>目前 HP<\/span><strong>75\//);
    }
  }finally{globalThis.LoadoutDatabase=prior;}
});
