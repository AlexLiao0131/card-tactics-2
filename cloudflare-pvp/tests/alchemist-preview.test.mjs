import test from 'node:test';
import assert from 'node:assert/strict';
import {SkillDatabase} from '../../js/skill-database.js';

test('alchemy details are sourced from the currently selected canonical variant',()=>{
 const parent=SkillDatabase.get('alchemy_healing_potion');
 const normal=SkillDatabase.resolveVariant(parent,'NORMAL');
 const nature=SkillDatabase.resolveVariant(parent,'HIGH_NATURE');
 const plain=SkillDatabase.inspect(normal);const enhanced=SkillDatabase.inspect(nature);
 assert.ok(plain.description.includes('回復 55 HP'));
 assert.ok(enhanced.description.includes('回復 65 HP'));
 assert.ok(enhanced.description.includes('每回合回復 14 HP'));
 assert.ok(!plain.description.includes('每回合回復 14 HP'));
});
test('alchemy explosion previews actual area and status magnitude',()=>{
 const skill=SkillDatabase.resolveVariant(SkillDatabase.get('alchemy_explosion'),'HIGH_FIRE');
 const info=[SkillDatabase.inspect(skill).description,...SkillDatabase.inspect(skill).mechanics].join(' ');
 assert.ok(info.includes('半徑 1'));
 assert.ok(info.includes('威力 108%'));
 assert.ok(info.includes('每回合造成 11 點傷害，持續 2 回合'));
});
test('three-cell underwater cliff shows hydrology protection and rune spend in preview',()=>{
 const skill=SkillDatabase.resolveVariant(SkillDatabase.get('alchemy_world_transmutation'),'CLIFF');
 const info=SkillDatabase.inspect(skill);
 assert.ok(info.description.includes('水底岩盤'));
 assert.ok(info.mechanics.join(' ').includes('全部煉成紋路（3/3）'));
});
test('material-free basic damage skill uses MATK and does not grant a rune',()=>{
 const skill=SkillDatabase.get('alchemist_staff_strike');
 assert.equal(skill.attackType,'MAGIC');
 assert.deepEqual(skill.range,{min:1,max:3});
 assert.ok(!skill.materialCost&&!skill.alchemyCast);
});
