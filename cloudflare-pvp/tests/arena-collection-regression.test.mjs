import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS, CardDatabase} from '../../js/card-database.js';
import {CARD_GROUPS, PACK_PRODUCTS, PackDatabase} from '../../js/pack-database.js';

// The browser card browser and all battle modes share CardDatabase and PackDatabase.
// A character present only in CARDS is invisible until it belongs to CARD_GROUPS.
test('Arena collection category is discoverable by the existing preparation tabs',()=>{
  const group=PackDatabase.get('ARENA');
  assert.ok(group);
  assert.equal(group.name,'鬥技場');
  assert.ok(PackDatabase.list().some(entry=>entry.id==='ARENA'));
  assert.deepEqual(group.cards,['magda_card']);
});

test('Arena category displays the canonical Magda HERO card and permits deck inclusion',()=>{
  const [card]=PackDatabase.cards('ARENA');
  assert.ok(card);
  assert.strictEqual(card,CardDatabase.get('magda_card'));
  assert.strictEqual(card,CARDS.magda_card);
  assert.equal(card.characterId,'magda');
  assert.equal(card.faction,'ARENA');
  assert.equal(card.type,'CHARACTER');
  assert.equal(card.unitType,'HERO');
  assert.equal(card.loadoutId,'magda_default');
  assert.equal(CardDatabase.canPersist(card),true);
  assert.equal(CardDatabase.availability(card),CardDatabase.AVAILABILITY.COLLECTION);
});

test('Existing preparation categories remain intact and Arena has one resolvable card',()=>{
  const existing=['DANCER_SUPPLEMENT','ALCHEMY_SUPPLEMENT','LIVIA_SUPPLEMENT','IMPERIAL','MAGIC','ELF_EMPIRE','MOON_FOREST',
    'OPHI_SUPPLEMENT','CHURCH','SAINT_SUPPLEMENT','SERAPHINA_SUPPLEMENT',
    'SEA_WORLD_SUPPLEMENT','BEAST_SUPPLEMENT','ANGEL_SUPPLEMENT','DEMON_SUPPLEMENT','WARLOCK_SUPPLEMENT','OTHER'];
  for(const id of existing)assert.strictEqual(PackDatabase.get(id),CARD_GROUPS[id]);
  // New official categories may be added; preserve existing IDs, not a historical total.
  const ids=PackDatabase.list().map(group=>group.id);
  assert.equal(new Set(ids).size,ids.length);
  assert.deepEqual(PackDatabase.cards('ARENA').map(card=>card.id),['magda_card']);
});

test('Adding Arena to collection does not create a fake shop product or change existing product pools',()=>{
  assert.equal(PackDatabase.product('ARENA'),null);
  assert.equal(Object.hasOwn(PACK_PRODUCTS,'ARENA'),false);
  assert.equal(PackDatabase.cards('IMPERIAL')[0].id,'leon_card');
});

test('General magic collection absorbs legacy Other without changing ownership or encounter-only availability',()=>{
  const moved=['rain_card','resurrection_card'];
  const magic=PackDatabase.cards('MAGIC');
  assert.equal(magic.length,17);
  for(const [id,cost] of [['dragon_breath_card',10],['magic_field_card',6]]){
    const spell=magic.find(c=>c.id===id);
    assert.ok(spell&&CardDatabase.canPersist(spell)&&CardDatabase.isSpell(spell));
    assert.equal(spell.cost,cost);
  }
  for(const [id,cost] of [['field_camp_card',4],['cheval_de_frise_card',3]]){
    const facility=magic.find(c=>c.id===id);assert.ok(facility&&CardDatabase.canPersist(facility)&&CardDatabase.isSpell(facility));
    assert.equal(facility.cost,cost);assert.equal(facility.effect.operation,'PLACE_OBJECT');
  }
  assert.ok(moved.every(id=>magic.some(c=>c.id===id&&CardDatabase.canPersist(c)&&CardDatabase.isSpell(c))));
  assert.ok(!PackDatabase.list().some(g=>g.id==='OTHER'));
  assert.deepEqual(PackDatabase.get('OTHER').cards,moved);
  assert.deepEqual(PACK_PRODUCTS.MAGIC_SEASON_TEST.pool,PackDatabase.get('MAGIC').cards);
  assert.ok(!magic.some(c=>['ancient_tree_heart_card','flood_card'].includes(c.id)));
});
