import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import {initializeCooperativeBattle,cooperativeTacticalCore as core} from '../src/pvp-coop-room-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {PvpTacticalUI} from '../../js/pvp-tactical-ui.js';
import {renderBattleSkillFlow} from '../../js/battle-command-menu-ui.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';

const song='ophi_healing_song', wrath='ophi_forest_wrath', bind='ophi_forest_entangle';
const command=(game,action)=>core.reduce(game,action,{seat:0,revision:1});
const field=(partyCards=['ophi_card'])=>{
  const scenario={mode:'PVE_COOP',mapSize:'LARGE',partySize:partyCards.length};
  const game=initializeCooperativeBattle({scenario,serverSeed:85122,partyCards});
  command(game,{type:'BEGIN_BATTLE'});
  const [actor,ally]=game.units;
  const map=game.battlefield.map;
  const near={x:actor.x+2,y:actor.y};
  let target;
  withCanonicalEngines(game,engine=>{
    target=engine.unitRuntime.create({id:'test-patrol',team:'N',characterId:'demon_hellhound',...near,map});
    delete target._runtimeMap;
    const encounterId=game.stageState.encounterState.definitions[0].id;
    Object.assign(target,{encounterId,monsterId:'wild_hellhound',encounterAI:'TERRITORY'});
    game.units.push(target);
    game.stageState.encounterState.spawned.push({encounterId,unitId:target.id});
  });
  assert.ok(TacticalEngine.canSee(map,actor,target,game.environmentState));
  return {game,map,actor,ally,target};
};
const view=(g,u)=>core.project(g,0).units.find(v=>v.id===u.id);
function menu(skillView){
  const flow=PvpTacticalUI.prototype.projectedSkillFlow(skillView);
  const rows=[];
  renderBattleSkillFlow({skills:flow.skills,mode:'special-menu',memoryIds:new Set(),
    optionFor:s=>flow.options.get(s.id),add:(label,choose,options)=>rows.push({label,...options})});
  return rows;
}

test('generated lava maze has no living plants; zero-soul healing song spends MP; Bind shows why no target is selectable',()=>{
  const {game,map,actor,target}=field();
  assert.ok(map.volcano&&map.dungeon.interior);
  assert.equal(map.objects.some(o=>['TREE','BUSH'].includes(o.type)&&!o.destroyed),false);
  assert.equal(actor.resources.forestSoul.value,0);
  const rows=menu(view(game,actor));
  const spell=rows.find(r=>r.skill?.id===bind);
  assert.equal(spell?.disabled,true);
  assert.match(spell?.label,/須活樹與森語/);
  const before=actor.mana;
  assert.throws(()=>command(game,{type:'CAST_EFFECT_SKILL',unitId:actor.id,targetId:target.id,skillId:bind}),
    {code:'ILLEGAL_EFFECT_TARGET'});
  assert.equal(actor.mana,before);
  assert.equal(rows.find(r=>r.skill?.id===song)?.disabled,false);
  assert.equal(command(game,{type:'CAST_EFFECT_SKILL',unitId:actor.id,targetId:actor.id,skillId:song}).accepted,true);
  assert.equal(actor.mana,before-SkillDatabase.get(song).manaCost);
  assert.equal(actor.resources.forestSoul.value,0);
  assert.ok(actor.effects.some(e=>e.id===SkillDatabase.get(song).channel.id));
});

test('zero-soul Wrath targets visible encounter monster and costs normal MP',()=>{
  const {game,actor,target}=field();
  const v=view(game,actor);
  assert.ok(v.attackSkills.some(s=>s.id===wrath&&s.usable));
  assert.ok(v.aimOptions.find(a=>a.skillId===wrath&&a.type==='DECLARE_ATTACK')
    .actionableTiles.some(t=>t.x===target.x&&t.y===target.y));
  const before=actor.mana,hp=target.hp;
  assert.equal(command(game,{type:'DECLARE_ATTACK',attackerId:actor.id,targetId:target.id,skillId:wrath}).accepted,true);
  assert.equal(actor.mana,before-SkillDatabase.get(wrath).manaCost);
  assert.ok(target.hp<hp);
});

test('shared co-op forest skill requires a real live tree; a scorched tree cannot supply souls or enable binding',()=>{
  const {game,map,actor,target}=field();
  const plant={id:'test-plant',type:'DEAD_TREE',x:target.x,y:target.y+1,charred:true,blocksMovement:false};
  map.objects=[...map.objects,plant];
  withCanonicalEngines(game,engine=>assert.deepEqual(engine.unitRuntime.syncForestSouls(map,game.units,game.round),[]));
  assert.equal(menu(view(game,actor)).find(r=>r.skill?.id===bind)?.disabled,true);
  map.objects=map.objects.map(o=>o.id===plant.id?{...o,type:'TREE',charred:false}:o);
  const before=actor.mana;
  withCanonicalEngines(game,engine=>{
    const live=map.objects.find(o=>o.id===plant.id);
    // The authoring fixture places a different live tree next to Ophi;
    // the actual resource gain remains the shared runtime's decision.
    map.objects.push({id:'collection-tree',type:'TREE',x:actor.x,y:actor.y});
    assert.ok(engine.unitRuntime.syncForestSouls(map,game.units,game.round).length);
    assert.ok(engine.unitRuntime.forestSoulPlantAmount(live)>0);
  });
  const partial=actor.resources.forestSoul.value;
  assert.ok(partial>0&&partial<SkillDatabase.get(bind).forestSoulCast.cost);
  assert.equal(menu(view(game,actor)).find(r=>r.skill?.id===bind)?.disabled,false);
  assert.equal(command(game,{type:'CAST_EFFECT_SKILL',unitId:actor.id,targetId:target.id,skillId:bind}).accepted,true);
  assert.ok(target.effects.some(e=>e.id==='FOREST_ENTANGLED'));
  assert.equal(actor.mana,before-SkillDatabase.get(bind).manaCost);
  assert.equal(actor.resources.forestSoul.value,partial);
});

test('full-soul Wrath uses the real map command, damages the neutral, heals an ally, and drains souls',()=>{
  const {game,actor,ally,target}=field(['ophi_card','colin_card']);
  withCanonicalEngines(game,engine=>engine.unitRuntime.changeResource(actor,'forestSoul',actor.resources.forestSoul.max));
  const v=view(game,actor);
  assert.ok(!v.attackSkills.some(x=>x.id===wrath));
  assert.ok(v.mapSkills.some(x=>x.id===wrath));
  ally.hp-=80;
  const allyHp=ally.hp,hp=target.hp;
  const center={x:actor.x+1,y:actor.y+1};
  assert.ok(v.aimOptions.find(a=>a.skillId===wrath&&a.type==='CAST_MAP_SKILL')
    .actionableTiles.some(t=>t.x===center.x&&t.y===center.y));
  assert.equal(command(game,{type:'CAST_MAP_SKILL',unitId:actor.id,skillId:wrath,...center}).accepted,true);
  assert.ok(target.hp<hp);
  assert.equal(ally.hp,allyHp+60);
  assert.equal(actor.resources.forestSoul.value,0);
});
