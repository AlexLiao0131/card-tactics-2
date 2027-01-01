import test from 'node:test';
import assert from 'node:assert/strict';
import {CardDatabase} from '../../js/card-database.js';
import {PackDatabase} from '../../js/pack-database.js';
import {DeckEngine} from '../../js/deck-engine.js';
import {ShellUI} from '../../js/shell-ui.js';
import {validateOfficialDeck} from '../src/canonical-deck-rules.mjs';
test('Beast and Roadbound Guild are distinct, preserving legal deck and owned card IDs',()=>{
 const beast=PackDatabase.cards('BEAST_SUPPLEMENT');
 assert.deepEqual(beast.map(c=>c.id),['beast_lion_king_card','beast_wolfkin_card','beast_moon_priest_card','beast_boarkin_card','beast_catkin_card','beast_foxkin_card','beast_centaur_archer_card','beast_centaur_axe_card']);
 assert.ok(beast.every(c=>c.faction==='BEAST'));
 const wanderers=PackDatabase.cards('WANDERERS_SUPPLEMENT');
 assert.equal(PackDatabase.list().find(g=>g.id==='WANDERERS_SUPPLEMENT')?.name,'風途行會');
 assert.deepEqual(wanderers.map(c=>c.id),['cat_thief_hero_card','alchemist_card','safiya_card','steal_hand_card']);
 assert.ok(wanderers.every(c=>c.faction==='WANDERERS'));
 assert.ok(!PackDatabase.list().some(g=>['DANCER_SUPPLEMENT','ALCHEMY_SUPPLEMENT'].includes(g.id)));
 assert.ok(validateOfficialDeck(DeckEngine.autoBuild('BEAST_SUPPLEMENT')).valid);
 assert.ok(validateOfficialDeck(DeckEngine.autoBuild('WANDERERS_SUPPLEMENT')).valid);
});
test('all hero-led supplements receive real troops; authored ordinary factions remain in-group',()=>{
 for(const group of PackDatabase.list()){
   const cards=PackDatabase.cards(group.id).filter(CardDatabase.canPersist),hero=cards.some(c=>c.unitType==='HERO'),unit=cards.some(c=>CardDatabase.isCharacter(c)&&c.unitType!=='HERO');
   if(!hero)continue;
   const deck=DeckEngine.autoBuild(group.id);
   assert.ok(validateOfficialDeck(deck).valid,group.id);
   const characters=deck.map(CardDatabase.get).filter(CardDatabase.isCharacter);
   if(!unit){
     assert.ok(characters.length>=14,group.id);
     assert.ok(deck.map(CardDatabase.get).filter(CardDatabase.isSpell).every(c=>globalThis.CardPhaseController.commandKind(c)),group.id);
   }
   else assert.ok(deck.every(id=>group.cards.includes(id)),group.id);
 }
});
test('hunter mixed suggestions include the now-playable blessing and trap',()=>{
 const deck=DeckEngine.autoBuild('LIVIA_SUPPLEMENT');
 assert.equal(deck.length,20);
 assert.ok(deck.includes('bear_trap_card'));
 assert.ok(deck.includes('cassandra_blessing_card'));
 assert.ok(DeckEngine.opponentCardPool().some(c=>c.id==='bear_trap_card'));
});
test('manual deck validator and hero uniqueness unchanged; old Beast list still legal but not auto-recommended',()=>{
 const old=['cat_thief_hero_card',...Array(19).fill('steal_hand_card')];
 assert.ok(DeckEngine.validate(old).valid);
 assert.ok(validateOfficialDeck(old).valid);
 assert.equal(DeckEngine.canAdd(['cat_thief_hero_card'],'cat_thief_hero_card'),false);
});
test('actual shell deck renderer marks mixed factions in Traditional Chinese, English and Japanese',()=>{
 const prior=globalThis.document;
 let nodes;
 try{
   for(const [lang,label] of [['zh-Hant','混編牌組'],['en','Mixed factions'],['ja','混成デッキ']]){
     nodes=new Map();
     globalThis.document={documentElement:{lang},querySelectorAll:()=>[],getElementById(id){if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',querySelectorAll:()=>[]});return nodes.get(id);}};
     const shell=new ShellUI(null,null);
     shell.deck=DeckEngine.autoBuild('LIVIA_SUPPLEMENT');
     shell.renderDeck();
     assert.ok(nodes.get('deckCount').textContent.includes(label));
     if(lang==='en')assert.match(nodes.get('deckCount').textContent,/^Current Deck 20\/20 cards｜Ready/);
     if(lang==='ja')assert.match(nodes.get('deckCount').textContent,/^現在のデッキ 20\/20枚｜準備完了/);
     shell.deck=DeckEngine.autoBuild('BEAST_SUPPLEMENT');shell.renderDeck();
     assert.ok(!nodes.get('deckCount').textContent.includes(label));
   }
 }finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
});

test('magic-only browse categories recommend a playable mixed deck without changing manual legality',()=>{
 for(const group of ['MAGIC','OTHER']){
   const deck=DeckEngine.autoBuild(group);
   assert.equal(deck.length,20);
   assert.equal(deck.filter(id=>CardDatabase.isCharacter(CardDatabase.get(id))).length,14,group);
   assert.equal(deck.filter(id=>CardDatabase.isSpell(CardDatabase.get(id))).length,6,group);
   assert.ok(DeckEngine.validate(deck).valid);
 }
 const manual=Array(20).fill('rain_card');
 assert.ok(DeckEngine.validate(manual).valid);
 assert.ok(validateOfficialDeck(manual).valid);
});

test("Seraphina has only one visible collection group, Vampire, with legacy group identity preserved",()=>{assert.deepEqual(PackDatabase.list().filter(g=>g.cards.includes("seraphina_card")).map(g=>g.id),["VAMPIRE_SUPPLEMENT"]);assert.ok(PackDatabase.get("SERAPHINA_SUPPLEMENT").cards.includes("seraphina_card"));assert.ok(PackDatabase.product("SERAPHINA_FIXED").cards.includes("seraphina_card"));});
