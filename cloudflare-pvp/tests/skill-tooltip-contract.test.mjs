import test from 'node:test';
import assert from 'node:assert/strict';
import {SKILLS,PASSIVES,SkillDatabase as D} from '../../js/skill-database.js';
import {CHARACTERS} from '../../js/character-database.js';
import {RESOURCE_PROFILES} from '../../js/resource-profile-database.js';
import '../../js/card-hand-ui.js';
import '../../js/loadout-database.js';
const text=d=>[d.description,...d.mechanics].join(' ');
const ctx=c=>({resourceRules:CHARACTERS[c]?.resourceRules||{}});
test('every active, passive and variant has localized non-empty inspection; inspection is read-only',()=>{
  const before=structuredClone({SKILLS,PASSIVES,RESOURCE_PROFILES});
  const owners={};for(const c of Object.values(CHARACTERS))for(const id of [...(c.skills||[]),...(c.passives||[]),...(c.forms?.available||[]).flatMap(f=>[...(c.forms[f]?.skillIds||[]),...(c.forms[f]?.passives||[])])])owners[id]=c;
  const inspected=new Set();
  for(const s of [...Object.values(SKILLS),...Object.values(PASSIVES)]){
    for(const v of [s,...(s.variants||[]).map(v=>D.resolveVariant(s,v.id))]){
      const d=D.inspect(v,{resourceRules:owners[s.id]?.resourceRules||{}});assert.ok(d.title&&d.description.trim(),s.id);assert.doesNotMatch(text(d),/NaN|undefined|\b(?:FIRE|THUNDER|ATTACK|MAGIC|SELF|ALLY|ENEMY|BUFF|INHERIT|TILE)\b/,s.id);inspected.add(v);
    }
  }
  assert.ok(inspected.size>=254,'retain coverage of the original catalog as new skills are added');assert.deepEqual({SKILLS,PASSIVES,RESOURCE_PROFILES},before);
});
test('same formal tooltip appears in card detail and direct inspection',()=>{
  const card={type:'CHARACTER',characterId:'livia',name:'莉維亞'};
  const html=globalThis.CardTacticsHeroCard.detail(card);
  // Actual equipped loadout may vary; compare the known skill's full sentence.
  const d=D.inspect('shadow_step',ctx('livia'));
  assert.ok(html.includes(d.description));assert.ok(html.includes('消耗 16 MP'));assert.ok(html.includes('紫色滿值'));assert.doesNotMatch(html,/技能類型：|技能編號：/);
});
test('passive values and variant override derive from declared fields',()=>{
  assert.equal(D.inspect('AVRESHI_BARKSKIN').description,'所有形態的物理防禦提高 20%。');
  assert.match(D.inspect({...PASSIVES.AVRESHI_BARKSKIN,physicalDefenseBonusRatio:.25}).description,/25%/);
  const normal=D.resolveVariant('alchemy_healing_potion','NORMAL'),nature=D.resolveVariant('alchemy_healing_potion','HIGH_NATURE');
  assert.match(text(D.inspect(normal)),/55 HP/);assert.doesNotMatch(text(D.inspect(normal)),/每回合回復 14/);assert.match(text(D.inspect(nature)),/65 HP.*每回合回復 14/);
  assert.match(text(D.inspect({...normal,effects:[{type:'HEAL',amount:73}]})),/73 HP/);
  const rescue=D.inspect(D.resolveVariant('templar_charge','CHARGE_RESCUE'));assert.match(text(rescue),/友軍/);assert.doesNotMatch(text(rescue),/威力/);
});
test('transformed spell forms preserve real attack counts, power and area',()=>{
  const variants=D.inspectVariants('nether_slash',ctx('livia'));assert.equal(variants.length,2);
  assert.match(text(variants[0]),/250%/);assert.match(text(variants[0]),/2 回合/);assert.match(text(variants[1]),/× 4 次/);
  const s={...D.get('ophi_forest_wrath'),target:'TILE',targetType:'AOE',radius:2,areaDamage:{mode:'MAGIC_POWER'},relationEffects:[{relation:'ALLY',type:'HEAL',amount:60}],description:'消耗全部森靈之魂，傷害敵軍。'};
  const info=text(D.inspect(s,ctx('ophi')));assert.match(info,/半徑 2 格/);assert.match(info,/友軍：回復 60 HP/);
});
test('resource-only profiles use formal initial and maximum instead of 0/0',()=>{
  assert.equal(D.inspectResource('duality',{}).initial,50);assert.equal(D.inspectResource('rage',{}).max,100);assert.equal(D.inspectResource('reputation',{}).max,100);
});
