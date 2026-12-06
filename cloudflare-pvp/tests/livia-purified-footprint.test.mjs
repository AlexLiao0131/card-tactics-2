import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/pvp-canonical-setup.mjs';
import { initializeCooperativeBattle,cooperativeTacticalCore } from '../src/pvp-coop-room-core.mjs';
import { withCanonicalEngines } from '../src/pvp-engine-context.mjs';
import { TacticalEngine } from '../../js/tactical-engine.js';
import { UnitTraitEngine } from '../../js/unit-trait-engine.js';
import { PvpTacticalUI } from '../../js/pvp-tactical-ui.js';
import { SkillDatabase } from '../../js/skill-database.js';
import { createOfficialEnchantmentController } from '../src/pvp-headless-enchantment.mjs';

const NAME='奧義・淨界斬', ID='nether_slash';
function openArena(leg,partyCards){
  const game=initializeCooperativeBattle({scenario:{mode:'PVE_COOP',mapSize:'LARGE',partySize:2},
    serverSeed:2112,partyCards});
  cooperativeTacticalCore.reduce(game,{type:'BEGIN_BATTLE'},{seat:0,revision:0});
  const state=game.stageState,door=game.battlefield.map.dungeon.exit;
  state.expedition.leg=leg;
  // Skip patrol combat; the actual Worker portal still creates the official boss.
  const cleared=state.expedition.branchClearIds[0];
  for(const u of game.units)if(cleared.includes(u.encounterId))u.alive=false;
  for(const encounterId of cleared)
    state.encounterState.spawned.push({encounterId,unitId:`finished-fixture-${encounterId}`});
  Object.assign(game.units[0],door);
  cooperativeTacticalCore.reduce(game,{type:'ENTER_EXPEDITION_PORTAL',unitId:'party_0'},{seat:0,revision:1});
  return game;
}
const pose=(unit,tile)=>{
  Object.assign(unit,{x:tile.x,y:tile.y,moved:false,acted:false,waited:false});
  globalThis.VerticalMobilityEngine.syncUnit(unit,tile,{mode:'GROUND'});
};
function arena(leg){
  const game=openArena(leg,['livia_card','imperial_swordsman_card']);
  const [actor,ally,boss]=game.units,{map}=game.battlefield;
  UnitTraitEngine.setPolarity(actor,0);
  game.randomState=1972;
  // Choose a real legal aim that covers at least two squares of the boss,
  // another enemy, and our ally (who must still be excluded).
  for(const tile of map.tiles){
    if(tile.terrain!=='HIGH_GROUND'||tile.lavaDepth||
      !TacticalEngine.canOccupyFootprint(map,game.units,actor,tile.x,tile.y))continue;
    if(TacticalEngine.distanceBetween({...actor,...tile},boss)>4)continue;
    pose(actor,tile);
    const live=cooperativeTacticalCore.project(game,0).units.find(unit=>unit.id===actor.id);
    const aim=live.aimOptions.find(entry=>entry.type==='CAST_MAP_SKILL'&&entry.skillId===ID);
    for(const center of aim?.actionableTiles||[]){
      const cells=aim.areaFootprints?.[`${center.x},${center.y}`]||[];
      const bossCells=cells.filter(({x,y})=>TacticalEngine.occupiesCell(boss,x,y));
      const free=cells.map(({x,y})=>TacticalEngine.tile(map,x,y)).filter(cell=>
        cell.terrain==='HIGH_GROUND'&&!cell.lavaDepth&&
        !TacticalEngine.occupantAt(game.units,cell.x,cell.y)&&!TacticalEngine.isBlockedByObject(map,cell.x,cell.y));
      if(bossCells.length<2||free.length<2)continue;
      pose(ally,free[0]);
      const enemy=withCanonicalEngines(game,e=>e.unitRuntime.create({id:'fan-second-target',
        team:'N',characterId:'imperial_swordsman',x:free[1].x,y:free[1].y,map}));
      pose(enemy,free[1]);
      enemy.hp=999;
      game.units.push(enemy);
      return {game,map,actor,ally,boss,enemy,live,center,bossCells};
    }
  }
  assert.fail('fixture did not find a legal fan with a multi-square boss and additional actors');
}

for(const leg of [0,3])test(`淨界斬 resolves one contact each on the ${leg===0?'2×2 giant':'4×4 dragon'} and a second unit`,()=>{
  const {game,actor,ally,boss,enemy,live,center,bossCells}=arena(leg);
  assert.ok(bossCells.length>=2);
  assert.equal(live.skillCatalog.find(s=>s.id===ID)?.name,NAME);
  assert.equal(live.skillCatalog.find(s=>s.id===ID)?.inspection?.title,NAME);
  assert.equal(live.mapSkills.find(s=>s.id===ID)?.name,NAME);
  const old={boss:boss.hp,enemy:enemy.hp,ally:ally.hp,mana:actor.mana};
  const result=cooperativeTacticalCore.reduce(game,{type:'CAST_MAP_SKILL',unitId:actor.id,skillId:ID,
    x:center.x,y:center.y},{seat:0,revision:2});
  assert.equal(result.accepted,true);
  assert.ok(boss.hp<old.boss);
  assert.ok(enemy.hp<old.enemy);
  assert.equal(ally.hp,old.ally);
  assert.equal(actor.mana,old.mana-20);
  assert.equal(actor.acted,true);
  assert.equal(UnitTraitEngine.status(actor).blueFull,false);
  const hits=game.events.filter(entry=>entry.seat===0&&entry.text.includes(`｜${NAME}｜`)&&entry.text.includes(' HP 損失'));
  assert.equal(hits.length,2,'one visibility-scoped damage receipt per distinct enemy');
  for(const [unit,key] of [[boss,'boss'],[enemy,'enemy']]){
    const expected=` → ${unit.character.name}｜${NAME}｜${old[key]-unit.hp} HP 損失`;
    assert.equal(hits.filter(entry=>entry.text.includes(expected)&&entry.seat===0).length,1);
  }
});

test('native aim confirm uses the current official form label but submits the stable command ID',()=>{
  const {actor,live,center}=arena(0),rows=[],actions=[];
  const ui=Object.assign(Object.create(PvpTacticalUI.prototype),{
    mode:'CAST_MAP_SKILL',target:{unitId:actor.id,skillId:ID},menuUI:{heading:()=>{}},
    selectedUnit:()=>live,ensureAreaAim:()=>center,areaAim:center,
    isTacticalPhase:()=>true,request:payload=>(actions.push(payload),true),
    cancelTarget(){},update(){},refreshNativePresentation(){},
    add(label,click){const button={label,click};rows.push(button);return button;}
  });
  ui.renderTargetPrompt();
  const confirm=rows.find(row=>row.label.startsWith(`確認${NAME}｜`));
  assert.ok(confirm,rows.map(row=>row.label).join(' / '));
  confirm.click();
  assert.deepEqual(actions,[{type:'CAST_MAP_SKILL',unitId:actor.id,skillId:ID,x:center.x,y:center.y}]);
});

test('fire bow impact reaches the edge of a large footprint once per independent splash',()=>{
  const {game,map,actor,boss}=arena(0);
  const bowImpact=SkillDatabase.get('elemental_enchant').enchantment.onBowImpact.FIRE;
  const center=map.tiles.find(tile=>{
    const area=TacticalEngine.aoeTiles(map,tile,bowImpact.radius);
    return area.filter(cell=>TacticalEngine.occupiesCell(boss,cell.x,cell.y)).length>=2&&
      !area.some(cell=>cell.x===boss.x&&cell.y===boss.y);
  });
  assert.ok(center,'chosen blast covers multiple occupied squares but not the anchor');
  withCanonicalEngines(game,engine=>{
    const received=[],log=[];
    const controller=createOfficialEnchantmentController(game,engine,{
      pushLog:text=>log.push(text),stageEvent(){},handleDefeated(){},
      damageUnitFlat:(target,damage,reason)=>{
        if(reason==='火附魔箭・爆裂')received.push({id:target.id,damage});
      }
    },()=>false,actor);
    const impact={actor,skill:SkillDatabase.get('bow_shot'),target:center,result:{hit:true},
      enchantment:{element:'FIRE',bowImpact}};
    controller.resolveEnchantmentImpacts([impact,impact]);
    assert.deepEqual(received.filter(entry=>entry.id===boss.id),[
      {id:boss.id,damage:bowImpact.aoeDamage},{id:boss.id,damage:bowImpact.aoeDamage}
    ],'dedupe within each blast but never across two independent impacts');
    assert.equal(log.filter(text=>text.includes('｜火附魔箭・爆裂 (')).length,2);
  });
});

test('canonical melee swipe covers the 4×4 dragon and a separate enemy exactly once apiece',()=>{
  const game=openArena(3,['avreshi_card','imperial_swordsman_card']),{map}=game.battlefield;
  const [actor,,boss]=game.units,skill=SkillDatabase.get('avreshi_swipe');
  withCanonicalEngines(game,e=>assert.equal(e.unitRuntime.shiftForm(actor,'CHEETAH',{emit:false}),true));
  let landing=null,second=null;
  for(const tile of map.tiles){
    if(tile.terrain!=='HIGH_GROUND'||tile.lavaDepth||
      !TacticalEngine.canOccupyFootprint(map,game.units,actor,tile.x,tile.y))continue;
    const cells=TacticalEngine.areaImpactTiles(map,{...actor,x:tile.x,y:tile.y},tile,skill);
    if(cells.filter(c=>TacticalEngine.occupiesCell(boss,c.x,c.y)).length<2)continue;
    second=cells.find(c=>c!==tile&&c.terrain==='HIGH_GROUND'&&!c.lavaDepth&&
      !TacticalEngine.occupantAt(game.units,c.x,c.y)&&!TacticalEngine.isBlockedByObject(map,c.x,c.y));
    if(second){landing=tile;break;}
  }
  assert.ok(landing&&second);
  pose(actor,landing);
  const other=withCanonicalEngines(game,e=>e.unitRuntime.create({id:'melee-other',
    team:'N',characterId:'imperial_swordsman',x:second.x,y:second.y,map}));
  pose(other,second);game.units.push(other);game.randomState=1972;
  const old=[boss.hp,other.hp];
  const result=cooperativeTacticalCore.reduce(game,{type:'CAST_MAP_SKILL',unitId:actor.id,skillId:skill.id,
    x:actor.x,y:actor.y},{seat:0,revision:2});
  assert.equal(result.accepted,true);
  assert.ok(boss.hp<old[0]&&other.hp<old[1]);
  const receipts=game.events.filter(e=>e.seat===0&&e.text.includes('｜揮擊 ')&&e.text.includes(' HP 傷害'));
  assert.equal(receipts.length,2);
  for(const [i,target] of [boss,other].entries())
    assert.ok(receipts.some(e=>e.text.includes(` → ${target.character.name}｜揮擊 ${old[i]-target.hp} HP 傷害`)));
});
