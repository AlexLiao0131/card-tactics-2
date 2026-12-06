import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection} from '../src/pvp-headless-tactical.mjs';

function fixture(seat,primary){
 const deck=Array(20).fill('imperial_swordsman_card');
 const scenario={mode:'PVPVE',mapSize:'LARGE'};
 let game=createOpeningGame({serverSeed:4451,mapSize:'LARGE',scenario,decks:[deck,deck]});
 for(const s of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat:s}).state;
 const map=game.battlefield.map,boss=game.units.find(u=>u.monsterId==='ancient_red_dragon');
 assert.ok(boss?.character.displacement.anchored);
 const skill=SkillDatabase.get('avreshi_starfall');
 const delta=skill.radius+(primary?0:1);
 const center={x:seat===0?boss.x-delta:boss.x+boss.footprint.width-1+delta,y:boss.y};
 for(const s of [0,1])withCanonicalEngines(game,e=>{
   const x=s===0?center.x-1:center.x+1;
   const u=e.unitRuntime.create({id:'druid-'+s,team:s===0?'P':'E',characterId:'avreshi',
     x:s===seat?x:s===0?0:map.width-1,y:center.y,map,cores:game.battlefield.cores});
   assert.ok(u);delete u._runtimeMap;game.units.push(u);
   ResourceEngine.change(u,'astralPower',100);
 });
 beginCanonicalPlayerCardPhase(game);
 const command=(type,s)=>assert.equal(resolveCanonicalPlayerCommand(game,{type},s).accepted,true);
 command('END_CARD_PHASE',0);
 if(seat===1){command('END_TACTICAL_PHASE',0);command('END_CARD_PHASE',1);}
 const aim=tacticalDebugProjection(game,seat).units.find(u=>u.id==='druid-'+seat)
   .aimOptions.find(a=>a.skillId===skill.id);
 const footprint=TacticalEngine.occupiedCells(boss);
 const target=aim?.actionableTiles.find(t=>Math.min(...footprint.map(cell=>
   Math.abs(cell.x-t.x)+Math.abs(cell.y-t.y)))===delta);
 assert.ok(target,'expected legal targeting covering the intended ring only');
 boss.hp=1;
 return {game,boss,action:{type:'CAST_MAP_SKILL',unitId:'druid-'+seat,skillId:skill.id,x:target.x,y:target.y}};
}
for(const [seat,primary] of [[0,false],[1,false],[0,true]]){
 test(`Starfall ${primary?'primary impact':'outer wave'} finishes PvPvE for seat ${seat}`,()=>{
   const {game,boss,action}=fixture(seat,primary);
   const out=resolveCanonicalPlayerCommand(game,action,seat);
   assert.equal(out.accepted,true);
   assert.equal(boss.hp,0);
   assert.equal(boss.alive,false);
   assert.equal(boss.boss.defeatedBy,seat===0?'P':'E');
   assert.equal(game.matchResult,seat===0?'VICTORY':'DEFEAT');
   assert.equal(game.matchEndReason,'BOSS_DEFEATED');
   assert.equal(game.phase,'MATCH_ENDED');
   assert.deepEqual([...new Set(game.events.filter(e=>e.text.includes('屠龍方獲勝')).map(e=>e.seat))],[0,1]);
 });
}
